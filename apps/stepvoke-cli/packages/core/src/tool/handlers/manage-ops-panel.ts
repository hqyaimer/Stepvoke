import {
  MANAGE_OPS_PANEL_TOOL_NAME,
  ManageOpsPanelInputJsonSchema,
  ManageOpsPanelInputSchema,
  ManageOpsPanelOutputSchema,
  CoreErrorType,
  createCoreError,
  type ManageOpsPanelInput,
  type ManageOpsPanelOutput,
  type TraceContext,
} from "@stepvoke/contracts";
import type { ToolEntry, ToolHandler } from "../types.js";

const MAX_OPS_PANEL_MODEL_BYTES = 32_768;

const OPS_PANEL_PROVIDER_OUTPUT_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  type: "object",
  properties: {
    progressEntries: { type: "array" },
    progressEntry: { type: "object" },
    deletedProgressId: { type: "string" },
    message: { type: "string" },
    error: { type: "string" },
  },
  additionalProperties: false,
};

// 项目进度账本（2026-11-25，specs/progress-ledger.md；2026-12-26 运营面板退役后本工具
// 只承载进度账本，specs/requirements-approval-feedback-panel.md §0-A）。所有动作经
// OpsPanelRuntimePort 反向请求落到 host 账本服务（master 独占在服务层 assert，本
// handler 只做身份派生与投递）。作者身份机制层派生（context.workerIdentity），不采信
// 模型传值——manage-triggers resolveOwnerAgentId 同款原则。
function resolveOpsPanelActor(context: Parameters<ToolHandler>[1]): "master" | `worker:${string}` {
  const workerId = (context.workerIdentity?.workerId ?? "").trim();
  return workerId.length > 0 ? `worker:${workerId}` : "master";
}

export const manageOpsPanelHandler: ToolHandler = async (input, context) => {
  const parsed = ManageOpsPanelInputSchema.parse(input) as ManageOpsPanelInput;

  if (!context.opsPanelRuntimePort) {
    throw createCoreError(
      CoreErrorType.ConfigurationError,
      "ManageOpsPanel is only available in sessions connected to a host with the progress ledger service (opsPanelRuntimePort missing)",
      {
        context: { toolCallId: context.toolCallId, toolName: MANAGE_OPS_PANEL_TOOL_NAME },
        recoverable: false,
      },
    );
  }

  const actor = { role: "agent", agentId: resolveOpsPanelActor(context) } as const;
  const trace = resolveOpsPanelTraceContext(context);
  switch (parsed.action) {
    // 端口返回是协议形状（{entries}/{entry}/{id}），必须在此重映射到工具输出 schema
    // 的专用字段（progressEntries/progressEntry/deletedProgressId）：输出的 entries/
    // entry 字段曾属于已退役的工作项判别 union（strict），进度条目原样挂上去会被
    // runtimeOutputSchema 拒收（2026-11-25 实测缺陷 P1-1：变更已生效但响应损坏）。
    case "list_progress": {
      const view = await context.opsPanelRuntimePort.getProgressView({
        sessionId: context.sessionId,
        actor,
        trace,
      });
      return { progressEntries: view.entries };
    }
    case "append_progress": {
      const result = await context.opsPanelRuntimePort.appendProgress({
        sessionId: context.sessionId,
        actor,
        title: parsed.title!,
        ...(parsed.body !== undefined ? { body: parsed.body } : {}),
        ...(parsed.links !== undefined ? { links: parsed.links } : {}),
        trace,
      });
      return { progressEntry: result.entry };
    }
    case "update_progress": {
      const result = await context.opsPanelRuntimePort.updateProgress({
        sessionId: context.sessionId,
        actor,
        entryId: parsed.entryId!,
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(parsed.body !== undefined ? { body: parsed.body } : {}),
        ...(parsed.links !== undefined ? { links: parsed.links } : {}),
        trace,
      });
      return { progressEntry: result.entry };
    }
    case "delete_progress": {
      const result = await context.opsPanelRuntimePort.deleteProgress({
        sessionId: context.sessionId,
        actor,
        entryId: parsed.entryId!,
        trace,
      });
      return { deletedProgressId: result.id };
    }
  }
};

export const manageOpsPanelToolEntry: ToolEntry = {
  capability: "Maintain the project progress ledger (read, append, fix, remove milestones)",
  metadata: {
    // 按需加载打标（specs/concise-prompt-mode.md §5.2）：进度账本模块工具；语义与
    // 协作段双份承载，defer 后按需加载不丢契约。
    shouldDefer: true,
    searchHint: "progress ledger module: project milestone timeline (append/update/delete)",
    name: MANAGE_OPS_PANEL_TOOL_NAME,
    description: [
      "Maintain the project's progress ledger - the milestone timeline of what has ACTUALLY happened, read by the user and maintained ONLY by you (workers have no access). It exists so anyone can grasp the project's thread at a glance; it shows effective final states only, is NOT an audit log, and keeps no revision history.",
      "",
      "## Semantics",
      "",
      "- append_progress records a milestone ONLY when it becomes fact: phase completions, direction changes, major decisions landed, major risks, notable external events. Do NOT record plans, back-and-forth, or per-task/per-action details (those live in task checklists and your status files). Keep the title one line; put depth into files and attach them via links (max 8).",
      "- list_progress before appending to avoid duplicates; keep the ledger short and current.",
      "- update_progress fixes a wrong entry in place; delete_progress removes an entry that turned out ineffective or was recorded by mistake (the system anchor cannot be deleted). Neither leaves any visible trace - recording \"previously said X, later changed to Y\" has no value here; just keep the final state.",
      "- Decisions and confirmations are NOT ledger material: anything the user should decide is asked in conversation as a blocking question, and outgoing content the user should approve is organized into a pending-review file and confirmed with the user in conversation before publishing.",
    ].join("\n"),
    modelInstructions: [
      "Record progress milestones the moment they become fact, with links to the files that carry the detail; maintain them in place (update/delete) so the ledger always reads as the project's clean thread.",
    ],
    allowedInPlanMode: true,
    readOnly: false,
    destructive: false,
    concurrentSafe: false,
    timeoutMs: 120_000,
    maxOutputBytes: MAX_OPS_PANEL_MODEL_BYTES,
    sideEffectScope: "workspace",
    riskLevel: "medium",
    needsApproval: false,
  },
  handler: manageOpsPanelHandler,
  formatModelContent: formatManageOpsPanelModelContent,
  inputSchema: ManageOpsPanelInputJsonSchema,
  outputSchema: OPS_PANEL_PROVIDER_OUTPUT_SCHEMA,
  runtimeInputSchema: ManageOpsPanelInputSchema,
  runtimeOutputSchema: ManageOpsPanelOutputSchema,
  permission: {
    permission: "edit",
    reason: "ManageOpsPanel changes the shared progress ledger",
    riskLevel: "medium",
    sideEffectScope: "workspace",
    needsApproval: true,
    patternSources: ["input"],
    alwaysAllowPatternSources: ["input"],
    denyPriority: "beforeAsk",
  },
  resultBudget: {
    maxInlineBytes: MAX_OPS_PANEL_MODEL_BYTES,
    maxModelBytes: MAX_OPS_PANEL_MODEL_BYTES,
    strategy: "truncate",
    preview: { maxBytes: MAX_OPS_PANEL_MODEL_BYTES, direction: "head" },
  },
  timeout: {
    defaultMs: 120_000,
    maxMs: 120_000,
    allowCallOverride: false,
  },
  cancellation: {
    supported: true,
    cleanup: "none",
    userVisibleMessage: "ManageOpsPanel was cancelled before the request completed",
  },
  trace: {
    required: true,
    propagateToAdapters: true,
    recordInput: "summary",
    recordOutput: "summary",
  },
};

function formatManageOpsPanelModelContent(output: unknown): string {
  const parsed = ManageOpsPanelOutputSchema.safeParse(output);
  if (!parsed.success) {
    return typeof output === "string" ? output : (JSON.stringify(output) ?? String(output));
  }
  const data = parsed.data as ManageOpsPanelOutput;
  const lines: string[] = [];
  if (data.progressEntries !== undefined) {
    lines.push(
      data.progressEntries.length === 0
        ? "No progress entries."
        : `Progress entries (${data.progressEntries.length}, chronological):`,
      ...data.progressEntries.map(formatProgressLine),
    );
  }
  if (data.progressEntry !== undefined) {
    lines.push("Progress entry:", formatProgressLine(data.progressEntry));
  }
  if (data.deletedProgressId !== undefined) {
    lines.push(`Deleted progress entry: ${data.deletedProgressId}`);
  }
  if (data.message !== undefined) lines.push(data.message);
  if (data.error !== undefined) lines.push(`error: ${data.error}`);
  return lines.join("\n");
}

function formatProgressLine(entry: {
  id: string;
  title: string;
  createdBy: string;
  links?: string[];
}): string {
  const links =
    entry.links !== undefined && entry.links.length > 0 ? ` (links: ${entry.links.join(", ")})` : "";
  return `${entry.id} [${entry.createdBy}] "${entry.title}"${links}`;
}

function resolveOpsPanelTraceContext(context: Parameters<ToolHandler>[1]): TraceContext {
  return (
    context.traceContext ?? {
      traceId: context.traceId,
      spanId: context.spanId,
      parentSpanId: context.parentSpanId,
      sessionId: context.sessionId,
      turnId: context.turnId,
    }
  );
}
