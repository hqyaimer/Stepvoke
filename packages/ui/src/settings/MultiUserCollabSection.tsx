// 多用户协同页（2026-12-21 用户裁决，specs/multi-user.md §4 / specs/partner-agents.md §7）：
// 自局域网远控页拆出的独立设置分区——用户管理（成员/专属链接/白名单/可见智能体）+ 对账
// 周期（含每项目最近同步时间）两块；LAN 连接开关留在局域网远控页。成员能力依赖 LAN 服务器，
// 未启用时给前置提示（开关在本页不重复提供，指回局域网远控页）。
import { useStepvokeIntl } from "@/i18n/IntlProvider.js";
import { SettingsGroupCard, SettingsRow } from "@/settings/SettingsPageParts.js";
import {
  LanRemoteControlPersonsCard,
} from "@/settings/LanRemoteControlPersonsCard.js";
import { ReconcileScheduleCard } from "@/settings/ReconcileScheduleCard.js";
import type {
  AgentReconcileSchedule,
  LanRemoteControlMemberVisibleAgents,
} from "@stepvoke/shared";

export function MultiUserCollabSection({
  enabled,
  memberVisibleAgents,
  agentReconcileSchedules,
  onMemberVisibleAgentsChange,
  onReconcileSchedulesChange,
}: {
  /** LAN 服务器启用态（成员注册表/专属链接的承载面）。 */
  enabled: boolean;
  memberVisibleAgents: LanRemoteControlMemberVisibleAgents | undefined;
  agentReconcileSchedules: Record<string, AgentReconcileSchedule> | undefined;
  onMemberVisibleAgentsChange: (next: LanRemoteControlMemberVisibleAgents) => Promise<void>;
  onReconcileSchedulesChange: (next: Record<string, AgentReconcileSchedule>) => Promise<void>;
}) {
  const { intl } = useStepvokeIntl();
  if (!enabled) {
    return (
      <SettingsGroupCard>
        <SettingsRow
          controlLayout="wide"
          label={intl.formatMessage({ id: "settings.multiUserCollab.title" })}
          description={intl.formatMessage({
            id: "settings.multiUserCollab.disabledHint",
          })}
          control={<span />}
        />
      </SettingsGroupCard>
    );
  }
  return (
    <>
      <LanRemoteControlPersonsCard
        enabled={enabled}
        memberVisibleAgents={memberVisibleAgents}
        onMemberVisibleAgentsChange={onMemberVisibleAgentsChange}
      />
      <ReconcileScheduleCard
        agentReconcileSchedules={agentReconcileSchedules}
        onReconcileSchedulesChange={onReconcileSchedulesChange}
      />
    </>
  );
}
