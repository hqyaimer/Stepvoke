import type { StepvokeGroupedTaskViewNode } from "@/project-sidebar/grouped/types.js";
import type { CSSProperties } from "react";

import { useStepvokeIntl } from "@/i18n/IntlProvider.js";
import { TaskGroupColorMark } from "@/project-sidebar/grouped/colors.js";
import { getTaskGroupDisplayTitle } from "@/project-sidebar/grouped/group-title.js";

type GroupNode = Extract<StepvokeGroupedTaskViewNode, { type: "group" }>;

function GroupDragOverlay({
  node,
  viewerPersonId,
  className,
  style,
}: {
  node: GroupNode;
  /** 当前观看者 personId（成员角色才传）：本人用户代理组标题覆盖为「用户代理」。 */
  viewerPersonId?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const { intl } = useStepvokeIntl();
  // cron 在存储层使用 `cron` 占位名；拖拽浮层曾绕过普通 header 的本地化逻辑，
  // 导致拖动时从“定时任务”闪回内部值。三种 header 统一走同一个标题格式化入口。
  // 用户代理组本人视图覆盖（2026-12-14 用户裁决）与 GroupItem/sticky header 同口径。
  const displayTitle = getTaskGroupDisplayTitle(node.group, {
    cron: intl.formatMessage({ id: "taskGroup.cronGroupName" }),
    offPeak: intl.formatMessage({ id: "offPeak.sidebar.groupTitle" }),
    ...(viewerPersonId
      ? {
          partnerSelfTitle: intl.formatMessage({ id: "taskGroup.partnerAgent" }),
          viewerPersonId,
        }
      : {}),
  });

  return (
    <div className={className} style={style}>
      <div className="pointer-events-none flex h-8 cursor-grabbing items-center gap-1 rounded-lg border border-border bg-background pl-1.5 pr-1 text-ui-base text-foreground shadow-lg">
        <TaskGroupColorMark color={node.group.color} />
        <span className="min-w-0 flex-1 truncate px-1">{displayTitle}</span>
        <span className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-tag/50 px-1.5 py-0.5 text-ui-sm font-medium leading-none text-foreground-subtle">
          {node.tasks.length}
        </span>
      </div>
    </div>
  );
}

export { GroupDragOverlay };
