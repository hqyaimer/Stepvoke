/* 项目环境变量仓库（2026-12-03，specs/project-env-vars.md §3.1）：中央库
   project_env_vars 的行读写。与 opsPanelRepo 同款懒连接（共用 tasks-index.sqlite 与
   迁移账本）；加密不在此层——repo 只存取原始值（机密行存密文），加解密归服务层。
   项目彻底删除的清桶入口是 deleteAllForProject（purge 流程挂钩）。 */
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { getTasksIndexDatabasePath } from "#src/paths.js";
import {
  isTasksStorageMigrated,
  isTasksStoragePrepared,
} from "#src/session/tasksDatabase/prepared.js";
import { runTasksDatabaseMigrations } from "#src/session/tasksDatabase/migrations.js";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");
type DatabaseSyncInstance = InstanceType<typeof DatabaseSync>;

/** repo 层原始行：value 是存储值（机密行 = 密文），布尔以 0/1 落列。 */
export interface StoredProjectEnvVar {
  projectId: string;
  key: string;
  value: string;
  isSecret: boolean;
  description: string;
  enabled: boolean;
  updatedBy: string;
  updatedAtMs: number;
}

interface ProjectEnvVarRow {
  project_id: string;
  key: string;
  value: string;
  is_secret: number;
  description: string;
  enabled: number;
  updated_by: string;
  updated_at: number;
}

function rowToStored(row: ProjectEnvVarRow): StoredProjectEnvVar {
  return {
    projectId: row.project_id,
    key: row.key,
    value: row.value,
    isSecret: row.is_secret === 1,
    description: row.description,
    enabled: row.enabled === 1,
    updatedBy: row.updated_by,
    updatedAtMs: row.updated_at,
  };
}

export class ProjectEnvRepo {
  private db: DatabaseSyncInstance | null = null;
  private dbPath: string | null = null;
  private initializePromise: Promise<void> | null = null;
  private readonly resolvedDbPath: string | null;

  constructor(dbPath?: string) {
    this.resolvedDbPath = dbPath?.trim() || null;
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
      this.db.exec("PRAGMA busy_timeout = 5000");
      this.db.exec("PRAGMA journal_mode = WAL");
      this.db.exec("PRAGMA synchronous = NORMAL");
    }
    if (isTasksStoragePrepared(path, this.db)) return;
    if (!isTasksStorageMigrated(path, this.db)) {
      await runTasksDatabaseMigrations(this.db, path);
    }
  }

  private getDatabase(): DatabaseSyncInstance {
    if (!this.db) {
      throw new Error("ProjectEnvRepo 未初始化：请先 await ensureReady()");
    }
    return this.db;
  }

  /** 单读（不存在返回 null）；机密行 value 为密文。 */
  async getRaw(projectId: string, key: string): Promise<StoredProjectEnvVar | null> {
    await this.ensureReady();
    const row = this.getDatabase()
      .prepare("SELECT * FROM project_env_vars WHERE project_id = ? AND key = ?")
      .get(projectId, key) as unknown as ProjectEnvVarRow | undefined;
    return row === undefined ? null : rowToStored(row);
  }

  /** 全列表（key ASC = 对话框/工具面的稳定排序）。 */
  async listRaw(projectId: string): Promise<StoredProjectEnvVar[]> {
    await this.ensureReady();
    const rows = this.getDatabase()
      .prepare("SELECT * FROM project_env_vars WHERE project_id = ? ORDER BY key ASC")
      .all(projectId) as unknown as ProjectEnvVarRow[];
    return rows.map(rowToStored);
  }

  /** 整行覆盖写（merge 语义在服务层算好再落库；INSERT OR REPLACE = upsert）。 */
  async putRaw(stored: StoredProjectEnvVar): Promise<void> {
    await this.ensureReady();
    this.getDatabase()
      .prepare(
        `INSERT OR REPLACE INTO project_env_vars
           (project_id, key, value, is_secret, description, enabled, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        stored.projectId,
        stored.key,
        stored.value,
        stored.isSecret ? 1 : 0,
        stored.description,
        stored.enabled ? 1 : 0,
        stored.updatedBy,
        stored.updatedAtMs,
      );
  }

  /** 单删；返回是否真的删了行（服务层把 no-op 报 not_found）。 */
  async deleteRaw(projectId: string, key: string): Promise<boolean> {
    await this.ensureReady();
    const result = this.getDatabase()
      .prepare("DELETE FROM project_env_vars WHERE project_id = ? AND key = ?")
      .run(projectId, key);
    return Number(result.changes) > 0;
  }

  /** 行数（新建行时对照单项目上限）。 */
  async countVars(projectId: string): Promise<number> {
    await this.ensureReady();
    const row = this.getDatabase()
      .prepare("SELECT COUNT(*) AS count FROM project_env_vars WHERE project_id = ?")
      .get(projectId) as { count: number };
    return Number(row.count);
  }

  /** 项目彻底删除的清桶入口（purge 流程挂钩；幂等）。返回删除行数。 */
  async deleteAllForProject(projectId: string): Promise<number> {
    await this.ensureReady();
    const result = this.getDatabase()
      .prepare("DELETE FROM project_env_vars WHERE project_id = ?")
      .run(projectId);
    return Number(result.changes);
  }
}
