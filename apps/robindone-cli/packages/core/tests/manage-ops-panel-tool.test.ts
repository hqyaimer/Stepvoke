import { describe, expect, it } from "vitest";
import {
  MANAGE_OPS_PANEL_TOOL_NAME,
  MANAGE_OPS_PANEL_MASTER_ACTIONS,
  MANAGE_OPS_PANEL_WORKER_ACTIONS,
  ManageOpsPanelInputSchema,
  ManageOpsPanelOutputSchema,
  type OpsPanelRuntimePort,
  type OpsPanelPortView,
  WorkerManageOpsPanelInputSchema,
} from "@robindone/contracts";
import {
  manageOpsPanelToolEntry,
  workerManageOpsPanelToolEntry,
  manageOpsPanelHandler,
  workerManageOpsPanelHandler,
} from "../src/tool/handlers/manage-ops-panel.js";
import { SUBAGENT_CHILD_FORCED_DISALLOWED_TOOLS } from "../src/subagent/tool-policy.js";
import type { ToolExecutionContext } from "../src/tool/types.js";

// 运营面板（v2 2026-11-30 重定位，specs/requirements-approval-feedback-panel.md）：handler
// 是身份派生 + 端口投递的薄层——测试守身份派生（机制层）、动作路由（schema 判别）与端口
// 缺席报错；权限矩阵与 worker 可见性过滤在 host 服务层（opsPanelService.test.ts 覆盖）。
// v2：create_requirement/create_approval/decide_requirement 退役，create_review（内容包
// 多项清单）/acknowledge_review 顶上；逐项判定是用户 UI 专属（不在工具面）。

const REVIEW_VIEW: OpsPanelPortView = {
  entries: [
    {
      kind: "review",
      id: "REV-0001",
      title: "Post the launch announcement",
      body: "Publishing to the community feed; approving publishes it, rejecting blocks it.",
      author: "master",
      recordedBy: "master",
      status: "pending_review",
      items: [
        { index: 1, kind: "text", text: "Launch announcement text…" },
        { index: 2, kind: "image", path: "assets/banner.png", caption: "hero" },
      ],
      createdAt: "2026-11-30T00:00:00.000Z",
      updatedAt: "2026-11-30T00:00:00.000Z",
    },
  ],
  queue: { inFlightId: "REV-0001", pendingIds: ["FBK-0001"] },
};

function createPort(overrides: Partial<OpsPanelRuntimePort> = {}): OpsPanelRuntimePort {
  return {
    async listEntries() {
      return REVIEW_VIEW;
    },
    async getEntry() {
      return { entry: REVIEW_VIEW.entries[0] };
    },
    async createEntry() {
      return { entry: REVIEW_VIEW.entries[0] };
    },
    async resolveFeedback() {
      return { entry: REVIEW_VIEW.entries[0] };
    },
    async acknowledgeReview() {
      return { entry: REVIEW_VIEW.entries[0] };
    },
    async getProgressView() {
      return { entries: [] };
    },
    async appendProgress() {
      return { entry: REVIEW_VIEW.entries[0] };
    },
    async updateProgress() {
      return { entry: REVIEW_VIEW.entries[0] };
    },
    async deleteProgress() {
      return { id: "PRG-0001" };
    },
    ...overrides,
  };
}

function contextWith(
  workerIdentity: { workerId: string; workerName?: string } | undefined,
  port: OpsPanelRuntimePort | undefined,
): ToolExecutionContext {
  return {
    toolCallId: "tool_test",
    traceId: "trace_test",
    abortSignal: new AbortController().signal,
    workingDirectory: "/tmp",
    workspaceRoot: "/tmp",
    sessionId: "sess_test",
    ...(workerIdentity !== undefined ? { workerIdentity } : {}),
    ...(port !== undefined ? { opsPanelRuntimePort: port } : {}),
  } as ToolExecutionContext;
}

describe("ManageOpsPanel tool (v2 review/feedback)", () => {
  it("registers master and worker variants under the same tool name", () => {
    expect(manageOpsPanelToolEntry.metadata.name).toBe(MANAGE_OPS_PANEL_TOOL_NAME);
    expect(workerManageOpsPanelToolEntry.metadata.name).toBe(MANAGE_OPS_PANEL_TOOL_NAME);
    // 双变体是两个不同对象（注册门按引用区分），schema 动作面不同。
    expect(manageOpsPanelToolEntry).not.toBe(workerManageOpsPanelToolEntry);
    const masterActions = MANAGE_OPS_PANEL_MASTER_ACTIONS;
    const workerActions = MANAGE_OPS_PANEL_WORKER_ACTIONS;
    // v2 动作面（10）：送审/反馈/分诊/确认 + 进度四动作。
    expect(masterActions).toContain("create_review");
    expect(masterActions).toContain("acknowledge_review");
    expect(masterActions).not.toContain("create_requirement");
    expect(masterActions).not.toContain("create_approval");
    expect(masterActions).not.toContain("decide_requirement");
    expect(masterActions).not.toContain("acknowledge_approval");
    expect(workerActions).not.toContain("create_review");
    expect(workerActions).not.toContain("acknowledge_review");
    // 面板工具面不进临时 subagent（只向创建者汇报，且无 workerIdentity 会被误判成 master）。
    expect(SUBAGENT_CHILD_FORCED_DISALLOWED_TOOLS).toContain(MANAGE_OPS_PANEL_TOOL_NAME);
  });

  it("rejects when the ops panel port is missing (standalone CLI)", async () => {
    await expect(
      manageOpsPanelHandler({ action: "list" }, contextWith(undefined, undefined)),
    ).rejects.toThrow(/opsPanelRuntimePort missing/);
    await expect(
      workerManageOpsPanelHandler({ action: "list" }, contextWith({ workerId: "wkr-1" }, undefined)),
    ).rejects.toThrow(/opsPanelRuntimePort missing/);
  });

  it("derives the master actor from the session identity and routes list to the port", async () => {
    const seen: Array<{ actor?: unknown; sessionId?: string }> = [];
    const port = createPort({
      async listEntries(request) {
        seen.push({ actor: request.actor, sessionId: request.sessionId });
        return REVIEW_VIEW;
      },
    });
    const result = (await manageOpsPanelHandler(
      { action: "list" },
      contextWith(undefined, port),
    )) as OpsPanelPortView;
    // master 会话（无 workerIdentity）→ actor=master；sessionId 取自机制层 context。
    expect(seen[0]).toEqual({ actor: { role: "agent", agentId: "master" }, sessionId: "sess_test" });
    expect(result.queue).toEqual(REVIEW_VIEW.queue);
    expect(result.entries).toHaveLength(1);
  });

  it("derives the worker actor from the worker identity on the worker variant", async () => {
    const seen: Array<{ actor?: unknown; kind?: string; title?: string }> = [];
    const port = createPort({
      async createEntry(request) {
        seen.push({ actor: request.actor, kind: request.kind, title: request.title });
        return { entry: REVIEW_VIEW.entries[0] };
      },
    });
    await workerManageOpsPanelHandler(
      { action: "create_feedback", title: "Scanner misses page 2", body: "Pagination stops after page 1." },
      contextWith({ workerId: "wkr-ops" }, port),
    );
    expect(seen[0]).toEqual({
      actor: { role: "agent", agentId: "worker:wkr-ops" },
      kind: "feedback",
      title: "Scanner misses page 2",
    });
  });

  it("routes create_review with the items packet and acknowledge_review to their port methods", async () => {
    const calls: string[] = [];
    const payload: Array<Record<string, unknown>> = [];
    const port = createPort({
      async acknowledgeReview(request) {
        calls.push("acknowledgeReview");
        payload.push({ entryId: request.entryId, note: request.note });
        return { entry: REVIEW_VIEW.entries[0] };
      },
      async resolveFeedback(request) {
        calls.push("resolveFeedback");
        payload.push({ entryId: request.entryId });
        return { entry: REVIEW_VIEW.entries[0] };
      },
      async createEntry(request) {
        calls.push("createEntry");
        payload.push({ kind: request.kind, author: request.author, items: request.items });
        return { entry: REVIEW_VIEW.entries[0] };
      },
    });
    const ctx = contextWith(undefined, port);
    // 送审：内容包 items 原样透传（index/判定字段服务端收口，输入层不传）。
    await manageOpsPanelHandler(
      {
        action: "create_review",
        title: "Launch announcement",
        body: "Publishing to the community feed.",
        items: [
          { kind: "text", text: "Announcement text…" },
          { kind: "image", path: "assets/banner.png", caption: "hero" },
        ],
      },
      ctx,
    );
    await manageOpsPanelHandler({ action: "acknowledge_review", entryId: "REV-0001", note: "published" }, ctx);
    await manageOpsPanelHandler({ action: "resolve_feedback", entryId: "FBK-0001" }, ctx);
    // 对话代录（2026-11-24）：create_feedback 显式 author。
    await manageOpsPanelHandler(
      {
        action: "create_feedback",
        title: "Comment spam rising",
        body: "User reported spam waves.",
        author: "user",
      },
      ctx,
    );
    expect(calls).toEqual(["createEntry", "acknowledgeReview", "resolveFeedback", "createEntry"]);
    expect(payload[0]).toEqual({
      kind: "review",
      author: undefined,
      items: [
        { kind: "text", text: "Announcement text…" },
        { kind: "image", path: "assets/banner.png", caption: "hero" },
      ],
    });
    expect(payload[1]).toEqual({ entryId: "REV-0001", note: "published" });
    expect(payload[2]).toEqual({ entryId: "FBK-0001" });
    expect(payload[3]).toEqual({ kind: "feedback", author: "user", items: undefined });
  });

  it("rejects retired actions, missing required fields, and misplaced params on the master schema", () => {
    // v1 动作已从枚举移除（模型面上不存在，硬传也拒）。
    expect(ManageOpsPanelInputSchema.safeParse({ action: "create_requirement", title: "t", body: "b" }).success).toBe(false);
    expect(ManageOpsPanelInputSchema.safeParse({ action: "create_approval", title: "t", body: "b" }).success).toBe(false);
    expect(
      ManageOpsPanelInputSchema.safeParse({ action: "decide_requirement", entryId: "REQ-0001" }).success,
    ).toBe(false);
    expect(ManageOpsPanelInputSchema.safeParse({ action: "acknowledge_approval", entryId: "REV-0001" }).success).toBe(false);
    // get / create_review / create_feedback 必填字段缺省被 superRefine 拒绝。
    expect(ManageOpsPanelInputSchema.safeParse({ action: "get" }).success).toBe(false);
    expect(ManageOpsPanelInputSchema.safeParse({ action: "create_review", title: "t", body: "b" }).success).toBe(false);
    expect(
      ManageOpsPanelInputSchema.safeParse({ action: "create_review", title: "t", body: "b", items: [] }).success,
    ).toBe(false);
    // items 只在 create_review 有效；text 项必须有 text、媒体项必须有 path。
    expect(
      ManageOpsPanelInputSchema.safeParse({
        action: "create_feedback",
        title: "t",
        body: "b",
        author: "user",
        items: [{ kind: "text", text: "x" }],
      }).success,
    ).toBe(false);
    expect(
      ManageOpsPanelInputSchema.safeParse({
        action: "create_review",
        title: "t",
        body: "b",
        items: [{ kind: "text" }],
      }).success,
    ).toBe(false);
    expect(
      ManageOpsPanelInputSchema.safeParse({
        action: "create_review",
        title: "t",
        body: "b",
        items: [{ kind: "image" }],
      }).success,
    ).toBe(false);
    // 对话代录 schema 门：create_feedback 缺 author 拒；author 越界动作拒（create_review 恒 master）。
    expect(
      ManageOpsPanelInputSchema.safeParse({
        action: "create_feedback",
        title: "t",
        body: "b",
      }).success,
    ).toBe(false);
    expect(
      ManageOpsPanelInputSchema.safeParse({
        action: "create_feedback",
        title: "t",
        body: "b",
        author: "user",
      }).success,
    ).toBe(true);
    expect(
      ManageOpsPanelInputSchema.safeParse({
        action: "create_review",
        title: "t",
        body: "b",
        items: [{ kind: "text", text: "x" }],
        author: "master",
      }).success,
    ).toBe(false);
    // 进度动作不吃面板专属字段。
    expect(
      ManageOpsPanelInputSchema.safeParse({
        action: "append_progress",
        title: "t",
        note: "x",
      }).success,
    ).toBe(false);
  });

  it("rejects retired actions and missing required fields on the worker variant schema", () => {
    // worker 变体 schema 收不到 master 动作（模型面上不存在，硬传也拒）。
    expect(
      WorkerManageOpsPanelInputSchema.safeParse({ action: "acknowledge_review", entryId: "REV-0001" })
        .success,
    ).toBe(false);
    expect(
      WorkerManageOpsPanelInputSchema.safeParse({ action: "create_review", title: "t", body: "b" })
        .success,
    ).toBe(false);
    // get / create_feedback 的必填字段缺省被 superRefine 拒绝。
    expect(WorkerManageOpsPanelInputSchema.safeParse({ action: "get" }).success).toBe(false);
    expect(WorkerManageOpsPanelInputSchema.safeParse({ action: "create_feedback" }).success).toBe(false);
  });

  it("list output passes the strict runtime output schema with the review packet items", async () => {
    const result = (await manageOpsPanelHandler(
      { action: "list" },
      contextWith(undefined, createPort()),
    )) as Record<string, unknown>;
    expect(() => ManageOpsPanelOutputSchema.parse(result)).not.toThrow();
  });

  // ---- 进度账本（2026-11-25，specs/progress-ledger.md）：P1-1 回归 ----
  // 端口返回是协议形状（{entries}/{entry}/{id}，承载进度条目），handler 必须重映射到
  // 工具输出 schema 的专用字段（progressEntries/progressEntry/deletedProgressId）——
  // 输出的 entries/entry 是工作项判别 union（strict），进度条目原样挂上去会被
  // runtimeOutputSchema 拒收（实测缺陷：变更已生效但响应损坏，3/4 动作不可用）。
  const PROGRESS_ENTRY = {
    id: "PRG-0001",
    title: "项目初始化",
    createdBy: "system",
    createdAt: "2026-11-25T00:00:00.000Z",
    updatedAt: "2026-11-25T00:00:00.000Z",
  };

  it("remaps list_progress port result to progressEntries and passes the strict output schema (P1-1)", async () => {
    const port = createPort({
      async getProgressView() {
        return { entries: [PROGRESS_ENTRY] };
      },
    });
    const result = (await manageOpsPanelHandler(
      { action: "list_progress" },
      contextWith(undefined, port),
    )) as Record<string, unknown>;
    expect(result).toEqual({ progressEntries: [PROGRESS_ENTRY] });
    expect(() => ManageOpsPanelOutputSchema.parse(result)).not.toThrow();
  });

  it("remaps append/update to progressEntry and delete to deletedProgressId (P1-1)", async () => {
    const port = createPort({
      async appendProgress(request) {
        expect(request.title).toBe("里程碑");
        expect(request.links).toEqual(["a.md"]);
        return {
          entry: { ...PROGRESS_ENTRY, id: "PRG-0002", title: request.title, createdBy: "master" },
        };
      },
      async updateProgress() {
        return { entry: { ...PROGRESS_ENTRY, title: "修正" } };
      },
      async deleteProgress(request) {
        return { id: request.entryId };
      },
    });
    const appended = (await manageOpsPanelHandler(
      { action: "append_progress", title: "里程碑", body: "d", links: ["a.md"] },
      contextWith(undefined, port),
    )) as Record<string, unknown>;
    expect(() => ManageOpsPanelOutputSchema.parse(appended)).not.toThrow();
    expect(appended.progressEntry).toMatchObject({ id: "PRG-0002", createdBy: "master" });

    const updated = (await manageOpsPanelHandler(
      { action: "update_progress", entryId: "PRG-0001", body: "" },
      contextWith(undefined, port),
    )) as Record<string, unknown>;
    expect(() => ManageOpsPanelOutputSchema.parse(updated)).not.toThrow();

    const deleted = (await manageOpsPanelHandler(
      { action: "delete_progress", entryId: "PRG-0002" },
      contextWith(undefined, port),
    )) as Record<string, unknown>;
    expect(deleted).toEqual({ deletedProgressId: "PRG-0002" });
    expect(() => ManageOpsPanelOutputSchema.parse(deleted)).not.toThrow();
  });

  it("update_progress accepts empty body (clear semantics) while create/append reject it (P2-5)", () => {
    expect(
      ManageOpsPanelInputSchema.safeParse({
        action: "update_progress",
        entryId: "PRG-0001",
        body: "",
      }).success,
    ).toBe(true);
    expect(
      ManageOpsPanelInputSchema.safeParse({
        action: "create_feedback",
        title: "t",
        body: "",
        author: "user",
      }).success,
    ).toBe(false);
    expect(
      ManageOpsPanelInputSchema.safeParse({ action: "append_progress", title: "t", body: "" })
        .success,
    ).toBe(false);
  });
});
