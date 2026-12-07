/* 运营面板工作项仓库（2026-11-24 MVP；v2 2026-11-30 重定位，specs/requirements-approval-feedback-panel.md）：
   ops_panel_work_items 的行映射、编号分配与串行唤醒队列状态机。与 automation/off-peak 共用
   tasks-index.sqlite 与 Repo 模式，表与状态机独立，禁止往 tasks/automations 等表加字段。
   v2：0012 迁移起工作项落新表（kind 收紧为 feedback/review；审核内容包 items JSON 列），
   ops_panel_entries 旧表整表归档零读零写（requirement/approval 行原样保留可追溯）。
   排序契约：全部列表/队列按 rowid（插入序 = 创建序）排序——created_at 只有毫秒精度，
   同毫秒创建的跨 kind 条目用它排序不确定（实测 flaky），seq 又是 per-kind 的不能混排。
   队列纪律（specs §3）：同一 workspace 同一时刻至多一条 in_flight；处置（状态决定）
   即释放并唤醒队头，不合并、排期不占队列。 */
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import {
  opsPanelEntrySchema,
  resolveWorkspaceKey,
  deriveReviewStatus,
  type OpsAuthor,
  type OpsEntryKind,
  type OpsPanelEntry,
  type OpsWakeupState,
  type ProgressCreatedBy,
  type ProgressEntry,
  type ReviewItem,
  type ReviewItemDecision,
} from "@robindone/shared";
import { getTasksIndexDatabasePath } from "#src/paths.js";
import {
  isTasksStorageMigrated,
  isTasksStoragePrepared,
} from "#src/session/tasksDatabase/prepared.js";
import { runTasksDatabaseMigrations } from "#src/session/tasksDatabase/migrations.js";
import { OPS_PANEL_WORK_ITEMS_SCHEMA_SQL } from "./migration-v12.js";
import { ProgressLedgerRepo } from "./progressLedgerRepo.js";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");
type DatabaseSyncInstance = InstanceType<typeof DatabaseSync>;

interface OpsPanelWorkItemRow {
  workspace_key: string;
  id: string;
  kind: OpsEntryKind;
  seq: number;
  title: string;
  body: string;
  author: string;
  recorded_by: string;
  status: string;
  note: string | null;
  items: string | null;
  wakeup_state: OpsWakeupState;
  links: string | null;
  acknowledged_at: number | null;
  decided_at: number | null;
  created_at: number;
  updated_at: number;
}

function isoOf(epochMs: number | null | undefined): string | undefined {
  if (epochMs === null || epochMs === undefined) return undefined;
  return new Date(epochMs).toISOString();
}

function parseLinks(raw: string | null): Record<string, string> | undefined {
  if (raw === null || raw.trim().length === 0) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    const links: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "string") links[key] = value;
    }
    return Object.keys(links).length > 0 ? links : undefined;
  } catch {
    // links 是预留字段：损坏不炸整行（fail-safe 置空）。
    return undefined;
  }
}

/** 审核内容包 items JSON 解析（损坏行 fail-fast——items 是审核条目的本体，不是预留字段）。 */
function parseReviewItems(raw: string | null): ReviewItem[] {
  if (raw === null || raw.trim().length === 0) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed as ReviewItem[];
}

function rowToEntry(row: OpsPanelWorkItemRow): OpsPanelEntry {
  const base = {
    id: row.id,
    title: row.title,
    body: row.body,
    author: row.author as OpsAuthor,
    recordedBy: (row.recorded_by.length > 0 ? row.recorded_by : row.author) as OpsAuthor,
    ...(row.note !== null ? { note: row.note } : {}),
    ...parseLinks(row.links),
    ...(row.decided_at !== null ? { decidedAt: isoOf(row.decided_at) } : {}),
    ...(row.acknowledged_at !== null ? { acknowledgedAt: isoOf(row.acknowledged_at) } : {}),
    createdAt: isoOf(row.created_at) ?? "",
    updatedAt: isoOf(row.updated_at) ?? "",
  };
  // 判别 union 一次校验 per-kind 状态词表、审核 items 形状与 decided⇒全判定 不变量
  // （损坏行 fail-fast；旧表归档行不进本读路径）。
  return opsPanelEntrySchema.parse({
    ...base,
    kind: row.kind,
    status: row.status,
    ...(row.kind === "review" ? { items: parseReviewItems(row.items) } : {}),
  });
}

// ---- 进度账本（2026-11-25，specs/progress-ledger.md；2026-11-30 实现拆至 progressLedgerRepo.ts）----
// 与工作项共用同一 SQLite 连接（queue 事务纪律要求单连接），OpsPanelRepo 持有其宿主
// 投影并做薄委托（见类内 progressRepo），保持服务面单入口（OpsPanelService 与进度
// 账本测试不改调用形状）。

export interface OpsPanelInsertParams {
  workspacePath: string;
  workspaceIdentity?: string;
  kind: OpsEntryKind;
  title: string;
  body: string;
  author: OpsAuthor;
  /** 录入者（2026-11-24 录入与来源拆分）：master 代录时 author=user、recordedBy=master。 */
  recordedBy: OpsAuthor;
  /** 审核内容包清单（kind=review 必填；index 服务端按数组顺序分配，判定字段清零）。 */
  items?: Array<Pick<ReviewItem, "kind" | "text" | "path" | "caption">>;
  /** 入队意图由服务层决定（唤醒豁免规则在此层之上）：pending 或 none。 */
  wakeupState: Exclude<OpsWakeupState, "in_flight" | "released">;
  links?: Record<string, string>;
  now?: number;
}

export interface OpsPanelQueueHead {
  id: string;
  kind: OpsEntryKind;
}

/** 队列快照（面板待处理列表投影）：in_flight 至多一条，pending 按创建先后排序。 */
export interface OpsPanelQueueSnapshot {
  inFlightId: string | null;
  pendingIds: string[];
}

/** 一次逐项判定的写入意图（服务层已校验 actor=user；覆盖完整性在此层事务内复核）。 */
export interface OpsReviewDecisionWrite {
  index: number;
  decision: ReviewItemDecision;
  note?: string;
}

export class OpsPanelRepo {
  private db: DatabaseSyncInstance | null = null;
  private dbPath: string | null = null;
  private initializePromise: Promise<void> | null = null;
  private readonly resolvedDbPath: string | null;
  private migrationBackupSkipped = false;
  /** 进度账本仓库（宿主投影注入：与工作项共用同一连接，见 progressLedgerRepo.ts）。 */
  private readonly progressRepo: ProgressLedgerRepo;
  /** 测试观测：最近一次迁移是否跳过了备份。 */
  get backupSkippedForTest(): boolean {
    return this.migrationBackupSkipped;
  }

  constructor(
    dbPath?: string,
    private readonly startupBusyTimeoutMs = 5000,
  ) {
    this.resolvedDbPath = dbPath?.trim() || null;
    this.progressRepo = new ProgressLedgerRepo({
      ensureReady: () => this.ensureReady(),
      getDatabase: () => this.getDatabase(),
    });
  }

  private resolveDbPath(): string {
    return this.resolvedDbPath ?? getTasksIndexDatabasePath();
  }

  async ensureReady(): Promise<void> {
    const path = this.resolveDbPath();
    if (this.dbPath && this.dbPath !== path) {
      this.close();
    }
    if (!this.initializePromise) {
      this.initializePromise = this.initialize(path).catch((error) => {
        this.close();
        throw error;
      });
    }
    await this.initializePromise;
  }

  close(options?: { throwOnError?: boolean }): void {
    let closeError: unknown;
    try {
      this.db?.close();
    } catch (error) {
      closeError = error;
      // ignore
    }
    this.db = null;
    this.dbPath = null;
    this.initializePromise = null;
    if (options?.throwOnError && closeError) throw closeError;
  }

  private async initialize(path: string): Promise<void> {
    await mkdir(dirname(path), { recursive: true });
    if (!this.db) {
      this.db = new DatabaseSync(path);
      this.dbPath = path;
      this.db.exec(`PRAGMA busy_timeout = ${this.startupBusyTimeoutMs}`);
      this.db.exec("PRAGMA journal_mode = WAL");
      this.db.exec("PRAGMA synchronous = NORMAL");
    }
    if (isTasksStoragePrepared(path, this.db)) return;
    if (!isTasksStorageMigrated(path, this.db)) {
      this.migrationBackupSkipped = (await runTasksDatabaseMigrations(this.db, path)).backupSkipped;
    }
  }

  private getDatabase(): DatabaseSyncInstance {
    if (!this.db) {
      throw new Error("OpsPanelRepo 未初始化：请先 await ensureReady()");
    }
    return this.db;
  }

  // ---- 读取 ----

  /** 面板列表（created_at ASC = 编号序）；authorFilter 非空时只返回该作者条目（worker 可见性）。 */
  async listEntries(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    authorFilter?: string;
  }): Promise<OpsPanelEntry[]> {
    await this.ensureReady();
    const workspaceKey = resolveWorkspaceKey(params);
    const rows = (params.authorFilter === undefined
      ? this.getDatabase()
          .prepare("SELECT * FROM ops_panel_work_items WHERE workspace_key = ? ORDER BY rowid ASC")
          .all(workspaceKey)
      : this.getDatabase()
          .prepare(
            "SELECT * FROM ops_panel_work_items WHERE workspace_key = ? AND author = ? ORDER BY rowid ASC",
          )
          .all(workspaceKey, params.authorFilter)) as unknown as OpsPanelWorkItemRow[];
    return rows.map(rowToEntry);
  }

  async getEntry(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    entryId: string;
    authorFilter?: string;
  }): Promise<OpsPanelEntry | null> {
    await this.ensureReady();
    const workspaceKey = resolveWorkspaceKey(params);
    const row = (params.authorFilter === undefined
      ? this.getDatabase()
          .prepare("SELECT * FROM ops_panel_work_items WHERE workspace_key = ? AND id = ?")
          .get(workspaceKey, params.entryId)
      : this.getDatabase()
          .prepare(
            "SELECT * FROM ops_panel_work_items WHERE workspace_key = ? AND id = ? AND author = ?",
          )
          .get(workspaceKey, params.entryId, params.authorFilter)) as unknown as
      | OpsPanelWorkItemRow
      | undefined;
    return row === undefined ? null : rowToEntry(row);
  }

  async getQueueSnapshot(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<OpsPanelQueueSnapshot> {
    await this.ensureReady();
    const workspaceKey = resolveWorkspaceKey(params);
    const db = this.getDatabase();
    const inFlight = db
      .prepare(
        "SELECT id FROM ops_panel_work_items WHERE workspace_key = ? AND wakeup_state = 'in_flight' ORDER BY rowid ASC LIMIT 1",
      )
      .get(workspaceKey) as { id: string } | undefined;
    const pending = db
      .prepare(
        "SELECT id FROM ops_panel_work_items WHERE workspace_key = ? AND wakeup_state = 'pending' ORDER BY rowid ASC",
      )
      .all(workspaceKey) as Array<{ id: string }>;
    return {
      inFlightId: inFlight?.id ?? null,
      pendingIds: pending.map((row) => row.id),
    };
  }

  // ---- 写入 ----

  /**
   * 创建工作项（编号在事务内分配：per workspace per kind 递增，不复用）。
   * review 的 items 在此归一化：index 按数组顺序分配、判定字段清零（判定是用户专属
   * 后续动作）。DatabaseSync 事务属于整个连接：BEGIN 到提交之间不能 await。
   */
  async insertEntry(params: OpsPanelInsertParams): Promise<OpsPanelEntry> {
    await this.ensureReady();
    const workspaceKey = resolveWorkspaceKey({
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity,
    });
    const now = params.now ?? Date.now();
    const db = this.getDatabase();
    const initialStatus = params.kind === "review" ? "pending_review" : "submitted";
    const normalizedItems: ReviewItem[] | null =
      params.kind === "review"
        ? (params.items ?? []).map((item, position) => ({
            index: position + 1,
            kind: item.kind,
            ...(item.text !== undefined ? { text: item.text } : {}),
            ...(item.path !== undefined ? { path: item.path } : {}),
            ...(item.caption !== undefined ? { caption: item.caption } : {}),
          }))
        : null;
    let entry: OpsPanelEntry | null = null;
    db.exec("BEGIN IMMEDIATE");
    try {
      const seqRow = db
        .prepare(
          "SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM ops_panel_work_items WHERE workspace_key = ? AND kind = ?",
        )
        .get(workspaceKey, params.kind) as { next: number };
      const seq = seqRow.next;
      const prefix = params.kind === "review" ? "REV" : "FBK";
      const id = `${prefix}-${String(seq).padStart(4, "0")}`;
      db.prepare(
        `INSERT INTO ops_panel_work_items (
          workspace_key, id, kind, seq, title, body, author, recorded_by, status,
          note, items, wakeup_state, links, acknowledged_at, decided_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, NULL, NULL, ?, ?)`,
      ).run(
        workspaceKey,
        id,
        params.kind,
        seq,
        params.title,
        params.body,
        params.author,
        params.recordedBy,
        initialStatus,
        normalizedItems === null ? null : JSON.stringify(normalizedItems),
        params.wakeupState,
        params.links === undefined ? null : JSON.stringify(params.links),
        now,
        now,
      );
      const row = db
        .prepare("SELECT * FROM ops_panel_work_items WHERE workspace_key = ? AND id = ?")
        .get(workspaceKey, id) as unknown as OpsPanelWorkItemRow;
      entry = rowToEntry(row);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return entry;
  }

  /**
   * 串行队列的"释放 + 认领队头"原子操作：
   * - justReleasedId 非空 → 先把它置 released（处置即释放）；
   * - 若仍存在 in_flight（说明释放的不是在途条目，或另有在途）→ 不认领，返回 null；
   * - 否则取最老 pending 置 in_flight 并返回之。
   * 返回 null 表示当前没有可唤醒的队头（或队列被在途条目占用）。
   */
  claimNextQueueHead(
    workspaceKey: string,
    options?: { justReleasedId?: string; now?: number },
  ): OpsPanelQueueHead | null {
    const db = this.getDatabase();
    const now = options?.now ?? Date.now();
    db.exec("BEGIN IMMEDIATE");
    try {
      if (options?.justReleasedId !== undefined) {
        db.prepare(
          "UPDATE ops_panel_work_items SET wakeup_state = 'released', updated_at = ? WHERE workspace_key = ? AND id = ?",
        ).run(now, workspaceKey, options.justReleasedId);
      }
      const inFlight = db
        .prepare(
          "SELECT id FROM ops_panel_work_items WHERE workspace_key = ? AND wakeup_state = 'in_flight' LIMIT 1",
        )
        .get(workspaceKey) as { id: string } | undefined;
      if (inFlight !== undefined) {
        db.exec("COMMIT");
        return null;
      }
      const head = db
        .prepare(
          "SELECT id, kind FROM ops_panel_work_items WHERE workspace_key = ? AND wakeup_state = 'pending' ORDER BY rowid ASC LIMIT 1",
        )
        .get(workspaceKey) as { id: string; kind: OpsEntryKind } | undefined;
      if (head === undefined) {
        db.exec("COMMIT");
        return null;
      }
      db.prepare(
        "UPDATE ops_panel_work_items SET wakeup_state = 'in_flight', updated_at = ? WHERE workspace_key = ? AND id = ?",
      ).run(now, workspaceKey, head.id);
      db.exec("COMMIT");
      return { id: head.id, kind: head.kind };
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  /** 投递失败回退：in_flight → pending（下一次处置/挂载 pump 重试）。 */
  requeueEntry(workspaceKey: string, entryId: string, options?: { now?: number }): void {
    const now = options?.now ?? Date.now();
    this.getDatabase()
      .prepare(
        "UPDATE ops_panel_work_items SET wakeup_state = 'pending', updated_at = ? WHERE workspace_key = ? AND id = ? AND wakeup_state = 'in_flight'",
      )
      .run(now, workspaceKey, entryId);
  }

  /** 静默释放（处置的是未在途条目：出队但不触发唤醒级联——串行门的释放点只在在途条目）。 */
  releaseQuietly(workspaceKey: string, entryId: string, options?: { now?: number }): void {
    const now = options?.now ?? Date.now();
    this.getDatabase()
      .prepare(
        "UPDATE ops_panel_work_items SET wakeup_state = 'released', updated_at = ? WHERE workspace_key = ? AND id = ? AND wakeup_state = 'pending'",
      )
      .run(now, workspaceKey, entryId);
  }

  /** 挂载恢复（重启不丢队列）：in_flight 全部回 pending（原轮次已被进程重启打断）。 */
  resetInFlightToPending(workspaceKey: string, options?: { now?: number }): number {
    const now = options?.now ?? Date.now();
    const result = this.getDatabase()
      .prepare(
        "UPDATE ops_panel_work_items SET wakeup_state = 'pending', updated_at = ? WHERE workspace_key = ? AND wakeup_state = 'in_flight'",
      )
      .run(now, workspaceKey);
    return Number(result.changes);
  }

  /** 当前状态查询（0 变更报错时用；行不存在返回 "missing"）。 */
  private workItemStatus(workspaceKey: string, entryId: string): string {
    const row = this.getDatabase()
      .prepare("SELECT status FROM ops_panel_work_items WHERE workspace_key = ? AND id = ?")
      .get(workspaceKey, entryId) as { status: string } | undefined;
    return row?.status ?? "missing";
  }

  /** FBK 分诊：status → processed + note/decided_at。 */
  resolveFeedback(
    workspaceKey: string,
    entryId: string,
    params: { note?: string; now?: number },
  ): void {
    const now = params.now ?? Date.now();
    const result = this.getDatabase()
      .prepare(
        `UPDATE ops_panel_work_items
         SET status = 'processed', note = COALESCE(?, note), decided_at = ?, updated_at = ?
         WHERE workspace_key = ? AND id = ? AND kind = 'feedback' AND status = 'submitted'`,
      )
      .run(params.note ?? null, now, now, workspaceKey, entryId);
    if (Number(result.changes) === 0) {
      throw new Error(
        `Feedback ${entryId} is not resolvable: current status is '${this.workItemStatus(workspaceKey, entryId)}', requires submitted.`,
      );
    }
  }

  /**
   * REV 逐项判定（用户 UI 专属动作的写入点）：事务内读 items → 复核判定集恰好覆盖
   * 全部项（不完整/越界拒绝，specs §2 判定完整性）→ 写逐项 decision/note → 聚合状态
   * 派生落 status → decided_at + 唤醒入队（wakeup_state='pending'，唤醒 master 执行）。
   */
  decideReviewItems(
    workspaceKey: string,
    entryId: string,
    params: { decisions: OpsReviewDecisionWrite[]; note?: string; now?: number },
  ): void {
    const now = params.now ?? Date.now();
    const db = this.getDatabase();
    db.exec("BEGIN IMMEDIATE");
    try {
      const row = db
        .prepare(
          "SELECT items, status FROM ops_panel_work_items WHERE workspace_key = ? AND id = ? AND kind = 'review'",
        )
        .get(workspaceKey, entryId) as { items: string | null; status: string } | undefined;
      if (row === undefined) {
        throw new Error(
          `Review ${entryId} is not decidable: current status is '${this.workItemStatus(workspaceKey, entryId)}', requires a review entry.`,
        );
      }
      if (row.status !== "pending_review") {
        throw new Error(
          `Review ${entryId} is not decidable: current status is '${row.status}', requires pending_review.`,
        );
      }
      const items = parseReviewItems(row.items);
      const decisionsByIndex = new Map<number, OpsReviewDecisionWrite>();
      for (const decision of params.decisions) {
        decisionsByIndex.set(decision.index, decision);
      }
      const undecided = items.filter((item) => {
        const index = item.index ?? 0;
        return !decisionsByIndex.has(index);
      });
      if (undecided.length > 0 || decisionsByIndex.size !== items.length) {
        throw new Error(
          `Review ${entryId} decisions must cover every item exactly once (${decisionsByIndex.size} given, ${items.length} items).`,
        );
      }
      const decidedItems: ReviewItem[] = items.map((item) => {
        const index = item.index ?? 0;
        const decision = decisionsByIndex.get(index)!;
        return {
          ...item,
          decision: decision.decision,
          ...(decision.note !== undefined && decision.note.length > 0 ? { note: decision.note } : {}),
        };
      });
      const aggregate = deriveReviewStatus(decidedItems);
      db.prepare(
        `UPDATE ops_panel_work_items
         SET items = ?, status = ?, note = COALESCE(?, note), decided_at = ?, updated_at = ?, wakeup_state = 'pending'
         WHERE workspace_key = ? AND id = ? AND kind = 'review' AND status = 'pending_review'`,
      ).run(
        JSON.stringify(decidedItems),
        aggregate,
        params.note ?? null,
        now,
        now,
        workspaceKey,
        entryId,
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  /** REV 执行确认（master ack）：置 acknowledged_at + 释放队列（不改用户可见状态）。 */
  acknowledgeReview(
    workspaceKey: string,
    entryId: string,
    params: { note?: string; now?: number },
  ): void {
    const now = params.now ?? Date.now();
    const result = this.getDatabase()
      .prepare(
        `UPDATE ops_panel_work_items
         SET acknowledged_at = ?, note = COALESCE(?, note), updated_at = ?
         WHERE workspace_key = ? AND id = ? AND kind = 'review'
           AND status IN ('approved','partially_rejected','rejected') AND acknowledged_at IS NULL`,
      )
      .run(now, params.note ?? null, now, workspaceKey, entryId);
    if (Number(result.changes) === 0) {
      throw new Error(
        `Review ${entryId} is not awaiting acknowledgment: current status is '${this.workItemStatus(workspaceKey, entryId)}', requires a decided review without a prior ack (decide it first; double ack is rejected).`,
      );
    }
  }

  /** 读取一行原始记录（wakeup_state 用于处置后判断是否触发了释放级联）。 */
  async getWakeupState(workspaceKey: string, entryId: string): Promise<OpsWakeupState> {
    await this.ensureReady();
    const row = this.getDatabase()
      .prepare("SELECT wakeup_state FROM ops_panel_work_items WHERE workspace_key = ? AND id = ?")
      .get(workspaceKey, entryId) as { wakeup_state: OpsWakeupState } | undefined;
    return row?.wakeup_state ?? "none";
  }

  // ---- 进度账本（2026-11-25，specs/progress-ledger.md）：实现拆至 progressLedgerRepo.ts ----
  // 无状态机、无唤醒队列——master 原位维护（update/delete），账本只呈现有效记录
  // （最终态）；删除为软删，读路径过滤。本类只做薄委托（共用同一 SQLite 连接）。

  /** 进度列表（现存条目，rowid ASC = 插入序 = 时间正序）；软删行不可见。 */
  listProgressEntries(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<ProgressEntry[]> {
    return this.progressRepo.listProgressEntries(params);
  }

  /** 单读现存条目（软删/不存在返回 null）。 */
  getProgressEntry(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    entryId: string;
  }): Promise<ProgressEntry | null> {
    return this.progressRepo.getProgressEntry(params);
  }

  /** 追加条目（编号在事务内分配：per workspace 递增不复用——软删不释放编号）。 */
  insertProgressEntry(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    title: string;
    body?: string;
    links?: string[];
    createdBy: ProgressCreatedBy;
    now?: number;
  }): Promise<ProgressEntry> {
    return this.progressRepo.insertProgressEntry(params);
  }

  /** 系统锚条目幂等播种（事务内存在性检查防并发重播种；已存在返回 null）。 */
  ensureProgressAnchor(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    title: string;
    body: string;
    createdAtMs: number;
  }): Promise<ProgressEntry | null> {
    return this.progressRepo.ensureProgressAnchor(params);
  }

  /** 原位修改（只更显式传入字段；空串清详情/空数组清链接）。目标必须现存。 */
  updateProgressEntry(
    workspaceKey: string,
    entryId: string,
    params: { title?: string; body?: string; links?: string[]; now?: number },
  ): void {
    this.progressRepo.updateProgressEntry(workspaceKey, entryId, params);
  }

  /** 软删（读路径过滤，UI 无痕）。编号不复用；目标必须现存，重复删拒绝。 */
  softDeleteProgressEntry(workspaceKey: string, entryId: string, options?: { now?: number }): void {
    this.progressRepo.softDeleteProgressEntry(workspaceKey, entryId, options);
  }
}

/** 迁移 SQL 的引用保持（供单测核对冻结来源）。 */
export const OPS_PANEL_MIGRATION_SQL = OPS_PANEL_WORK_ITEMS_SCHEMA_SQL;
