// 运营面板服务回归（v2 2026-11-30 重定位，specs/requirements-approval-feedback-panel.md）：
// 审核/反馈两 kind + 逐项判定（判定完整性、聚合派生）、对话代录（author/recordedBy 拆分）、
// 串行唤醒队列（验收 #3）、录入豁免（规则读订阅配置 wakeRules）、worker 可见性（验收 #6）、
// 权限矩阵（判定/ack 身份）、重启持久化与挂载恢复（验收 #9）、处置即释放语义。
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { OpsPanelEntry } from "@robindone/shared";
import { OpsPanelRepo } from "../src/ops-panel/opsPanelRepo.js";
import { OpsPanelService } from "../src/ops-panel/opsPanelService.js";
import type {
  OpsPanelDispatchPort,
  OpsPanelSystemSubscriptionPort,
} from "../src/ops-panel/contract.js";

const WORKSPACE = join("E:", "mock", "ops-workspace");

const USER = { role: "user" } as const;
const MASTER = { role: "agent", agentId: "master" } as const;
const worker = (id: string) => ({ role: "agent", agentId: `worker:${id}` }) as const;

const REVIEW_ITEMS = [
  { kind: "text" as const, text: "双十一大促文案正文……" },
  { kind: "image" as const, path: "assets/venue/banner.png", caption: "主图" },
];

interface Harness {
  service: OpsPanelService;
  repo: OpsPanelRepo;
  dispatch: ReturnType<typeof vi.fn>;
  seeds: ReturnType<typeof vi.fn>;
  dbPath: string;
}

async function buildHarness(dbPath?: string): Promise<Harness> {
  const resolvedDbPath =
    dbPath ?? join(await mkdtemp(join(tmpdir(), "robindone-ops-panel-")), "tasks-index.sqlite");
  const repo = new OpsPanelRepo(resolvedDbPath);
  const dispatch = vi.fn(async () => ({ taskId: "sess-master-main" }));
  const seeds = vi.fn(async () => ({}));
  const service = new OpsPanelService({
    repo,
    dispatch: { dispatchOpsPanelWakeup: dispatch } as unknown as OpsPanelDispatchPort,
    ensureSystemSubscription: {
      ensureSystemSubscription: seeds,
    } as unknown as OpsPanelSystemSubscriptionPort,
    log: () => {},
  });
  return { service, repo, dispatch, seeds, dbPath: resolvedDbPath };
}

async function flushDispatch(): Promise<void> {
  // dispatchQueueHead 是异步 fire（getEntry → dispatch 两跳 await）；多轮泵尽微任务。
  for (let i = 0; i < 30; i++) await Promise.resolve();
}

let cleanup: Array<Promise<void>> = [];

describe("ops panel service (v2 review/feedback)", () => {
  beforeEach(() => {
    cleanup = [];
  });

  afterEach(async () => {
    await Promise.allSettled(cleanup);
  });

  it("master 打包审核（内容包多项清单）：REV 编号、author=master、免自唤醒、创建不入队；订阅播种带 v2 事件面", async () => {
    const h = await buildHarness();
    cleanup.push(rm(h.dbPath, { recursive: true, force: true }).catch(() => {}));
    const entry = await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "review",
      title: "双十一图文帖送审",
      body: "发布位置：XX 平台主帖。批准 = 按文案与配图发布；驳回请给理由。",
      items: REVIEW_ITEMS,
      actor: MASTER,
    });
    expect(entry.id).toBe("REV-0001");
    expect(entry.kind).toBe("review");
    expect(entry.author).toBe("master");
    expect(entry.recordedBy).toBe("master");
    expect(entry.status).toBe("pending_review");
    // 内容项归一化：index 服务端按数组顺序分配；判定字段清零（用户 UI 专属）。
    expect(entry.kind === "review" ? entry.items : []).toEqual([
      { index: 1, kind: "text", text: REVIEW_ITEMS[0]?.text },
      { index: 2, kind: "image", path: REVIEW_ITEMS[1]?.path, caption: "主图" },
    ]);
    await flushDispatch();
    expect(h.dispatch).toHaveBeenCalledTimes(0);
    // 订阅播种恰好一次（幂等 memo），事件面是 v2 词表（review.decided 替代 approval.decided）。
    expect(h.seeds).toHaveBeenCalledTimes(1);
    const seeded = h.seeds.mock.calls[0]?.[0] as {
      subscription: { events: string[]; wakeRules: Record<string, { exemptRecordedBy: string[] }> };
    };
    expect(seeded.subscription.events).toEqual(["review.decided", "feedback.created"]);
    expect(seeded.subscription.wakeRules).toEqual({
      "feedback.created": { exemptRecordedBy: ["master"] },
    });
  });

  it("审核缺 items 拒绝（内容包是审核的本体，specs §2）", async () => {
    const h = await buildHarness();
    cleanup.push(rm(h.dbPath, { recursive: true, force: true }).catch(() => {}));
    await expect(
      h.service.createEntry({
        workspacePath: WORKSPACE,
        kind: "review",
        title: "空包",
        body: "b",
        actor: MASTER,
      }),
    ).rejects.toThrow(/non-empty items/);
  });

  it("逐项判定 → 唤醒 master（review.decided）；聚合状态派生；ack 释放后队列清空；重复 ack 拒绝（验收 #1）", async () => {
    const h = await buildHarness();
    cleanup.push(rm(h.dbPath, { recursive: true, force: true }).catch(() => {}));
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "review",
      title: "图文帖",
      body: "b",
      items: REVIEW_ITEMS,
      actor: MASTER,
    });
    await flushDispatch();
    expect(h.dispatch).toHaveBeenCalledTimes(0);
    // agent 判定被拒（用户 UI 专属动作）。
    await expect(
      h.service.decideReview({
        workspacePath: WORKSPACE,
        entryId: "REV-0001",
        decisions: [
          { index: 1, decision: "approved" },
          { index: 2, decision: "approved" },
        ],
        actor: MASTER,
      }),
    ).rejects.toThrow(/Only the user/);
    // 不完整判定集拒绝（判定完整性，specs 验收 #4）。
    await expect(
      h.service.decideReview({
        workspacePath: WORKSPACE,
        entryId: "REV-0001",
        decisions: [{ index: 1, decision: "approved" }],
        actor: USER,
      }),
    ).rejects.toThrow(/cover every item/);
    await expect(
      h.service.decideReview({
        workspacePath: WORKSPACE,
        entryId: "REV-0001",
        decisions: [
          { index: 1, decision: "approved" },
          { index: 2, decision: "approved" },
          { index: 3, decision: "approved" },
        ],
        actor: USER,
      }),
    ).rejects.toThrow(/cover every item/);
    // 逐项判定：文字通过、图片驳回（部分驳回聚合）。
    const decided = await h.service.decideReview({
      workspacePath: WORKSPACE,
      entryId: "REV-0001",
      decisions: [
        { index: 1, decision: "approved" },
        { index: 2, decision: "rejected", note: "主图模糊" },
      ],
      note: "文字没问题，配图重做",
      actor: USER,
    });
    expect(decided.status).toBe("partially_rejected");
    expect(decided.decidedAt).toBeDefined();
    const decidedItems = decided.kind === "review" ? decided.items : [];
    expect(decidedItems[0]?.decision).toBe("approved");
    expect(decidedItems[1]?.decision).toBe("rejected");
    expect(decidedItems[1]?.note).toBe("主图模糊");
    await flushDispatch();
    expect(h.dispatch).toHaveBeenCalledTimes(1);
    const dispatched = h.dispatch.mock.calls[0]?.[0] as
      | { eventName: string; entry: OpsPanelEntry }
      | undefined;
    expect(dispatched?.eventName).toBe("review.decided");
    // 唤醒正文的数据基础：判定结果随条目投递（host 渲染正文用）。
    const dispatchedItems = dispatched?.entry.kind === "review" ? dispatched.entry.items : [];
    expect(dispatchedItems.map((item) => item.decision)).toEqual(["approved", "rejected"]);
    // master 确认执行 → 释放（不改用户可见状态）。
    await h.service.acknowledgeReview({
      workspacePath: WORKSPACE,
      entryId: "REV-0001",
      note: "文案已发，配图重做中",
      actor: MASTER,
    });
    await flushDispatch();
    const entry = await h.service.getEntry({
      workspacePath: WORKSPACE,
      entryId: "REV-0001",
      actor: MASTER,
    });
    expect(entry?.status).toBe("partially_rejected");
    expect(entry?.acknowledgedAt).toBeDefined();
    const view = await h.service.getPanelView({ workspacePath: WORKSPACE, actor: MASTER });
    expect(view.queue.inFlightId).toBeNull();
    // 重复 ack 拒绝。
    await expect(
      h.service.acknowledgeReview({
        workspacePath: WORKSPACE,
        entryId: "REV-0001",
        actor: MASTER,
      }),
    ).rejects.toThrow(/acknowledgment/);
  });

  it("全部通过 → approved；全部驳回 → rejected（聚合派生矩阵）", async () => {
    const h = await buildHarness();
    cleanup.push(rm(h.dbPath, { recursive: true, force: true }).catch(() => {}));
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "review",
      title: "r1",
      body: "b",
      items: REVIEW_ITEMS,
      actor: MASTER,
    });
    const approved = await h.service.decideReview({
      workspacePath: WORKSPACE,
      entryId: "REV-0001",
      decisions: [
        { index: 1, decision: "approved" },
        { index: 2, decision: "approved" },
      ],
      actor: USER,
    });
    expect(approved.status).toBe("approved");
    await flushDispatch();
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "review",
      title: "r2",
      body: "b",
      items: REVIEW_ITEMS,
      actor: MASTER,
    });
    const rejected = await h.service.decideReview({
      workspacePath: WORKSPACE,
      entryId: "REV-0002",
      decisions: [
        { index: 1, decision: "rejected" },
        { index: 2, decision: "rejected" },
      ],
      actor: USER,
    });
    expect(rejected.status).toBe("rejected");
    await flushDispatch();
  });

  it("串行性（验收 #3）：判定完成 + worker 反馈同时入队，第一条处置完成前第二条不唤醒", async () => {
    const h = await buildHarness();
    cleanup.push(rm(h.dbPath, { recursive: true, force: true }).catch(() => {}));
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "review",
      title: "r1",
      body: "b",
      items: REVIEW_ITEMS,
      actor: MASTER,
    });
    // worker 反馈先入队（创建即唤醒，认领 in_flight）；判定随后入队排队。
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "feedback",
      title: "worker 反馈",
      body: "b",
      actor: worker("wkr-ops"),
    });
    await flushDispatch();
    expect(h.dispatch).toHaveBeenCalledTimes(1);
    await h.service.decideReview({
      workspacePath: WORKSPACE,
      entryId: "REV-0001",
      decisions: [
        { index: 1, decision: "approved" },
        { index: 2, decision: "approved" },
      ],
      actor: USER,
    });
    await flushDispatch();
    // 反馈在途占用队列：判定完成也不唤醒（串行门），REV 排队等待。
    expect(h.dispatch).toHaveBeenCalledTimes(1);
    let view = await h.service.getPanelView({ workspacePath: WORKSPACE, actor: MASTER });
    expect(view.queue.inFlightId).toBe("FBK-0001");
    expect(view.queue.pendingIds).toEqual(["REV-0001"]);
    // 分诊反馈（释放）→ 审核判定唤醒 master 执行。
    await h.service.resolveFeedback({
      workspacePath: WORKSPACE,
      entryId: "FBK-0001",
      actor: MASTER,
    });
    await flushDispatch();
    expect(h.dispatch).toHaveBeenCalledTimes(2);
    const reviewDispatch = h.dispatch.mock.calls[1]?.[0] as
      | { eventName: string; entry: OpsPanelEntry }
      | undefined;
    expect(reviewDispatch?.eventName).toBe("review.decided");
    expect(reviewDispatch?.entry.id).toBe("REV-0001");
    view = await h.service.getPanelView({ workspacePath: WORKSPACE, actor: MASTER });
    expect(view.queue.inFlightId).toBe("REV-0001");
  });

  it("录入豁免：master 录入的一切（打包审核/代录用户反馈/自录反馈）不唤醒；worker 反馈唤醒", async () => {
    const h = await buildHarness();
    cleanup.push(rm(h.dbPath, { recursive: true, force: true }).catch(() => {}));
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "review",
      title: "送审",
      body: "b",
      items: REVIEW_ITEMS,
      actor: MASTER,
    });
    const onBehalf = await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "feedback",
      title: "用户说文档滞后",
      body: "触发器文档与实现不一致",
      author: "user",
      actor: MASTER,
    });
    const ownNote = await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "feedback",
      title: "自观察",
      body: "x",
      author: "master",
      actor: MASTER,
    });
    // 代录角标数据：author=user 的反馈 recordedBy=master；自录的两者一致。
    expect(onBehalf.author).toBe("user");
    expect(onBehalf.recordedBy).toBe("master");
    expect(ownNote.author).toBe("master");
    expect(ownNote.recordedBy).toBe("master");
    await flushDispatch();
    expect(h.dispatch).toHaveBeenCalledTimes(0);

    const feedback = await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "feedback",
      title: "文档滞后",
      body: "触发器文档与实现不一致",
      actor: worker("wkr-dev"),
    });
    // master 的两条自录反馈占 FBK-0001/0002（豁免唤醒但仍计数），worker 的这条是 FBK-0003。
    expect(feedback.id).toBe("FBK-0003");
    await flushDispatch();
    expect(h.dispatch).toHaveBeenCalledTimes(1);
    const feedbackDispatch = h.dispatch.mock.calls[0]?.[0] as { eventName: string } | undefined;
    expect(feedbackDispatch?.eventName).toBe("feedback.created");
  });

  it("worker 可见性（验收 #6）：只见自己提交的条目（审核包 author=master 不可见），队列投影同步收窄", async () => {
    const h = await buildHarness();
    cleanup.push(rm(h.dbPath, { recursive: true, force: true }).catch(() => {}));
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "review",
      title: "审核包",
      body: "b",
      items: REVIEW_ITEMS,
      actor: MASTER,
    });
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "feedback",
      title: "我的反馈",
      body: "b",
      actor: worker("wkr-dev"),
    });
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "feedback",
      title: "他人反馈",
      body: "b",
      actor: worker("wkr-ops"),
    });
    await flushDispatch();

    const mine = await h.service.getPanelView({
      workspacePath: WORKSPACE,
      actor: worker("wkr-dev"),
    });
    expect(mine.entries.map((entry) => entry.id)).toEqual(["FBK-0001"]);
    expect(mine.entries[0]?.author).toBe("worker:wkr-dev");

    const master = await h.service.getPanelView({ workspacePath: WORKSPACE, actor: MASTER });
    expect(master.entries).toHaveLength(3);
    const user = await h.service.getPanelView({ workspacePath: WORKSPACE, actor: USER });
    expect(user.entries).toHaveLength(3);

    // 单条读取同样过滤（数据层，不是 UI 隐藏）。
    const visible = await h.service.getEntry({
      workspacePath: WORKSPACE,
      entryId: "FBK-0001",
      actor: worker("wkr-dev"),
    });
    expect(visible?.id).toBe("FBK-0001");
    const hiddenReview = await h.service.getEntry({
      workspacePath: WORKSPACE,
      entryId: "REV-0001",
      actor: worker("wkr-dev"),
    });
    expect(hiddenReview).toBeNull();
    const others = await h.service.getEntry({
      workspacePath: WORKSPACE,
      entryId: "FBK-0002",
      actor: worker("wkr-dev"),
    });
    expect(others).toBeNull();
  });

  it("权限矩阵（v2）：user 不直接创建；worker 不能打包审核；master 反馈缺 author 拒；分诊/确认执行身份不变", async () => {
    const h = await buildHarness();
    cleanup.push(rm(h.dbPath, { recursive: true, force: true }).catch(() => {}));
    // UI 表单退役：user actor 创建一律拒。
    await expect(
      h.service.createEntry({
        workspacePath: WORKSPACE,
        kind: "review",
        title: "t",
        body: "b",
        items: REVIEW_ITEMS,
        actor: USER,
      }),
    ).rejects.toThrow(/recorded by master/);
    await expect(
      h.service.createEntry({
        workspacePath: WORKSPACE,
        kind: "feedback",
        title: "t",
        body: "b",
        actor: USER,
      }),
    ).rejects.toThrow(/recorded by master/);
    // worker 不能打包审核。
    await expect(
      h.service.createEntry({
        workspacePath: WORKSPACE,
        kind: "review",
        title: "t",
        body: "b",
        items: REVIEW_ITEMS,
        actor: worker("wkr-dev"),
      }),
    ).rejects.toThrow(/Only master can package/);
    // master 代录反馈缺来源标记拒（服务层与工具 schema 双层守一致）。
    await expect(
      h.service.createEntry({
        workspacePath: WORKSPACE,
        kind: "feedback",
        title: "t",
        body: "b",
        actor: MASTER,
      }),
    ).rejects.toThrow(/author is required/);
    // 分诊身份不变（worker/UI 拒）。
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "feedback",
      title: "f",
      body: "b",
      author: "user",
      actor: MASTER,
    });
    await expect(
      h.service.resolveFeedback({
        workspacePath: WORKSPACE,
        entryId: "FBK-0001",
        actor: worker("wkr-dev"),
      }),
    ).rejects.toThrow(/Only master/);
    await flushDispatch();
  });

  it("处置未在途条目：静默出队不触发级联；在途条目继续占用队列", async () => {
    const h = await buildHarness();
    cleanup.push(rm(h.dbPath, { recursive: true, force: true }).catch(() => {}));
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "feedback",
      title: "f1",
      body: "b",
      actor: worker("wkr-dev"),
    });
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "feedback",
      title: "f2",
      body: "b",
      actor: worker("wkr-ops"),
    });
    await flushDispatch();
    expect(h.dispatch).toHaveBeenCalledTimes(1); // f1 在途
    // master 提前分诊排队的 f2（如经面板巡检）：出队但不唤醒任何新条目。
    await h.service.resolveFeedback({
      workspacePath: WORKSPACE,
      entryId: "FBK-0002",
      note: "重复",
      actor: MASTER,
    });
    await flushDispatch();
    expect(h.dispatch).toHaveBeenCalledTimes(1);
    const view = await h.service.getPanelView({ workspacePath: WORKSPACE, actor: MASTER });
    expect(view.queue.inFlightId).toBe("FBK-0001");
    expect(view.queue.pendingIds).toEqual([]);
  });

  it("投递失败回退 pending，下一次处置重试", async () => {
    const h = await buildHarness();
    cleanup.push(rm(h.dbPath, { recursive: true, force: true }).catch(() => {}));
    h.dispatch.mockRejectedValueOnce(new Error("task service unavailable"));
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "feedback",
      title: "f1",
      body: "b",
      actor: worker("wkr-dev"),
    });
    await flushDispatch();
    let view = await h.service.getPanelView({ workspacePath: WORKSPACE, actor: MASTER });
    expect(view.queue.inFlightId).toBeNull();
    expect(view.queue.pendingIds).toEqual(["FBK-0001"]);
    // 下一次处置（释放路径的 pump）会重试队头。
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "feedback",
      title: "f2",
      body: "b",
      actor: worker("wkr-ops"),
    });
    await flushDispatch();
    view = await h.service.getPanelView({ workspacePath: WORKSPACE, actor: MASTER });
    expect(view.queue.inFlightId).toBe("FBK-0001");
    expect(view.queue.pendingIds).toEqual(["FBK-0002"]);
  });

  it("重启持久化（验收 #9）：重开库后条目与队列状态不丢；挂载恢复重派发在途条目", async () => {
    const dbPath = join(
      await mkdtemp(join(tmpdir(), "robindone-ops-panel-")),
      "tasks-index.sqlite",
    );
    cleanup.push(rm(dbPath, { recursive: true, force: true }).catch(() => {}));
    const first = await buildHarness(dbPath);
    await first.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "feedback",
      title: "f1",
      body: "b",
      actor: worker("wkr-dev"),
    });
    await first.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "review",
      title: "r1",
      body: "b",
      items: REVIEW_ITEMS,
      actor: MASTER,
    });
    await flushDispatch();
    expect(first.dispatch).toHaveBeenCalledTimes(1);
    await first.repo.close();
    (first.service as unknown as { seededWorkspaces: Set<string> }).seededWorkspaces.clear();

    // 新服务实例（模拟进程重启）：队列与条目保持（含审核 items 完整回读）；原在途条目
    // 回 pending 并重派发。
    const second = await buildHarness(dbPath);
    const view = await second.service.getPanelView({ workspacePath: WORKSPACE, actor: MASTER });
    expect(view.entries.map((entry) => entry.id)).toEqual(["FBK-0001", "REV-0001"]);
    const reviewEntry = view.entries.find((entry) => entry.id === "REV-0001");
    expect(reviewEntry?.kind === "review" ? reviewEntry.items : []).toHaveLength(2);
    await flushDispatch();
    expect(second.dispatch).toHaveBeenCalledTimes(1);
    const resumedDispatch = second.dispatch.mock.calls[0]?.[0] as
      | { entry: OpsPanelEntry }
      | undefined;
    expect(resumedDispatch?.entry.id).toBe("FBK-0001");
    await second.repo.close();
  });

  it("编号按 kind 独立递增（REV 与 FBK 各自计数，不复用）", async () => {
    const h = await buildHarness();
    cleanup.push(rm(h.dbPath, { recursive: true, force: true }).catch(() => {}));
    const r1 = await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "review",
      title: "r1",
      body: "b",
      items: REVIEW_ITEMS,
      actor: MASTER,
    });
    await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "feedback",
      title: "f1",
      body: "b",
      author: "user",
      actor: MASTER,
    });
    const r2 = await h.service.createEntry({
      workspacePath: WORKSPACE,
      kind: "review",
      title: "r2",
      body: "b",
      items: REVIEW_ITEMS,
      actor: MASTER,
    });
    expect(r1.id).toBe("REV-0001");
    expect(r2.id).toBe("REV-0002");
    await flushDispatch();
  });
});
