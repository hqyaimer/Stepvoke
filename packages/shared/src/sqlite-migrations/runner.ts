import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { MigrationOptions, MigrationResult, SqliteMigration } from "./contract.js";
import { MigrationChecksumError } from "./contract.js";
import { createMigrationBackup } from "./backup.js";
import { identifier } from "./table-snapshot.js";

const flights = new Map<string, Promise<MigrationResult>>();

// 品牌改名账本调和（供 shared runner、CLI 预检与 legacy 快路径共用同一候选集）。
//
// 背景：历次改名的 sweep 曾改动冻结迁移 SQL 里的品牌字面量，不同时代发布的构建在同一迁移
// id 上留下了不同的 checksum：
// - RobinRun→RobinDone（2026-11-27/28，specs/rename-robindone-migration.md §0.5 两轮真机事故）：
//   0006 文本已回退为旧文案，装过首版 v0.0.4 的机器账本记的是 swept 文案 checksum（正向
//   错位）；0024 文本保持 swept 文案，≤v0.0.3 账本记的是 sweep 前文案 checksum（反向错位）。
// - RobinDone→Stepvoke（2026-12-07，specs/rename-stepvoke-migration.md §4.1）：冻结文本这次
//   不再改动，但 v0.0.4/v0.0.5 存量账本携带的是 RobinDone 代文案——候选集若只写死「上一代↔
//   当前代」就会漏掉它（机械 sweep 正是把旧候选集改成了这样，等于重演事故二）。
//
// 规则：按品牌代际链枚举——把 SQL 中出现的任一品牌代际字面量替换为其他代际，得到全部变体。
// 任一变体命中即视为已应用并把账本 heal 到当前 checksum；其余 mismatch 仍拒绝，不放宽对
// 真实定义漂移的防护。变体之间只差机械品牌替换，语义等价可证。
// 新增一代品牌时只需在 BRAND_GENERATION_NAMES 追加，候选集自动覆盖全部历史账本。
const BRAND_GENERATION_NAMES = ["RobinRun", "RobinDone", "Stepvoke"] as const;

/** 每代的四种大小写变体，下标对齐：[Pascal, UPPER, lower, 首字母大写其余小写]。 */
const BRAND_GENERATIONS: ReadonlyArray<readonly string[]> = BRAND_GENERATION_NAMES.map((name) => [
  name,
  name.toUpperCase(),
  name.toLowerCase(),
  name[0]!.toUpperCase() + name.slice(1).toLowerCase(),
]);

function replaceBrand(sql: string, from: readonly string[], to: readonly string[]): string {
  let out = sql;
  for (const [index, variant] of from.entries()) out = out.split(variant).join(to[index]!);
  return out;
}

/** 改名调和候选集：当前 checksum + 全部品牌代际变体（供各 runner 预检共用同一规则）。 */
export function brandMigrationChecksumVariants(sql: string): string[] {
  const candidates = new Set<string>([checksum(sql)]);
  for (const from of BRAND_GENERATIONS) {
    if (!from.some((variant) => sql.includes(variant))) continue;
    for (const to of BRAND_GENERATIONS) {
      if (to === from) continue;
      candidates.add(checksum(replaceBrand(sql, from, to)));
    }
  }
  return [...candidates];
}

export async function migrate(
  db: DatabaseSync,
  migrations: readonly SqliteMigration[],
  options: MigrationOptions,
): Promise<MigrationResult> {
  // 合并上游迁移时曾漏填清单，运行成功却没有备份；必须在任何 SQL 写入前拒绝。
  for (const migration of migrations) {
    if (
      !Array.isArray(migration.touchedTables) ||
      !migration.touchedTables.length ||
      migration.touchedTables.some(
        (table) => typeof table !== "string" || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table),
      )
    )
      throw new Error(`Migration ${migration.id} requires valid touchedTables`);
  }
  if (options.transactionOpen) return migrateExclusive(db, migrations, options);
  const location = db
    .prepare("pragma database_list")
    .all()
    .find((row) => row.name === "main")?.file;
  if (typeof location !== "string" || !location) return migrateExclusive(db, migrations, options);
  // 同进程第二个同步 SQLite 锁等待会阻塞第一个迁移的异步备份；按实际数据库路径串行 admission。
  const previous = flights.get(location);
  const flight = (async () => {
    if (previous) await previous.catch(() => undefined);
    return migrateExclusive(db, migrations, options);
  })();
  flights.set(location, flight);
  try {
    return await flight;
  } finally {
    if (flights.get(location) === flight) flights.delete(location);
  }
}

async function migrateExclusive(
  db: DatabaseSync,
  migrations: readonly SqliteMigration[],
  options: MigrationOptions,
): Promise<MigrationResult> {
  if (db.isTransaction !== Boolean(options.transactionOpen))
    throw new Error("Migration transaction ownership mismatch");
  if (!options.backupDirectories.length) throw new Error("Migration requires a backup directory");
  if (!options.transactionOpen) db.exec("begin immediate");
  try {
    const taskJournal = options.journalTable === "tasks_schema_migration";
    const journal = identifier(options.journalTable ?? "schema_migration");
    const appliedAt = identifier(
      taskJournal ? "time_applied" : (options.appliedAtColumn ?? "applied_at"),
    );
    const versionDefinition = taskJournal ? "" : "app_version text,";
    const versionColumn = taskJournal ? "" : "app_version,";
    db.exec(
      `create table if not exists ${journal} (id text primary key, checksum text not null, ${versionDefinition} ${appliedAt} integer not null)`,
    );
    const pending: SqliteMigration[] = [];
    for (const migration of migrations) {
      const ids = [migration.id, ...(migration.previousIds ?? [])];
      const appliedIds = ids.filter((id) => {
        const applied = db.prepare(`select checksum from ${journal} where id=?`).get(id);
        if (applied && applied.checksum !== checksum(migration.sql)) {
          const reconciled = brandMigrationChecksumVariants(migration.sql).includes(
            String(applied.checksum),
          );
          if (!reconciled) throw new MigrationChecksumError(id);
          // 账本 heal 到当前 checksum：后续启动/交接预检直接匹配，调和只发生一次。
          db.prepare(`update ${journal} set checksum=? where id=?`).run(
            checksum(migration.sql),
            id,
          );
        }
        return Boolean(applied);
      });
      if (!appliedIds.length) pending.push(migration);
      else if (!appliedIds.includes(migration.id)) {
        // 项目迁移会创建容器并分配归属；改号只能沿用旧结果，不能重新执行 apply。
        db.prepare(`insert into ${journal}(id,checksum,${versionColumn}${appliedAt})
          select ?,checksum,${versionColumn}${appliedAt} from ${journal} where id=?`).run(
          migration.id,
          appliedIds[0]!,
        );
      }
    }
    const backup = pending.length
      ? await createMigrationBackup(db, pending, options)
      : { skipped: false };
    for (const migration of pending) {
      await options.onBeforeApply?.(migration.id);
      if (migration.apply) migration.apply(db);
      else db.exec(migration.sql);
      options.onApplied?.(migration.id);
      db.prepare(
        `insert into ${journal} (id,checksum,${versionColumn}${appliedAt}) values (?,?${taskJournal ? "" : ",?"},?)`,
      ).run(
        migration.id,
        checksum(migration.sql),
        ...(taskJournal ? [] : [migration.appVersion]),
        (options.now ?? Date.now)(),
      );
    }
    await options.onCommitting?.();
    db.exec("commit");
    return {
      applied: pending.map((migration) => migration.id),
      ...(backup.path ? { backupPath: backup.path } : {}),
      backupSkipped: backup.skipped,
    };
  } catch (error) {
    if (db.isTransaction) db.exec("rollback");
    throw error;
  }
}

function checksum(sql: string): string {
  return createHash("sha256").update(sql.trim()).digest("hex");
}
