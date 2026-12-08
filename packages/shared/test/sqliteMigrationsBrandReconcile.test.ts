// 品牌改名 checksum 调和回归（2026-11-28 立，specs/rename-robindone-migration.md 事故追记；
// 2026-12-08 扩为品牌代际链，specs/rename-stepvoke-migration.md §4.1）：
// 改名 sweep 曾改动冻结迁移 SQL 的品牌字面量，账本与文本的错位有两个方向，都必须调和：
// ①正向（0006_default_workspace_tasks，文本为 RobinRun 代）：v0.0.4 首装曾记下 sweep 后文本的
//   checksum（当时 sweep 成了 RobinDone 代）；
// ②反向（0024_session_database_identity，文本为 RobinDone 代）：≤v0.0.3 账本记的是 sweep 前
//   文本（RobinRun 代）的 checksum；
// ③真实定义漂移（垃圾 checksum）仍然拒绝。
// 品牌代际：RobinRun（≤v0.0.3）→ RobinDone（v0.0.4 / v0.0.5）→ Stepvoke（v0.0.6+），存量机器
// 可能停在任意一代，候选集必须是「任一代 ↔ 任一代」的全矩阵。
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import {
  MigrationChecksumError,
  brandMigrationChecksumVariants,
  sqliteMigrations,
} from "@stepvoke/shared/sqlite-migrations";

const SQL = `CREATE TABLE IF NOT EXISTS t (id integer);
INSERT INTO t VALUES ('*/.robinrun/workspace/default');`;
const sha = (text: string) => createHash("sha256").update(text.trim()).digest("hex");

// 测试独立实现的代际替换（防实现互相遮蔽）：任一代的四种大小写变体整体换成另一代。
const GENERATIONS = ["RobinRun", "RobinDone", "Stepvoke"] as const;
const caseVariants = (name: string): string[] => [
  name,
  name.toUpperCase(),
  name.toLowerCase(),
  name[0]!.toUpperCase() + name.slice(1).toLowerCase(),
];
function withBrand(text: string, to: string): string {
  let out = text;
  for (const generation of GENERATIONS) {
    if (generation === to) continue;
    const from = caseVariants(generation);
    const target = caseVariants(to);
    for (const [index, variant] of from.entries()) out = out.split(variant).join(target[index]!);
  }
  return out;
}
/** 文本在全部代际下的 checksum 集合（含原文）。 */
function allGenerationChecksums(text: string): string[] {
  return [sha(text), ...GENERATIONS.map((generation) => sha(withBrand(text, generation)))];
}

const migration = {
  id: "0006_fixture",
  appVersion: "3.12.0",
  touchedTables: ["t"],
  sql: SQL,
};

function newDbWithLedger(ledgerChecksum: string | null): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE schema_migration (id text primary key, checksum text not null, app_version text, applied_at integer not null)",
  );
  if (ledgerChecksum)
    db.prepare(
      "INSERT INTO schema_migration (id, checksum, app_version, applied_at) VALUES ('0006_fixture', ?, '3.12.0', 1)",
    ).run(ledgerChecksum);
  return db;
}

function options(backupDir: string) {
  return {
    database: "fixture",
    journalTable: "schema_migration" as const,
    backupDirectories: [backupDir],
    now: () => 1,
  };
}

function ledgerChecksum(db: DatabaseSync): string {
  return (
    db.prepare("SELECT checksum FROM schema_migration WHERE id='0006_fixture'").get() as {
      checksum: string;
    }
  ).checksum;
}

describe("sqliteMigrations brand-rename checksum reconciliation", () => {
  const dirs: string[] = [];
  function backupDir(): string {
    const dir = mkdtempSync(join(tmpdir(), "brand-reconcile-"));
    dirs.push(dir);
    return dir;
  }
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it.each([
    ["RobinDone 代文本（v0.0.4 首装曾记下的 sweep 后 checksum）", withBrand(SQL, "RobinDone")],
    ["Stepvoke 代文本（本次 sweep 若误伤冻结 SQL 会写出的账本）", withBrand(SQL, "Stepvoke")],
  ])("账本为其他代文本 checksum（正向调和，0006 场景：%s）：接受并 heal", async (_label, variant) => {
    const db = newDbWithLedger(sha(variant));
    const result = await sqliteMigrations.migrate(db, [migration], options(backupDir()));
    // 视为已应用：不重新执行
    expect(result.applied).toEqual([]);
    expect(ledgerChecksum(db)).toBe(sha(SQL));
  });

  it("0024 场景（当前文本为 RobinDone 代）：≤v0.0.3 账本的 RobinRun 代 checksum 被接受并 heal", async () => {
    const currentSql = withBrand(SQL, "RobinDone");
    expect(currentSql).toContain(".robindone/");
    const db = newDbWithLedger(sha(SQL)); // RobinRun 代文本
    const result = await sqliteMigrations.migrate(
      db,
      [{ ...migration, sql: currentSql }],
      options(backupDir()),
    );
    expect(result.applied).toEqual([]);
    expect(ledgerChecksum(db)).toBe(sha(currentSql));
  });

  it("Stepvoke 代文本（假设冻结 SQL 随品牌走）：RobinDone / RobinRun 两代账本都被接受", async () => {
    const currentSql = withBrand(SQL, "Stepvoke");
    for (const legacy of [withBrand(SQL, "RobinDone"), SQL]) {
      const db = newDbWithLedger(sha(legacy));
      const result = await sqliteMigrations.migrate(
        db,
        [{ ...migration, sql: currentSql }],
        options(backupDir()),
      );
      expect(result.applied).toEqual([]);
      expect(ledgerChecksum(db)).toBe(sha(currentSql));
    }
  });

  it("账本为当前 checksum：直接通过，账本不变", async () => {
    const db = newDbWithLedger(sha(SQL));
    const result = await sqliteMigrations.migrate(db, [migration], options(backupDir()));
    expect(result.applied).toEqual([]);
    expect(ledgerChecksum(db)).toBe(sha(SQL));
  });

  it("垃圾 checksum（真实定义漂移）：仍然拒绝", async () => {
    const db = newDbWithLedger("deadbeef".repeat(8));
    await expect(
      sqliteMigrations.migrate(db, [migration], options(backupDir())),
    ).rejects.toThrow(MigrationChecksumError);
  });

  it("无账本行：正常应用（回归确认调和分支不影响全新初始化）", async () => {
    const db = newDbWithLedger(null);
    const result = await sqliteMigrations.migrate(db, [migration], options(backupDir()));
    expect(result.applied).toEqual(["0006_fixture"]);
    expect(ledgerChecksum(db)).toBe(sha(SQL));
  });

  it("候选集与独立实现一致：覆盖任一代文本的 checksum，且不含垃圾值", () => {
    const variants = brandMigrationChecksumVariants(SQL);
    for (const expected of allGenerationChecksums(SQL)) expect(variants).toContain(expected);
    expect(variants).not.toContain("deadbeef".repeat(8));
    // 不含品牌词的 SQL：候选集只有自身，调和面不扩大
    expect(brandMigrationChecksumVariants("CREATE TABLE t (id integer);")).toHaveLength(1);
  });
});
