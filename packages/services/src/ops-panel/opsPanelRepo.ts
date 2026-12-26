/* 运营面板仓库（进度账本；2026-12-26 运营面板退役，specs/requirements-approval-feedback-panel.md §0-A）：
   审核反馈工作项（ops_panel_work_items 的行映射、编号分配与串行唤醒队列状态机）已随面板
   退役删除；本类现存职责 = SQLite 连接生命周期 + 进度账本薄委托（progressLedgerRepo.ts，
   共用同一连接）。历史表（ops_panel_work_items / 归档的 ops_panel_entries）保留磁盘、
   0012 迁移保留登记（存量库升级仍需走到位），但已无任何写方与读方。 */
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import {
  resolveWorkspaceKey,
  type ProgressEntry,
} from "@stepvoke/shared";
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

export class OpsPanelRepo {
  private db: DatabaseSyncInstance | null = null;
  private dbPath: string | null = null;
  private initializePromise: Promise<void> | null = null;
  private readonly resolvedDbPath: string | null;
  private migrationBackupSkipped = false;
  /** 进度账本仓库（宿主投影注入：共用同一连接，见 progressLedgerRepo.ts）。 */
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
    createdBy: "master" | "system";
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

/** 迁移 SQL 的引用保持（供单测核对冻结来源；0012 迁移保留登记，表已无写方）。 */
export const OPS_PANEL_MIGRATION_SQL = OPS_PANEL_WORK_ITEMS_SCHEMA_SQL;
