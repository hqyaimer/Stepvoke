// 确定性分组 id 前缀改写迁移回归（specs/rename-stepvoke-migration.md §3.4）。
// 品牌代际：RobinRun（≤v0.0.3）→ RobinDone（v0.0.4 / v0.0.5）→ Stepvoke（v0.0.6+）。
// - 0011（2026-11-27，specs/rename-robindone-migration.md §3.2）：robinrun- → robindone-。
//   **已发布迁移的语义冻结**——改写目标是 robindone- 而不是当前品牌，sweep 不得改动；
// - 0014（2026-12-07）：robindone- / robinrun- → stepvoke-，并补上 0011 遗漏的
//   task_group_workspace_bootstraps。
// 存量库可能停在任意一代：v0.0.5 升级只跑 0014；≤v0.0.3 直升先 0011 再 0014，两步到位。
// 中立 id 与 task 型节点 key（JSON([workspaceKey,taskId])）不受影响；纯 UPDATE 语义天然幂等。
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";
import {
  CRON_DEFAULT_GROUP_ID,
  OFF_PEAK_DEFAULT_GROUP_ID,
  mainAgentGroupId,
  workerGroupId,
} from "@stepvoke/shared";
import { TASK_GROUP_ADMISSIONS_SQL } from "#src/task-groups/migration-v6.js";
import { TASK_GROUP_PROJECT_BINDING_SQL } from "#src/task-groups/migration-v7.js";
import {
  BRAND_GROUP_PREFIX_RENAME_CHECKSUM_INPUT,
  renameBrandGroupPrefixes,
} from "#src/task-groups/migration-v11.js";
import {
  BRAND_GROUP_PREFIX_RENAME_V2_CHECKSUM_INPUT,
  renameBrandGroupPrefixesV2,
} from "#src/task-groups/migration-v14.js";
import {
  areTasksDatabaseMigrationsApplied,
  inspectTasksMigrationKind,
  runTasksDatabaseMigrations,
} from "#src/session/tasksDatabase/migrations.js";
import { TASK_INDEX_SCHEMA } from "#src/session/tasksDatabase/schema-v1.js";

const WORKSPACE = "E:\\ws\\proj";
const PROJECT_ID = "22222222-2222-2222-2222-222222222222";
const WORKER_ID = "wkr-abc12345";
const NEUTRAL_GROUP = "user-made-group";
// 历史代前缀字面量（被改写的输入；当前常量已是 stepvoke-，这里必须硬编码历史值）
const OLDEST_PREFIX = "robinrun-";
const PREVIOUS_PREFIX = "robindone-";

/** 按某一代的品牌前缀造一份「该代版本写下的」任务索引库。 */
function newDbAtGeneration(prefix: string): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(TASK_INDEX_SCHEMA);
  db.exec(TASK_GROUP_ADMISSIONS_SQL);
  db.exec(TASK_GROUP_PROJECT_BINDING_SQL);
  seedRows(db, prefix);
  return db;
}

function seedRows(db: DatabaseSync, prefix: string): void {
  const main = `${prefix}main-agent-${PROJECT_ID}`;
  const worker = `${prefix}worker-${WORKER_ID}`;
  const insertGroup = db.prepare(
    "INSERT INTO task_groups(group_id,title,color,project_id,created_at,updated_at) VALUES(?,?,?,?,?,?)",
  );
  insertGroup.run(main, "main", "blue", PROJECT_ID, 1, 1);
  insertGroup.run(worker, "worker", "red", PROJECT_ID, 2, 2);
  insertGroup.run(`${prefix}default-group-cron`, "cron", "blue", null, 3, 3);
  insertGroup.run(`${prefix}default-group-off-peak`, "off-peak", "blue", null, 4, 4);
  insertGroup.run(NEUTRAL_GROUP, "neutral", "gray", PROJECT_ID, 5, 5);
  const insertMember = db.prepare(
    "INSERT INTO task_group_members(group_id,workspace_key,workspace_path,task_id,added_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
  );
  insertMember.run(main, WORKSPACE, WORKSPACE, "task-1", 1, 1, 1);
  insertMember.run(worker, WORKSPACE, WORKSPACE, "task-2", 1, 1, 1);
  const insertOrder = db.prepare(
    "INSERT INTO task_group_view_node_orders(node_type,node_key,sort_order,created_at,updated_at) VALUES(?,?,?,?,?)",
  );
  insertOrder.run("group", main, 1, 1, 1);
  insertOrder.run("group", worker, 2, 1, 1);
  insertOrder.run("task", JSON.stringify([WORKSPACE, "task-1"]), 3, 1, 1);
  const insertBootstrap = db.prepare(
    "INSERT INTO task_group_workspace_bootstraps(workspace_key,group_id,created_at,updated_at) VALUES(?,?,?,?)",
  );
  insertBootstrap.run(WORKSPACE, main, 1, 1);
}

function snapshot(db: DatabaseSync) {
  return {
    groups: (
      db.prepare("SELECT group_id FROM task_groups ORDER BY created_at").all() as {
        group_id: string;
      }[]
    ).map((row) => row.group_id),
    members: (
      db.prepare("SELECT group_id FROM task_group_members ORDER BY rowid").all() as {
        group_id: string;
      }[]
    ).map((row) => row.group_id),
    orders: (
      db
        .prepare("SELECT node_type, node_key FROM task_group_view_node_orders ORDER BY sort_order")
        .all() as { node_type: string; node_key: string }[]
    ).map((row) => [row.node_type, row.node_key] as const),
    bootstraps: (
      db.prepare("SELECT group_id FROM task_group_workspace_bootstraps").all() as {
        group_id: string | null;
      }[]
    ).map((row) => row.group_id),
  };
}

/** 当前代（stepvoke-）的期望终态：派生函数直接命中。 */
const CURRENT_STATE = {
  groups: [
    mainAgentGroupId(PROJECT_ID),
    "stepvoke-worker-" + WORKER_ID,
    CRON_DEFAULT_GROUP_ID,
    OFF_PEAK_DEFAULT_GROUP_ID,
    NEUTRAL_GROUP,
  ],
  members: [mainAgentGroupId(PROJECT_ID), "stepvoke-worker-" + WORKER_ID],
  orders: [
    ["group", mainAgentGroupId(PROJECT_ID)] as const,
    ["group", "stepvoke-worker-" + WORKER_ID] as const,
    // task 型 key（JSON 数组）即使内容含路径字样也不改写
    ["task", JSON.stringify([WORKSPACE, "task-1"])] as const,
  ],
  bootstraps: [mainAgentGroupId(PROJECT_ID)],
};

function expectNoLegacyPrefix(db: DatabaseSync) {
  for (const table of ["task_groups", "task_group_members", "task_group_workspace_bootstraps"]) {
    expect(
      db
        .prepare(
          `SELECT count(*) AS n FROM ${table} WHERE group_id LIKE '${OLDEST_PREFIX}%' OR group_id LIKE '${PREVIOUS_PREFIX}%'`,
        )
        .get() as { n: number },
    ).toEqual({ n: 0 });
  }
  expect(
    db
      .prepare(
        "SELECT count(*) AS n FROM task_group_view_node_orders WHERE node_type = 'group' AND (node_key LIKE ? OR node_key LIKE ?)",
      )
      .get(`${OLDEST_PREFIX}%`, `${PREVIOUS_PREFIX}%`),
  ).toEqual({ n: 0 });
}

describe("0011 renameBrandGroupPrefixes（已发布语义冻结：robinrun- → robindone-）", () => {
  it("只把最早一代改写到上一代，目标不是当前品牌", () => {
    const db = newDbAtGeneration(OLDEST_PREFIX);
    renameBrandGroupPrefixes(db);
    const state = snapshot(db);
    expect(state.groups).toEqual([
      `${PREVIOUS_PREFIX}main-agent-${PROJECT_ID}`,
      `${PREVIOUS_PREFIX}worker-${WORKER_ID}`,
      `${PREVIOUS_PREFIX}default-group-cron`,
      `${PREVIOUS_PREFIX}default-group-off-peak`,
      NEUTRAL_GROUP,
    ]);
    expect(state.members).toEqual([
      `${PREVIOUS_PREFIX}main-agent-${PROJECT_ID}`,
      `${PREVIOUS_PREFIX}worker-${WORKER_ID}`,
    ]);
    // 0011 的历史范围不含 task_group_workspace_bootstraps（由 0014 补齐）
    expect(state.bootstraps).toEqual([`${OLDEST_PREFIX}main-agent-${PROJECT_ID}`]);
  });

  it("对上一代前缀是 no-op（v0.0.5 的库已应用过 0011，行为等价于幂等）", () => {
    const db = newDbAtGeneration(PREVIOUS_PREFIX);
    const before = snapshot(db);
    renameBrandGroupPrefixes(db);
    expect(snapshot(db)).toEqual(before);
  });
});

describe("0014 renameBrandGroupPrefixesV2", () => {
  it("v0.0.5 升级（库内是上一代前缀）：一步改写到当前代，派生函数命中改写结果", () => {
    const db = newDbAtGeneration(PREVIOUS_PREFIX);
    renameBrandGroupPrefixesV2(db);
    expect(snapshot(db)).toEqual(CURRENT_STATE);
    expect(CURRENT_STATE.groups[0]?.startsWith("stepvoke-")).toBe(true);
    expectNoLegacyPrefix(db);
  });

  it("≤v0.0.3 直升：0011 之后库内是上一代前缀，再跑 0014 两步到位", () => {
    const db = newDbAtGeneration(OLDEST_PREFIX);
    renameBrandGroupPrefixes(db);
    renameBrandGroupPrefixesV2(db);
    expect(snapshot(db)).toEqual(CURRENT_STATE);
    expectNoLegacyPrefix(db);
  });

  it("单独跑 0014 也能改净最早一代（含 0011 遗漏的 bootstraps 表）", () => {
    const db = newDbAtGeneration(OLDEST_PREFIX);
    renameBrandGroupPrefixesV2(db);
    expect(snapshot(db)).toEqual(CURRENT_STATE);
    expectNoLegacyPrefix(db);
  });

  it("幂等：重复执行不再变化", () => {
    const db = newDbAtGeneration(OLDEST_PREFIX);
    renameBrandGroupPrefixesV2(db);
    const first = snapshot(db);
    renameBrandGroupPrefixesV2(db);
    renameBrandGroupPrefixesV2(db);
    expect(snapshot(db)).toEqual(first);
  });

  it("外键完整性：成员表改写后仍全部挂在存在的分组上", () => {
    const db = newDbAtGeneration(PREVIOUS_PREFIX);
    renameBrandGroupPrefixesV2(db);
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  });
});

describe("迁移链路端到端（runTasksDatabaseMigrations）", () => {
  let tmpDir: string | undefined;
  function scratch(): string {
    tmpDir ??= mkdtempSync(join(tmpdir(), "brand-prefix-rename-"));
    return tmpDir;
  }
  afterAll(() => {
    if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
  });

  /** 停在某代的存量库：先在空库上跑完整迁移链，再回拨账本并写入该代的数据行。 */
  async function legacyLedgerDb(prefix: string): Promise<{ db: DatabaseSync; pending: string[] }> {
    const db = new DatabaseSync(":memory:");
    await runTasksDatabaseMigrations(db, { dbPath: join(scratch(), "tasks-index.sqlite") });
    const pending =
      prefix === OLDEST_PREFIX
        ? ["0011_brand_group_prefix_rename", "0014_brand_group_prefix_rename_2"]
        : ["0014_brand_group_prefix_rename_2"];
    for (const table of [
      "task_group_members",
      "task_group_view_node_orders",
      "task_group_workspace_bootstraps",
      "task_groups",
    ])
      db.exec(`DELETE FROM ${table}`);
    for (const id of pending) db.prepare("DELETE FROM tasks_schema_migration WHERE id=?").run(id);
    seedRows(db, prefix);
    return { db, pending };
  }

  it("v0.0.5 升级：只补跑 0014，数据改写到当前代；账本 checksum 不含品牌词", async () => {
    const { db, pending } = await legacyLedgerDb(PREVIOUS_PREFIX);
    const result = await runTasksDatabaseMigrations(db, {
      dbPath: join(scratch(), "tasks-index.sqlite"),
    });
    expect(result.applied).toEqual(pending);
    expect(snapshot(db)).toEqual(CURRENT_STATE);
    expectNoLegacyPrefix(db);
    const ledger = (id: string) =>
      String(
        (db.prepare("SELECT checksum FROM tasks_schema_migration WHERE id=?").get(id) as {
          checksum: string;
        }).checksum,
      );
    // 已发布的 0011 账本行自 v0.0.4 起一字未变；0014 的输入同样中立——下次改名 sweep 不会碰到它们
    // （runner 的 checksum = sha256(JSON.stringify(checksumInput))，数组包裹与实现一致）
    expect(ledger("0011_brand_group_prefix_rename")).toBe(
      createHash("sha256")
        .update(JSON.stringify([BRAND_GROUP_PREFIX_RENAME_CHECKSUM_INPUT]))
        .digest("hex"),
    );
    expect(ledger("0014_brand_group_prefix_rename_2")).toBe(
      createHash("sha256")
        .update(JSON.stringify([BRAND_GROUP_PREFIX_RENAME_V2_CHECKSUM_INPUT]))
        .digest("hex"),
    );
    // 幂等：再跑一次无待应用项，预检通过、展示预检为 none
    expect(
      await runTasksDatabaseMigrations(db, { dbPath: join(scratch(), "tasks-index.sqlite") }),
    ).toEqual({ applied: [], backupSkipped: false });
    expect(areTasksDatabaseMigrationsApplied(db)).toBe(true);
    expect(inspectTasksMigrationKind(db)).toBe("none");
  });

  it("≤v0.0.3 直升：0011 → 0014 依次补跑，两步到位", async () => {
    const { db, pending } = await legacyLedgerDb(OLDEST_PREFIX);
    const result = await runTasksDatabaseMigrations(db, {
      dbPath: join(scratch(), "tasks-index.sqlite"),
    });
    // 应用顺序即注册顺序：先 0011（robinrun- → robindone-），后 0014（→ stepvoke-）
    expect(result.applied).toEqual([
      "0011_brand_group_prefix_rename",
      "0014_brand_group_prefix_rename_2",
    ]);
    expect(pending).toHaveLength(2);
    expect(snapshot(db)).toEqual(CURRENT_STATE);
    expectNoLegacyPrefix(db);
  });

  it("预检对真实定义漂移仍然拒绝（调和只放行品牌代际变体）", async () => {
    const db = new DatabaseSync(":memory:");
    await runTasksDatabaseMigrations(db, { dbPath: join(scratch(), "tasks-index.sqlite") });
    db.prepare(
      "UPDATE tasks_schema_migration SET checksum=? WHERE id='0014_brand_group_prefix_rename_2'",
    ).run("deadbeef".repeat(8));
    expect(() => areTasksDatabaseMigrationsApplied(db)).toThrow(
      expect.objectContaining({ kind: "checksum_mismatch", migrationId: "0014_brand_group_prefix_rename_2" }),
    );
  });
});
