import {
  MANAGE_PROJECT_ENV_TOOL_NAME,
  ManageProjectEnvInputJsonSchema,
  ManageProjectEnvInputSchema,
  ManageProjectEnvOutputJsonSchema,
  ManageProjectEnvOutputSchema,
  CoreErrorType,
  createCoreError,
  type ManageProjectEnvInput,
  type ManageProjectEnvOutput,
  type TraceContext,
} from "@stepvoke/contracts";
import type { ToolEntry, ToolHandler } from "../types.js";

const MAX_PROJECT_ENV_MODEL_BYTES = 16_000;

// 项目环境变量表（2026-12-03，specs/project-env-vars.md）：智能体操作项目级配置的唯一
// 工具面。所有动作经 ProjectEnvRuntimePort 反向请求落到 host env 服务（key 校验/限额/
// 机密加密与 merge 语义在服务层强制，本 handler 只做身份派生与投递）。updatedBy 机制层
// 派生（context.workerIdentity，manage-ops-panel resolveOpsPanelActor 同款原则），不采信
// 模型传值。任意智能体可用（worker 建触发器同样要声明/写变量；裁决 2：机密值可读可写）。
function resolveProjectEnvActor(context: Parameters<ToolHandler>[1]): "master" | `worker:${string}` {
  const workerId = (context.workerIdentity?.workerId ?? "").trim();
  return workerId.length > 0 ? `worker:${workerId}` : "master";
}

function resolveProjectEnvTraceContext(
  context: Parameters<ToolHandler>[1],
): TraceContext | undefined {
  return (context as { trace?: TraceContext }).trace;
}

export const manageProjectEnvHandler: ToolHandler = async (input, context) => {
  const parsed = ManageProjectEnvInputSchema.parse(input) as ManageProjectEnvInput;

  if (!context.projectEnvRuntimePort) {
    throw createCoreError(
      CoreErrorType.ConfigurationError,
      "ManageProjectEnv is only available in sessions connected to a host with the project env service (projectEnvRuntimePort missing)",
      {
        context: { toolCallId: context.toolCallId, toolName: MANAGE_PROJECT_ENV_TOOL_NAME },
        recoverable: false,
      },
    );
  }

  const actor = { role: "agent", agentId: resolveProjectEnvActor(context) } as const;
  const trace = resolveProjectEnvTraceContext(context);
  switch (parsed.action) {
    case "list":
      return await context.projectEnvRuntimePort.list({
        sessionId: context.sessionId,
        actor,
        trace,
      });
    case "set":
      return await context.projectEnvRuntimePort.set({
        sessionId: context.sessionId,
        actor,
        key: parsed.key!,
        value: parsed.value!,
        ...(parsed.isSecret !== undefined ? { isSecret: parsed.isSecret } : {}),
        ...(parsed.description !== undefined ? { description: parsed.description } : {}),
        ...(parsed.enabled !== undefined ? { enabled: parsed.enabled } : {}),
        trace,
      });
    case "delete":
      return await context.projectEnvRuntimePort.delete({
        sessionId: context.sessionId,
        actor,
        key: parsed.key!,
        trace,
      });
  }
};

export const manageProjectEnvToolEntry: ToolEntry = {
  capability: "Manage the project environment variable table (list/set/delete per-project config)",
  metadata: {
    // 按需加载打标（specs/concise-prompt-mode.md §5.2）：环境变量模块工具。
    shouldDefer: true,
    searchHint: "project env module: per-project environment variables backing trigger envKeys",
    name: MANAGE_PROJECT_ENV_TOOL_NAME,
    description: [
      "Manage this project's environment variable table (specs/project-env-vars.md): API keys, endpoints, tokens, feature switches and other per-project configuration - the values a trigger script consumes via its envKeys declaration. NEVER hardcode secrets or deployment-specific values in script code; put them here so configuration can change without rewriting triggers and scripts stay safe to share.",
      "",
      "Actions:",
      "- list: all vars of this project (values in plaintext per project policy; isSecret rows are encrypted at rest - a storage detail invisible to you and to the user-facing UI, which shows values in plaintext).",
      "- set: create or merge a var. key is normalized to UPPER_SNAKE_CASE (STEPVOKE_* prefix and system names like PATH/PYTHONPATH are rejected); absent optional fields keep their previous value; flipping isSecret re-encrypts the same value. Carry the full value on every set.",
      "- delete: remove a var (unknown keys are reported, not silently ignored). Dependent triggers become unavailable until the value is provided again.",
      "",
      "Contract with trigger scripts: a script reads ONLY the keys declared in its config.envKeys (declare via ManageTriggers create/update) - declaring a dependency BEFORE the var exists is the standard flow (the trigger shows unavailable until the user fills the value, then the resident script starts automatically). Changing a declared var restarts dependent resident scripts automatically; undeclared vars are never injected and never cause restarts.",
    ].join("\n"),
    readOnly: false,
    destructive: false,
    concurrentSafe: false,
    sideEffectScope: "workspace",
    riskLevel: "medium",
    needsApproval: true,
  },
  handler: manageProjectEnvHandler,
  inputSchema: ManageProjectEnvInputJsonSchema,
  outputSchema: ManageProjectEnvOutputJsonSchema,
  runtimeInputSchema: ManageProjectEnvInputSchema,
  runtimeOutputSchema: ManageProjectEnvOutputSchema,
  permission: {
    permission: "edit",
    reason: "ManageProjectEnv changes the project environment variable table",
    riskLevel: "medium",
    sideEffectScope: "workspace",
    needsApproval: true,
    patternSources: ["input"],
    alwaysAllowPatternSources: ["input"],
    denyPriority: "beforeAsk",
  },
  resultBudget: {
    maxInlineBytes: MAX_PROJECT_ENV_MODEL_BYTES,
    maxModelBytes: MAX_PROJECT_ENV_MODEL_BYTES,
    strategy: "inline",
  },
  timeout: { kind: "none" },
  cancellation: {
    supported: false,
    cleanup: "none",
    userVisibleMessage: "ManageProjectEnv was cancelled; the env table is unchanged",
  },
  trace: {
    required: true,
    propagateToAdapters: false,
    recordInput: "summary",
    recordOutput: "summary",
  },
};
