/* 项目进度账本仓库（2026-11-25，specs/progress-ledger.md；2026-11-30 自 opsPanelRepo 拆出——
   文件行数上限 + 面板 v2 重定位后工作项/进度两条线彻底分家）：
   与工作项（ops_panel_work_items）的本质区别：无状态机、无唤醒队列——master 原位
   维护（update/delete），账本只呈现有效记录（最终态）；删除为软删，读路径过滤。
   宿主注入模式：与工作项共用 tasks-index.sqlite 的同一连接（queue 事务纪律要求单连接），
   本类不持有连接，经 host 的 getDatabase/ensureReady 存取。 */
import type { DatabaseSync } from "node:sqlite";
import {
  formatProgressEntryId,
  progressEntrySchema,
  resolveWorkspaceKey,
  type ProgressCreatedBy,
  type ProgressEntry,
} from "@robindone/shared";

interface ProgressEntryRow {
  workspace_key: string;
  id: string;
  seq: number;
  title: string;
  body: string;
  links: string | null;
  created_by: string;
  deleted: number;
  created_at: number;
  updated_at: number;
}

function isoOf(epochMs: number | null | undefined): string | undefined {
  if (epochMs === null || epochMs === undefined) return undefined;
  return new Date(epochMs).toISOString();
}

function parseProgressLinks(raw: string | null): { links?: string[] } {
  if (raw === null || raw.trim().length === 0) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return {};
    const links = parsed.filter(
      (item): item is string => typeof item === "string" && item.trim().length > 0,
    );
    return links.length > 0 ? { links } : {};
  } catch {
    // links 损坏不炸整行（fail-safe 置空，同工作项 links 的处理）。
    return {};
  }
}

function rowToProgressEntry(row: ProgressEntryRow): ProgressEntry {
  // schema 一次校验词表（created_by/deleted 由 DB CHECK 与读路径过滤兜底；损坏行 fail-fast）。
  return progressEntrySchema.parse({
    id: row.id,
    title: row.title,
    ...(row.body.length > 0 ? { body: row.body } : {}),
    ...parseProgressLinks(row.links),
    createdBy: row.created_by,
    createdAt: isoOf(row.created_at) ?? "",
    updatedAt: isoOf(row.updated_at) ?? "",
  });
}

/** 工作项仓库的连接投影（进度账本与工作项共用同一 SQLite 连接）。 */
export interface ProgressLedgerRepoHost {
  ensureReady(): Promise<void>;
  getDatabase(): DatabaseSync;
}

export class ProgressLedgerRepo {
  constructor(private readonly host: ProgressLedgerRepoHost) {}

  /** 进度列表（现存条目，rowid ASC = 插入序 = 时间正序）；软删行不可见。 */
  async listProgressEntries(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<ProgressEntry[]> {
    await this.host.ensureReady();
    const workspaceKey = resolveWorkspaceKey(params);
    const rows = this.host
      .getDatabase()
      .prepare(
        "SELECT * FROM progress_entries WHERE workspace_key = ? AND deleted = 0 ORDER BY rowid ASC",
      )
      .all(workspaceKey) as unknown as ProgressEntryRow[];
    return rows.map(rowToProgressEntry);
  }

  /** 单读现存条目（软删/不存在返回 null）。 */
  async getProgressEntry(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    entryId: string;
  }): Promise<ProgressEntry | null> {
    await this.host.ensureReady();
    const workspaceKey = resolveWorkspaceKey(params);
    const row = this.host
      .getDatabase()
      .prepare("SELECT * FROM progress_entries WHERE workspace_key = ? AND id = ? AND deleted = 0")
      .get(workspaceKey, params.entryId) as unknown as ProgressEntryRow | undefined;
    return row === undefined ? null : rowToProgressEntry(row);
  }

  /**
   * 追加条目（编号在事务内分配：per workspace 递增不复用——MAX 扫全部行含软删，
   * 保证"软删不释放编号"）。DatabaseSync 事务属于整个连接：BEGIN 到提交之间不能 await。
   */
  async insertProgressEntry(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    title: string;
    body?: string;
    links?: string[];
    createdBy: ProgressCreatedBy;
    now?: number;
  }): Promise<ProgressEntry> {
    await this.host.ensureReady();
    const workspaceKey = resolveWorkspaceKey({
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity,
    });
    const now = params.now ?? Date.now();
    const db = this.host.getDatabase();
    let entry: ProgressEntry | null = null;
    db.exec("BEGIN IMMEDIATE");
    try {
      const seqRow = db
        .prepare(
          "SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM progress_entries WHERE workspace_key = ?",
        )
        .get(workspaceKey) as { next: number };
      const seq = seqRow.next;
      const id = formatProgressEntryId(seq);
      db.prepare(
        `INSERT INTO progress_entries (
          workspace_key, id, seq, title, body, links, created_by, deleted, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      ).run(
        workspaceKey,
        id,
        seq,
        params.title,
        params.body ?? "",
        params.links === undefined || params.links.length === 0
          ? null
          : JSON.stringify(params.links),
        params.createdBy,
        now,
        now,
      );
      const row = db
        .prepare("SELECT * FROM progress_entries WHERE workspace_key = ? AND id = ?")
        .get(workspaceKey, id) as unknown as ProgressEntryRow;
      entry = rowToProgressEntry(row);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return entry;
  }

  /**
   * 系统锚条目幂等播种：存在性检查在事务内（同连接串行），并发首触不会重复播种；
   * 已存在返回 null。createdAtMs 尽量取项目真实创建时间（服务层解析）——锚的
   * createdAt 是账本时间线的诚实起点，不随首触时间漂移。
   */
  async ensureProgressAnchor(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    title: string;
    body: string;
    createdAtMs: number;
  }): Promise<ProgressEntry | null> {
    await this.host.ensureReady();
    const workspaceKey = resolveWorkspaceKey(params);
    const db = this.host.getDatabase();
    let entry: ProgressEntry | null = null;
    db.exec("BEGIN IMMEDIATE");
    try {
      const existing = db
        .prepare(
          "SELECT 1 FROM progress_entries WHERE workspace_key = ? AND created_by = 'system' AND deleted = 0 LIMIT 1",
        )
        .get(workspaceKey);
      if (existing === undefined) {
        const seqRow = db
          .prepare(
            "SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM progress_entries WHERE workspace_key = ?",
          )
          .get(workspaceKey) as { next: number };
        const id = formatProgressEntryId(seqRow.next);
        db.prepare(
          `INSERT INTO progress_entries (
            workspace_key, id, seq, title, body, links, created_by, deleted, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, NULL, 'system', 0, ?, ?)`,
        ).run(
          workspaceKey,
          id,
          seqRow.next,
          params.title,
          params.body,
          params.createdAtMs,
          params.createdAtMs,
        );
        const row = db
          .prepare("SELECT * FROM progress_entries WHERE workspace_key = ? AND id = ?")
          .get(workspaceKey, id) as unknown as ProgressEntryRow;
        entry = rowToProgressEntry(row);
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return entry;
  }

  /**
   * 原位修改（只更显式传入字段；createdAt 不变，updatedAt 刷新）。body 传空串 =
   * 清空详情，links 传空数组 = 清空链接（COALESCE 只回退 null，空值语义直达）。
   * 目标必须现存：软删/不存在皆拒绝（变更数 0 抛错，与面板处置同款纪律）。
   */
  updateProgressEntry(
    workspaceKey: string,
    entryId: string,
    params: { title?: string; body?: string; links?: string[]; now?: number },
  ): void {
    const now = params.now ?? Date.now();
    const result = this.host
      .getDatabase()
      .prepare(
        `UPDATE progress_entries
         SET title = COALESCE(?, title), body = COALESCE(?, body), links = COALESCE(?, links), updated_at = ?
         WHERE workspace_key = ? AND id = ? AND deleted = 0`,
      )
      .run(
        params.title ?? null,
        params.body ?? null,
        params.links === undefined ? null : JSON.stringify(params.links),
        now,
        workspaceKey,
        entryId,
      );
    if (Number(result.changes) === 0) {
      throw new Error(`Progress entry ${entryId} not found (or already deleted).`);
    }
  }

  /**
   * 软删（读路径过滤，UI 无痕；行保留作误删恢复安全网，不构成可查修订史）。
   * 编号不复用（MAX 扫全表含软删）；目标必须现存，重复删拒绝。
   */
  softDeleteProgressEntry(workspaceKey: string, entryId: string, options?: { now?: number }): void {
    const now = options?.now ?? Date.now();
    const result = this.host
      .getDatabase()
      .prepare(
        "UPDATE progress_entries SET deleted = 1, updated_at = ? WHERE workspace_key = ? AND id = ? AND deleted = 0",
      )
      .run(now, workspaceKey, entryId);
    if (Number(result.changes) === 0) {
      throw new Error(`Progress entry ${entryId} not found (or already deleted).`);
    }
  }
}
