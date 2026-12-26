import type { ProjectTask, TaskGroupStructure } from "@/project-sidebar/contract.js";

/**
 * 成员任务收敛（2026-12-14 用户裁决，specs/multi-user.md §6.1 / specs/partner-agents.md
 * §5 可见树）。两段过滤，均只作用于成员角色（机主全量视图零回归）：
 *
 * ①未分组桶恒收敛——未分组是机主组织态的残留桶，成员未勾选任何可见智能体时其他人的
 * 会话不该出现在成员侧栏。组内会话已由 host scoping 按可见组收敛，这里放行组内任务与
 * 本人相关会话（relatedUserIds 创建者/直接发言人台账）；无关会话隐藏，空桶自动不渲染。
 *
 * ②自有用户代理会话按发言收敛——用户代理会话（partnerPersonId 章即本人）在成员首条
 * 消息发出（relatedUserIds 记账）前不渲染行：首连是空组，组头「新建对话」经路由复用
 * 直连既有用户代理会话，发了言才以真实标题出现在侧栏（2026-12-14 用户裁决「刚进来
 * 不应该有个新任务会话，直接空会话就好了」）。两段过滤同规则——「与我相关」不再豁免
 * 自有组，未发言时切换态同样是空组。
 */
export function filterMemberScopedTasks(params: {
  tasks: ProjectTask[];
  structure: TaskGroupStructure;
  personId: string;
}): ProjectTask[] {
  const groupedTaskIds = new Set(params.structure.members.map((member) => member.taskId));
  return params.tasks.filter((task) => {
    if (task.partnerPersonId === params.personId) {
      return task.relatedUserIds?.includes(params.personId) === true;
    }
    return (
      groupedTaskIds.has(task.taskId) || task.relatedUserIds?.includes(params.personId) === true
    );
  });
}

export function filterMemberRelatedTasks(params: {
  tasks: ProjectTask[];
  personId: string;
}): ProjectTask[] {
  return params.tasks.filter(
    (task) => task.relatedUserIds?.includes(params.personId) === true,
  );
}

/**
 * 成员归属判定（2026-12-18 机主过滤，specs/multi-user.md §6.1 机主段）：带
 * partnerPersonId 章的会话 = 成员名下会话（用户代理 + 成员私有/派发 worker 会话）。
 * 批 4 输入门收口后成员只能在自己名下会话发言，relatedUserIds 记账必然伴随归属章，
 * 故归属章一项即完整判据（「成员发过言的共享会话」形态已不存在）。
 */
export function isMemberAttributedTask(
  task: Pick<ProjectTask, "partnerPersonId">,
): boolean {
  return task.partnerPersonId != null;
}

/**
 * 机主「只看自己的会话」过滤（2026-12-18，specs/multi-user.md §6.1 机主段）：切换按钮
 * 激活时隐藏全部成员归属会话，master/worker/触发器等机主侧会话保持原样。与成员过滤
 * （上方两函数）共用同一 meta 数据面，机主全量视图在未激活时零回归。
 */
export function filterOwnerOwnTasks(params: { tasks: ProjectTask[] }): ProjectTask[] {
  return params.tasks.filter((task) => !isMemberAttributedTask(task));
}
