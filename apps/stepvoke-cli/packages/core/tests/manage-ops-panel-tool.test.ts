import { describe, expect, it } from "vitest";
import {
  MANAGE_OPS_PANEL_TOOL_NAME,
  MANAGE_OPS_PANEL_MASTER_ACTIONS,
  ManageOpsPanelInputSchema,
  ManageOpsPanelOutputSchema,
  type OpsPanelRuntimePort,
  type OpsPanelPortProgressView,
} from "@stepvoke/contracts";
import { manageOpsPanelToolEntry, manageOpsPanelHandler } from "../src/tool/handlers/manage-ops-panel.js";
import { SUBAGENT_CHILD_FORCED_DISALLOWED_TOOLS } from "../src/subagent/tool-policy.js";
import type { ToolExecutionContext } from "../src/tool/types.js";

// ManageOpsPanel（2026-12-26 运营面板退役后 = 进度账本工具面，
// specs/requirements-approval-feedback-panel.md §0-A + specs/progress-ledger.md）：
// handler 是身份派生 + 端口投递的薄层——测试守身份派生（机制层）、动作路由（schema
// 判别）与端口缺席报错；master 独占在 host 服务层 assert（progressLedger.test.ts 覆盖）。
// 审核反馈动作与 worker 变体已随面板退役删除。

const PROGRESS_VIEW: OpsPanelPortProgressView = {
  entries: [
    {
      id: "PRG-0001",
      title: "触发器系统一期落地",
      body: "注册表/工具/引擎/投递链核心链路完成。",
      createdBy: "system",
      createdAt: "2026-11-30T00:00:00.000Z",
      updatedAt: "2026-11-30T00:00:00.000Z",
    },
  ],
};

function createPort(overrides: Partial<OpsPanelRuntimePort> = {}): OpsPanelRuntimePort {
  return {
    async getProgressView() {
      return PROGRESS_VIEW;
    },
    async appendProgress() {
      return { entry: PROGRESS_VIEW.entries[0] };
    },
    async updateProgress() {
      return { entry: PROGRESS_VIEW.entries[0] };
    },
    async deleteProgress() {
      return { id: "PRG-0002" };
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

describe("ManageOpsPanel tool (progress ledger)", () => {
  it("registers the progress-only action set under the tool name", () => {
    expect(manageOpsPanelToolEntry.metadata.name).toBe(MANAGE_OPS_PANEL_TOOL_NAME);
    expect([...MANAGE_OPS_PANEL_MASTER_ACTIONS]).toEqual([
      "list_progress",
      "append_progress",
      "update_progress",
      "delete_progress",
    ]);
    // 子 runtime 强制禁用名单仍含本工具（进度账本是 master 的叙事）。
    expect(SUBAGENT_CHILD_FORCED_DISALLOWED_TOOLS.includes(MANAGE_OPS_PANEL_TOOL_NAME)).toBe(true);
  });

  it("rejects when the port is missing (standalone CLI)", async () => {
    await expect(
      manageOpsPanelHandler({ action: "list_progress" }, contextWith(undefined, undefined)),
    ).rejects.toThrow(/opsPanelRuntimePort missing/);
  });

  it("derives the master actor from the session identity and routes list_progress to the port", async () => {
    const port = createPort({
      async getProgressView(request) {
        expect(request.actor).toEqual({ role: "agent", agentId: "master" });
        expect(request.sessionId).toBe("sess_test");
        return PROGRESS_VIEW;
      },
    });
    const output = await manageOpsPanelHandler({ action: "list_progress" }, contextWith(undefined, port));
    expect(output).toEqual({ progressEntries: PROGRESS_VIEW.entries });
  });

  it("derives the worker actor from the worker identity on write actions (service layer asserts master)", async () => {
    const port = createPort({
      async appendProgress(request) {
        expect(request.actor).toEqual({ role: "agent", agentId: "worker:wkr-1" });
        expect(request.title).toBe("采集链路修复完成");
        return { entry: PROGRESS_VIEW.entries[0] };
      },
    });
    await manageOpsPanelHandler(
      { action: "append_progress", title: "采集链路修复完成" },
      contextWith({ workerId: "wkr-1" }, port),
    );
  });

  it("routes append/update/delete_progress with remapped output fields", async () => {
    const calls: string[] = [];
    const port = createPort({
      async appendProgress(request) {
        calls.push("append");
        expect(request.title).toBe("方向调整");
        expect(request.links).toEqual(["docs/plan.md"]);
        return { entry: PROGRESS_VIEW.entries[0] };
      },
      async updateProgress(request) {
        calls.push("update");
        expect(request.entryId).toBe("PRG-0001");
        expect(request.body).toBe("");
        return { entry: PROGRESS_VIEW.entries[0] };
      },
      async deleteProgress(request) {
        calls.push("delete");
        expect(request.entryId).toBe("PRG-0001");
        return { id: "PRG-0001" };
      },
    });
    const ctx = contextWith(undefined, port);
    const appended = await manageOpsPanelHandler(
      { action: "append_progress", title: "方向调整", links: ["docs/plan.md"] },
      ctx,
    );
    expect(appended).toEqual({ progressEntry: PROGRESS_VIEW.entries[0] });
    const updated = await manageOpsPanelHandler(
      { action: "update_progress", entryId: "PRG-0001", body: "" },
      ctx,
    );
    expect(updated).toEqual({ progressEntry: PROGRESS_VIEW.entries[0] });
    const deleted = await manageOpsPanelHandler(
      { action: "delete_progress", entryId: "PRG-0001" },
      ctx,
    );
    expect(deleted).toEqual({ deletedProgressId: "PRG-0001" });
    expect(calls).toEqual(["append", "update", "delete"]);
  });

  it("rejects retired actions, missing required fields, and misplaced params on the schema", () => {
    // 面板退役动作（create_review/create_feedback/resolve_feedback/acknowledge_review/
    // list/get）不再是合法 action。
    expect(ManageOpsPanelInputSchema.safeParse({ action: "create_review" }).success).toBe(false);
    expect(ManageOpsPanelInputSchema.safeParse({ action: "create_feedback" }).success).toBe(false);
    expect(ManageOpsPanelInputSchema.safeParse({ action: "list" }).success).toBe(false);
    expect(ManageOpsPanelInputSchema.safeParse({ action: "get" }).success).toBe(false);
    // append_progress 必带 title；update/delete 必带 PRG- 前缀 entryId。
    expect(ManageOpsPanelInputSchema.safeParse({ action: "append_progress" }).success).toBe(false);
    expect(
      ManageOpsPanelInputSchema.safeParse({ action: "update_progress", entryId: "REV-0001" })
        .success,
    ).toBe(false);
    expect(
      ManageOpsPanelInputSchema.safeParse({ action: "delete_progress", entryId: "PRG-0001" })
        .success,
    ).toBe(true);
    // append_progress 空详情无意义（省略字段即可）。
    expect(
      ManageOpsPanelInputSchema.safeParse({
        action: "append_progress",
        title: "t",
        body: "",
      }).success,
    ).toBe(false);
  });

  it("output schema only carries progress fields", () => {
    const parsed = ManageOpsPanelOutputSchema.safeParse({
      progressEntries: [],
      deletedProgressId: "PRG-0001",
    });
    expect(parsed.success).toBe(true);
  });
});
