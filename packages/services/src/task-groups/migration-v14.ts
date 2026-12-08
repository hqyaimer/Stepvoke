import type { DatabaseSync } from "node:sqlite";

// 冻结 0014 的只增语义（2026-12-07 RobinDone→Stepvoke 改名，specs/rename-stepvoke-migration.md §3.4）；
// 后续结构调整必须追加迁移，不能跟随运行仓库修改 checksum。
//
// 确定性分组 id 前缀的第二次改写。0011（robinrun- → robindone-）原样不动；本迁移把上一代
// 前缀 robindone- 改写为 stepvoke-。≤v0.0.3 直升的机器先跑 0011 再跑本迁移，两步到位。
// 纯 UPDATE，改写后不再命中 LIKE，天然幂等；同一迁移事务内执行，失败由迁移框架回滚并走
// backup 恢复。
//
// 【冻结区，勿随下次改名 sweep 改动】下面三个前缀常量是已发布迁移的历史事实：
// PREVIOUS_PREFIX / OLDEST_PREFIX 是「被改写的输入」，NEW_PREFIX 是 v0.0.6 的「改写目标」。
// 再改一次名时追加 00xx 新迁移，不要改这里。
//
// 范围说明（对真实数据只读扫描核实）：
// - 0011 的三表：task_groups / task_group_members / task_group_view_node_orders（仅 group 型
//   节点 key；task 型 key 是 JSON([workspaceKey,taskId])，首字符 '[' 不会被前缀 LIKE 命中）；
// - task_group_workspace_bootstraps.group_id：0011 遗漏的表（主智能体组自举台账，group_id
//   可空）。这里把两代历史前缀一并改净，不依赖 0011 是否覆盖过它。
// - task_group_admissions 无 group_id 列，不在范围。
// 数据回填不放这里：自举对账在 TaskIndexRepo.initialize 中进行——迁移先跑、自举后跑，
// 新前缀自举 INSERT OR IGNORE 命中已改写行，不会产生重复组。
export const BRAND_GROUP_PREFIX_RENAME_V2_CHECKSUM_INPUT = "brand-group-prefix-rename-v2";

const OLDEST_PREFIX = "robinrun-";
const PREVIOUS_PREFIX = "robindone-";
const NEW_PREFIX = "stepvoke-";

/** 被改写的历史前缀（任一命中即改写到当前前缀）。 */
const LEGACY_PREFIXES = [OLDEST_PREFIX, PREVIOUS_PREFIX] as const;

export function renameBrandGroupPrefixesV2(db: DatabaseSync): void {
  const statements = [
    "UPDATE task_groups SET group_id = ? || substr(group_id, ?) WHERE group_id LIKE ?",
    "UPDATE task_group_members SET group_id = ? || substr(group_id, ?) WHERE group_id LIKE ?",
    "UPDATE task_group_view_node_orders SET node_key = ? || substr(node_key, ?) WHERE node_type = 'group' AND node_key LIKE ?",
    "UPDATE task_group_workspace_bootstraps SET group_id = ? || substr(group_id, ?) WHERE group_id LIKE ?",
  ];
  const own = !db.isTransaction;
  if (own) db.exec("BEGIN IMMEDIATE");
  // task_group_members 对 task_groups 有真实 FK（node:sqlite 默认 foreign_keys=ON），父子表
  // 无论谁先改，逐条 UPDATE 都会短暂违反引用；defer 到 COMMIT 统一检查（事务内有效）。
  db.exec("PRAGMA defer_foreign_keys = ON");
  try {
    for (const sql of statements) {
      for (const legacy of LEGACY_PREFIXES) {
        db.prepare(sql).run(NEW_PREFIX, legacy.length + 1, `${legacy}%`);
      }
    }
  } catch (error) {
    if (own) db.exec("ROLLBACK");
    throw error;
  }
  if (own) db.exec("COMMIT");
}
