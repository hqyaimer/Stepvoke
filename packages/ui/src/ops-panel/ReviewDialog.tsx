import { useEffect, useMemo, useState } from "react";
import { FileText, Image as ImageIcon, Music, Video } from "lucide-react";
import type { CodeViewerSource } from "@/lib/codeViewer.js";
import { inferImageMediaType, inferMediaPreview } from "@/lib/codeViewer.js";
import type {
  OpsPanelEntry,
  ReviewItem,
  ReviewItemDecision,
  ReviewStatus,
} from "@robindone/shared";
import { Button } from "@/components/ui/button.js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.js";
import { Input } from "@/components/ui/input.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useRobinDoneIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";

/**
 * 审核弹窗（v2 2026-11-30 重定位，specs/requirements-approval-feedback-panel.md §6）：
 * 一次提审 = 内容包多项清单——点击审核条目弹窗查看，逐项给出 通过/驳回 判定（可附
 * 备注），全部项判定后才能提交（判定完整性：UI 禁用 + 服务层拒绝双保险）。已判定
 * 条目以只读模式展示逐项结果。媒体项：image 内联预览（mediaPreviewService）、
 * video/audio 内联播放、"在右栏打开"复用右栏 PreviewPane（onOpenCodeViewer）。
 */

/** 相对路径拼到 workspace 根（绝对/UNC 原样）——进度 links 打开同款规则。 */
function resolveWorkspacePath(workspacePath: string, link: string): string {
  const isAbsolute =
    /^[a-zA-Z]:[\\/]/.test(link) || link.startsWith("/") || link.startsWith("\\\\");
  return isAbsolute ? link : `${workspacePath.replace(/[\\/]+$/, "")}/${link}`;
}

const ITEM_KIND_ICONS: Record<ReviewItem["kind"], typeof ImageIcon> = {
  text: FileText,
  image: ImageIcon,
  video: Video,
  audio: Music,
  file: FileText,
};

interface ItemDecisionState {
  decision: ReviewItemDecision;
  note: string;
}

/** 单个媒体项的内联预览（image 用 <img>，video/audio 用 <video>/<audio>；失败降级为提示）。 */
function ReviewItemMedia(props: { item: ReviewItem; absolutePath: string }) {
  const { item, absolutePath } = props;
  const services = useBaseWorkspaceServices();
  const mediaPreviewService = useMemo(() => services.mediaPreviewService, [services]);
  const [url, setUrl] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    setUrl(null);
    setFailed(false);
    if (item.kind === "image") {
      // 图片走 fileService base64（大小有界，弹窗内联安全）；video/audio 走
      // mediaPreviewService（prepare 返回 local-url / host-range-url / inline）。
      void (async () => {
        try {
          const preview = await services.fileService.readMediaPreview({
            path: absolutePath,
            maxBytes: 8 * 1024 * 1024,
          });
          if (!disposed) {
            setMediaType(preview.mediaType);
            setUrl(`data:${preview.mediaType};base64,${preview.dataBase64}`);
          }
        } catch (cause) {
          logger.warn("[ops-panel] 审核图片预览加载失败", cause);
          if (!disposed) setFailed(true);
        }
      })();
      return () => {
        disposed = true;
      };
    }
    const expectedKind = item.kind === "video" ? "video" : "audio";
    void (async () => {
      try {
        if (mediaPreviewService === undefined) {
          throw new Error("media preview service unavailable");
        }
        const preparation = await mediaPreviewService.prepare({
          path: absolutePath,
          expectedKind,
        });
        if (!disposed) {
          setMediaType(preparation.mediaType);
          // inline 变体没有 url 字段——用 base64 拼 data URL（其余变体直接是可播 URL）。
          setUrl(
            preparation.kind === "inline"
              ? `data:${preparation.mediaType};base64,${preparation.dataBase64}`
              : preparation.url,
          );
        }
      } catch (cause) {
        logger.warn("[ops-panel] 审核媒体预览加载失败", cause);
        if (!disposed) setFailed(true);
      }
    })();
    return () => {
      disposed = true;
    };
  }, [item.kind, absolutePath, mediaPreviewService, services.fileService]);
  if (url === null) {
    return (
      <p className="text-ui-xs text-muted-foreground" role={failed ? "alert" : "status"}>
        {failed
          ? `${item.kind}: ${absolutePath}`
          : `${item.kind}: ${absolutePath} …`}
      </p>
    );
  }
  if (item.kind === "image") {
    return (
      <img
        alt={item.caption ?? absolutePath}
        className="max-h-56 max-w-full rounded-md border border-border/60 object-contain"
        src={url}
      />
    );
  }
  if (item.kind === "video") {
    return (
      <video
        controls
        playsInline
        className="max-h-64 max-w-full rounded-md border border-border/60"
        src={url}
      />
    );
  }
  return <audio className="w-full" controls src={url} />;
}

export function ReviewDialog(props: {
  entry: (OpsPanelEntry & { kind: "review" }) | null;
  workspacePath: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 提交逐项判定（全部项已判定才可调用；由父组件接服务）。 */
  onSubmit: (
    decisions: Array<{ index: number; decision: ReviewItemDecision; note?: string }>,
    note?: string,
  ) => Promise<void>;
  /** "在右栏打开"按钮的落点（装配面注入；缺席时按钮隐藏）。 */
  onOpenCodeViewer?: (source: CodeViewerSource) => void;
}) {
  const { intl } = useRobinDoneIntl();
  const { entry, open } = props;
  const pending = entry?.status === "pending_review";
  // 判定草稿：逐项判定 + 备注 + 总体备注。entry 切换/关闭时重置。
  const [decisions, setDecisions] = useState<Record<number, ItemDecisionState>>({});
  const [overallNote, setOverallNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setDecisions({});
    setOverallNote("");
    setSubmitting(false);
    setSubmitError(null);
  }, [open, entry?.id]);
  const items = entry?.items ?? [];
  const allDecided = items.length > 0 && items.every((item) => decisions[item.index ?? 0]);
  const statusLabel = (status: ReviewStatus): string =>
    intl.formatMessage({ id: `opsPanel.status.${status}` });
  const setDecision = (index: number, decision: ReviewItemDecision): void => {
    setDecisions((previous) => ({
      ...previous,
      [index]: { decision, note: previous[index]?.note ?? "" },
    }));
  };
  const setItemNote = (index: number, note: string): void => {
    // 备注输入只在判定后出现（渲染层保证），这里只更新已判定项的备注。
    setDecisions((previous) => {
      const current = previous[index];
      if (current === undefined) return previous;
      return { ...previous, [index]: { ...current, note } };
    });
  };
  const openMediaInRightPane = (item: ReviewItem): void => {
    if (props.onOpenCodeViewer === undefined || item.path === undefined) return;
    const absolutePath = resolveWorkspacePath(props.workspacePath, item.path);
    const imageMediaType = inferImageMediaType(absolutePath);
    if (imageMediaType !== null) {
      props.onOpenCodeViewer({
        type: "image",
        title: item.caption ?? absolutePath,
        path: absolutePath,
        mediaType: imageMediaType,
        workspacePath: props.workspacePath,
      });
      return;
    }
    const media = inferMediaPreview(absolutePath);
    if (media !== null) {
      props.onOpenCodeViewer({
        type: "media",
        title: item.caption ?? absolutePath,
        path: absolutePath,
        kind: media.kind,
        mediaType: media.mediaType,
        workspacePath: props.workspacePath,
      });
      return;
    }
    props.onOpenCodeViewer({
      type: "file",
      title: item.caption ?? absolutePath,
      path: absolutePath,
      workspacePath: props.workspacePath,
    });
  };
  const submit = async (): Promise<void> => {
    if (entry === null || !allDecided || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await props.onSubmit(
        items.map((item) => {
          const index = item.index ?? 0;
          const state = decisions[index];
          return {
            index,
            decision: state?.decision ?? "approved",
            ...(state?.note !== undefined && state.note.length > 0 ? { note: state.note } : {}),
          };
        }),
        ...(overallNote.length > 0 ? [overallNote] : []),
      );
      props.onOpenChange(false);
    } catch (cause) {
      setSubmitError(String(cause));
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-w-3xl gap-0 overflow-hidden p-0" showCloseButton>
        <DialogHeader className="gap-1 border-b border-popover-border px-4 py-3 pr-12">
          <DialogTitle className="truncate">
            {entry !== null ? `${entry.id} · ${entry.title}` : ""}
          </DialogTitle>
          <DialogDescription className="text-ui-base">
            {entry !== null ? statusLabel(entry.status) : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[72vh] min-h-64 flex-col gap-3 overflow-y-auto p-4">
          {entry !== null ? (
            <>
              <p className="whitespace-pre-wrap text-ui-sm text-foreground">{entry.body}</p>
              <div className="flex flex-col gap-3">
                {items.map((item, position) => {
                  const index = item.index ?? position + 1;
                  const state = decisions[index];
                  const Icon = ITEM_KIND_ICONS[item.kind];
                  const absolutePath =
                    item.path !== undefined
                      ? resolveWorkspacePath(props.workspacePath, item.path)
                      : undefined;
                  return (
                    <div
                      key={index}
                      className="flex flex-col gap-2 rounded-lg border border-border/50 p-3"
                    >
                      <div className="flex items-center gap-2">
                        <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="text-ui-xs text-muted-foreground">
                          #{index} · {item.kind}
                        </span>
                        {item.caption !== undefined ? (
                          <span className="truncate text-ui-xs text-muted-foreground">
                            {item.caption}
                          </span>
                        ) : null}
                        {item.kind !== "text" && props.onOpenCodeViewer !== undefined ? (
                          <Button
                            className="ml-auto shrink-0"
                            size="sm"
                            variant="ghost"
                            onClick={() => openMediaInRightPane(item)}
                          >
                            {intl.formatMessage({ id: "opsPanel.review.openInPane" })}
                          </Button>
                        ) : null}
                      </div>
                      {item.kind === "text" ? (
                        <p className="whitespace-pre-wrap rounded-md bg-muted/40 p-2 text-ui-sm text-foreground">
                          {item.text}
                        </p>
                      ) : absolutePath !== undefined ? (
                        <ReviewItemMedia item={item} absolutePath={absolutePath} />
                      ) : null}
                      {pending ? (
                        <div className="flex flex-col gap-2">
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant={state?.decision === "approved" ? "default" : "outline"}
                              onClick={() => setDecision(index, "approved")}
                            >
                              {intl.formatMessage({ id: "opsPanel.review.item.approve" })}
                            </Button>
                            <Button
                              size="sm"
                              variant={state?.decision === "rejected" ? "destructive" : "outline"}
                              onClick={() => setDecision(index, "rejected")}
                            >
                              {intl.formatMessage({ id: "opsPanel.review.item.reject" })}
                            </Button>
                          </div>
                          {state !== undefined ? (
                            <Input
                              className="h-8 text-ui-sm"
                              placeholder={intl.formatMessage({
                                id: "opsPanel.review.item.notePlaceholder",
                              })}
                              value={state.note}
                              onChange={(event) => setItemNote(index, event.target.value)}
                            />
                          ) : null}
                        </div>
                      ) : (
                        <p className="text-ui-xs text-muted-foreground">
                          {item.decision === "approved"
                            ? intl.formatMessage({ id: "opsPanel.review.item.approved" })
                            : item.decision === "rejected"
                              ? intl.formatMessage({ id: "opsPanel.review.item.rejected" })
                              : ""}
                          {item.note !== undefined && item.note.length > 0
                            ? ` · ${item.note}`
                            : ""}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
              {pending ? (
                <Input
                  className="h-8 text-ui-sm"
                  placeholder={intl.formatMessage({ id: "opsPanel.review.overallNotePlaceholder" })}
                  value={overallNote}
                  onChange={(event) => setOverallNote(event.target.value)}
                />
              ) : (
                <>
                  {entry.note !== undefined ? (
                    <p className="text-ui-xs text-muted-foreground">
                      {intl.formatMessage({ id: "opsPanel.detail.note" })}: {entry.note}
                    </p>
                  ) : null}
                  {entry.acknowledgedAt !== undefined ? (
                    <p className="text-ui-xs text-muted-foreground">
                      {intl.formatMessage({ id: "opsPanel.review.acknowledged" })}
                    </p>
                  ) : null}
                </>
              )}
              {submitError !== null ? (
                <p className="text-ui-xs text-destructive" role="alert">
                  {submitError}
                </p>
              ) : null}
            </>
          ) : null}
        </div>
        {pending ? (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-popover-border px-4 py-3">
            <span className="mr-auto text-ui-xs text-muted-foreground">
              {intl.formatMessage(
                { id: "opsPanel.review.progress" },
                { decided: Object.keys(decisions).length, total: items.length },
              )}
            </span>
            <Button disabled={!allDecided || submitting} size="sm" onClick={() => void submit()}>
              {intl.formatMessage({ id: "opsPanel.review.submit" })}
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
