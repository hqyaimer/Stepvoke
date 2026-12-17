/* 共享面文件登记表仓库（2026-12-13，specs/partner-agents.md §6）：中央库 agent_files +
   agent_file_modifiers 的行读写。与 projectEnvRepo 同款懒连接（共用 tasks-index.sqlite
   与迁移账本）；repo 只存取原始行（allowed_users 存 JSON 文本、布尔不涉），语义归服务层。
   项目彻底删除的清桶入口是 deleteAllForProject（purge 流程挂钩，与 project-env 同款）。 */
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

/** repo 层原始行：allowedUsers 为解析后的 personId 数组（JSON 列解析失败按空收口）。 */
export interface StoredAgentFileRow {
  fileId: string;
  projectId: string;
  relPath: string;
  kind: string;
  /** 归属域（分管 personId）；null = 共享面。 */
  domain: string | null;
  creator: string;
  creatorWriter: string;
  allowedUsers: string[];
  createdAtMs: number;
  updatedAtMs: number;
  contentHash: string | null;
  size: number | null;
  mtimeMs: number | null;
  status: string;
}

export interface StoredAgentFileModifierRow {
  fileId: string;
  personId: string;
  writer: string;
  writtenAtMs: number;
}

interface AgentFileRawRow {
  file_id: string;
  project_id: string;
  rel_path: string;
  kind: string;
  domain: string | null;
  creator: string;
  creator_writer: string;
  allowed_users: string;
  created_at: number;
  updated_at: number;
  content_hash: string | null;
  size: number | null;
  mtime: number | null;
  status: string;
}

interface AgentFileModifierRawRow {
  file_id: string;
  person_id: string;
  writer: string;
  written_at: number;
}

function parseAllowedUsers(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is string => typeof entry === "string");
  } catch {
    return [];
  }
}

function rowToStored(row: AgentFileRawRow): StoredAgentFileRow {
  return {
    fileId: row.file_id,
    projectId: row.project_id,
    relPath: row.rel_path,
    kind: row.kind,
    domain: row.domain,
    creator: row.creator,
    creatorWriter: row.creator_writer,
    allowedUsers: parseAllowedUsers(row.allowed_users),
    createdAtMs: row.created_at,
    updatedAtMs: row.updated_at,
    contentHash: row.content_hash,
    size: row.size,
    mtimeMs: row.mtime,
    status: row.status,
  };
}

export class AgentFilesRepo {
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
      throw new Error("AgentFilesRepo 未初始化：请先 await ensureReady()");
    }
    return this.db;
  }

  async insert(stored: StoredAgentFileRow): Promise<void> {
    await this.ensureReady();
    this.getDatabase()
      .prepare(
        `INSERT INTO agent_files
           (file_id, project_id, rel_path, kind, domain, creator, creator_writer,
            allowed_users, created_at, updated_at, content_hash, size, mtime, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        stored.fileId,
        stored.projectId,
        stored.relPath,
        stored.kind,
        stored.domain,
        stored.creator,
        stored.creatorWriter,
        JSON.stringify(stored.allowedUsers),
        stored.createdAtMs,
        stored.updatedAtMs,
        stored.contentHash,
        stored.size,
        stored.mtimeMs,
        stored.status,
      );
  }

  /** 单读（按稳定条目 id；墓碑行也返回——改名/恢复语义需要）。 */
  async getById(fileId: string): Promise<StoredAgentFileRow | null> {
    await this.ensureReady();
    const row = this.getDatabase()
      .prepare("SELECT * FROM agent_files WHERE file_id = ?")
      .get(fileId) as unknown as AgentFileRawRow | undefined;
    return row === undefined ? null : rowToStored(row);
  }

  /** 按路径单读（status 过滤可选：缺省只看 active；对账自愈需看墓碑时传 "all"）。 */
  async getByPath(
    projectId: string,
    relPath: string,
    options?: { status?: "active" | "all" },
  ): Promise<StoredAgentFileRow | null> {
    await this.ensureReady();
    const filter = options?.status === "all" ? "" : " AND status = 'active'";
    const row = this.getDatabase()
      .prepare(`SELECT * FROM agent_files WHERE project_id = ? AND rel_path = ?${filter}`)
      .get(projectId, relPath) as unknown as AgentFileRawRow | undefined;
    return row === undefined ? null : rowToStored(row);
  }

  /** 全量列表（active；登记视图/可见性过滤消费）。relPath ASC = 稳定排序。 */
  async listActive(projectId: string): Promise<StoredAgentFileRow[]> {
    await this.ensureReady();
    const rows = this.getDatabase()
      .prepare("SELECT * FROM agent_files WHERE project_id = ? AND status = 'active' ORDER BY rel_path ASC")
      .all(projectId) as unknown as AgentFileRawRow[];
    return rows.map(rowToStored);
  }

  /** 对账 diff 查询（specs/partner-agents.md §7 步骤 1）：updated_at > 水位 的条目。 */
  async listChangedSince(projectId: string, sinceMs: number): Promise<StoredAgentFileRow[]> {
    await this.ensureReady();
    const rows = this.getDatabase()
      .prepare(
        "SELECT * FROM agent_files WHERE project_id = ? AND updated_at > ? AND status = 'active' ORDER BY updated_at ASC",
      )
      .all(projectId, sinceMs) as unknown as AgentFileRawRow[];
    return rows.map(rowToStored);
  }

  async updateEntryFields(
    fileId: string,
    fields: Partial<
      Pick<
        StoredAgentFileRow,
        "relPath" | "kind" | "domain" | "allowedUsers" | "updatedAtMs" | "contentHash" | "size" | "mtimeMs" | "status"
      >
    >,
  ): Promise<void> {
    await this.ensureReady();
    const sets: string[] = [];
    const values: Array<string | number | null> = [];
    if (fields.relPath !== undefined) {
      sets.push("rel_path = ?");
      values.push(fields.relPath);
    }
    if (fields.kind !== undefined) {
      sets.push("kind = ?");
      values.push(fields.kind);
    }
    if (fields.domain !== undefined) {
      sets.push("domain = ?");
      values.push(fields.domain);
    }
    if (fields.allowedUsers !== undefined) {
      sets.push("allowed_users = ?");
      values.push(JSON.stringify(fields.allowedUsers));
    }
    if (fields.updatedAtMs !== undefined) {
      sets.push("updated_at = ?");
      values.push(fields.updatedAtMs);
    }
    if (fields.contentHash !== undefined) {
      sets.push("content_hash = ?");
      values.push(fields.contentHash);
    }
    if (fields.size !== undefined) {
      sets.push("size = ?");
      values.push(fields.size);
    }
    if (fields.mtimeMs !== undefined) {
      sets.push("mtime = ?");
      values.push(fields.mtimeMs);
    }
    if (fields.status !== undefined) {
      sets.push("status = ?");
      values.push(fields.status);
    }
    if (sets.length === 0) return;
    this.getDatabase()
      .prepare(`UPDATE agent_files SET ${sets.join(", ")} WHERE file_id = ?`)
      .run(...values, fileId);
  }

  /** 追加修改人（追加语义：同人同写入者重复写入只刷新时间戳——PK 冲突走 upsert）。 */
  async addModifier(modifier: StoredAgentFileModifierRow): Promise<void> {
    await this.ensureReady();
    this.getDatabase()
      .prepare(
        `INSERT INTO agent_file_modifiers (file_id, person_id, writer, written_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(file_id, person_id, writer) DO UPDATE SET written_at = excluded.written_at`,
      )
      .run(modifier.fileId, modifier.personId, modifier.writer, modifier.writtenAtMs);
  }

  /** 条目的全部修改人（written_at ASC）。 */
  async listModifiers(fileId: string): Promise<StoredAgentFileModifierRow[]> {
    await this.ensureReady();
    const rows = this.getDatabase()
      .prepare("SELECT * FROM agent_file_modifiers WHERE file_id = ? ORDER BY written_at ASC")
      .all(fileId) as unknown as AgentFileModifierRawRow[];
    return rows.map((row) => ({
      fileId: row.file_id,
      personId: row.person_id,
      writer: row.writer,
      writtenAtMs: row.written_at,
    }));
  }

  /** 项目维度批量取修改人（列表/对账场景避免 N+1；file_id → 修改人行）。 */
  async listModifiersByProject(projectId: string): Promise<Map<string, StoredAgentFileModifierRow[]>> {
    await this.ensureReady();
    const rows = this.getDatabase()
      .prepare(
        `SELECT m.* FROM agent_file_modifiers m
         JOIN agent_files f ON f.file_id = m.file_id
         WHERE f.project_id = ?
         ORDER BY m.written_at ASC`,
      )
      .all(projectId) as unknown as AgentFileModifierRawRow[];
    const byFile = new Map<string, StoredAgentFileModifierRow[]>();
    for (const row of rows) {
      const modifier: StoredAgentFileModifierRow = {
        fileId: row.file_id,
        personId: row.person_id,
        writer: row.writer,
        writtenAtMs: row.written_at,
      };
      const existing = byFile.get(row.file_id);
      if (existing) existing.push(modifier);
      else byFile.set(row.file_id, [modifier]);
    }
    return byFile;
  }

  /** 行数（新建行时对照单项目上限）。 */
  async countEntries(projectId: string): Promise<number> {
    await this.ensureReady();
    const row = this.getDatabase()
      .prepare("SELECT COUNT(*) AS count FROM agent_files WHERE project_id = ? AND status = 'active'")
      .get(projectId) as { count: number };
    return Number(row.count);
  }

  /** 项目彻底删除的清桶入口（purge 流程挂钩；幂等）。返回删除行数（含子表）。 */
  async deleteAllForProject(projectId: string): Promise<number> {
    await this.ensureReady();
    const db = this.getDatabase();
    const modifiers = db
      .prepare(
        "DELETE FROM agent_file_modifiers WHERE file_id IN (SELECT file_id FROM agent_files WHERE project_id = ?)",
      )
      .run(projectId);
    const entries = db.prepare("DELETE FROM agent_files WHERE project_id = ?").run(projectId);
    return Number(modifiers.changes) + Number(entries.changes);
  }
}
