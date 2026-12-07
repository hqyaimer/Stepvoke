import {
  deriveReviewStatus,
  formatOpsEntryId,
  opsPanelEntrySchema,
  opsPanelQueueViewSchema,
  type OpsPanelEntry,
  type OpsPanelView,
} from "./contract.js";

/** ops-panel 模块边界示例：编号分配 + 条目 schema 解析（v2 审核包）+ 队列视图投影。 */
export const exampleReviewId: string = formatOpsEntryId("review", 1);

export const exampleEntry: OpsPanelEntry = opsPanelEntrySchema.parse({
  kind: "review",
  id: exampleReviewId,
  title: "双十一图文帖送审",
  body: "发布位置：XX 平台主帖。批准 = 按文案与配图发布；驳回请给理由，master 重做后重新提审。",
  author: "master",
  recordedBy: "master",
  status: "approved",
  // v2 内容包：一次提审 = 多项清单，逐项判定后聚合状态派生（全部通过 → approved）。
  items: [
    { index: 1, kind: "text", text: "双十一大促文案正文……", decision: "approved" },
    { index: 2, kind: "image", path: "assets/venue/banner.png", caption: "主图", decision: "approved" },
  ],
  createdAt: "2026-11-30T00:00:00.000Z",
  updatedAt: "2026-11-30T00:00:00.000Z",
});

// 聚合状态派生（判别 union 收窄到 review 分支后取 items）。
export const exampleAggregate: string =
  exampleEntry.kind === "review" ? deriveReviewStatus(exampleEntry.items) : "";

export const exampleView: OpsPanelView = {
  entries: [exampleEntry],
  queue: opsPanelQueueViewSchema.parse({
    inFlightId: exampleReviewId,
    pendingIds: [],
  }),
};
