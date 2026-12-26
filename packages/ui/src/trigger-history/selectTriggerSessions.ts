import type { StepvokeTaskMeta } from "@stepvoke/shared";

/**
 * 触发记录的数据判据（2026-12-21，docs/trigger-system.md「触发记录整页视图」节）。
 *
 * 触发器投递创建的会话带两处同值身份：tasks-index 的 cron_automation_id 列（投递复用
 * automationId 参数位，P3 dispatchTriggerRun）与 creationOrigin{kind:"trigger", ref}
 * （P2.5 起 sticky 镜像进 meta_json——cronAutomationId 列可能被后续 meta 刷新清掉，
 * creationOrigin 是权威）。判据与 host 侧任务组准入同一套
 * （packages/services/src/task-groups/repository.ts 的 triggerRef 推导），客户端只读
 * 过滤，不新增任何持久化。组条目按成员触发器 id 并集过滤（创建的会话 ref 是成员
 * 触发器 id，不是组 id）。
 */
export function isSessionCreatedByTrigger(task: StepvokeTaskMeta, triggerIds: ReadonlySet<string>) {
  if (triggerIds.size === 0) return false;
  if (task.cronAutomationId && triggerIds.has(task.cronAutomationId)) return true;
  return (
    task.creationOrigin?.kind === "trigger" &&
    task.creationOrigin.ref !== undefined &&
    triggerIds.has(task.creationOrigin.ref)
  );
}

/**
 * 从任务行集合中选出该触发器（或组条目成员）创建的会话，按创建时间倒序（最新投递
 * 在最前）。同 taskId 去重（跨 source 聚合路径可能带回同一行）。
 */
export function selectTriggerSessions<T extends StepvokeTaskMeta>(
  tasks: readonly T[],
  triggerIds: ReadonlySet<string>,
): T[] {
  const byTaskId = new Map<string, T>();
  for (const task of tasks) {
    if (!isSessionCreatedByTrigger(task, triggerIds)) continue;
    const existing = byTaskId.get(task.taskId);
    if (!existing || existing.updatedAt < task.updatedAt) byTaskId.set(task.taskId, task);
  }
  return Array.from(byTaskId.values()).sort(
    (left, right) => right.createdAt - left.createdAt || right.updatedAt - left.updatedAt,
  );
}
