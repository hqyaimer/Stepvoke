import type { StepvokeTaskGroupColor } from "@/project-sidebar/grouped/types.js";

import { Bot, Hash, UserRound, type LucideIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { isMainAgentGroupId, isPartnerGroupId, isWorkerGroupId } from "@stepvoke/shared";
import { TASK_GROUP_COLOR_CLASS } from "@/project-sidebar/grouped/types.js";

/**
 * 组头像图标（2026-12-14 用户裁决）：主智能体与 worker 组统一机器人；用户代理组人形——
 * 与主智能体视觉区分（此前 partner 组回落 "#"，用户实测指出与主智能体同图标）。未分组
 * 伪组与其余用户自建组保持默认 "#"。
 */
function groupAvatarIcon(groupId: string): LucideIcon | undefined {
  if (isPartnerGroupId(groupId)) return UserRound;
  return isMainAgentGroupId(groupId) || isWorkerGroupId(groupId) ? Bot : undefined;
}

/**
 * 组色标：彩色圆 + 组图标。默认 "#"（用户组）；主智能体与 worker 组传 icon=Bot
 * （2026-11-16 裁决：编制内智能体统一机器人图标，颜色圈兼做改色入口保持不变）。
 */
function TaskGroupColorMark({
  color,
  icon: Icon = Hash,
}: {
  color: StepvokeTaskGroupColor;
  icon?: LucideIcon;
}) {
  return (
    <span
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-full",
        TASK_GROUP_COLOR_CLASS[color],
      )}
    >
      <Icon className="size-3" />
    </span>
  );
}

function TaskGroupColorDot({ color }: { color: StepvokeTaskGroupColor }) {
  return <span className={cn("size-2.5 shrink-0 rounded-full", TASK_GROUP_COLOR_CLASS[color])} />;
}

export { groupAvatarIcon, TaskGroupColorDot, TaskGroupColorMark };
