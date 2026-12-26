import {
  MANAGE_AGENT_FILES_TOOL_NAME,
  ManageAgentFilesInputJsonSchema,
  ManageAgentFilesInputSchema,
  ManageAgentFilesOutputJsonSchema,
  ManageAgentFilesOutputSchema,
  CoreErrorType,
  createCoreError,
  type AgentFilesRuntimePort,
  type AgentFilesPortActor,
  type ManageAgentFilesInput,
  type ManageAgentFilesOutput,
  type TraceContext,
} from "@stepvoke/contracts";
import type { ToolEntry, ToolHandler } from "../types.js";

const MAX_AGENT_FILES_MODEL_BYTES = 32_000;

/**
 * 登记动作发起者派生（specs/partner-agents.md §6；机制层事实，不采信模型传值）：
 * - personId：本轮发起人的人类身份（批 1 requesterUserId 链，host 盖印；匿名输入
 *   缺席按 owner 收口——单机世界缺省即机主）。
 * - writer：会话身份（分管 partnerIdentity 在场 → `partner:<personId>`；worker 身份
 *   在场 → `worker:<id>`；都缺席 = master）。
 * - domain：登记域归属（master null / 分管 personId / worker 名册 ownerId——ownerId
 *   随 worker 身份下发前 v1 由 worker 会话缺席收口 null，域归属随后续批次补齐）。
 */
export function resolveAgentFilesActor(context: Parameters<ToolHandler>[1]): AgentFilesPortActor & {
  domain?: string | null;
} {
  const personId =
    context.requesterUserId?.trim() || "owner";
  const partnerPersonId = context.partnerIdentity?.personId.trim() ?? "";
  if (partnerPersonId.length > 0) {
    return { personId, writer: `partner:${partnerPersonId}`, domain: partnerPersonId };
  }
  const workerId = context.workerIdentity?.workerId.trim() ?? "";
  if (workerId.length > 0) {
    return { personId, writer: `worker:${workerId}` };
  }
  return { personId, writer: "master" };
}

function resolveAgentFilesTraceContext(
  context: Parameters<ToolHandler>[1],
): TraceContext | undefined {
  return (context as { trace?: TraceContext }).trace;
}

export const manageAgentFilesHandler: ToolHandler = async (input, context) => {
  const parsed = ManageAgentFilesInputSchema.parse(input) as ManageAgentFilesInput;

  if (!context.agentFilesRuntimePort) {
    throw createCoreError(
      CoreErrorType.ConfigurationError,
      "ManageAgentFiles is only available in sessions connected to a host with the agent files registry (agentFilesRuntimePort missing)",
      {
        context: { toolCallId: context.toolCallId, toolName: MANAGE_AGENT_FILES_TOOL_NAME },
        recoverable: false,
      },
    );
  }

  const port: AgentFilesRuntimePort = context.agentFilesRuntimePort;
  const actor = resolveAgentFilesActor(context);
  const trace = resolveAgentFilesTraceContext(context);
  switch (parsed.action) {
    case "list":
      return await port.list({
        sessionId: context.sessionId,
        actor,
        trace,
      });
    case "register":
      return await port.register({
        sessionId: context.sessionId,
        actor,
        relPath: parsed.relPath!,
        trace,
      });
    case "set_status":
      return await port.setStatus({
        sessionId: context.sessionId,
        actor,
        status: parsed.status!,
        ...(parsed.fileId !== undefined ? { fileId: parsed.fileId } : {}),
        ...(parsed.relPath !== undefined ? { relPath: parsed.relPath } : {}),
        trace,
      });
    case "set_allowed_users":
      return await port.setAllowedUsers({
        sessionId: context.sessionId,
        actor,
        ...(parsed.fileId !== undefined ? { fileId: parsed.fileId } : {}),
        ...(parsed.relPath !== undefined ? { relPath: parsed.relPath } : {}),
        personIds: parsed.personIds!,
        trace,
      });
    case "reconcile_report":
      return { report: await port.reconcileReport({ sessionId: context.sessionId, actor, trace }) };
    case "mark_reconciled":
      return await port.markReconciled({
        sessionId: context.sessionId,
        actor,
        trace,
      });
  }
};

export const manageAgentFilesToolEntry: ToolEntry = {
  capability: "Manage the shared-face file registry (list/register per-project agent files)",
  metadata: {
    // 按需加载打标（specs/concise-prompt-mode.md §5.2）：共享面文件登记模块工具。
    shouldDefer: true,
    searchHint: "agent files module: shared-face file registration catalog (agent_files)",
    name: MANAGE_AGENT_FILES_TOOL_NAME,
    description: [
      "Manage this project's shared-face file registry (specs/partner-agents.md): a central catalog of rule/progress/knowledge files under AGENTS.md and .stepvoke/**, recording who created/modified each file and who can see it. The registry stores RELATIVE PATHS ONLY - never file content.",
      "",
      "REGISTRATION CONTRACT (mandatory): writes that did NOT go through the file tools (bash redirection, mv, script writes) MUST be registered manually via the register action - same for renames/moves done via commands. This keeps the catalog complete for the master's reconciliation and for future per-user file distribution. File-tool writes are auto-registered; you only fix misses here.",
      "",
      "Actions:",
      "- list: entries visible to you (visibility = creator ∪ all modifiers ∪ allowed_users; an empty allowed_users field defaults to all modifiers being able to see the file).",
      "- register: create or refresh the entry for relPath after a non-tool write (path relative to project root).",
      "- set_status: tombstone (deleted) or restore (active) an entry; deletion preserves history.",
      "- set_allowed_users: grant visibility explicitly (master/owner only).",
      "- reconcile_report / mark_reconciled: the master's reconciliation routine (diff since watermark + self-heal scan, then advance the watermark). Master only.",
    ].join("\n"),
    readOnly: false,
    destructive: false,
    concurrentSafe: false,
    sideEffectScope: "workspace",
    riskLevel: "low",
    needsApproval: false,
  },
  handler: manageAgentFilesHandler,
  inputSchema: ManageAgentFilesInputJsonSchema,
  outputSchema: ManageAgentFilesOutputJsonSchema,
  runtimeInputSchema: ManageAgentFilesInputSchema,
  runtimeOutputSchema: ManageAgentFilesOutputSchema,
  permission: {
    permission: "read",
    reason: "ManageAgentFiles reads and updates the agent files registry (metadata only)",
    riskLevel: "low",
    sideEffectScope: "workspace",
    needsApproval: false,
    patternSources: ["input"],
    alwaysAllowPatternSources: ["input"],
    denyPriority: "beforeAsk",
  },
  resultBudget: {
    maxInlineBytes: MAX_AGENT_FILES_MODEL_BYTES,
    maxModelBytes: MAX_AGENT_FILES_MODEL_BYTES,
    strategy: "inline",
  },
  timeout: { kind: "none" },
  cancellation: {
    supported: false,
    cleanup: "none",
    userVisibleMessage: "ManageAgentFiles was cancelled; the registry is unchanged",
  },
  trace: {
    required: true,
    propagateToAdapters: false,
    recordInput: "summary",
    recordOutput: "summary",
  },
};
