/* 共享面文件登记表服务（2026-12-13，specs/partner-agents.md §6/§7）。状态所有者：本服务
   独占 agent_files / agent_file_modifiers 表；登记 hook、ManageAgentFiles 工具面与对账
   流程都经本服务面读写。寻址与 project-env 同构：调用方一律给 workspacePath，workspace
   →projectId 经注入解析器换算。

   职责四块：
   1. 登记（三层覆盖的机械侧）：registerWrite（文件工具 post-hook 主路径 + ManageAgentFiles
      手动旁路共用语义）——新路径建条目（创建人 + 首条修改人），已有条目刷 updated_at/hash
      与追加修改人；删除 = 墓碑（行保留，对齐触发器伪删除先例）。
   2. 可见性（读面过滤）：owner/master 全量；其余按「创建人 ∪ 全部修改人 ∪ allowed_users」
      并集过滤（allowed_users 空时回落全部修改人可见——用户裁决，computeVisiblePersons 收口）。
   3. 对账机械步骤（§7 固定流程的步骤 1/2/4）：diffSince（水位差清单，自带谁改的）、
      selfHealScan（实际文件 vs 登记表：抓漏补登、content_hash 配对改名、失联文件墓碑）、
      markReconciled（水位文件 .stepvoke/agents/shared/reconcile-state.json，损坏按 0 兜底
      全量重扫）。
   4. 启用回填（§6）：项目首个分管配置时一次扫描登记存量（backfillWorkspace）。

   安全红线：只存相对路径与元数据，永不存文件内容（登记表是目录不是存储）；
   content_hash/size/mtime 是差量同步与改名配对的计算面，不是内容副本。 */
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  AGENT_FILES_MAX_PER_PROJECT,
  classifyAgentFileKind,
  computeVisiblePersons,
  validateAgentFileRelPath,
  type AgentFileEntry,
} from "@stepvoke/shared";
import type {
  BuildReconcileReportParams,
  IAgentFilesService,
  ReconcileDiffItem,
  ReconcileReport,
  RegisterWriteParams,
  SelfHealReport,
  SetAllowedUsersParams,
  SetStatusParams,
} from "./contract.js";
import type {
  AgentFilesRepo,
  StoredAgentFileModifierRow,
  StoredAgentFileRow,
} from "./agentFilesRepo.js";

export interface AgentFilesServiceOptions {
  repo: AgentFilesRepo;
  /** workspacePath → projectId（host 装配：项目树主 root 匹配，与 project-env 同源）。 */
  resolveProjectId(workspacePath: string): Promise<string | undefined>;
  log?(message: string): void;
  now?(): number;
  /** 文件身份指纹注入点（测试可固定）；缺省 sha256。 */
  hashFile?(absolutePath: string): Promise<string>;
}

interface ReconcileStateFile {
  lastReconciledAtMs: number;
}

const RECONCILE_STATE_REL_PATH = ".stepvoke/agents/shared/reconcile-state.json";

/** 噪音目录/文件不登记（实现级收窄，spec §6「登记范围」内的状态噪音）：日志/状态快照/
   临时目录——它们高频翻动，进登记表只会淹没 diff 语义；注册表本体 workers.json /
   triggers 注册表等仍正常登记。 */
const NOISE_SEGMENTS = new Set(["tmp", "log", "logs", "state", "node_modules", ".git"]);
const NOISE_SUFFIXES = [".pyc", ".pyo", ".log", ".tmp"];

export class AgentFilesService implements IAgentFilesService {
  private readonly log: (message: string) => void;
  private readonly now: () => number;

  constructor(private readonly options: AgentFilesServiceOptions) {
    this.log = options.log ?? (() => undefined);
    this.now = options.now ?? Date.now;
  }

  // ── 登记（三层覆盖的机械侧；hook 主路径与工具旁路共用） ──

  /**
   * 登记一次写入：路径无条目 → 建条目（creator = 本次写入人）+ 首条修改人；
   * 已有 active 条目 → 刷 updated_at/指纹并追加修改人（同人同写入者只刷新时间）；
   * 命中墓碑 → 复活原条目（status 回 active，id 与修改历史延续——删除重建同路径
   * 不产生新 id，对齐「改名不断历史」的同一裁决精神）。
   */
  async registerWrite(params: RegisterWriteParams): Promise<AgentFileEntry> {
    const projectId = await this.requireProjectId(params.workspacePath);
    const validated = validateAgentFileRelPath(params.relPath);
    if (!validated.ok) throw new Error(validated.error);
    const relPath = validated.relPath;
    const repo = this.options.repo;
    const nowMs = this.now();
    // 域归属盖章（specs §6）：actor.domain 仅在条目 domain 为空时生效（先到先得——
    // master 先登记的共享面条目不因分管后续修改而变域）。
    const domainForNewEntry = params.domain ?? null;
    const existing = await repo.getByPath(projectId, relPath, { status: "all" });
    if (existing === null) {
      const count = await repo.countEntries(projectId);
      if (count >= AGENT_FILES_MAX_PER_PROJECT) {
        throw new Error(
          `项目登记条目数已达上限（${AGENT_FILES_MAX_PER_PROJECT}），请先清理失效条目`,
        );
      }
      const fileId = randomFileId();
      await repo.insert({
        fileId,
        projectId,
        relPath,
        kind: classifyAgentFileKind(relPath),
        domain: domainForNewEntry,
        creator: params.personId,
        creatorWriter: params.writer,
        allowedUsers: [],
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        contentHash: params.contentHash ?? null,
        size: params.size ?? null,
        mtimeMs: params.mtimeMs ?? null,
        status: "active",
      });
      await repo.addModifier({
        fileId,
        personId: params.personId,
        writer: params.writer,
        writtenAtMs: nowMs,
      });
      this.log(`agent-files registered ${relPath} (project ${projectId}, by ${params.writer})`);
    } else {
      await repo.updateEntryFields(existing.fileId, {
        kind: classifyAgentFileKind(relPath),
        ...(existing.domain === null && domainForNewEntry !== null ? { domain: domainForNewEntry } : {}),
        updatedAtMs: nowMs,
        contentHash: params.contentHash ?? existing.contentHash,
        size: params.size ?? existing.size,
        mtimeMs: params.mtimeMs ?? existing.mtimeMs,
        status: "active",
      });
      await repo.addModifier({
        fileId: existing.fileId,
        personId: params.personId,
        writer: params.writer,
        writtenAtMs: nowMs,
      });
    }
    const stored = await repo.getByPath(projectId, relPath);
    if (stored === null) throw new Error(`agent-files 登记后读回失败：${relPath}`);
    return this.toEntry(stored, await repo.listModifiers(stored.fileId));
  }

  /** 删除（墓碑）/恢复：行保留可追溯（恢复 = status 回 active）。 */
  async setStatus(params: SetStatusParams): Promise<void> {
    const projectId = await this.requireProjectId(params.workspacePath);
    const stored = await this.locateEntry(projectId, params.relPath, params.fileId);
    if (stored === null) throw new Error(`登记条目不存在：${params.relPath ?? params.fileId}`);
    const nowMs = this.now();
    await this.options.repo.updateEntryFields(stored.fileId, {
      status: params.status,
      updatedAtMs: nowMs,
    });
    await this.options.repo.addModifier({
      fileId: stored.fileId,
      personId: params.personId,
      writer: params.writer,
      writtenAtMs: nowMs,
    });
  }

  /** 可访问人手动设置（specs §6；服务层执法：仅 master/owner——工具面与直连服务双保险）。 */
  async setAllowedUsers(params: SetAllowedUsersParams): Promise<AgentFileEntry> {
    if (!(params.writer === "master" || params.personId === "owner")) {
      throw new Error("Only the master agent (or owner) can set allowed users on registry entries");
    }
    const projectId = await this.requireProjectId(params.workspacePath);
    const stored = await this.locateEntry(projectId, params.relPath, params.fileId);
    if (stored === null) throw new Error(`登记条目不存在：${params.relPath ?? params.fileId}`);
    await this.options.repo.updateEntryFields(stored.fileId, {
      allowedUsers: [...new Set(params.personIds)],
      updatedAtMs: this.now(),
    });
    const fresh = await this.options.repo.getById(stored.fileId);
    if (fresh === null) throw new Error("agent-files 更新后读回失败");
    return this.toEntry(fresh, await this.options.repo.listModifiers(fresh.fileId));
  }

  // ── 可见性（读面过滤） ──

  /**
   * 列表（读面过滤，specs §5/§6）：master/owner 全量；分管与 worker 读「自己域 +
   * 共享面 + 可见性并集命中」三类；user（成员直读面，预留）按可见性并集。
   * `includeDeleted` 供对账自愈对照（默认只看 active）。
   */
  async listEntries(params: {
    workspacePath: string;
    viewer: { personId: string; writer: string; domain?: string | null };
    includeDeleted?: boolean;
    changedSinceMs?: number;
  }): Promise<AgentFileEntry[]> {
    const projectId = await this.options.resolveProjectId(params.workspacePath);
    if (projectId === undefined) return [];
    const rows =
      params.changedSinceMs !== undefined
        ? await this.options.repo.listChangedSince(projectId, params.changedSinceMs)
        : await this.options.repo.listActive(projectId);
    const modifierRows = await this.options.repo.listModifiersByProject(projectId);
    const isMaster =
      params.viewer.writer === "master" || params.viewer.personId === "owner";
    const viewerDomain = params.viewer.domain ?? null;
    const entries: AgentFileEntry[] = [];
    for (const row of rows) {
      if (!params.includeDeleted && row.status !== "active") continue;
      const entry = this.toEntry(row, modifierRows.get(row.fileId) ?? []);
      if (
        !isMaster &&
        !isEntryVisibleToViewer(entry, params.viewer.personId, viewerDomain)
      ) {
        continue;
      }
      entries.push(entry);
    }
    return entries;
  }

  // ── 对账机械步骤（§7 固定流程的 1/2/4） ──

  /** 水位读数（文件损坏/缺失按 0 → 全量重扫兜底，spec §7 显式语义）。 */
  async getReconcileWatermark(workspacePath: string): Promise<number> {
    return readWatermark(join(workspacePath, ...RECONCILE_STATE_REL_PATH.split("/")));
  }

  /**
   * 对账报告（§7 步骤 1 + 2）：水位差清单（自带谁改的）+ 自愈扫描（已应用）。
   * 服务层执法：仅 master（writer === "master"；v1 对账只有 master，分管侧对账随
   * 隔离环境版本再议——spec §7 后置条款）。
   * 水位不在这里推进——master 消费报告后经 markReconciled 推进（§7 步骤 4）；
   * 未推进只会重复可见，不会丢失变更（失败安全方向选重复不选丢失）。
   */
  async buildReconcileReport(params: BuildReconcileReportParams): Promise<ReconcileReport> {
    if (params.actor.writer !== "master") {
      throw new Error("Only the master agent can run the reconcile routine (v1; partner-side reconcile comes with isolated environments)");
    }
    const watermarkMs = await this.getReconcileWatermark(params.workspacePath);
    const projectId = await this.requireProjectId(params.workspacePath);
    const changed = await this.options.repo.listChangedSince(projectId, watermarkMs);
    const modifierRows = await this.options.repo.listModifiersByProject(projectId);
    const diff: ReconcileDiffItem[] = [];
    for (const row of changed) {
      const modifiers = modifierRows.get(row.fileId) ?? [];
      diff.push({
        entry: this.toEntry(row, modifiers),
        changedBy: modifiers
          .filter((modifier) => modifier.writtenAtMs > watermarkMs)
          .map((modifier) => ({
            personId: modifier.personId,
            writer: modifier.writer,
            at: new Date(modifier.writtenAtMs).toISOString(),
          })),
      });
    }
    const selfHeal = await this.selfHealScan(params.workspacePath, projectId, params.actor);
    return { watermarkMs, diff, selfHeal };
  }

  /** 水位推进（§7 步骤 4；写项目目录 reconcile-state.json；仅 master——对账义务人）。 */
  async markReconciled(workspacePath: string, actor?: { writer: string }): Promise<number> {
    if (actor && actor.writer !== "master") {
      throw new Error("Only the master agent can advance the reconcile watermark");
    }
    const atMs = this.now();
    const statePath = join(workspacePath, ...RECONCILE_STATE_REL_PATH.split("/"));
    await mkdir(dirname(statePath), { recursive: true });
    const state: ReconcileStateFile = { lastReconciledAtMs: atMs };
    await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
    return atMs;
  }

  /**
   * 自愈扫描（§6 路径变更 + §7 步骤 2）：实际文件 vs 登记表——
   * - 未登记的实际变更 → 补登（creator 记触发扫描的管理节点）；
   * - 登记条目盘上消失 → 墓碑；
   * - 消失与新出现按 content_hash 配对 → 视为改名：原条目改 rel_path（id/历史不断），
   *   配不上按「旧墓碑 + 新条目」处理（spec §6 显式语义）。
   */
  async selfHealScan(
    workspacePath: string,
    projectId: string,
    actor: { personId: string; writer: string },
  ): Promise<SelfHealReport> {
    const repo = this.options.repo;
    const registeredRows = await repo.listActive(projectId);
    const registeredByPath = new Map(registeredRows.map((row) => [row.relPath, row]));
    const actualPaths = await scanWorkspaceFileRelPaths(workspacePath);
    const actualSet = new Set(actualPaths);

    const report: SelfHealReport = { registered: [], tombstoned: [], renamed: [] };
    const missing: StoredAgentFileRow[] = [];
    for (const row of registeredRows) {
      if (!actualSet.has(row.relPath)) missing.push(row);
    }
    const unregistered = actualPaths.filter((relPath) => !registeredByPath.has(relPath));

    // hash 配对改名：missing × unregistered 指纹相同即配对（同指纹多候选按路径序取首对，
    // 确定性优先于最优匹配——登记表不承载最优解语义）。
    const unregisteredHashes = new Map<string, string[]>();
    for (const relPath of unregistered) {
      const hash = (await this.hashWorkspaceFile(workspacePath, relPath)) ?? "";
      const bucket = unregisteredHashes.get(hash);
      if (bucket) bucket.push(relPath);
      else unregisteredHashes.set(hash, [relPath]);
    }
    const consumedUnregistered = new Set<string>();
    const nowMs = this.now();
    for (const missingRow of missing) {
      if (missingRow.contentHash === null) continue;
      const candidates = (unregisteredHashes.get(missingRow.contentHash) ?? []).filter(
        (relPath) => !consumedUnregistered.has(relPath),
      );
      const target = candidates[0];
      if (target === undefined) continue;
      consumedUnregistered.add(target);
      await repo.updateEntryFields(missingRow.fileId, {
        relPath: target,
        kind: classifyAgentFileKind(target),
        updatedAtMs: nowMs,
      });
      await repo.addModifier({
        fileId: missingRow.fileId,
        personId: actor.personId,
        writer: actor.writer,
        writtenAtMs: nowMs,
      });
      report.renamed.push({ from: missingRow.relPath, to: target });
    }

    for (const relPath of unregistered) {
      if (consumedUnregistered.has(relPath)) continue;
      const statResult = await statWorkspaceFile(workspacePath, relPath);
      const hash = await this.hashWorkspaceFile(workspacePath, relPath);
      const fileId = randomFileId();
      await repo.insert({
        fileId,
        projectId,
        relPath,
        kind: classifyAgentFileKind(relPath),
        domain: null,
        creator: actor.personId,
        creatorWriter: actor.writer,
        allowedUsers: [],
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        contentHash: hash,
        size: statResult?.size ?? null,
        mtimeMs: statResult?.mtimeMs ?? null,
        status: "active",
      });
      await repo.addModifier({
        fileId,
        personId: actor.personId,
        writer: actor.writer,
        writtenAtMs: nowMs,
      });
      report.registered.push(relPath);
    }

    const healedRenames = new Set(report.renamed.map((entry) => entry.from));
    for (const missingRow of missing) {
      if (healedRenames.has(missingRow.relPath)) continue;
      await repo.updateEntryFields(missingRow.fileId, { status: "deleted", updatedAtMs: nowMs });
      report.tombstoned.push(missingRow.relPath);
    }
    return report;
  }

  /** 启用回填（§6：项目首个分管配置时一次扫描登记存量；幂等——已登记路径跳过）。 */
  async backfillWorkspace(params: BuildReconcileReportParams): Promise<SelfHealReport> {
    const projectId = await this.requireProjectId(params.workspacePath);
    return this.selfHealScan(params.workspacePath, projectId, params.actor);
  }

  /** 项目彻底删除的清桶入口（purge 流程挂钩；显式 projectId——项目此时已不在树上）。 */
  async deleteAllForProject(projectId: string): Promise<number> {
    return this.options.repo.deleteAllForProject(projectId);
  }

  // ── 内部 ──

  private async locateEntry(
    projectId: string,
    relPath?: string,
    fileId?: string,
  ): Promise<StoredAgentFileRow | null> {
    if (fileId !== undefined) return this.options.repo.getById(fileId);
    if (relPath === undefined) return null;
    const validated = validateAgentFileRelPath(relPath);
    if (!validated.ok) throw new Error(validated.error);
    return this.options.repo.getByPath(projectId, validated.relPath, { status: "all" });
  }

  private toEntry(row: StoredAgentFileRow, modifiers: StoredAgentFileModifierRow[]): AgentFileEntry {
    return {
      fileId: row.fileId,
      relPath: row.relPath,
      kind: classifyAgentFileKind(row.relPath),
      domain: row.domain,
      creator: row.creator,
      creatorWriter: row.creatorWriter,
      modifiers: modifiers.map((modifier) => ({
        personId: modifier.personId,
        writer: modifier.writer,
        at: new Date(modifier.writtenAtMs).toISOString(),
      })),
      allowedUsers: row.allowedUsers,
      createdAt: new Date(row.createdAtMs).toISOString(),
      updatedAt: new Date(row.updatedAtMs).toISOString(),
      contentHash: row.contentHash,
      size: row.size,
      mtime: row.mtimeMs,
      status: row.status === "deleted" ? "deleted" : "active",
    };
  }

  private async hashWorkspaceFile(
    workspacePath: string,
    relPath: string,
  ): Promise<string | null> {
    if (this.options.hashFile) return this.options.hashFile(join(workspacePath, relPath));
    try {
      const content = await readFile(join(workspacePath, relPath));
      return createHash("sha256").update(content).digest("hex");
    } catch {
      return null;
    }
  }

  private async requireProjectId(workspacePath: string): Promise<string> {
    const projectId = await this.options.resolveProjectId(workspacePath);
    if (projectId === undefined) {
      throw new Error("This workspace is not bound to a project; agent files registry is unavailable");
    }
    return projectId;
  }
}

/** 可见性判定（shared 词表收口的薄包装；导出供 UI 读面复用同一口径）。 */
export function isEntryVisibleTo(
  entry: Pick<AgentFileEntry, "creator" | "modifiers" | "allowedUsers">,
  personId: string,
): boolean {
  return computeVisiblePersons(entry).includes(personId);
}

/**
 * 非 master 视角的读面（specs/partner-agents.md §5「分管只读自己域 + 共享面」+
 * §6 可见性并集）：共享面（domain 为空）恒可见；自己域条目可见；其余按
 * 创建人 ∪ 修改人 ∪ allowed_users 并集判定。
 */
export function isEntryVisibleToViewer(
  entry: Pick<AgentFileEntry, "creator" | "modifiers" | "allowedUsers" | "domain">,
  personId: string,
  viewerDomain: string | null,
): boolean {
  if (entry.domain === null || entry.domain === viewerDomain) return true;
  return computeVisiblePersons(entry).includes(personId);
}

function randomFileId(): string {
  return `af-${randomUUID()}`;
}

async function readWatermark(statePath: string): Promise<number> {
  try {
    const raw = await readFile(statePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<ReconcileStateFile>;
    return typeof parsed.lastReconciledAtMs === "number" && Number.isFinite(parsed.lastReconciledAtMs)
      ? parsed.lastReconciledAtMs
      : 0;
  } catch {
    return 0;
  }
}

async function statWorkspaceFile(
  workspacePath: string,
  relPath: string,
): Promise<{ size: number; mtimeMs: number } | null> {
  try {
    const stats = await stat(join(workspacePath, relPath));
    if (!stats.isFile()) return null;
    return { size: stats.size, mtimeMs: stats.mtimeMs };
  } catch {
    return null;
  }
}

/** 登记范围扫描（specs/partner-agents.md §6）：项目根 AGENTS.md + .stepvoke/**，不扫
    全仓库；噪音目录（tmp/log/state 等）与噪音后缀跳过（见 NOISE_* 注释）。 */
export async function scanWorkspaceFileRelPaths(workspacePath: string): Promise<string[]> {
  const results: string[] = [];
  const rootStat = await stat(workspacePath).catch(() => null);
  if (rootStat === null || !rootStat.isDirectory()) return results;
  const rootAgents = join(workspacePath, "AGENTS.md");
  if ((await stat(rootAgents).catch(() => null))?.isFile()) results.push("AGENTS.md");
  const stepvokeRoot = join(workspacePath, ".stepvoke");
  if ((await stat(stepvokeRoot).catch(() => null))?.isDirectory() !== true) return results;
  await walk(stepvokeRoot, ".stepvoke", results);
  return results.sort();
}

async function walk(absoluteDir: string, relDir: string, out: string[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(absoluteDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const childRel = `${relDir}/${entry.name}`;
    if (NOISE_SEGMENTS.has(entry.name) || NOISE_SUFFIXES.some((suffix) => entry.name.endsWith(suffix))) {
      continue;
    }
    if (entry.isDirectory()) {
      await walk(join(absoluteDir, entry.name), childRel, out);
    } else if (entry.isFile()) {
      out.push(childRel);
    }
  }
}
