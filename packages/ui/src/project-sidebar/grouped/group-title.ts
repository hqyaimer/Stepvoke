import {
  CRON_DEFAULT_GROUP_ID,
  MAIN_AGENT_GROUP_TITLE,
  OFF_PEAK_DEFAULT_GROUP_ID,
  isMainAgentGroupId,
  isPartnerGroupId,
} from "@stepvoke/shared";
import { UNGROUPED_AGENT_ID } from "@/project-sidebar/grouped/ids.js";

/**
 * 固定组标题按语言环境本地化展示，忽略 DB 里存的占位标题：
 * cron / 闲时是系统全局组；主智能体是项目标配（前缀 + 规范 title 双条件，
 * 用户重命名后以自定义名为准）；未分组是 UI 伪组。
 *
 * 用户代理组（2026-12-14 用户裁决，specs/partner-agents.md §5）：DB 标题存
 * 「用户代理-<成员名>」供机主侧分辨多成员；成员本人视图覆盖为「用户代理」——
 * 判据 = viewerPersonId 命中组 id 尾部编码的 personId（组 id 确定性
 * stepvoke-partner-<projectId>-<personId>）。机主/未传 viewerPersonId 保持 DB 标题。
 */
function getTaskGroupDisplayTitle(
  group: { id: string; title: string },
  localizedSystemTitles: {
    cron: string;
    offPeak: string;
    mainAgent?: string;
    ungrouped?: string;
    /** 成员本人视图的「用户代理」标题（未传时保持 DB 标题）。 */
    partnerSelfTitle?: string;
    /** 当前观看者 personId（成员角色才传；机主不传）。 */
    viewerPersonId?: string;
  },
): string {
  if (group.id === CRON_DEFAULT_GROUP_ID) return localizedSystemTitles.cron;
  if (group.id === OFF_PEAK_DEFAULT_GROUP_ID) return localizedSystemTitles.offPeak;
  if (group.id === UNGROUPED_AGENT_ID) return localizedSystemTitles.ungrouped ?? group.title;
  if (isMainAgentGroupId(group.id) && group.title === MAIN_AGENT_GROUP_TITLE)
    return localizedSystemTitles.mainAgent ?? group.title;
  const viewerPersonId = localizedSystemTitles.viewerPersonId?.trim();
  if (
    isPartnerGroupId(group.id) &&
    viewerPersonId &&
    group.id.endsWith(`-${viewerPersonId}`)
  )
    return localizedSystemTitles.partnerSelfTitle ?? group.title;
  return group.title;
}

export { getTaskGroupDisplayTitle };
