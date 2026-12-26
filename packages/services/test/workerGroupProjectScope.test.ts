// worker 会话组织组 id 补项目维度回归（2026-12-23，specs/project-templates.md §9 导出目验）：
// 旧形状 stepvoke-worker-<workerId> 无项目维度——模板「完整复制项目」原样带过 worker id，
// 新项目物化时确定性组 id 撞源项目同 id 组，物化守卫「结构已有同 id 同名组 → 跳过写」
// 静默命中，worker 组永远不出现（真机：rdtest 只有主智能体组）。0017 把存量行改写为
// stepvoke-worker-<projectId>-<workerId>（与 mainAgent/partner 组既有模式对齐），worker
// 本体 id 不变；repository.ensureWorkerGroup 同步按项目维度派生 id。
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  isWorkerGroupId,
  workerGroupId,
  workerIdFromWorkerGroupId,
} from "@stepvoke/shared";
import { TASK_GROUP_ADMISSIONS_SQL } from "#src/task-groups/migration-v6.js";
import { TASK_GROUP_PROJECT_BINDING_SQL } from "#src/task-groups/migration-v7.js";
import {
  scopeWorkerGroupIdsByProject,
  WORKER_GROUP_PROJECT_SCOPE_CHECKSUM_INPUT,
} from "#src/task-groups/migration-v17.js";
import { TASK_INDEX_SCHEMA } from "#src/session/tasksDatabase/schema-v1.js";
import { TaskGroupRepository } from "#src/task-groups/repository.js";

const WORKSPACE = "E:\\ws\\proj";
const PROJECT_A = "aaaaaaaa-1111-1111-1111-111111111111";
const PROJECT_B = "bbbbbbbb-2222-2222-2222-222222222222";
const WORKER_ID = "wkr-3234cfe8";
/** 旧形状（迁移输入；也是模板复制撞 id 时的真实值）。 */
const LEGACY_GROUP_ID = `stepvoke-worker-${WORKER_ID}`;

function newDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(TASK_INDEX_SCHEMA);
  db.exec(TASK_GROUP_ADMISSIONS_SQL);
  db.exec(TASK_GROUP_PROJECT_BINDING_SQL);
  return db;
}

function seedLegacy(db: DatabaseSync): void {
  const insertGroup = db.prepare(
    "INSERT INTO task_groups(group_id,title,color,project_id,created_at,updated_at) VALUES(?,?,?,?,?,?)",
  );
  insertGroup.run(LEGACY_GROUP_ID, "市场探索", "red", PROJECT_A, 1, 1);
  const insertMember = db.prepare(
    "INSERT INTO task_group_members(group_id,workspace_key,workspace_path,task_id,added_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
  );
  insertMember.run(LEGACY_GROUP_ID, WORKSPACE, WORKSPACE, "task-1", 1, 1, 1);
  // 悬挂行（组行缺失）：迁移必须跳过而不是改写成 NULL 拼接的坏 id。
  insertMember.run(LEGACY_GROUP_ID, "E:\\ws\\other", "E:\\ws\\other", "task-9", 1, 1, 1);
  const insertOrder = db.prepare(
    "INSERT INTO task_group_view_node_orders(node_type,node_key,sort_order,created_at,updated_at) VALUES(?,?,?,?,?)",
  );
  insertOrder.run("group", LEGACY_GROUP_ID, 2, 1, 1);
  insertOrder.run("task", JSON.stringify([WORKSPACE, "task-1"]), 3, 1, 1);
}

describe("0017 worker group id project scope", () => {
  it("改写三表并按 project_id 拼接；悬挂行跳过；重跑幂等", () => {
    const db = newDb();
    seedLegacy(db);

    scopeWorkerGroupIdsByProject(db);
    const scoped = workerGroupId(PROJECT_A, WORKER_ID);
    expect(scoped).toBe(`stepvoke-worker-${PROJECT_A}-${WORKER_ID}`);

    const groups = db.prepare("SELECT group_id FROM task_groups").all() as {
      group_id: string;
    }[];
    expect(groups.map((row) => row.group_id)).toEqual([scoped]);
    // members：同组的两行成员一并改写（FK 保证成员行必有组行，守卫仅防御性保留）。
    const members = db.prepare("SELECT group_id, task_id FROM task_group_members ORDER BY rowid").all() as {
      group_id: string;
      task_id: string;
    }[];
    expect(members).toEqual([
      { group_id: scoped, task_id: "task-1" },
      { group_id: scoped, task_id: "task-9" },
    ]);
    const orders = db
      .prepare("SELECT node_key FROM task_group_view_node_orders WHERE node_type='group'")
      .all() as { node_key: string }[];
    expect(orders.map((row) => row.node_key)).toEqual([scoped]);
    // task 型节点 key（JSON）不受影响。
    expect(
      (db.prepare("SELECT node_key FROM task_group_view_node_orders WHERE node_type='task'").all() as { node_key: string }[])[0]
        .node_key,
    ).toBe(JSON.stringify([WORKSPACE, "task-1"]));

    // 纯 UPDATE 语义：重跑不再命中 LIKE，天然幂等。
    scopeWorkerGroupIdsByProject(db);
    expect((db.prepare("SELECT group_id FROM task_groups").all() as { group_id: string }[]).map((r) => r.group_id)).toEqual([
      scoped,
    ]);

    // 反解：新形状取尾段 wkr- 锚点；旧形状天然兼容。
    expect(workerIdFromWorkerGroupId(scoped)).toBe(WORKER_ID);
    expect(workerIdFromWorkerGroupId(LEGACY_GROUP_ID)).toBe(WORKER_ID);
    expect(isWorkerGroupId(scoped)).toBe(true);
    expect(isWorkerGroupId(LEGACY_GROUP_ID)).toBe(true);
  });

  it("repository.ensureWorkerGroup 按项目维度派生：同 worker id 两个项目各自成组（模板复制碰撞回归）", () => {
    const db = newDb();
    const repo = new TaskGroupRepository(db, () => 1);
    const a = repo.ensureWorkerGroup({ projectId: PROJECT_A, workerId: WORKER_ID, title: "市场探索" });
    const b = repo.ensureWorkerGroup({ projectId: PROJECT_B, workerId: WORKER_ID, title: "市场探索" });
    expect(a.id).toBe(workerGroupId(PROJECT_A, WORKER_ID));
    expect(b.id).toBe(workerGroupId(PROJECT_B, WORKER_ID));
    expect(a.id).not.toBe(b.id);
    // 再 ensure（模板项目重进/重物化）：命中本项目组，标题同步，不串到另一项目。
    const again = repo.ensureWorkerGroup({ projectId: PROJECT_B, workerId: WORKER_ID, title: "平台运营" });
    expect(again.id).toBe(b.id);
    expect(again.title).toBe("平台运营");
  });

  it("迁移 checksum 输入冻结（改 SQL 必须换 checksum）", () => {
    expect(WORKER_GROUP_PROJECT_SCOPE_CHECKSUM_INPUT).toBe("worker-group-project-scope-v1");
  });
});
