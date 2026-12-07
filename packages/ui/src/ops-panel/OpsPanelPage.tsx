import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  TID_OPS_PANEL_DETAIL,
  TID_OPS_PANEL_LIST,
  TID_OPS_PANEL_ROOT,
} from "@robindone/shared/test-ids";
import type { OpsPanelEntry, ProgressEntry } from "@robindone/shared";
import { Button } from "@/components/ui/button.js";
import { useRobinDoneIntl } from "@/i18n/IntlProvider.js";
import { buildChangeSummaryFilePreviewSource } from "@/messageChangeSummaryPreview.js";
import type { CodeViewerSource } from "@/lib/codeViewer.js";
import { ReviewDialog } from "./ReviewDialog.js";
import { groupOpsPanelEntries, useOpsPanelView } from "./useOpsPanelView.js";

/**
 * 运营面板整页视图（v2 2026-11-30 重定位：进度/审核/反馈 三 tab，
 * specs/requirements-approval-feedback-panel.md）：
 * - 三个 tab 直排顶部，进度置首且默认选中（只读概览作落地页）；激活态用下划线
 *   强区分（2026-11-24 用户实测"看不出切换了"的教训，沿用 ghost+bg-selected）；
 *   v1 的需求 tab 随需求退役删除、审批 tab 重定位为审核；
 * - 审核：条目为宽度 100% 的单行，**点击弹窗**（一次提审 = 内容包多项清单，弹窗内
 *   逐项判定，specs §6）——不再是行内展开的单卡批准/驳回；串行唤醒队列落在条目行
 *   徽标（唤醒中 / 排队中）；纯看板 + 决策面（2026-11-24 用户裁决"对话代录"）：
 *   录入走对话——用户直接告诉 master，由 master 落账；面板只剩逐项判定；
 * - 反馈：行内展开详情（代录角标 / 分诊备注只读）；录入同样走对话；
 * - 进度：时间正序里程碑台账（顶=初始化，底=最新），master 独占维护、用户纯只读
 *   （specs/progress-ledger.md 权限矩阵）。打开/新数据自动滚到底，滚动离底浮出
 *   "回到最新"。links 可点击在右栏打开文件预览。条目无任何编辑/删除痕迹标记。
 */

type PanelTab = "progress" | "review" | "feedback";

const TAB_TITLE_IDS: Record<PanelTab, string> = {
  progress: "opsPanel.tab.progress",
  review: "opsPanel.tab.review",
  feedback: "opsPanel.tab.feedback",
};

const STATUS_LABEL_IDS: Record<string, string> = {
  submitted: "opsPanel.status.submitted",
  processed: "opsPanel.status.processed",
  pending_review: "opsPanel.status.pendingReview",
  approved: "opsPanel.status.approved",
  partially_rejected: "opsPanel.status.partiallyRejected",
  rejected: "opsPanel.status.rejected",
};

/** 进度 links 打开：相对路径拼到 workspace 根（绝对/UNC 原样），右栏 code-viewer 预览。 */
function openProgressLink(
  link: string,
  workspacePath: string,
  onOpenCodeViewer: (source: CodeViewerSource) => void,
): void {
  const isAbsolute =
    /^[a-zA-Z]:[\\/]/.test(link) || link.startsWith("/") || link.startsWith("\\\\");
  onOpenCodeViewer(
    buildChangeSummaryFilePreviewSource({
      path: isAbsolute ? link : `${workspacePath.replace(/[\\/]+$/, "")}/${link}`,
      relativePath: link,
      workspacePath,
    }),
  );
}

export function OpsPanelPage(props: {
  workspacePath: string | null;
  /** 进度 links / 审核媒体 打开：右栏 code-viewer（装配面注入；缺席时降级为纯文本）。 */
  onOpenCodeViewer?: (source: CodeViewerSource) => void;
}) {
  const { intl } = useRobinDoneIntl();
  // hook 自含（三路合并刷新 + 写动作），装配面只传 workspacePath——避免在巨型 Shell
  // 组件里追加 hook 依赖；服务缺席（旧 wire/测试 double）渲染不可用空态。
  const { view, progress, error, available, actions } = useOpsPanelView(props.workspacePath);
  const [tab, setTab] = useState<PanelTab>("progress");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // 审核弹窗：待审条目可逐项判定；已判定条目只读回看。
  const [reviewDialogEntryId, setReviewDialogEntryId] = useState<string | null>(null);
  const grouped = groupOpsPanelEntries(view.entries);
  const entries = tab === "progress" ? [] : grouped[tab];
  const tabCount = (candidate: PanelTab): number =>
    candidate === "progress" ? progress.length : grouped[candidate].length;
  // 队列徽标：串行唤醒队列（specs §3）不再单设消息框，按条目 id 挂徽标。
  const pendingIds = new Set(view.queue.pendingIds);
  // 进度 tab 的自动定位最新：打开 tab / 新条目到达时滚到底部；离底浮出"回到最新"。
  const listRef = useRef<HTMLDivElement | null>(null);
  const [nearBottom, setNearBottom] = useState(true);
  useEffect(() => {
    if (tab !== "progress") return;
    const el = listRef.current;
    if (el !== null) el.scrollTop = el.scrollHeight;
    setNearBottom(true);
  }, [tab, progress.length]);
  const scrollToLatest = () => {
    const el = listRef.current;
    if (el !== null) el.scrollTop = el.scrollHeight;
    setNearBottom(true);
  };
  const statusLabel = (entry: OpsPanelEntry): string => {
    const status = STATUS_LABEL_IDS[entry.status];
    return status !== undefined ? intl.formatMessage({ id: status }) : entry.status;
  };
  const reviewDialogEntry =
    grouped.review.find((entry) => entry.id === reviewDialogEntryId) ?? null;
  // 进度条目展开详情（specs/progress-ledger.md §6）：body、links（可点击）、编号与
  // 记录者；无任何编辑/删除痕迹标记。
  const renderProgressList = () =>
    progress.length === 0 ? (
      <p className="py-10 text-center text-ui-caption text-muted-foreground">
        {intl.formatMessage({ id: "opsPanel.progress.empty" })}
      </p>
    ) : (
      progress.map((entry: ProgressEntry) => {
        const expanded = entry.id === expandedId;
        return (
          <div key={entry.id} className="border-b border-border/40 last:border-b-0">
            <button
              type="button"
              onClick={() => setExpandedId(expanded ? null : entry.id)}
              className="flex w-full items-center gap-2 px-2 py-2.5 text-left hover:bg-muted/60"
              aria-expanded={expanded}
            >
              {expanded ? (
                <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              <span className="w-24 shrink-0 text-ui-xs text-muted-foreground">
                {entry.createdAt.slice(0, 10)}
              </span>
              <span className="flex-1 truncate text-ui-sm text-foreground">{entry.title}</span>
              {entry.createdBy === "system" ? (
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-ui-xs text-muted-foreground">
                  {intl.formatMessage({ id: "opsPanel.progress.badge.system" })}
                </span>
              ) : null}
            </button>
            {expanded ? (
              <div className="flex flex-col gap-2 px-2 pb-3 pl-8">
                {entry.body !== undefined ? (
                  <p className="whitespace-pre-wrap text-ui-sm text-foreground">{entry.body}</p>
                ) : null}
                {entry.links !== undefined && entry.links.length > 0 ? (
                  <div className="flex flex-col gap-1">
                    <span className="text-ui-xs text-muted-foreground">
                      {intl.formatMessage({ id: "opsPanel.progress.detail.links" })}
                    </span>
                    {entry.links.map((link) =>
                      props.onOpenCodeViewer !== undefined && props.workspacePath !== null ? (
                        <button
                          key={link}
                          type="button"
                          className="break-all text-left text-ui-xs text-primary hover:underline"
                          onClick={() =>
                            openProgressLink(
                              link,
                              props.workspacePath as string,
                              props.onOpenCodeViewer!,
                            )
                          }
                        >
                          {link}
                        </button>
                      ) : (
                        <span key={link} className="break-all text-ui-xs text-muted-foreground">
                          {link}
                        </span>
                      ),
                    )}
                  </div>
                ) : null}
                <p className="text-ui-xs text-muted-foreground">
                  {entry.id} · {entry.createdBy}
                </p>
              </div>
            ) : null}
          </div>
        );
      })
    );
  if (!available) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <p className="text-ui-caption text-muted-foreground">
          {intl.formatMessage({ id: "opsPanel.unavailable" })}
        </p>
      </div>
    );
  }
  return (
    <div data-testid={TID_OPS_PANEL_ROOT} className="relative flex h-full min-h-0 flex-col">
      {/* 三个 tab 直排顶部（ghost 按钮样式，2026-11-24 第三轮裁决；进度置首）。 */}
      <div className="flex shrink-0 items-center gap-1 border-b border-border/50 pb-2">
        {(Object.keys(TAB_TITLE_IDS) as PanelTab[]).map((candidate) => {
          const active = candidate === tab;
          return (
            <Button
              key={candidate}
              variant="ghost"
              size="sm"
              className={`gap-1.5 ${active ? "bg-selected text-foreground" : "text-muted-foreground"}`}
              aria-pressed={active}
              onClick={() => {
                setTab(candidate);
                setExpandedId(null);
                setReviewDialogEntryId(null);
              }}
            >
              {intl.formatMessage({ id: TAB_TITLE_IDS[candidate] })}
              <span className="text-ui-xs">{tabCount(candidate)}</span>
            </Button>
          );
        })}
      </div>
      {/* 读取失败显式呈现（2026-11-24 实测教训）：失败与真空列表的渲染不可混淆——
          否则一次瞬时服务错误就表现为"条目全消失"，无法与数据问题区分。 */}
      {error !== null ? <p className="shrink-0 pt-1 text-ui-xs text-destructive">{error}</p> : null}
      {/* 条目列表：宽度 100% 的单行（审核点击弹窗，反馈行内展开）。进度 tab 另有
          滚动监听（离底检测 → 回到最新按钮）。 */}
      <div
        ref={listRef}
        data-testid={TID_OPS_PANEL_LIST}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto pt-2 [scrollbar-gutter:stable]"
        onScroll={(event) => {
          const el = event.currentTarget;
          setNearBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 48);
        }}
      >
        {tab === "progress" ? (
          renderProgressList()
        ) : entries.length === 0 ? (
          // 空态 = 引导到正确入口（2026-11-24 用户裁决"对话代录"：表单退役，录入走
          // 对话；审核包由 master 打包送审）。
          <p className="py-10 text-center text-ui-caption text-muted-foreground">
            {intl.formatMessage({
              id: tab === "review" ? "opsPanel.list.hintReview" : "opsPanel.list.hintFeedback",
            })}
          </p>
        ) : (
          entries.map((entry) => {
            const expanded = entry.id === expandedId;
            const onBehalf = entry.recordedBy === "master" && entry.author === "user";
            const clickable = entry.kind === "review";
            return (
              <div key={entry.id} className="border-b border-border/40 last:border-b-0">
                <button
                  type="button"
                  onClick={() => {
                    if (clickable) {
                      // 审核包点击弹窗（specs §6）；行内展开只留给反馈。
                      setReviewDialogEntryId(entry.id);
                      setExpandedId(null);
                      return;
                    }
                    setExpandedId(expanded ? null : entry.id);
                  }}
                  className="flex w-full items-center gap-2 px-2 py-2.5 text-left hover:bg-muted/60"
                  aria-expanded={clickable ? undefined : expanded}
                >
                  {!clickable ? (
                    expanded ? (
                      <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                    )
                  ) : null}
                  <span className="w-20 shrink-0 text-ui-xs text-muted-foreground">{entry.id}</span>
                  <span className="flex-1 truncate text-ui-sm text-foreground">{entry.title}</span>
                  {view.queue.inFlightId === entry.id ? (
                    <span className="shrink-0 rounded-full bg-selected px-2 py-0.5 text-ui-xs text-foreground">
                      {intl.formatMessage({ id: "opsPanel.badge.inFlight" })}
                    </span>
                  ) : pendingIds.has(entry.id) ? (
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-ui-xs text-muted-foreground">
                      {intl.formatMessage({ id: "opsPanel.badge.pending" })}
                    </span>
                  ) : null}
                  <span className="shrink-0 text-ui-xs text-muted-foreground">
                    {statusLabel(entry)}
                  </span>
                </button>
                {expanded ? (
                  <div
                    data-testid={TID_OPS_PANEL_DETAIL}
                    className="flex flex-col gap-2 px-2 pb-3 pl-8"
                  >
                    <p className="whitespace-pre-wrap text-ui-sm text-foreground">{entry.body}</p>
                    <p className="text-ui-xs text-muted-foreground">
                      {intl.formatMessage({ id: "opsPanel.detail.author" })}: {entry.author}
                      {onBehalf ? (
                        <span className="ml-2 rounded-full bg-muted px-2 py-0.5">
                          {intl.formatMessage({ id: "opsPanel.badge.onBehalf" })}
                        </span>
                      ) : null}
                    </p>
                    {entry.note !== undefined ? (
                      <p className="text-ui-xs text-muted-foreground">
                        {intl.formatMessage({ id: "opsPanel.detail.note" })}: {entry.note}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
      {/* 回到最新（进度 tab 离底时浮出；spec §6"自动定位最新"）。 */}
      {tab === "progress" && !nearBottom && progress.length > 0 ? (
        <Button
          size="sm"
          variant="outline"
          className="absolute bottom-4 right-4 shadow-md"
          onClick={scrollToLatest}
        >
          {intl.formatMessage({ id: "opsPanel.progress.backToLatest" })}
        </Button>
      ) : null}
      {/* 审核弹窗（待审逐项判定 / 已判定只读回看）。判定提交走 actions.decideReview。 */}
      {reviewDialogEntry?.kind === "review" && props.workspacePath !== null ? (
        <ReviewDialog
          entry={reviewDialogEntry}
          workspacePath={props.workspacePath}
          open={reviewDialogEntryId !== null}
          onOpenChange={(next) => {
            if (!next) setReviewDialogEntryId(null);
          }}
          onOpenCodeViewer={props.onOpenCodeViewer}
          onSubmit={async (decisions, note) => {
            await actions.decideReview(reviewDialogEntry.id, decisions, note);
          }}
        />
      ) : null}
    </div>
  );
}
