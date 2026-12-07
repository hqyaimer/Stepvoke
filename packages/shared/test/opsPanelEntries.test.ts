import { describe, expect, it } from "vitest";
import {
  deriveReviewStatus,
  formatOpsEntryId,
  OPS_PANEL_EVENT_BY_KIND,
  opsAgentIdOfAuthor,
  opsAuthorForAgent,
  opsAuthorOfActor,
  opsPanelActorSchema,
  opsPanelEntrySchema,
  opsPanelQueueViewSchema,
  parseOpsEntryKind,
  reviewItemSchema,
  type OpsPanelEntry,
  type ReviewItem,
} from "../src/ops-panel/entries.js";

/** v2 审核包条目样板（一次提审 = 内容包多项清单）。 */
function reviewEntry(overrides: Partial<OpsPanelEntry> = {}, items?: ReviewItem[]): OpsPanelEntry {
  return {
    kind: "review",
    id: "REV-0001",
    title: "双十一图文帖送审",
    body: "发布位置：XX 平台主帖。批准 = 发布；驳回请给理由。",
    author: "master",
    recordedBy: "master",
    status: "pending_review",
    items:
      items ??
      [
        { index: 1, kind: "text", text: "双十一大促文案正文……" },
        { index: 2, kind: "image", path: "assets/venue/banner.png", caption: "主图" },
      ] as ReviewItem[],
    createdAt: "2026-11-30T00:00:00.000Z",
    updatedAt: "2026-11-30T00:00:00.000Z",
    ...overrides,
  } as OpsPanelEntry;
}

describe("ops-panel entries", () => {
  it("编号编解码互逆且带 kind 前缀（v2 词表 REV/FBK）", () => {
    expect(formatOpsEntryId("review", 1)).toBe("REV-0001");
    expect(formatOpsEntryId("review", 12)).toBe("REV-0012");
    expect(formatOpsEntryId("feedback", 9999)).toBe("FBK-9999");
    expect(formatOpsEntryId("feedback", 10000)).toBe("FBK-10000");
    expect(parseOpsEntryKind("REV-0001")).toBe("review");
    expect(parseOpsEntryKind("FBK-0003")).toBe("feedback");
    expect(parseOpsEntryKind("trg-ops-panel")).toBeNull();
    expect(parseOpsEntryKind("REV-1")).toBeNull();
  });

  it("作者派生：worker 会话带 wkr-id，master/用户侧为 master；user 不映射智能体", () => {
    expect(opsAuthorForAgent()).toBe("master");
    expect(opsAuthorForAgent("wkr-3854d87a")).toBe("worker:wkr-3854d87a");
    expect(opsAgentIdOfAuthor("user")).toBeNull();
    expect(opsAgentIdOfAuthor("master")).toBe("master");
    expect(opsAgentIdOfAuthor("worker:wkr-3854d87a")).toBe("wkr-3854d87a");
  });

  it("kind → 唤醒事件名映射（v2：review.decided / feedback.created）；review 创建不是唤醒事件", () => {
    expect(OPS_PANEL_EVENT_BY_KIND.review).toBe("review.decided");
    expect(OPS_PANEL_EVENT_BY_KIND.feedback).toBe("feedback.created");
    // v1 的 requirement.created/approval.decided 已随需求与审批退役从词表移除。
    expect(Object.values(OPS_PANEL_EVENT_BY_KIND)).not.toContain("requirement.created");
    expect(Object.values(OPS_PANEL_EVENT_BY_KIND)).not.toContain("approval.decided");
  });

  it("审核内容项：text 项必须有 text；媒体项必须有 path；判定字段可选", () => {
    expect(reviewItemSchema.safeParse({ kind: "text", text: "文案正文" }).success).toBe(true);
    expect(reviewItemSchema.safeParse({ kind: "text" }).success).toBe(false);
    expect(
      reviewItemSchema.safeParse({ kind: "image", path: "assets/banner.png", caption: "主图" })
        .success,
    ).toBe(true);
    expect(reviewItemSchema.safeParse({ kind: "video" })).toHaveProperty("success", false);
    expect(reviewItemSchema.safeParse({ kind: "audio", path: "assets/jingle.mp3" }).success).toBe(
      true,
    );
    // 判定字段（decision/note）schema 接受（服务端写入后的形状）。
    expect(
      reviewItemSchema.safeParse({
        kind: "text",
        text: "x",
        index: 1,
        decision: "rejected",
        note: "语气太冲",
      }).success,
    ).toBe(true);
  });

  it("审核条目：待审允许未判定；已判定状态要求全项判定（superRefine 锁定）", () => {
    expect(opsPanelEntrySchema.safeParse(reviewEntry()).success).toBe(true);
    const decided = reviewEntry(
      { status: "partially_rejected", decidedAt: "2026-11-30T01:00:00.000Z" },
      [
        { index: 1, kind: "text", text: "文案", decision: "approved" },
        { index: 2, kind: "image", path: "assets/banner.png", decision: "rejected", note: "模糊" },
      ],
    );
    expect(opsPanelEntrySchema.safeParse(decided).success).toBe(true);
    // 已判定状态但缺一项判定 → 拒（判定完整性）。
    const partial = reviewEntry(
      { status: "approved", decidedAt: "2026-11-30T01:00:00.000Z" },
      [
        { index: 1, kind: "text", text: "文案", decision: "approved" },
        { index: 2, kind: "image", path: "assets/banner.png" },
      ],
    );
    expect(opsPanelEntrySchema.safeParse(partial).success).toBe(false);
  });

  it("聚合状态派生：全过 approved / 全驳 rejected / 混合 partially_rejected", () => {
    expect(
      deriveReviewStatus([
        { index: 1, kind: "text", text: "a", decision: "approved" },
        { index: 2, kind: "image", path: "p.png", decision: "approved" },
      ]),
    ).toBe("approved");
    expect(
      deriveReviewStatus([
        { index: 1, kind: "text", text: "a", decision: "rejected" },
        { index: 2, kind: "image", path: "p.png", decision: "rejected" },
      ]),
    ).toBe("rejected");
    expect(
      deriveReviewStatus([
        { index: 1, kind: "text", text: "a", decision: "approved" },
        { index: 2, kind: "image", path: "p.png", decision: "rejected" },
      ]),
    ).toBe("partially_rejected");
  });

  it("两 kind 判别解析；作者格式非法被拒；strict 拒绝未知字段与错位状态", () => {
    const feedback = opsPanelEntrySchema.safeParse({
      kind: "feedback",
      id: "FBK-0001",
      title: "文档有点滞后",
      body: "触发器文档与实现不一致",
      author: "worker:wkr-3854d87a",
      recordedBy: "worker:wkr-3854d87a",
      status: "submitted",
      createdAt: "2026-11-30T00:00:00.000Z",
      updatedAt: "2026-11-30T00:00:00.000Z",
    });
    expect(feedback.success).toBe(true);
    const badAuthor = opsPanelEntrySchema.safeParse(reviewEntry({ author: "nobody" }));
    expect(badAuthor.success).toBe(false);
    // recordedBy 同词表校验。
    expect(opsPanelEntrySchema.safeParse(reviewEntry({ recordedBy: "nobody" })).success).toBe(
      false,
    );
    // strict 拒绝未知字段。
    const extra = reviewEntry() as Record<string, unknown>;
    extra.mystery = true;
    expect(opsPanelEntrySchema.safeParse(extra).success).toBe(false);
    // 错位状态：feedback 不能用 review 状态词表。
    expect(
      opsPanelEntrySchema.safeParse({
        kind: "feedback",
        id: "FBK-0001",
        title: "t",
        body: "b",
        author: "master",
        recordedBy: "master",
        status: "pending_review",
        createdAt: "2026-11-30T00:00:00.000Z",
        updatedAt: "2026-11-30T00:00:00.000Z",
      }).success,
    ).toBe(false);
    // v1 的 requirement/approval kind 已从词表移除（旧表归档，不再解析）。
    expect(
      opsPanelEntrySchema.safeParse({
        kind: "approval",
        id: "APP-0001",
        title: "t",
        body: "b",
        author: "master",
        recordedBy: "master",
        status: "pending_review",
        createdAt: "2026-11-30T00:00:00.000Z",
        updatedAt: "2026-11-30T00:00:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("actor 词表：user 与 agent 两种形态；作者投影正确", () => {
    expect(opsPanelActorSchema.safeParse({ role: "user" }).success).toBe(true);
    expect(opsPanelActorSchema.safeParse({ role: "agent", agentId: "master" }).success).toBe(true);
    expect(
      opsPanelActorSchema.safeParse({
        role: "agent",
        agentId: "worker:wkr-3854d87a",
      }).success,
    ).toBe(true);
    expect(opsPanelActorSchema.safeParse({ role: "agent", agentId: "nobody" }).success).toBe(false);
    expect(opsAuthorOfActor({ role: "user" })).toBe("user");
    expect(opsAuthorOfActor({ role: "agent", agentId: "master" })).toBe("master");
  });

  it("队列投影：inFlight 可空、pending 有序", () => {
    const queue = opsPanelQueueViewSchema.safeParse({
      inFlightId: "REV-0001",
      pendingIds: ["FBK-0001", "REV-0002"],
    });
    expect(queue.success).toBe(true);
    expect(opsPanelQueueViewSchema.safeParse({ inFlightId: null, pendingIds: [] }).success).toBe(
      true,
    );
  });
});
