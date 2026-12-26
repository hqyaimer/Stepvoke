import type { DatabaseSync } from "node:sqlite";

// 冻结 0017 的只增语义（2026-12-23 模板导出真机，specs/project-templates.md §9 目验）；
// 后续结构调整必须追加迁移，不能跟随运行仓库修改 checksum。
//
// worker 会话组织组 id 补项目维度：旧形状 `stepvoke-worker-<workerId>` 无项目维度，建立
// 在「wkr-id 全局唯一」假设上——模板「完整复制项目」（0.0.8 批 3/批 7）按设计原样带过
// worker id，新项目物化时确定性组 id 撞上源项目同 id 组，物化守卫「结构已有同 id 同名
// 组 → 跳过写」静默命中，worker 组永远不出现。改写为 `stepvoke-worker-<projectId>-
// <workerId>`，与 mainAgentGroupId / partnerGroupId 嵌 projectId 的既有模式对齐
// （worker 本体 id 不变——模板脚本里的 wkr-id 寻址引用不受影响）。
//
// 幂等判别：新形状余段必含 `-wkr-`（uuid 不含 w 字符），旧形状余段以 worker id 开头、
// 不含 `-wkr-`（worker id 按管理面约定以 wkr- 开头）——WHERE 加 instr 排除已改写行，重跑
// 幂等。同一迁移事务内执行，失败由迁移框架回滚并走 backup 恢复。顺序约束：members /
// node_orders 先借「未改写的 task_groups.group_id → project_id」映射改写，groups 最后改写
// （先改 groups 映射就断了）。project_id 为 NULL 的 worker 组（理论不存在的孤儿行）保持
// 原样不动。task_group_workspace_bootstraps 只记主智能体组，无 worker 组 id，不在范围；
// task_group_admissions 无 group_id 列。
export const WORKER_GROUP_PROJECT_SCOPE_CHECKSUM_INPUT = "worker-group-project-scope-v1";

// 【冻结区】迁移 SQL 内嵌的字面前缀与这里必须一致；substr 起点 = 长度 + 1（1-based）。
const WORKER_GROUP_PREFIX = "stepvoke-worker-";

export function scopeWorkerGroupIdsByProject(db: DatabaseSync): void {
  // 'stepvoke-worker-'.length = 16，substr(x, 17) 剥掉前缀。
  const statements = [
    `UPDATE task_group_members
     SET group_id = 'stepvoke-worker-' || (SELECT g.project_id FROM task_groups g WHERE g.group_id = task_group_members.group_id) || '-' || substr(group_id, 17)
     WHERE group_id LIKE 'stepvoke-worker-%'
       AND instr(substr(group_id, 17), '-wkr-') = 0
       AND (SELECT g.project_id FROM task_groups g WHERE g.group_id = task_group_members.group_id) IS NOT NULL`,
    `UPDATE task_group_view_node_orders
     SET node_key = 'stepvoke-worker-' || (SELECT g.project_id FROM task_groups g WHERE g.group_id = node_key) || '-' || substr(node_key, 17)
     WHERE node_type = 'group' AND node_key LIKE 'stepvoke-worker-%'
       AND instr(substr(node_key, 17), '-wkr-') = 0
       AND (SELECT g.project_id FROM task_groups g WHERE g.group_id = node_key) IS NOT NULL`,
    `UPDATE task_groups
     SET group_id = 'stepvoke-worker-' || project_id || '-' || substr(group_id, 17)
     WHERE group_id LIKE 'stepvoke-worker-%' AND project_id IS NOT NULL
       AND instr(substr(group_id, 17), '-wkr-') = 0`,
  ];
  const own = !db.isTransaction;
  if (own) db.exec("BEGIN IMMEDIATE");
  // task_group_members 对 task_groups 有真实 FK（node:sqlite 默认 foreign_keys=ON），父子表
  // 无论谁先改，逐条 UPDATE 都会短暂违反引用；defer 到 COMMIT 统一检查（事务内有效）。
  db.exec("PRAGMA defer_foreign_keys = ON");
  try {
    for (const sql of statements) db.exec(sql);
  } catch (error) {
    if (own) db.exec("ROLLBACK");
    throw error;
  }
  if (own) db.exec("COMMIT");
}

// 供测试/诊断核对：前缀长度契约（substr 起点依赖它，改前缀必须同步改 substr 起点）。
export const WORKER_GROUP_PREFIX_LENGTH = WORKER_GROUP_PREFIX.length;
