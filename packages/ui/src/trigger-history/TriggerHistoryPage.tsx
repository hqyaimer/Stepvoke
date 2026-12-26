import { useMemo } from "react";
import { RefreshCw, Zap } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { useStepvokeIntl } from "@/i18n/IntlProvider.js";
import { formatTaskRelativeTime } from "@/lib/taskListItemPresentation.js";
import { useGlobalTaskList } from "@/hooks/useGlobalTaskList.js";
import {
  groupTriggerEntriesByOwner,
  useTriggerSnapshots,
  type TriggerSidebarEntry,
} from "@/project-sidebar/useTriggerSnapshots.js";
import { useTabStore } from "@/store/TabStoreProvider.js";
import { isWorkspaceTab, type WorkspaceTabState } from "@/store/tabStore.js";
import { selectTriggerSessions } from "./selectTriggerSessions.js";

/**
 * 触发记录整页主视图（2026-12-21，docs/trigger-system.md「触发记录整页视图」节）。
 *
 * 入口：侧栏触发器文件夹中「无绑定会话」的条目（fixed 档每次投递开新会话 / 从未触发 /
 * system 对账轮 newSessionPerDelivery）。页面按触发器（组条目按成员并集）过滤任务列表
 * 中由它创建的会话（cronAutomationId / creationOrigin.ref 双判据，零新增持久化，对
 * 存量会话即刻生效）；点击记录跳对应会话（onOpenSession → handleSelectTaskInChat，
 * 主视图切回聊天页，页面留在导航历史里可后退返回）。样式纪律见 reference/ZCode/DESIGN.md
 * （text-ui-* 字号轴、行贴行密度）。
 */

function findEntryById(
  entriesByOwner: Map<string, TriggerSidebarEntry[]>,
  entryId: string | null,
): TriggerSidebarEntry | undefined {
  if (!entryId) return undefined;
  for (const entries of entriesByOwner.values()) {
    const hit = entries.find((entry) => entry.id === entryId);
    if (hit) return hit;
  }
  return undefined;
}

/** liveStatus → 行首状态点语义色（与会话行的运行态点同族；completed 视为空闲灰）。 */
function statusDotClass(liveStatus: string | undefined): string {
  switch (liveStatus) {
    case "running":
      return "bg-success";
    case "waiting":
      return "bg-warning";
    case "error":
      return "bg-destructive";
    default:
      return "bg-foreground-subtlest";
  }
}

function statusDotLabelId(liveStatus: string | undefined): string {
  switch (liveStatus) {
    case "running":
      return "triggerHistory.status.running";
    case "waiting":
      return "triggerHistory.status.waiting";
    case "error":
      return "triggerHistory.status.error";
    default:
      return "triggerHistory.status.idle";
  }
}

export function TriggerHistoryPage({
  workspacePath,
  workspaceIdentity,
  triggerEntryId,
  onOpenSession,
}: {
  workspacePath: string;
  workspaceIdentity?: string;
  /** 目标条目 id（触发器或组条目）；条目被伪删除后回退为 id 兜底渲染。 */
  triggerEntryId: string | null;
  /** 记录点击 → 打开对应会话（导航回 chat 主视图）。 */
  onOpenSession: (taskId: string) => void;
}) {
  const { intl } = useStepvokeIntl();
  // 触发器运行时快照：头部条目信息（名称/状态徽章/组员数）现查；条目被伪删除后
  // 查不到 → 头部回退显示 id，记录列表仍按 ref 过滤（数据不受投影影响）。
  const triggers = useTriggerSnapshots(workspacePath);
  const entry = useMemo(
    () => findEntryById(groupTriggerEntriesByOwner(triggers.snapshot), triggerEntryId),
    [triggers.snapshot, triggerEntryId],
  );
  // 过滤判据的 id 集合：组条目按成员触发器并集（创建的会话 ref 是成员 id 不是组 id）。
  const entryIds = useMemo(
    () =>
      new Set<string>(
        entry?.kind === "group" ? (entry.memberTriggerIds ?? []) : entry ? [entry.id] : [],
      ),
    [entry],
  );
  // 任务行集合：复用全局任务列表共享订阅（TaskSearchDialog/WorkspaceHeaderSections 同源；
  // 本工作区单 scope，kind "all" 含 pinned/archived，历史不因归档丢失）。当前工作区 tab
  // 从 tab store 现查，页面自包含、不需要 App 穿参。
  const workspaceTab = useTabStore((state) =>
    state.tabs
      .filter((candidate): candidate is WorkspaceTabState => isWorkspaceTab(candidate))
      .find(
        (candidate) =>
          candidate.workspacePath === workspacePath &&
          (candidate.workspaceIdentity ?? undefined) === workspaceIdentity,
      ),
  );
  const taskList = useGlobalTaskList({
    kind: "all",
    workspaceTabs: workspaceTab ? [workspaceTab] : [],
    sortBy: "created",
    searchQuery: "",
    expanded: true,
    collapsedLimit: 0,
  });
  const sessions = useMemo(
    () => selectTriggerSessions(taskList.items, entryIds),
    [taskList.items, entryIds],
  );

  return (
    <div className="flex h-full min-h-0 flex-col" data-trigger-history-page={workspacePath}>
      {/* 工具条（flow-board 同款版式）：标题 + 条目名 + 记录数 + 刷新。 */}
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2">
        <h2 className="flex min-w-0 items-center gap-1.5 text-ui-base font-medium">
          <Zap aria-hidden="true" className="size-3.5 shrink-0 text-foreground-subtle" />
          <span className="shrink-0">{intl.formatMessage({ id: "triggerHistory.title" })}</span>
          <span className="truncate text-foreground-subtle">
            {entry?.name ?? triggerEntryId ?? ""}
          </span>
        </h2>
        <span className="shrink-0 text-ui-xs text-foreground-subtlest">
          {intl.formatMessage({ id: "triggerHistory.count" }, { count: String(sessions.length) })}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {taskList.loading ? (
            <RefreshCw className="size-3.5 animate-spin text-foreground-subtlest" />
          ) : null}
          <button
            type="button"
            onClick={() => void taskList.refresh()}
            className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-ui-xs text-foreground-subtle hover:bg-surface-hover"
          >
            <RefreshCw aria-hidden="true" className="size-3" />
            {intl.formatMessage({ id: "triggerHistory.refresh" })}
          </button>
        </div>
      </div>

      {/* 记录列表：行贴行密度（与会话行一致），点击整行跳会话。 */}
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
        {sessions.length === 0 ? (
          <div className="p-6 text-ui-sm text-foreground-subtle">
            {taskList.loading
              ? intl.formatMessage({ id: "triggerHistory.loading" })
              : entry === undefined && triggerEntryId !== null
                ? intl.formatMessage({ id: "triggerHistory.unknownEntry" })
                : intl.formatMessage({ id: "triggerHistory.empty" })}
            {!taskList.loading && entry !== undefined ? (
              <div className="mt-1 text-ui-xs text-foreground-subtlest">
                {intl.formatMessage({ id: "triggerHistory.emptyHint" })}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col pb-3">
            {sessions.map((task) => {
              const createdMs = task.createdAt;
              const activityLabel = formatTaskRelativeTime(task.updatedAt, intl);
              return (
                <button
                  key={task.taskId}
                  type="button"
                  data-testid={`trigger-history-record-${task.taskId}`}
                  onClick={() => onOpenSession(task.taskId)}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-2 px-4 py-1.5 text-left text-ui-sm",
                    "hover:bg-surface-hover",
                  )}
                >
                  <span
                    aria-hidden="true"
                    title={intl.formatMessage({ id: statusDotLabelId(task.liveStatus) })}
                    className={cn("size-1.5 shrink-0 rounded-full", statusDotClass(task.liveStatus))}
                  />
                  <span className="min-w-0 flex-1 truncate">{task.title}</span>
                  <span className="shrink-0 text-ui-xs text-foreground-subtlest">
                    {intl.formatMessage({ id: "triggerHistory.created" })}
                    {formatTaskRelativeTime(createdMs, intl)}
                    {" · "}
                    {intl.formatMessage({ id: "triggerHistory.active" })}
                    {activityLabel}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
