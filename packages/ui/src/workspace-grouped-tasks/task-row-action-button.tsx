import type { MouseEvent, ReactNode } from "react";
import { Button } from "@/components/ui/button.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";

function TaskRowActionButton({
  label,
  children,
  className,
  onClick,
  showTooltip = false,
  disabledReason,
  testId,
  ariaPressed,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  showTooltip?: boolean;
  disabledReason?: string;
  testId?: string;
  /** 切换型按钮的激活态语义（会话过滤切换等）；缺席 = 普通动作按钮。 */
  ariaPressed?: boolean;
}) {
  const button = (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={className}
      disabled={Boolean(disabledReason)}
      data-testid={testId}
      {...(ariaPressed !== undefined ? { "aria-pressed": ariaPressed } : {})}
      onMouseDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        // 动作钮都嵌在可点的行（任务行/项目行）里，click 不拦会冒泡到整行 onClick：
        // 「打开消息总览」这类切主视图的动作先被行选中同步切回 chat 当帧覆盖掉，
        // 真机表现即「点了没反应」（2026-12-15 实测复现）。mousedown/pointerdown
        // 已拦，click 补齐；既有动作里 TaskListItem 的文件钮也早已手动拦了同一事件。
        event.stopPropagation();
        if (!disabledReason) {
          onClick(event);
        }
      }}
      aria-label={label}
    >
      {children}
    </Button>
  );
  if (!showTooltip) {
    return button;
  }
  return (
    <ControlHintTooltip title={disabledReason ?? label} side="top" sideOffset={2}>
      {/* 本地 absolute tooltip 会被分组折叠容器的 overflow-hidden 裁剪；
          使用可接收指针的真实 trigger 包裹 disabled button，再由共享 Portal 渲染提示。 */}
      <span className="inline-flex shrink-0">{button}</span>
    </ControlHintTooltip>
  );
}

export { TaskRowActionButton };
