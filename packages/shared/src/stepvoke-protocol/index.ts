import { requestVerificationReasons } from "../request-security-edition/verification-policy.js";
import { stepvokeProtocolTraceSchema } from "./trace.js";
// Bot 反向回复的名字解析/待澄清结果与 App、CLI 使用同一严格 schema。
export { channelReplyRequestSchema, channelReplyResultSchema } from "../channel-mention.js";
export { stepvokeProtocolTraceSchema, type StepvokeProtocolTrace } from "./trace.js";
import {
  databaseMigrationFactsSchema,
  databaseStartupErrorCodeSchema,
  databaseStartupErrorDetailsSchema,
} from "../database-startup.js";
import {
  MCP_APPS_APP_TOOLS_MAX_PER_INSTANCE,
  MCP_APPS_APP_TOOL_CALL_ID_MAX_CHARS,
  MCP_APPS_APP_TOOL_ERROR_MESSAGE_MAX_CHARS,
  mcpAppsAppToolCallResultSchema,
  mcpAppsAppToolDescriptorSchema,
} from "../mcp-apps/appTools.js";
import { mcpAppsSamplingParamsSchema, mcpAppsSamplingResultSchema } from "../mcp-apps/sampling.js";
import { mcpAppInstanceSchema } from "../mcp-apps/instance.js";
export { conversationQuoteSchema, conversationQuotesSchema } from "../conversationSelection.js";
/* oxlint-disable eslint(max-lines) -- Stepvoke Protocol schema 需要单文件导出，方便 app 与 agent 共享同一份协议契约。 */
// ── 旧协议删除边界──────────────────────
// 剩余 ~257 个导出：旧 Stepvoke Protocol 方法契约、请求/响应/事件 schema、
// session/workspace state snapshot 投影等（承重类型已迁 stepvoke-protocol-legacy-types.ts）。
// 已连根删除的死词（词表+schema+两侧实现）：session/steer、session/rewind、
// session/rewindCascade、session/previewFileRewind、session/applyFileRewind、
// prompt/enhance 全簇（含 promptEnhanceResult 通知）、plugins/marketplace/list；
// session/fork 客户端链已删（op+schema 留存 = v4 forkSessionAtMessage 钩子消费）。
// 消费者：services 旧栈（stepvokeProtocolClient/stepvokeAgent/stepvokeAgentService/stepvokeSession*）、
// CLI bootstrap 旧协议 server（stepvoke-protocol/server-operations、plugins、session-mapper 等）、
// UI 旧投影（stepvokeSessionProjection 等读路径）。
// 上述旧协议 client/server 组删除时，本文件整体删除。
// 注：外部零消费 schema 多为存活 schema 联合的内部依赖，随宿主文件一起处理，勿单删。
import { z } from "zod";
// ops-panel 协议词汇（2026-11-24 运营面板；v2 2026-11-30 重定位为审核/反馈两 kind）：
// opsPanel/* 反向请求族直接组合 ops-panel 的条目/视图/actor schema（同包单一收口）。
import {
  opsPanelActorSchema,
  opsPanelEntrySchema,
  opsPanelViewSchema,
  progressEntrySchema,
  progressViewSchema,
  reviewItemSchema,
} from "../ops-panel/index.js";
// 项目环境变量协议词汇（2026-12-03，specs/project-env-vars.md）：projectEnv/* 反向请求族
// 直接组合 project-env 的条目 schema（同包单一收口；key 校验/限额/机密加密在服务层）。
import {
  PROJECT_ENV_MAX_VALUE_BYTES,
  projectEnvVarSchema,
} from "../project-env/index.js";
// 共享面文件登记表协议词汇（2026-12-13，specs/partner-agents.md §6）：agentFiles/* 反向
// 请求族直接组合 agent-files 的条目 schema（同包单一收口；可见性/登记语义在服务层）。
import { agentFileEntrySchema } from "../agent-files/index.js";
// 消息流看板流事件（2026-12-09，specs/message-flow-board.md）：flowEvents/query 组合
// message-flow 的流事件 schema（同包单一收口）。
import {
  flowBoardQueryResultSchema,
  type FlowBoardQueryResult,
} from "../message-flow/index.js";
import { accountProviderUnavailableReasonSchema } from "../account-provider-state.js";
import { bashOutputDisplaySchema } from "../bash-output-display.js";
import { stepvokeAutomationBotDeliveryTargetSchema } from "../bots.js";
import { executionOutputPreviewSchema } from "../execution-output-preview.js";
import { completeModelPropertiesDataSchema } from "../model-config.js";
import { modelExecutionSchema } from "../model-execution.js";
export type { ModelExecutionSelectionFallback } from "../model-execution.js";
export * from "../off-peak-execution.js";
import { modelSelectionSchema } from "../model-selection.js";
import { APP_USAGE_RANGES, appUsageSnapshotSchema } from "../usage-stats.js";
import { DYNAMIC_WORKFLOW_MODES } from "../dynamic-workflow-feature.js";
import { errorAttributionSchema } from "../stepvoke-protocol-v4/snapshot.js";
// 后台详情共享精简的只读响应 schema，不携带命令或计时元数据。
export * from "../background-bash-output.js";
export * from "../process-diagnostic.js";
export { attachmentSourceKindSchema, type AttachmentSourceKind } from "../attachment-source.js";
import { PROTOCOL_V4_LIMITS } from "../stepvoke-protocol-v4/core.js";

export const stepvokeTopicResourceReadParamsSchema = z
  .object({
    requestId: z.string().min(1).max(256),
    taskId: z.string().min(1).max(256),
    inputId: z.string().min(1).max(256),
    authorizationId: z.string().min(1).max(256),
    messageId: z.string().min(1).max(256),
    resourceIndex: z.number().int().nonnegative(),
  })
  .strict();
export const stepvokeTopicResourceReadResultSchema = z
  .object({
    ref: z.string().min(1),
    fileName: z.string().min(1).max(1024),
    mime: z.string().min(1).max(256),
    bytes: z.number().int().min(0).max(PROTOCOL_V4_LIMITS.attachmentMaxBytes),
  })
  .strict();
export const stepvokeTopicResourceCancelParamsSchema = z
  .object({ requestId: z.string().min(1).max(256), taskId: z.string().min(1).max(256) })
  .strict();
export const stepvokeTopicResourceCancelResultSchema = z
  .object({ cancelled: z.boolean() })
  .strict();
export type StepvokeTopicResourceReadParams = z.infer<
  typeof stepvokeTopicResourceReadParamsSchema
>;
export type StepvokeTopicResourceReadResult = z.infer<
  typeof stepvokeTopicResourceReadResultSchema
>;
export {
  activeWorkSummarySchema,
  type ActiveWorkSummary,
} from "../stepvoke-protocol-v4/snapshot.js";
// browser-use 命令/结果契约单一来源：agent 构造、协议校验和 main executor 共用同一 schema。
import {
  browserBackendListResultSchema,
  browserSessionContextKindSchema,
} from "../browser-use/backend.js";
import { browserClientModeSchema, browserCommandSchema } from "../browser-use/commands.js";
import { browserCommandResultSchema } from "../browser-use/result.js";
import { appToolSearchModeSchema } from "../app-runtime-preferences.js";
import { integratedTerminalShellSelectionSchema } from "../validationAppSettings.js";
import { stepvokeTaskModeSchema } from "../stepvoke-task-mode-schema.js";
import {
  OFFICIAL_AUTH_CONSUMER_KINDS,
  OFFICIAL_MCP_AUTH_PORT_FAILURE_REASONS,
} from "../official-mcp-auth.js";
import {
  stepvokeSyntheticUserMessageSourceSchema as legacyStepvokeSyntheticUserMessageSourceSchema,
  stepvokeDeliveryKindSchema,
  stepvokeInteractionRequestOriginSchema,
  stepvokeMessagePartSchema,
  stepvokeMessageVisibilitySchema,
  stepvokeMessageWithPartsSchema,
  stepvokePermissionDecisionSchema,
  stepvokePermissionResponseSchema,
  stepvokePermissionUpdateSchema,
  stepvokeSessionApiRetryStatusSchema,
  stepvokeSessionContextUsageSchema,
  stepvokeSessionGoalSchema,
  stepvokeSessionGoalVerificationSchema,
  stepvokeSessionGoalVerificationTimelineSchema,
  stepvokeSessionInfoSchema,
  stepvokeSessionKindSchema,
  stepvokeSessionModeSchema,
  stepvokeSessionRuntimeStateSchema,
  stepvokeSessionStatusSchema,
  stepvokeToolStateSchema,
  stepvokeWorkspaceRefSchema,
} from "../stepvoke-protocol-legacy-types.js";

export * from "../local-ttft/contract.js";
export {
  hookExecutionProjectionSchema,
  hookInvocationRowSchema,
  type HookExecutionProjection,
  type HookInvocationRow,
} from "../stepvoke-protocol-v4/rows.js";

export {
  sessionsIndexReconcileParamsSchema,
  sessionsIndexReconcileResultSchema,
  type SessionsIndexReconcileParams,
  type SessionsIndexReconcileResult,
} from "../stepvoke-protocol-v4/sessions-index.js";

export const STEPVOKE_PROTOCOL_NAME = "Stepvoke Protocol" as const;
export const STEPVOKE_PROTOCOL_VERSION = 1 as const;
// V4 wire 与 legacy 主协议并存；禁止为了 V4 physical framing 改写 legacy 版本。
export const STEPVOKE_PROTOCOL_V4_WIRE_VERSION = 3 as const;
export const stepvokeRuntimeCapabilitiesSchema = z.object({
  sessionLifecycleWorkspace: z.boolean().optional(),
  sessionDirectorySource: z.boolean().optional(),
  sessionWorkspaceRouting: z.boolean().optional(),
  genUiContext: z.boolean().optional(),
  historyFirst: z.boolean().optional(),
  independentPlanState: z.boolean().optional(),
  /** CLI 认识 rowsRange 的 residency 参数；旧 CLI 会剥掉它并冷恢复，Host 据此拒绝转发。 */
  residentRowsRange: z.boolean().optional(),
});
export const stepvokeRuntimeCapabilitiesParamsSchema = z
  .object({
    hostCapabilities: z
      .object({
        sessionDirectorySource: z.boolean().optional(),
        sessionWorkspaceRouting: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export const stepvokeProtocolErrorCodes = {
  sessionUnavailable: -32004,
} as const;

const nonEmptyString = z.string().trim().min(1);
const jsonObjectSchema = z.record(z.string(), z.unknown());
const timestampMsSchema = z.number().int().nonnegative();
const protocolInstantSchema = z.union([timestampMsSchema, nonEmptyString, z.date()]);

// Tool result display 不受模型文本 budget 约束；Node REPL 图片必须在 Agent/App 协议边界
// 做严格限长，避免截图把 continuous 或 replayable 消息扩成无界载荷。
export const stepvokeNodeReplImageToolResultDisplaySchema = z
  .object({
    kind: z.literal("node_repl_images"),
    images: z
      .array(
        z
          .object({
            base64: z
              .string()
              .min(1)
              .max(200 * 1024),
            mimeType: z.string().regex(/^image\/[a-z0-9.+-]+$/iu),
          })
          .strict(),
      )
      .min(1)
      .max(2),
    truncated: z.boolean().optional(),
    source: z.literal("browser_turn_end").optional(),
  })
  .strict();

// 同理：CreateWorkflow 的类型检查诊断也是 display 通道，必须在协议边界限长，
// 避免大量诊断把 continuous/replayable 消息扩成无界载荷。
// causalityGraph 在工具输出边界已限长，这里镜像同一组上界（与 v4 rows 保持一致）。
// 图的词汇表刻意很小：step 卡片 + actor 车道 + 一种箭头（runs after，`back` 只标回边）+
// 返回物标记。分析器的 kind / certainty / exact / region 不进载荷。
// 名字只在运行时成形（`` agent(`研究员${i + 1}`) ``）时静态能拿到的形状：第一个洞之前的
// 字面量（head）与最后一个洞之后的字面量（tail）。至少一个在场，两者都已 trim 且含实义字符。
// Bug 修复：这两个字段随 0a8b059f40 落进 contracts 与 v4 镜像，v3 这份漏改——.strict()
// 之下带插值名的工作流会让整个 display 验证失败、图整块消失，所以这里必须与 v4 逐字段对齐。
const stepvokeWorkflowNamePatternSchema = z
  .object({
    head: z.string().min(1).max(128).optional(),
    tail: z.string().min(1).max(128).optional(),
  })
  .strict();

// 一条边 = runs after；step 边与阶段边同形，`back` 只标循环回边。
const stepvokeWorkflowEdgeSchema = z
  .object({
    from: z.string().min(1).max(64),
    to: z.string().min(1).max(64),
    back: z.literal(true).optional(),
  })
  .strict();

const stepvokeCreateWorkflowCausalityGraphDisplaySchema = z
  .object({
    steps: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64),
            // `hole`：开着的留白自己的站点（docs/dynamic-workflow/presentation.md「Holes on the timeline」）；镜像 v4。
            kind: z.enum(["ask", "world-read", "hole"]),
            label: z.string().min(1).max(128),
            // 内联 `agent()` receiver 让 label 落到兜底串时，那个名字的静态形状。
            labelPattern: stepvokeWorkflowNamePatternSchema.optional(),
            line: z.number().int().positive().optional(),
            column: z.number().int().positive().optional(),
            lane: z.string().min(1).max(64),
            lanes: z.array(z.string().min(1).max(64)).max(32).optional(),
            // 展开自的站点 id，只出现在 may-set 车道展开的拷贝上（实时叠加的关联键）；
            // 加字段是 additive 的，不带它的旧载荷照常通过 .strict()。
            source: z.string().min(1).max(64).optional(),
            // 作者用 `phase("…")` 标记划入的阶段。
            // 与图的 phases / phaseEdges / exits 同进同退：全在场或全缺席。
            phase: z.string().min(1).max(64).optional(),
            repeat: z.enum(["stack", "serial"]).optional(),
            // 这个站点是某次补全写进来的：值是那个留白的站点 id；镜像 v4。
            fill: z.string().min(1).max(64).optional(),
          })
          .strict(),
      )
      .max(64),
    lanes: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64),
            name: z.string().min(1).max(128).optional(),
            // `name` 缺席而 agent() 首参是带洞的模板串时的静态形状；与 name 互斥。
            namePattern: stepvokeWorkflowNamePatternSchema.optional(),
            line: z.number().int().positive().optional(),
            column: z.number().int().positive().optional(),
          })
          .strict(),
      )
      .max(32),
    // 参与者与交接；镜像 v4。
    participants: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64),
            phase: z.string().min(1).max(64),
            lane: z.string().min(1).max(64),
            steps: z.array(z.string().min(1).max(64)).min(1).max(64),
            member: z
              .object({ index: z.number().int().nonnegative(), of: z.number().int().positive() })
              .strict()
              .optional(),
            many: z.literal(true).optional(),
          })
          .strict(),
      )
      .max(64),
    handoffs: z
      .array(
        stepvokeWorkflowEdgeSchema
          .extend({ types: z.array(z.string().min(1).max(128)).min(1).max(8).optional() })
          .strict(),
      )
      .max(256),
    // 阶段词汇表：作者施加的分组结构，主画面以它为节点。与 phaseEdges / exits / Step.phase
    // 全有或全无——零标记脚本全缺席，UI 据此退回 step/车道视图。零成员阶段也在表里。
    // `unphased` 无 name，显示名由 UI 本地化。
    phases: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64),
            name: z.string().min(1).max(128).optional(),
            line: z.number().int().positive().optional(),
            column: z.number().int().positive().optional(),
            // 进入本阶段时还在跑的其他阶段（它们的 strand 尚未 join），阶段表序，不含自己，
            // 为空时缺席。是节点事实而不是边——控制没有从那里转移过来，所以不进 phaseEdges。
            // 时间轴据此把相邻阶段折成一条分叉的「带」，侧栏迷你轨道画成双线段。
            alongside: z.array(z.string().min(1).max(64)).min(1).max(32).optional(),
            // 这个阶段是某次补全写进来的：值是那个留白的站点 id；镜像 v4。
            fill: z.string().min(1).max(64).optional(),
          })
          .strict(),
      )
      .max(32)
      .optional(),
    phaseEdges: z.array(stepvokeWorkflowEdgeSchema).max(128).optional(),
    // 阶段流（docs/dynamic-workflow/presentation.md「Streams」）：两端互为 alongside 的 data 边，
    // 只有 {from, to}——不是 runs after，不进 phaseEdges、不带 back。与词汇表同进同退。
    phaseStreams: z
      .array(z.object({ from: z.string().min(1).max(64), to: z.string().min(1).max(64) }).strict())
      .max(128)
      .optional(),
    // 还开着的留白，源码序（docs/dynamic-workflow/authoring.md「Holes」）；镜像 v4。
    holes: z
      .array(
        z
          .object({
            siteId: z.string().min(1).max(64),
            name: z.string().min(1).max(128),
            type: z.string().min(1).max(128),
            phase: z.string().min(1).max(64).optional(),
            tail: z.boolean().optional(),
          })
          .strict(),
      )
      .max(32)
      .optional(),
    // 控制流可在其后正常完成的阶段（阶段视图的「阶段 → 返回物」箭头）；组内可为空数组。
    exits: z.array(z.string().min(1).max(64)).max(32).optional(),
    sink: z.array(z.string().min(1).max(64)).max(64).optional(),
    truncated: z.boolean().optional(),
  })
  .strict();

export const stepvokeCreateWorkflowToolResultDisplaySchema = z
  .object({
    kind: z.literal("create_workflow"),
    ok: z.boolean(),
    errorCount: z.number().int().nonnegative(),
    diagnostics: z
      .array(
        z
          .object({
            line: z.number().int().nonnegative(),
            column: z.number().int().nonnegative(),
            code: z.number().int().nonnegative(),
            message: z.string().min(1).max(2_048),
          })
          .strict(),
      )
      .max(100),
    causalityGraph: stepvokeCreateWorkflowCausalityGraphDisplaySchema.optional(),
    truncated: z.boolean().optional(),
    // FillWorkflowHole 行补的是哪处留白（docs/dynamic-workflow/presentation.md「The fill row」）；镜像 v4。
    // 修复原因：dwf-recursive 只给 contracts 与 v4 加了留白字段，v3 的 .strict() 拒掉整条 tool.updated，
    // 桌面端 v3 订阅于是把含留白的 CreateWorkflow / FillWorkflowHole 结果当无效事件丢掉。
    fill: z
      .object({
        siteId: z.string().min(1).max(64),
        name: z.string().min(1).max(128),
        draftPath: z.string().min(1).max(1_024).optional(),
        line: z.number().int().positive().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const stepvokeToolResultObjectSchema = jsonObjectSchema.superRefine((result, context) => {
  const display = result.display;
  if (typeof display !== "object" || display === null || Array.isArray(display)) {
    return;
  }
  const kind = (display as Record<string, unknown>).kind;
  const schemaByKind: Record<string, z.ZodTypeAny> = {
    node_repl_images: stepvokeNodeReplImageToolResultDisplaySchema,
    create_workflow: stepvokeCreateWorkflowToolResultDisplaySchema,
    bash_output: bashOutputDisplaySchema,
  };
  const schema = typeof kind === "string" ? schemaByKind[kind] : undefined;
  if (!schema) return;
  const parsed = schema.safeParse(display);
  if (parsed.success) return;
  for (const issue of parsed.error.issues) {
    context.addIssue({ ...issue, path: ["display", ...issue.path] });
  }
});

export const stepvokeProtocolRequestIdSchema = z.union([z.string(), z.number().int()]);
export type StepvokeProtocolRequestId = z.infer<typeof stepvokeProtocolRequestIdSchema>;

// 远程历史附件仅通过现有连接的私有反向频道传输，单块保持在 RPC 帧预算内。
export const TOPIC_RESOURCE_RELAY_CHUNK_BYTES = 384 * 1024;
export const TOPIC_RESOURCE_RELAY_CHANNEL = "host-topic-resource";
export const stepvokeTopicResourceRelayRequestSchema = stepvokeTopicResourceReadParamsSchema
  .extend({
    workspacePath: z.string().min(1).max(4096),
    workspaceIdentity: z.string().min(1).max(4096),
    remoteSessionId: z.string().min(1).max(256),
    trace: stepvokeProtocolTraceSchema.optional(),
  })
  .strict();
export type StepvokeTopicResourceRelayRequest = z.infer<
  typeof stepvokeTopicResourceRelayRequestSchema
>;
export const stepvokeTopicResourceRelayKeySchema = stepvokeTopicResourceCancelParamsSchema;
export const stepvokeTopicResourceRelayChunkRequestSchema = stepvokeTopicResourceRelayKeySchema
  .extend({
    index: z.number().int().nonnegative(),
  })
  .strict();
export const stepvokeTopicResourceRelayMetadataSchema = z
  .object({
    fileName: z.string().min(1).max(1024),
    mime: z.string().min(1).max(256),
    bytes: z.number().int().min(0).max(PROTOCOL_V4_LIMITS.attachmentMaxBytes),
    totalChunks: z
      .number()
      .int()
      .min(0)
      .max(Math.ceil(PROTOCOL_V4_LIMITS.attachmentMaxBytes / TOPIC_RESOURCE_RELAY_CHUNK_BYTES)),
    checksum: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  })
  .strict();
export const stepvokeTopicResourceRelayChunkSchema = z
  .object({
    dataBase64: z.string().max((TOPIC_RESOURCE_RELAY_CHUNK_BYTES / 3) * 4),
  })
  .strict();

export const stepvokeProtocolRequestSchema = z
  .object({
    id: stepvokeProtocolRequestIdSchema,
    method: nonEmptyString,
    params: z.unknown().optional(),
    trace: stepvokeProtocolTraceSchema.optional(),
  })
  .strict();
export type StepvokeProtocolRequest = z.infer<typeof stepvokeProtocolRequestSchema>;

export const stepvokeProtocolNotificationSchema = z
  .object({
    method: nonEmptyString,
    params: z.unknown().optional(),
    trace: stepvokeProtocolTraceSchema.optional(),
  })
  .strict();
export type StepvokeProtocolNotification = z.infer<typeof stepvokeProtocolNotificationSchema>;

export const stepvokeProtocolResponseSchema = z
  .object({
    id: stepvokeProtocolRequestIdSchema,
    result: z.unknown(),
  })
  .strict();
export type StepvokeProtocolResponse = z.infer<typeof stepvokeProtocolResponseSchema>;

export const stepvokeProtocolErrorSchema = z
  .object({
    id: stepvokeProtocolRequestIdSchema,
    error: z
      .object({
        code: z.number().int(),
        message: nonEmptyString,
        data: z.unknown().optional(),
      })
      .strict(),
  })
  .strict();
export type StepvokeProtocolError = z.infer<typeof stepvokeProtocolErrorSchema>;

export const stepvokeProtocolMessageSchema = z.union([
  stepvokeProtocolRequestSchema,
  stepvokeProtocolNotificationSchema,
  stepvokeProtocolResponseSchema,
  stepvokeProtocolErrorSchema,
]);
export type StepvokeProtocolMessage = z.infer<typeof stepvokeProtocolMessageSchema>;

export const stepvokeProtocolNotifications = {
  storageStartup: "startup/storageState",
  providerRuntimeHeadersCancelled: "interaction/providerRuntimeHeadersCancelled",
  mcpTelemetry: "process/mcpTelemetry",
  mcpResourceSamples: "process/mcpResourceSamples",
  toolExecResource: "process/toolExecResource",
  pluginOperationProgress: "plugins/operationProgress",
  processResourceSample: "process/resourceSample",
  processNetworkRequests: "process/networkRequests",
} as const;

/** 启动控制面独立于 task stream；数据库身份不可携带路径/凭据。 */
export const stepvokeStorageStartupStateSchema = z
  .object({
    schemaVersion: z.literal(1),
    attemptId: z.string().min(1).max(128),
    sequence: z.number().int().positive(),
    databaseId: z.string().min(1).max(128),
    databaseKind: z.enum(["session", "tasks-index"]),
    phase: z.enum(["checking", "waiting_for_lock", "migrating", "committing", "ready", "failed"]),
    // 包含锁内、版本 SQL 之前的可选 lastAppliedMigrationId；旧通知仍可解析。
    migration: databaseMigrationFactsSchema.optional(),
    elapsedMs: z.number().nonnegative().finite(),
    completed: z.number().int().nonnegative().optional(),
    total: z.number().int().nonnegative().optional(),
    errorCode: databaseStartupErrorCodeSchema.optional(),
    ...databaseStartupErrorDetailsSchema.shape,
  })
  .strict()
  .superRefine((state, context) => {
    if (state.phase === "failed" && !state.errorCode)
      context.addIssue({ code: "custom", message: "failed requires errorCode" });
  });
export type StepvokeStorageStartupState = z.infer<typeof stepvokeStorageStartupStateSchema>;

const stepvokeMcpTelemetryPlatformSchema = z.enum([
  "aix",
  "android",
  "darwin",
  "freebsd",
  "haiku",
  "linux",
  "netbsd",
  "openbsd",
  "sunos",
  "win32",
  "cygwin",
]);
const stepvokeMcpTelemetryArchSchema = z.enum([
  "arm",
  "arm64",
  "ia32",
  "loong64",
  "mips",
  "mipsel",
  "ppc",
  "ppc64",
  "riscv64",
  "s390",
  "s390x",
  "x64",
]);
const stepvokeMcpTelemetryBaseSchema = z
  .object({
    arch: stepvokeMcpTelemetryArchSchema,
    occurredAt: z.number().int().nonnegative(),
    platform: stepvokeMcpTelemetryPlatformSchema,
  })
  .strict();
const stepvokeMcpProcessTelemetryBaseShape = {
  mcpId: z
    .string()
    .regex(
      /^(?:builtin:(?:[A-Za-z0-9._~-]|%[0-9A-F]{2})+(?::(?:[A-Za-z0-9._~-]|%[0-9A-F]{2})+)*|(?:plugin|custom):[a-f0-9]{12})$/,
    ),
  mcpInstanceId: nonEmptyString,
  mcpIsolation: z.enum(["session", "workspace"]),
  mcpSource: z.enum(["builtin", "plugin", "custom"]),
} as const;

export const stepvokeMcpTelemetryEventSchema = z.discriminatedUnion("kind", [
  stepvokeMcpTelemetryBaseSchema
    .extend({
      kind: z.literal("process_start"),
      ...stepvokeMcpProcessTelemetryBaseShape,
    })
    .strict(),
  stepvokeMcpTelemetryBaseSchema
    .extend({
      kind: z.literal("process_crash"),
      ...stepvokeMcpProcessTelemetryBaseShape,
      affectedSessionCount: z.number().int().nonnegative().max(10_000),
      exitCode: z.number().int().nullable(),
      signal: nonEmptyString.nullable(),
      uptimeMs: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
    })
    .strict(),
  stepvokeMcpTelemetryBaseSchema
    .extend({
      kind: z.literal("session_startup"),
      configuredCount: z.number().int().nonnegative().max(10_000),
      connectedCount: z.number().int().nonnegative().max(10_000),
      failedCount: z.number().int().nonnegative().max(10_000),
      processCount: z.number().int().nonnegative().max(10_000),
      sessionId: nonEmptyString,
    })
    .strict(),
  stepvokeMcpTelemetryBaseSchema
    .extend({
      kind: z.literal("memory"),
      ...stepvokeMcpProcessTelemetryBaseShape,
      memoryKb: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
      memoryScope: z.enum(["process_tree", "direct_process"]),
      orphanSuspected: z.boolean(),
      ownerSessionCount: z.number().int().nonnegative().max(10_000),
      unownedSeconds: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
    })
    .strict(),
]);
export type StepvokeMcpTelemetryEvent = z.infer<typeof stepvokeMcpTelemetryEventSchema>;

/** MCP 每五分钟只探测一次，周期由生产者与设备总量过期判据共用。 */
export const STEPVOKE_MCP_RESOURCE_SAMPLE_INTERVAL_MS = 5 * 60_000;

export const stepvokeMcpResourceSampleSchema = z
  .object({
    mcpId: stepvokeMcpProcessTelemetryBaseShape.mcpId,
    instanceToken: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
    sampledAt: z.number().int().nonnegative(),
    intervalMs: z.number().finite().positive(),
    processCount: z.number().int().positive().max(100_000),
    rssKbTotal: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
    rssKbMaxProcess: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
    cpuTimeMsDelta: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
    uptimeMinutes: z.number().int().nonnegative(),
    platform: stepvokeMcpTelemetryPlatformSchema,
    arch: stepvokeMcpTelemetryArchSchema,
    logicalCpuCount: z.number().int().positive().max(4_096),
    totalMemoryGb: z.number().int().nonnegative().max(1_048_576),
  })
  .strict();
export type StepvokeMcpResourceSample = z.infer<typeof stepvokeMcpResourceSampleSchema>;
// 通知输入有界；main 另按每个上报窗口的 32 个 MCP 分组执行事件额度。
export const stepvokeMcpResourceSamplesSchema = z
  .array(stepvokeMcpResourceSampleSchema)
  .max(1_024);

export const BASH_RESOURCE_SAMPLE_INTERVAL_MS = 15_000;
export const BASH_RESOURCE_MAX_SAMPLES = 20;

/** Bash 子进程的有界完成事实；禁止命令、路径与会话标识进入遥测旁路。 */
export const stepvokeToolExecResourceSchema = z
  .object({
    // 同一完成事实可能经多个 Host 转发；随机标识仅供 main 去重，旧 CLI 缺字段仍兼容。
    completionToken: z.string().uuid().optional(),
    platform: stepvokeMcpTelemetryPlatformSchema,
    toolName: z.literal("bash"),
    durationMs: z.number().finite().min(BASH_RESOURCE_SAMPLE_INTERVAL_MS),
    exitKind: z.enum(["completed", "timeout", "killed", "error"]),
    treeRssKbPeak: z.number().finite().nonnegative().optional(),
    treeCpuTimeMs: z.number().finite().nonnegative().optional(),
    sampleCount: z.number().int().nonnegative().max(BASH_RESOURCE_MAX_SAMPLES),
    cliRssKb: z.number().finite().nonnegative(),
    systemFreeMemoryKb: z.number().finite().nonnegative(),
  })
  .strict();
export type StepvokeToolExecResource = z.infer<typeof stepvokeToolExecResourceSchema>;

export const stepvokeProcessResourceSampleSchema = z
  .object({
    platform: z.enum([
      "aix",
      "android",
      "darwin",
      "freebsd",
      "haiku",
      "linux",
      "netbsd",
      "openbsd",
      "sunos",
      "win32",
      "cygwin",
    ]),
    arch: z.enum([
      "arm",
      "arm64",
      "ia32",
      "loong64",
      "mips",
      "mipsel",
      "ppc",
      "ppc64",
      "riscv64",
      "s390",
      "s390x",
      "x64",
    ]),
    logicalCpuCount: z.number().int().positive().max(4_096),
    intervalMs: z
      .number()
      .int()
      .positive()
      .max(7 * 24 * 60 * 60 * 1_000),
    cpuCores: z.number().finite().nonnegative().max(4_096),
    cpuPercent: z.number().finite().nonnegative().max(100_000),
    rssKb: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
    /**
     * 以下四项为遥测新增字段，全部可选：旧 CLI 发来的样本仍能通过校验，因此
     * **不递增协议握手版本号**（握手版本是兼容性开关，不是字段版本）。
     */
    heapUsedKb: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
    uptimeMinutes: z
      .number()
      .int()
      .nonnegative()
      .max(10 * 365 * 24 * 60)
      .optional(),
    totalMemoryGb: z.number().int().nonnegative().max(1_048_576).optional(),
    /**
     * CLI 进程启动时随机生成的实例标识，仅供 app 侧 main 统计「同时存活几个 CLI 进程」
     * 与「最大单进程 RSS」。不进 ARMS 属性、不含 pid。收紧字符集是隐私红线的机械保障：
     * 路径、workspace 标识这类内容不可能通过校验。
     */
    instanceToken: z
      .string()
      .regex(/^[A-Za-z0-9_-]{8,64}$/)
      .optional(),
  })
  .strict();
export type StepvokeProcessResourceSample = z.infer<typeof stepvokeProcessResourceSampleSchema>;

export const stepvokeProcessChildProcessesParamsSchema = z.object({}).strict();
export const stepvokeProcessChildProcessSchema = z
  .object({
    pid: z.number().int().positive(),
    serverName: nonEmptyString,
    mcpSource: z.enum(["builtin", "plugin", "custom"]),
    /** 官方/第三方插件的插件名（`plugin:<name>:<key>` 的 name，或官方 host MCP 对应插件）；custom 无 */
    pluginName: nonEmptyString.optional(),
  })
  .strict();
export const stepvokeProcessChildProcessesResultSchema = z
  .object({
    processes: z.array(stepvokeProcessChildProcessSchema).max(10_000),
  })
  .strict();
export type StepvokeProcessChildProcess = z.infer<typeof stepvokeProcessChildProcessSchema>;
export type StepvokeProcessChildProcessesResult = z.infer<
  typeof stepvokeProcessChildProcessesResultSchema
>;

export type StepvokeDeliveryKind = z.infer<typeof stepvokeDeliveryKindSchema>;
// TurnStarted 与持久 message 必须共用同一来源词表；否则 live event 能通过而 cold
// message 在 app/agent 边界被拒绝，造成 continuous/replayable 语义分叉。
// 持久消息与输入沿用同一 source schema；agent_listing_delta 只作 provider context，不触发新 turn。
const stepvokeTurnInputSourceSchema = legacyStepvokeSyntheticUserMessageSourceSchema;
export const stepvokeSessionPersistenceSchema = z.enum(["immediate", "deferred"]);
export type StepvokeSessionPersistence = z.infer<typeof stepvokeSessionPersistenceSchema>;
export type StepvokeWorkspaceRef = z.infer<typeof stepvokeWorkspaceRefSchema>;
export const stepvokePermissionOptionSchema = z
  .object({
    optionId: nonEmptyString,
    kind: nonEmptyString,
    name: nonEmptyString,
    description: z.string().optional(),
    response: stepvokePermissionResponseSchema,
  })
  .strict();

const stepvokeProtocolMcpEntrySchema = z
  .object({
    name: nonEmptyString,
    value: z.string(),
  })
  .strict();

const stepvokeProtocolMcpOAuthSchema = z.union([
  z
    .object({
      type: z.literal("client_credentials"),
      clientId: nonEmptyString,
      clientSecret: nonEmptyString,
      clientName: nonEmptyString.optional(),
      scope: z.string().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("authorization_code"),
      clientId: nonEmptyString.optional(),
      clientSecret: nonEmptyString.optional(),
      clientName: nonEmptyString.optional(),
      redirectPath: nonEmptyString.optional(),
      scope: z.string().optional(),
    })
    .strict(),
]);

export const stepvokeProtocolMcpServerSchema = z.union([
  z
    .object({
      name: nonEmptyString,
      scope: z.enum(["user", "workspace"]).optional(),
      command: nonEmptyString,
      cwd: nonEmptyString.optional(),
      args: z.array(z.string()),
      env: z.array(stepvokeProtocolMcpEntrySchema),
      isolation: z.enum(["session", "workspace"]).optional(),
      protocolVersion: z.enum(["legacy", "auto", "2026-07-28"]).optional(),
      alwaysLoad: z.boolean().optional(),
      timeoutMs: z.number().int().positive().optional(),
    })
    .strict(),
  z
    .object({
      name: nonEmptyString,
      scope: z.enum(["user", "workspace"]).optional(),
      type: z.enum(["http", "sse"]),
      url: nonEmptyString,
      headers: z.array(stepvokeProtocolMcpEntrySchema),
      oauth: stepvokeProtocolMcpOAuthSchema.optional(),
      isolation: z.enum(["session", "workspace"]).optional(),
      protocolVersion: z.enum(["legacy", "auto", "2026-07-28"]).optional(),
      alwaysLoad: z.boolean().optional(),
      timeoutMs: z.number().int().positive().optional(),
    })
    .strict(),
]);
export type StepvokeProtocolMcpServer = z.infer<typeof stepvokeProtocolMcpServerSchema>;

export const stepvokeMcpServerStatusKindSchema = z.enum([
  "connecting",
  "connected",
  "disabled",
  "disconnected",
  "failed",
  "untrusted",
]);
export const MCP_SERVER_FAILURE_KINDS = [
  "config_invalid",
  "runtime_unavailable",
  "process_start_failed",
  "network_unreachable",
  "connection_timeout",
  "protocol_negotiation_failed",
  "tool_list_failed",
  "unexpected_disconnect",
  "oauth_authorization_failed",
  "official_origin_untrusted",
  "not_authenticated",
  "coding_plan_required",
  "server_not_found",
  "server_unavailable",
  "rate_limited",
  "server_internal_error",
  "protocol_error",
  "status_unavailable",
  "connection_failed",
] as const;
export const mcpServerFailureKindSchema = z.enum(MCP_SERVER_FAILURE_KINDS);
export type McpServerFailureKind = z.infer<typeof mcpServerFailureKindSchema>;
export const workspaceMcpTrustReviewSchema = z
  .object({
    declarationDigest: z.string().regex(/^[a-f0-9]{64}$/u),
    sourcePaths: z.array(nonEmptyString),
    display: z.string(),
    trusted: z.boolean(),
    configuredEnabled: z.boolean(),
    transport: z.enum(["stdio", "http", "sse"]),
  })
  .strict();
export type WorkspaceMcpTrustReview = z.infer<typeof workspaceMcpTrustReviewSchema>;
export const stepvokeWorkspaceMcpTrustParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    serverName: nonEmptyString,
    declarationDigest: z.string().regex(/^[a-f0-9]{64}$/u),
    trusted: z.boolean(),
  })
  .strict();
export const stepvokeWorkspaceMcpTrustResultSchema = z
  .object({
    accepted: z.boolean(),
    reasonCode: z
      .enum(["workspace_mcp_declaration_changed", "workspace_mcp_trust_unavailable"])
      .optional(),
  })
  .strict();
export type StepvokeWorkspaceMcpTrustResult = z.infer<
  typeof stepvokeWorkspaceMcpTrustResultSchema
>;
export const stepvokeMcpServerStatusSnapshotSchema = z
  .object({
    status: stepvokeMcpServerStatusKindSchema,
    workspaceTrust: workspaceMcpTrustReviewSchema.optional(),
    transport: z.enum(["stdio", "http", "sse"]),
    toolCount: z.number().int().nonnegative(),
    updatedAt: nonEmptyString,
    error: z.string().optional(),
    failureKind: mcpServerFailureKindSchema.optional(),
    serverRequestId: nonEmptyString.optional(),
    protocolEra: z.enum(["legacy", "modern"]).optional(),
    authorization: z
      .object({
        type: z.literal("oauth_authorization_code"),
        authorizationUrl: nonEmptyString,
        startedAt: nonEmptyString,
      })
      .strict()
      .optional(),
  })
  .strict();
export type StepvokeMcpServerStatusSnapshot = z.infer<
  typeof stepvokeMcpServerStatusSnapshotSchema
>;

export const stepvokeMcpListModeSchema = z.enum(["connect", "status"]);
export type StepvokeMcpListMode = z.infer<typeof stepvokeMcpListModeSchema>;

export const stepvokeMcpListParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    mcpServers: z.array(stepvokeProtocolMcpServerSchema).optional(),
    mode: stepvokeMcpListModeSchema.default("connect"),
  })
  .strict();
export const stepvokeMcpListResultSchema = z
  .object({
    statuses: z.record(z.string(), stepvokeMcpServerStatusSnapshotSchema),
  })
  .strict();
export type StepvokeMcpListResult = z.infer<typeof stepvokeMcpListResultSchema>;

// 插件 UI：UI 发起的 MCP 资源读取与工具调用，
// 按 pluginId 限定 server 归属，agent 侧 fail closed。
export const stepvokeMcpUiOpenInstanceParamsSchema = z
  .object({
    accountContext: z.string().max(256).optional(),
    workspace: stepvokeWorkspaceRefSchema,
    sessionId: nonEmptyString,
    pluginId: nonEmptyString,
    serverName: nonEmptyString,
    scopeId: nonEmptyString.max(4096),
    resourceUri: nonEmptyString.max(2048),
    ownerWebContentsId: z.number().int().positive(),
  })
  .strict();
export const stepvokeMcpUiOpenInstanceResultSchema = mcpAppInstanceSchema;
export type StepvokeMcpUiOpenInstanceParams = z.infer<
  typeof stepvokeMcpUiOpenInstanceParamsSchema
>;
const stepvokeMcpUiPluginScopeShape = {
  instance: mcpAppInstanceSchema,

  workspace: stepvokeWorkspaceRefSchema,
  sessionId: nonEmptyString,
  pluginId: nonEmptyString,
  serverName: nonEmptyString,
};
export const stepvokeMcpUiCloseInstanceParamsSchema = z
  .object({ ...stepvokeMcpUiPluginScopeShape, onlyIfIdle: z.boolean().optional() })
  .strict();
export const stepvokeMcpUiCloseInstanceResultSchema = z.object({ closed: z.boolean() }).strict();
export const stepvokeMcpReadResourceParamsSchema = z
  .object({ ...stepvokeMcpUiPluginScopeShape, uri: nonEmptyString.max(2048) })
  .strict();
export type StepvokeMcpReadResourceParams = z.infer<typeof stepvokeMcpReadResourceParamsSchema>;
export const stepvokeMcpResourceContentSchema = z
  .object({
    uri: z.string(),
    mimeType: z.string().optional(),
    text: z.string().optional(),
    blob: z.string().optional(),
    _meta: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export const stepvokeMcpReadResourceResultSchema = z
  .object({ contents: z.array(stepvokeMcpResourceContentSchema) })
  .strict();
export type StepvokeMcpReadResourceResult = z.infer<typeof stepvokeMcpReadResourceResultSchema>;

/**
 * 插件页面发起的 `resources/read` 代理。
 * 与 `mcp/readResource`（宿主取 ui:// HTML）参数同形，但结果去掉 `_meta`、受 8 MiB 与 mimeType 白名单约束。
 */
export const stepvokeMcpUiReadResourceParamsSchema = stepvokeMcpReadResourceParamsSchema;
export type StepvokeMcpUiReadResourceParams = z.infer<
  typeof stepvokeMcpUiReadResourceParamsSchema
>;
export const stepvokeMcpUiResourceContentSchema = z
  .object({
    uri: z.string(),
    mimeType: z.string().optional(),
    text: z.string().optional(),
    blob: z.string().optional(),
  })
  .strict();
export const stepvokeMcpUiReadResourceResultSchema = z
  .object({ contents: z.array(stepvokeMcpUiResourceContentSchema) })
  .strict();
export type StepvokeMcpUiReadResourceResult = z.infer<
  typeof stepvokeMcpUiReadResourceResultSchema
>;

export const stepvokeMcpUiSamplingParamsSchema = z
  .object({
    ...stepvokeMcpUiPluginScopeShape,
    operationId: nonEmptyString.max(128),
    request: mcpAppsSamplingParamsSchema,
  })
  .strict();
export const stepvokeMcpUiCancelSamplingParamsSchema = z
  .object({ ...stepvokeMcpUiPluginScopeShape, operationId: nonEmptyString.max(128) })
  .strict();
export const stepvokeMcpUiSamplingResultSchema = mcpAppsSamplingResultSchema;
export type StepvokeMcpUiSamplingParams = z.infer<typeof stepvokeMcpUiSamplingParamsSchema>;
export type StepvokeMcpUiCancelSamplingParams = z.infer<
  typeof stepvokeMcpUiCancelSamplingParamsSchema
>;

export const stepvokeMcpUiCallToolParamsSchema = z
  .object({
    ...stepvokeMcpUiPluginScopeShape,
    toolName: nonEmptyString,
    arguments: z.record(z.string(), z.unknown()).optional(),
    /** 宿主生成的调用 id，配合 `mcp/uiCancelCall` 取消进行中的调用。 */
    callId: nonEmptyString.max(128),
  })
  .strict();
export type StepvokeMcpUiCallToolParams = z.infer<typeof stepvokeMcpUiCallToolParamsSchema>;
/** 取消页面发起的工具调用（卡片卸载、会话切换）；agent 侧 abort 到 MCP client。 */
export const stepvokeMcpUiCancelCallParamsSchema = z
  .object({ ...stepvokeMcpUiPluginScopeShape, callId: nonEmptyString.max(128) })
  .strict();
export type StepvokeMcpUiCancelCallParams = z.infer<typeof stepvokeMcpUiCancelCallParamsSchema>;
export const stepvokeMcpUiCancelCallResultSchema = z.object({ cancelled: z.boolean() }).strict();
export type StepvokeMcpUiCancelCallResult = z.infer<typeof stepvokeMcpUiCancelCallResultSchema>;
/** 页面发起的 resources/list、resources/templates/list、subscribe、unsubscribe 代理。 */
export const stepvokeMcpUiListResourcesParamsSchema = z
  .object({ ...stepvokeMcpUiPluginScopeShape, cursor: nonEmptyString.max(2048).optional() })
  .strict();
export type StepvokeMcpUiListResourcesParams = z.infer<
  typeof stepvokeMcpUiListResourcesParamsSchema
>;
const stepvokeMcpUiResourceDescriptorSchema = z
  .object({
    uri: z.string(),
    name: z.string().optional(),
    title: z.string().optional(),
    description: z.string().optional(),
    mimeType: z.string().optional(),
    // MCP Resource 的标准字段；规范把资源级 csp / prefersBorder 放在这里，宿主读 HTML 项缺 _meta 时回退用。
    _meta: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export const stepvokeMcpUiListResourcesResultSchema = z
  .object({
    resources: z.array(stepvokeMcpUiResourceDescriptorSchema),
    nextCursor: z.string().optional(),
  })
  .strict();
export type StepvokeMcpUiListResourcesResult = z.infer<
  typeof stepvokeMcpUiListResourcesResultSchema
>;
export const stepvokeMcpUiListResourceTemplatesResultSchema = z
  .object({
    resourceTemplates: z.array(
      z
        .object({
          uriTemplate: z.string(),
          name: z.string().optional(),
          title: z.string().optional(),
          description: z.string().optional(),
          mimeType: z.string().optional(),
        })
        .strict(),
    ),
    nextCursor: z.string().optional(),
  })
  .strict();
export type StepvokeMcpUiListResourceTemplatesResult = z.infer<
  typeof stepvokeMcpUiListResourceTemplatesResultSchema
>;
/** 订阅者身份 = 会话 + 沙箱作用域 + 实例代际（initId）；dispose 只退订本代际，新实例不受影响。 */
export const stepvokeMcpUiResourceSubscriptionParamsSchema = z
  .object({
    ...stepvokeMcpUiPluginScopeShape,
    scopeId: nonEmptyString.max(256),
    generation: z.number().int().nonnegative(),
    uri: nonEmptyString.max(2048),
  })
  .strict();
export type StepvokeMcpUiResourceSubscriptionParams = z.infer<
  typeof stepvokeMcpUiResourceSubscriptionParamsSchema
>;
export const stepvokeMcpUiResourceSubscriptionResultSchema = z.object({}).strict();
/**
 * App-Provided Tools：实例身份 = 会话 + 沙箱作用域 + 代际（与资源订阅同一三元组）。
 * 登记按实例整体替换；调用认领 / 回传按 callId 幂等。
 */
const stepvokeMcpUiAppToolInstanceShape = {
  ...stepvokeMcpUiPluginScopeShape,
  scopeId: nonEmptyString.max(256),
  generation: z.number().int().nonnegative(),
};
export const stepvokeMcpUiRegisterAppToolsParamsSchema = z
  .object({
    ...stepvokeMcpUiAppToolInstanceShape,
    tools: z.array(mcpAppsAppToolDescriptorSchema).max(MCP_APPS_APP_TOOLS_MAX_PER_INSTANCE),
  })
  .strict();
export type StepvokeMcpUiRegisterAppToolsParams = z.infer<
  typeof stepvokeMcpUiRegisterAppToolsParamsSchema
>;
export const stepvokeMcpUiRegisterAppToolsResultSchema = z
  .object({ tools: z.array(z.object({ name: z.string(), modelName: z.string() }).strict()) })
  .strict();
export type StepvokeMcpUiRegisterAppToolsResult = z.infer<
  typeof stepvokeMcpUiRegisterAppToolsResultSchema
>;
export const stepvokeMcpUiUnregisterAppToolsParamsSchema = z
  .object(stepvokeMcpUiAppToolInstanceShape)
  .strict();
export type StepvokeMcpUiUnregisterAppToolsParams = z.infer<
  typeof stepvokeMcpUiUnregisterAppToolsParamsSchema
>;
export const stepvokeMcpUiUnregisterAppToolsResultSchema = z
  .object({ removed: z.number().int().nonnegative() })
  .strict();
export type StepvokeMcpUiUnregisterAppToolsResult = z.infer<
  typeof stepvokeMcpUiUnregisterAppToolsResultSchema
>;
export const stepvokeMcpUiClaimAppToolCallParamsSchema = z
  .object({
    ...stepvokeMcpUiAppToolInstanceShape,
    callId: nonEmptyString.max(MCP_APPS_APP_TOOL_CALL_ID_MAX_CHARS),
  })
  .strict();
export type StepvokeMcpUiClaimAppToolCallParams = z.infer<
  typeof stepvokeMcpUiClaimAppToolCallParamsSchema
>;
export const stepvokeMcpUiAppToolAcceptedResultSchema = z
  .object({ accepted: z.boolean() })
  .strict();
export type StepvokeMcpUiAppToolAcceptedResult = z.infer<
  typeof stepvokeMcpUiAppToolAcceptedResultSchema
>;
export const stepvokeMcpUiResolveAppToolCallParamsSchema = z
  .object({
    ...stepvokeMcpUiAppToolInstanceShape,
    callId: nonEmptyString.max(MCP_APPS_APP_TOOL_CALL_ID_MAX_CHARS),
    result: mcpAppsAppToolCallResultSchema.optional(),
    error: z
      .object({ message: z.string().max(MCP_APPS_APP_TOOL_ERROR_MESSAGE_MAX_CHARS) })
      .strict()
      .optional(),
  })
  .strict()
  .refine((value) => (value.result === undefined) !== (value.error === undefined), {
    message: "exactly one of result or error is required",
  });
export type StepvokeMcpUiResolveAppToolCallParams = z.infer<
  typeof stepvokeMcpUiResolveAppToolCallParamsSchema
>;
export const stepvokeMcpUiCallToolResultSchema = z
  .object({
    content: z.array(z.record(z.string(), z.unknown())),
    structuredContent: z.unknown().optional(),
    isError: z.boolean().optional(),
    _meta: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export type StepvokeMcpUiCallToolResult = z.infer<typeof stepvokeMcpUiCallToolResultSchema>;

export const stepvokeSessionImportMessageSchema = z
  .object({
    role: z.enum(["user", "assistant"]),
    content: z.string(),
    timestamp: timestampMsSchema.optional(),
  })
  .strict();
export type StepvokeSessionImportMessage = z.infer<typeof stepvokeSessionImportMessageSchema>;

export const stepvokeSessionImportHistorySchema = z.discriminatedUnion("source", [
  z
    .object({
      source: z.literal("claudeCode"),
      title: z.string().optional(),
      createdAt: timestampMsSchema.optional(),
      updatedAt: timestampMsSchema.optional(),
      messages: z.array(stepvokeSessionImportMessageSchema).min(1),
    })
    .strict(),
  z
    .object({
      source: z.literal("sharedContext"),
      title: z.string().trim().min(1),
      createdAt: timestampMsSchema.optional(),
      markdown: z.string().min(1),
      provenance: z
        .object({
          shareId: z.string().trim().min(1),
          contextId: z.string().trim().min(1).optional(),
          shareUrl: z.string().url().optional(),
          status: z.enum(["pending", "reserved", "attached", "discarded"]).optional(),
          projectionSha256: z.string().regex(/^[0-9a-f]{64}$/u),
          artifactSetSha256: z.string().regex(/^[0-9a-f]{64}$/u),
          formatterVersion: z.literal(1),
          markdownSha256: z.string().regex(/^[0-9a-f]{64}$/u),
          installedArtifacts: z.array(
            z
              .object({
                artifactId: z.string().trim().min(1),
                workspaceRelativePath: z.string().trim().min(1),
              })
              .strict(),
          ),
        })
        .strict(),
    })
    .strict(),
]);
export type StepvokeSessionImportHistory = z.infer<typeof stepvokeSessionImportHistorySchema>;

export const stepvokeThoughtLevelOptionSchema = z
  .object({
    value: nonEmptyString,
    label: nonEmptyString,
    description: z.string().optional(),
  })
  .strict();
export const stepvokeModelReasoningOptionsSchema = z
  .object({
    levels: z.array(stepvokeThoughtLevelOptionSchema),
    defaultLevel: nonEmptyString.optional(),
  })
  .strict();
export type StepvokeModelReasoningOptions = z.infer<typeof stepvokeModelReasoningOptionsSchema>;

export const stepvokeModelFormatPropertiesSchema = completeModelPropertiesDataSchema.pick({
  inputFormat: true,
  outputFormat: true,
});
export type StepvokeModelFormatProperties = z.infer<typeof stepvokeModelFormatPropertiesSchema>;

export const stepvokeModelOptionSchema = z
  .object({
    ref: modelSelectionSchema,
    label: nonEmptyString,
    providerLabel: nonEmptyString.optional(),
    description: z.string().optional(),
    contextWindow: z.number().int().positive().optional(),
    maxOutputTokens: z.number().int().positive().optional(),
    reasoning: stepvokeModelReasoningOptionsSchema.optional(),
    properties: stepvokeModelFormatPropertiesSchema,
    disabledReason: z.string().optional(),
  })
  .strict();
export type StepvokeModelOption = z.infer<typeof stepvokeModelOptionSchema>;

export const stepvokeAccountAccessSchema = z.discriminatedUnion("planKind", [
  z
    .object({
      type: z.literal("zhipu-account"),
      family: z.enum(["zai", "bigmodel"]),
      planKind: z.literal("start-plan"),
    })
    .strict(),
  z
    .object({
      type: z.literal("zhipu-account"),
      family: z.enum(["zai", "bigmodel"]),
      planKind: z.literal("individual-coding-plan"),
    })
    .strict(),
  z
    .object({
      type: z.literal("zhipu-account"),
      family: z.enum(["zai", "bigmodel"]),
      planKind: z.literal("team-coding-plan"),
      productId: nonEmptyString,
      organizationId: nonEmptyString,
      projectId: nonEmptyString,
    })
    .strict(),
]);
export type StepvokeAccountAccess = z.infer<typeof stepvokeAccountAccessSchema>;

/** Active Model 固定的账号访问类别；当前商品和 Team scope 由账号服务在请求期解析。 */
export const stepvokeProviderAccountAccessSchema = z
  .object({
    type: z.literal("zhipu-account"),
    accountType: z.enum(["zai", "bigmodel"]),
    // `highspeed` 指加速卡这一账号访问类别（隐藏 Provider + 免签网关），与模型名
    // GLM-5.1-Highspeed 无关，仅字面重合。见 docs/highspeed/highspeed-access-mode-migration.md。
    mode: z.enum([
      "start-plan",
      "individual-coding-plan",
      "team-coding-plan",
      "off-peak",
      "highspeed",
    ]),
    entitled: z.boolean(),
  })
  .strict();
export type StepvokeProviderAccountAccess = z.infer<typeof stepvokeProviderAccountAccessSchema>;

export type StepvokeSessionMode = z.infer<typeof stepvokeSessionModeSchema>;
export type StepvokeSessionKind = z.infer<typeof stepvokeSessionKindSchema>;
export type StepvokeSessionGoal = z.infer<typeof stepvokeSessionGoalSchema>;

export const stepvokeSessionTodoItemSchema = z
  .object({
    content: nonEmptyString,
    status: z.enum(["pending", "in_progress", "completed"]),
    priority: z.enum(["high", "medium", "low"]),
  })
  .strict();
export const stepvokeSessionGoalStatsSchema = z
  .object({
    timeUsedSeconds: z.number().int().nonnegative(),
    tokensUsed: z.number().int().nonnegative(),
    tokenBudget: z.number().int().positive().nullable(),
    contextUsed: z.number().int().nonnegative(),
    contextWindow: z.number().int().nonnegative(),
    toolCallCount: z.number().int().nonnegative(),
    iterationCount: z.number().int().nonnegative(),
  })
  .strict();
export type StepvokeSessionGoalStats = z.infer<typeof stepvokeSessionGoalStatsSchema>;
export type StepvokeSessionGoalVerification = z.infer<
  typeof stepvokeSessionGoalVerificationSchema
>;
export type StepvokeSessionGoalVerificationTimeline = z.infer<
  typeof stepvokeSessionGoalVerificationTimelineSchema
>;

export const stepvokeSessionTodoGroupSchema = z
  .object({
    id: nonEmptyString,
    source: z.enum(["goal_iteration", "session"]),
    goalIteration: z.number().int().positive().optional(),
    targetId: nonEmptyString.optional(),
    startedAt: timestampMsSchema.optional(),
    updatedAt: timestampMsSchema.optional(),
    todos: z.array(stepvokeSessionTodoItemSchema),
  })
  .strict();
export type StepvokeSessionTodoGroup = z.infer<typeof stepvokeSessionTodoGroupSchema>;

export const stepvokeSessionSettingsStateSchema = z
  .object({
    model: z
      .object({
        // 未绑定是合法恢复状态；不能为满足协议而伪造模型或阻断历史读取。
        current: modelSelectionSchema.optional(),
        available: z.array(stepvokeModelOptionSchema),
        lastUsed: modelSelectionSchema.optional(),
      })
      .strict(),
    thoughtLevel: z
      .object({
        enabled: z.boolean(),
        current: nonEmptyString.optional(),
        defaultLevel: nonEmptyString.optional(),
        available: z.array(stepvokeThoughtLevelOptionSchema),
      })
      .strict(),
    mode: z
      .object({
        current: stepvokeSessionModeSchema,
      })
      .strict(),
    permission: z
      .object({
        mode: stepvokeSessionModeSchema.optional(),
        rulesRevision: z.number().int().nonnegative().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type StepvokeSessionSettingsState = z.infer<typeof stepvokeSessionSettingsStateSchema>;
export const stepvokePendingPermissionSchema = z
  .object({
    requestId: nonEmptyString,
    toolCallId: nonEmptyString,
    toolName: nonEmptyString,
    reason: z.string(),
    riskLevel: z.enum(["low", "medium", "high", "critical"]),
    input: z.unknown().optional(),
    origin: stepvokeInteractionRequestOriginSchema.optional(),
    options: z.array(stepvokePermissionOptionSchema).min(1),
    requestedAt: timestampMsSchema,
  })
  .strict();
export type StepvokePendingPermission = z.infer<typeof stepvokePendingPermissionSchema>;

export const stepvokeActiveToolCallSchema = z
  .object({
    toolCallId: nonEmptyString,
    toolName: nonEmptyString,
    status: z.enum(["pending", "running", "completed", "failed", "denied"]),
    startedAt: timestampMsSchema.optional(),
  })
  .strict();
export type StepvokeActiveToolCall = z.infer<typeof stepvokeActiveToolCallSchema>;

export const stepvokeSessionProjectionSchema = z
  .object({
    sessionId: nonEmptyString,
    status: stepvokeSessionStatusSchema,
    mode: stepvokeSessionModeSchema,
    turnCount: z.number().int().nonnegative(),
    totalTokenCount: z.number().int().nonnegative(),
    contextUsed: z.number().int().nonnegative(),
    contextWindow: z.number().int().nonnegative(),
    currentTurnId: nonEmptyString.optional(),
    pendingPermissions: z.array(stepvokePendingPermissionSchema),
    activeToolCalls: z.array(stepvokeActiveToolCallSchema),
    backgroundJobs: z.array(jsonObjectSchema),
    target: stepvokeSessionGoalSchema.nullable().optional(),
    lastError: z
      .object({
        type: nonEmptyString,
        code: nonEmptyString.optional(),
        message: nonEmptyString,
        detail: z.string().optional(),
        attribution: errorAttributionSchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type StepvokeSessionProjection = z.infer<typeof stepvokeSessionProjectionSchema>;
export type StepvokeToolState = z.infer<typeof stepvokeToolStateSchema>;
export const stepvokeSlashCommandSchema = z
  .object({
    name: nonEmptyString,
    description: z.string(),
    inputHint: z.string().optional(),
    source: z.enum(["builtin", "custom"]).optional(),
  })
  .strict();
export type StepvokeSessionApiRetryStatus = z.infer<typeof stepvokeSessionApiRetryStatusSchema>;
export type StepvokeSessionContextUsage = z.infer<typeof stepvokeSessionContextUsageSchema>;
export const stepvokeModelStreamingKindSchema = z.enum([
  "start",
  "finish",
  "error",
  "text_start",
  "text_delta",
  "text_end",
  "reasoning_start",
  "reasoning_delta",
  "reasoning_end",
  "tool_input_start",
  "tool_input_delta",
  "tool_input_end",
  "tool_call",
]);
export const stepvokeModelStreamingEventPayloadSchema = z
  .object({
    assistantMessageId: z.string().optional(),
    delta: z.string().optional(),
    done: z.boolean().optional(),
    input: z.unknown().optional(),
    kind: stepvokeModelStreamingKindSchema,
    partId: z.string().optional(),
    providerExecuted: z.boolean().optional(),
    toolCallId: z.string().optional(),
    toolName: z.string().optional(),
  })
  .strict();
export const stepvokeSessionStateSnapshotSchema = z
  .object({
    protocol: z
      .object({
        name: z.literal(STEPVOKE_PROTOCOL_NAME),
        version: z.literal(STEPVOKE_PROTOCOL_VERSION),
      })
      .strict(),
    session: stepvokeSessionInfoSchema,
    settings: stepvokeSessionSettingsStateSchema,
    projection: stepvokeSessionProjectionSchema,
    runtime: stepvokeSessionRuntimeStateSchema,
    messages: z.array(stepvokeMessageWithPartsSchema),
    goalStats: stepvokeSessionGoalStatsSchema.optional(),
    todos: z.array(stepvokeSessionTodoItemSchema).optional(),
    todoGroups: z.array(stepvokeSessionTodoGroupSchema).optional(),
    slashCommands: z.array(stepvokeSlashCommandSchema).optional(),
  })
  .strict();
export type StepvokeSessionStateSnapshot = z.infer<typeof stepvokeSessionStateSnapshotSchema>;

export const stepvokeEventEnvelopeSchema = z
  .object({
    eventId: nonEmptyString,
    sessionId: nonEmptyString,
    turnId: nonEmptyString.optional(),
    seq: z.number().int().nonnegative(),
    traceId: nonEmptyString.optional(),
    timestamp: timestampMsSchema,
    deliveryKind: stepvokeDeliveryKindSchema.optional(),
  })
  .strict();

const stepvokeComputerUseOperationEventBaseSchema = z
  .object({
    eventId: nonEmptyString,
    sequenceNumber: z.number().int().nonnegative(),
    sessionId: nonEmptyString,
    timestamp: timestampMsSchema,
  })
  .strict();

const stepvokeComputerUseTurnStartedEventSchema =
  stepvokeComputerUseOperationEventBaseSchema.extend({
    kind: z.literal("turn-started"),
    turnId: nonEmptyString,
  });
const stepvokeComputerUseTurnCompletedEventSchema =
  stepvokeComputerUseOperationEventBaseSchema.extend({
    kind: z.literal("turn-completed"),
    turnId: nonEmptyString,
  });
const stepvokeComputerUseTurnFailedEventSchema =
  stepvokeComputerUseOperationEventBaseSchema.extend({
    kind: z.literal("turn-failed"),
    turnId: nonEmptyString,
  });
const stepvokeComputerUseToolScheduledEventSchema =
  stepvokeComputerUseOperationEventBaseSchema.extend({
    kind: z.literal("tool-scheduled"),
    turnId: nonEmptyString,
    toolCallId: nonEmptyString,
    toolName: nonEmptyString,
    // 这个 cell 是否在用 Computer Use。只表达布尔事实，不再携带动作名——旧的
    // operationAction 靠从模型源码里抽取动作名得到，SDK 面一变就整体失配（见
    // bootstrap/src/stepvoke-protocol/computer-use-operation-event.ts 的 usesComputerUse）。
    // 只挂在 scheduled 上：ToolCallStartedPayload 没有 input，start 时已拿不到模型源码。
    computerUse: z.literal(true).optional(),
  });
const stepvokeComputerUseToolStartedEventSchema =
  stepvokeComputerUseOperationEventBaseSchema.extend({
    kind: z.literal("tool-started"),
    turnId: nonEmptyString.optional(),
    toolCallId: nonEmptyString,
    toolName: nonEmptyString.optional(),
  });
const stepvokeComputerUseSessionClosedEventSchema =
  stepvokeComputerUseOperationEventBaseSchema.extend({
    kind: z.literal("session-closed"),
  });

export const stepvokeComputerUseOperationEventSchema = z.discriminatedUnion("kind", [
  stepvokeComputerUseTurnStartedEventSchema,
  stepvokeComputerUseTurnCompletedEventSchema,
  stepvokeComputerUseTurnFailedEventSchema,
  stepvokeComputerUseToolScheduledEventSchema,
  stepvokeComputerUseToolStartedEventSchema,
  stepvokeComputerUseSessionClosedEventSchema,
]);
export type StepvokeComputerUseOperationEvent = z.infer<
  typeof stepvokeComputerUseOperationEventSchema
>;

export const stepvokeSessionEventTypeSchema = z.enum([
  "session.created",
  "session.resumed",
  "session.updated",
  "session.titleUpdated",
  "session.closed",
  "turn.started",
  "turn.steerQueued",
  "turn.steerDrained",
  "turn.completed",
  "turn.failed",
  "message.upserted",
  "message.removed",
  "part.started",
  "part.delta",
  "part.upserted",
  "part.removed",
  "model.streaming",
  "tool.updated",
  "permission.requested",
  "permission.resolved",
  "userInput.requested",
  "userInput.resolved",
  "checkpoint.created",
  "rewind.triggered",
  "streamRecovery.updated",
]);
export type StepvokeSessionEventType = z.infer<typeof stepvokeSessionEventTypeSchema>;

export const stepvokeProtocolErrorDetailSchema = z
  .object({
    type: nonEmptyString,
    message: nonEmptyString,
    stack: z.string().optional(),
    code: z.string().optional(),
    detail: z.string().optional(),
    underlyingErrorMessage: z.string().optional(),
    underlyingErrorDetail: z.string().optional(),
    attribution: errorAttributionSchema.optional(),
    retryable: z.boolean().optional(),
    data: z.unknown().optional(),
  })
  .strict();
export const stepvokeSessionCreatedEventPayloadSchema = z
  .object({
    mode: stepvokeSessionModeSchema,
    contextWindow: z.number().int().nonnegative(),
  })
  .strict();
export const stepvokeSessionResumedEventPayloadSchema = z
  .object({
    directory: nonEmptyString,
    interruptedToolCount: z.number().int().nonnegative(),
    messageCount: z.number().int().nonnegative(),
    partCount: z.number().int().nonnegative(),
    recoveredCompactTimelineCount: z.number().int().nonnegative().optional(),
    recoveredSteerInputCount: z.number().int().nonnegative().optional(),
    resumedTodoCount: z.number().int().nonnegative().optional(),
  })
  .strict();
export const stepvokeSessionTitleUpdatedEventPayloadSchema = z
  .object({
    messageID: nonEmptyString.optional(),
    previousTitle: z.string(),
    source: z.enum(["default", "first_input", "generated", "custom"]),
    title: z.string(),
  })
  .strict();
export const stepvokeTurnStartedEventPayloadSchema = z
  .object({
    // CLI 的高精度执行时间可含小数；漏声明会使 strict 校验丢弃整条开始事件，Bot 因此无法清空上一轮回复。
    executionStartedAt: z.number().nonnegative().optional(),
    turnNumber: z.number().int().nonnegative(),
    input: z.string(),
    inputId: nonEmptyString.optional(),
    queryId: nonEmptyString.optional(),
    // Bugfix：CLI 会把 Host 准入的后台执行归因写入 turn.started。这里漏声明时，
    // strict 校验会丢弃整条开始事件，复用中的 Bot 私聊订阅就无法切换到新轮次。
    automationId: nonEmptyString.optional(),
    offPeakTaskId: nonEmptyString.optional(),
    offPeakRunType: z.enum(["init", "resume"]).optional(),
    inputSource: stepvokeTurnInputSourceSchema.optional(),
    inputVisibility: stepvokeMessageVisibilitySchema.optional(),
    executionKind: z.enum(["agent", "controlOnly"]).optional(),
    targetId: nonEmptyString.optional(),
    messageId: nonEmptyString.optional(),
    foregroundExecutionId: nonEmptyString.optional(),
    intent: jsonObjectSchema.optional(),
    originMeta: jsonObjectSchema.optional(),
    // runtime 会透传后台唤醒来源，strict schema 必须同步声明以免丢弃整条事件。
    backgroundSource: z.enum(["bash", "subagent"]).optional(),
    attachments: z.array(jsonObjectSchema).optional(),
  })
  .strict();
const stepvokeTurnSteerSourceSchema = z.enum([
  "plan_approval_feedback",
  "workflow_refine_feedback",
]);
const stepvokeTurnSteerCommandKindSchema = z.enum(["sendText", "sendGoalCommand", "compact"]);
const stepvokeTurnSteerDeliverySchema = z.enum(["queue", "guide"]);

export const stepvokeTurnSteerQueuedEventPayloadSchema = z
  .object({
    pendingInputId: nonEmptyString,
    inputId: nonEmptyString.optional(),
    queryId: nonEmptyString.optional(),
    input: z.string(),
    inputPreview: z.string(),
    inputSize: z.number().int().nonnegative(),
    commandKind: stepvokeTurnSteerCommandKindSchema.optional(),
    source: stepvokeTurnSteerSourceSchema.optional(),
    toolDisallowlist: z.array(nonEmptyString).optional(),
    delivery: stepvokeTurnSteerDeliverySchema.optional(),
    targetTurnId: nonEmptyString,
    queueLength: z.number().int().nonnegative(),
    intent: jsonObjectSchema.optional(),
  })
  .strict();
export const stepvokeTurnSteerDrainedEventPayloadSchema = z
  .object({
    pendingInputIds: z.array(nonEmptyString),
    queryIds: z.array(nonEmptyString).optional(),
    targetTurnId: nonEmptyString,
    injectedMessageIds: z.array(nonEmptyString),
    drainedInputs: z
      .array(
        z
          .object({
            pendingInputId: nonEmptyString,
            messageId: nonEmptyString,
            text: z.string(),
            delivery: stepvokeTurnSteerDeliverySchema.optional(),
            intent: jsonObjectSchema.optional(),
            toolDisallowlist: z.array(nonEmptyString).optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();
export const stepvokeTurnCompletedEventPayloadSchema = z
  .object({
    response: z.string(),
    tokenCount: z.number().int().nonnegative(),
    usage: z.unknown().optional(),
    toolCallCount: z.number().int().nonnegative(),
    historyRoundCount: z.number().int().nonnegative().optional(),
    duration: z.number().nonnegative(),
    // runtime turn.completed 会附带 cacheStats，协议 schema 之前漏掉该字段。
    // strict 校验失败会让桌面端丢掉终态事件，表现为消息已完成但 UI 一直没有回复。
    cacheStats: z
      .object({
        totalMessages: z.number().int().nonnegative(),
        cachedMessages: z.number().int().nonnegative(),
        lastCacheHit: z.boolean(),
        cacheReadTokens: z.number().int().nonnegative().optional(),
      })
      .strict()
      .optional(),
    inputId: nonEmptyString.optional(),
    resultType: z.enum([
      "success",
      // "cancelled": 用户主动中断属于正常结束，复用 turn.completed 上报，避免被映射成 turn.failed。
      "cancelled",
      "error_max_turns",
      "error_max_budget",
      "error_during_execution",
      "error_max_tool_calls",
    ]),
    backgroundSubagentResultConsumed: z.boolean().optional(),
  })
  .strict();
export const stepvokeTurnFailedEventPayloadSchema = z
  .object({
    error: stepvokeProtocolErrorDetailSchema,
    turnPhase: z.string(),
    inputId: nonEmptyString.optional(),
    backgroundSubagentResultConsumed: z.boolean().optional(),
  })
  .strict();
export const stepvokeMessageUpsertedEventPayloadSchema = z
  .object({
    content: z.string(),
    attachments: z.array(z.unknown()).optional(),
    toolCalls: z.array(z.unknown()).optional(),
    type: z.string().optional(),
    compactBoundary: z.unknown().optional(),
  })
  .strict();
export const stepvokeMessageRemovedEventPayloadSchema = z
  .object({
    messageId: nonEmptyString,
    reason: z.string().optional(),
  })
  .strict();
export const stepvokeMessagePartDeltaEventPayloadSchema = z
  .object({
    messageId: nonEmptyString,
    partId: nonEmptyString,
    field: z.enum(["text", "reasoning", "input", "output"]).optional(),
    delta: z.string(),
  })
  .strict();
export const stepvokeMessagePartUpsertedEventPayloadSchema = z
  .object({
    part: stepvokeMessagePartSchema,
  })
  .strict();
export const stepvokeMessagePartRemovedEventPayloadSchema = z
  .object({
    messageId: nonEmptyString,
    partId: nonEmptyString,
    reason: z.string().optional(),
  })
  .strict();
const stepvokeToolCallBasePayloadSchema = z
  .object({
    toolCallId: nonEmptyString,
    toolName: z.string().optional(),
    parentToolCallId: nonEmptyString.optional(),
    source: z.enum(["subagent"]).optional(),
    agentId: nonEmptyString.optional(),
    agentType: nonEmptyString.optional(),
    // subagent mirror 会携带后台归因；strict schema 漏字段会让 session/event 整条被丢弃。
    background: z.boolean().optional(),
    childSessionId: nonEmptyString.optional(),
    childToolCallId: nonEmptyString.optional(),
    description: z.string().optional(),
  })
  .strict();

export const stepvokeToolUpdatedEventPayloadSchema = z.discriminatedUnion("kind", [
  stepvokeToolCallBasePayloadSchema
    .extend({
      kind: z.literal("scheduled"),
      // 修复：CLI 调度事件已携带所属消息 ID；漏声明会让严格校验丢弃整条事件。
      assistantMessageId: nonEmptyString.optional(),
      toolName: nonEmptyString,
      input: z.unknown().optional(),
      inputByteLength: z.number().int().nonnegative().optional(),
      inputOmitted: z.boolean().optional(),
      inputRef: z.literal("model_stream").optional(),
      dependencies: z.array(nonEmptyString).optional(),
      parallelGroupIndex: z.number().int().nonnegative().optional(),
      canRunParallel: z.boolean().optional(),
      schedule: jsonObjectSchema.optional(),
    })
    .strict(),
  stepvokeToolCallBasePayloadSchema
    .extend({
      kind: z.literal("started"),
      startedAt: protocolInstantSchema,
    })
    .strict(),
  stepvokeToolCallBasePayloadSchema
    .extend({
      kind: z.literal("progress"),
      elapsedMs: z.number().nonnegative().optional(),
      pid: z.number().int().optional(),
      stdoutBytes: z.number().int().nonnegative().optional(),
      stderrBytes: z.number().int().nonnegative().optional(),
      outputBytes: z.number().int().nonnegative().optional(),
      outputPreview: executionOutputPreviewSchema.optional(),
      stdoutTail: z.string().optional(),
      stderrTail: z.string().optional(),
    })
    .strict(),
  stepvokeToolCallBasePayloadSchema
    .extend({
      kind: z.literal("result"),
      result: stepvokeToolResultObjectSchema,
      duration: z.number().nonnegative(),
    })
    .strict(),
  stepvokeToolCallBasePayloadSchema
    .extend({
      kind: z.literal("error"),
      error: stepvokeProtocolErrorDetailSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal("batch"),
      toolCallIds: z.array(nonEmptyString),
      successCount: z.number().int().nonnegative(),
      errorCount: z.number().int().nonnegative(),
    })
    .strict(),
  stepvokeToolCallBasePayloadSchema
    .extend({
      kind: z.literal("raw"),
      payload: jsonObjectSchema,
    })
    .strict(),
]);
export const stepvokePermissionRequestedEventPayloadSchema = z
  .object({
    requestId: nonEmptyString.optional(),
    toolCallId: nonEmptyString,
    toolName: nonEmptyString,
    riskLevel: z.enum(["low", "medium", "high", "critical"]),
    reason: z.string(),
    input: z.unknown(),
    suggestedPermissionUpdates: z.array(stepvokePermissionUpdateSchema).optional(),
    approvalMode: z.literal("user-once").optional(),
    origin: stepvokeInteractionRequestOriginSchema.optional(),
    options: z.array(stepvokePermissionOptionSchema).min(1),
    childSessionId: nonEmptyString.optional(),
    background: z.boolean().optional(),
  })
  .strict();
export const stepvokePermissionResolvedEventPayloadSchema = z
  .object({
    requestId: nonEmptyString.optional(),
    toolCallId: nonEmptyString,
    toolName: nonEmptyString.optional(),
    decision: stepvokePermissionDecisionSchema.optional(),
    reason: z.string().optional(),
    modifiedInput: z.unknown().optional(),
    inputSummary: z.unknown().optional(),
    childSessionId: nonEmptyString.optional(),
    background: z.boolean().optional(),
  })
  .strict();
export const stepvokeUserInputRequestedEventPayloadSchema = z
  .object({
    requestId: nonEmptyString,
    prompt: z.string(),
    inputType: z.enum(["text", "choice", "confirm"]).optional(),
    choices: z.array(z.string()).optional(),
  })
  .strict();
export const stepvokeUserInputResolvedEventPayloadSchema = z
  .object({
    requestId: nonEmptyString,
    value: z.unknown().optional(),
    cancelled: z.boolean().optional(),
  })
  .strict();
export const stepvokeSessionClosedEventPayloadSchema = z
  .object({
    reason: z.string().optional(),
  })
  .strict();

function stepvokeSessionEventEnvelopeFor<T extends StepvokeSessionEventType>(
  type: T,
  payload: z.ZodTypeAny,
) {
  return stepvokeEventEnvelopeSchema.extend({
    type: z.literal(type),
    payload: payload.optional(),
  });
}

export const stepvokeSessionEventSchema = z.discriminatedUnion("type", [
  stepvokeSessionEventEnvelopeFor("session.created", stepvokeSessionCreatedEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor("session.resumed", stepvokeSessionResumedEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor("session.updated", jsonObjectSchema),
  stepvokeSessionEventEnvelopeFor(
    "session.titleUpdated",
    stepvokeSessionTitleUpdatedEventPayloadSchema,
  ),
  stepvokeSessionEventEnvelopeFor("session.closed", stepvokeSessionClosedEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor("turn.started", stepvokeTurnStartedEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor("turn.steerQueued", stepvokeTurnSteerQueuedEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor(
    "turn.steerDrained",
    stepvokeTurnSteerDrainedEventPayloadSchema,
  ),
  stepvokeSessionEventEnvelopeFor("turn.completed", stepvokeTurnCompletedEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor("turn.failed", stepvokeTurnFailedEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor("message.upserted", stepvokeMessageUpsertedEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor("message.removed", stepvokeMessageRemovedEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor("part.started", stepvokeMessagePartUpsertedEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor("part.delta", stepvokeMessagePartDeltaEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor("part.upserted", stepvokeMessagePartUpsertedEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor("part.removed", stepvokeMessagePartRemovedEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor("model.streaming", stepvokeModelStreamingEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor("tool.updated", stepvokeToolUpdatedEventPayloadSchema),
  stepvokeSessionEventEnvelopeFor(
    "permission.requested",
    stepvokePermissionRequestedEventPayloadSchema,
  ),
  stepvokeSessionEventEnvelopeFor(
    "permission.resolved",
    stepvokePermissionResolvedEventPayloadSchema,
  ),
  stepvokeSessionEventEnvelopeFor(
    "userInput.requested",
    stepvokeUserInputRequestedEventPayloadSchema,
  ),
  stepvokeSessionEventEnvelopeFor(
    "userInput.resolved",
    stepvokeUserInputResolvedEventPayloadSchema,
  ),
  stepvokeSessionEventEnvelopeFor("checkpoint.created", jsonObjectSchema),
  stepvokeSessionEventEnvelopeFor("rewind.triggered", jsonObjectSchema),
  stepvokeSessionEventEnvelopeFor("streamRecovery.updated", jsonObjectSchema),
]);
export type StepvokeSessionEvent = z.infer<typeof stepvokeSessionEventSchema>;

export const stepvokeSessionEventsResultSchema = z
  .object({
    events: z.array(stepvokeSessionEventSchema),
  })
  .strict();
export const stepvokeSessionMessagesResultSchema = z
  .object({
    messages: z.array(stepvokeMessageWithPartsSchema),
  })
  .strict();
export const stepvokeStateUpdatedNotificationSchema = z
  .object({
    type: z.literal("state.updated"),
    scope: z.enum(["server", "workspace", "session"]),
    workspace: stepvokeWorkspaceRefSchema.optional(),
    sessionId: nonEmptyString.optional(),
    revision: z.number().int().nonnegative(),
    reason: z.string().optional(),
    patch: z.unknown(),
  })
  .strict();
export type StepvokeStateUpdatedNotification = z.infer<
  typeof stepvokeStateUpdatedNotificationSchema
>;

export const stepvokeSessionSubscribeParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    deliveryKind: stepvokeDeliveryKindSchema,
    afterSeq: z.number().int().nonnegative().optional(),
    includeSnapshot: z.boolean().default(false),
  })
  .strict();
export type StepvokeSessionSubscribeParams = z.infer<typeof stepvokeSessionSubscribeParamsSchema>;

export const stepvokeSessionSubscribeResultSchema = z
  .object({
    sessionId: nonEmptyString,
    eventSeq: z.number().int().nonnegative(),
    events: z.array(stepvokeSessionEventSchema),
    snapshot: stepvokeSessionStateSnapshotSchema.optional(),
  })
  .strict();
export const stepvokeSessionListResultSchema = z
  .object({
    sessions: z.array(stepvokeSessionInfoSchema),
  })
  .strict();

const stepvokeSessionSubagentBaseSchema = z
  .object({
    childSessionId: nonEmptyString,
    agentId: nonEmptyString.optional(),
    toolCallId: nonEmptyString.optional(),
    subagentType: nonEmptyString,
    title: nonEmptyString,
    summary: z.string().optional(),
    startedAt: z.number().int().nonnegative().optional(),
    endedAt: z.number().int().nonnegative().optional(),
  })
  .strict();

export const stepvokeSessionRunningSubagentSchema = stepvokeSessionSubagentBaseSchema.extend({
  status: z.enum(["running", "waiting", "blocked"]),
});
export type StepvokeSessionRunningSubagent = z.infer<typeof stepvokeSessionRunningSubagentSchema>;

export const stepvokeSessionEndedSubagentSchema = stepvokeSessionSubagentBaseSchema.extend({
  status: z.enum(["success", "failed", "cancelled", "lost"]),
});
export type StepvokeSessionEndedSubagent = z.infer<typeof stepvokeSessionEndedSubagentSchema>;

export const stepvokeSessionSubagentsResultSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    childSessionIds: z.array(nonEmptyString),
    running: z.array(stepvokeSessionRunningSubagentSchema),
    ended: z
      .object({
        total: z.number().int().nonnegative(),
        items: z.array(stepvokeSessionEndedSubagentSchema),
        nextCursor: nonEmptyString.optional(),
      })
      .strict(),
  })
  .strict();
export type StepvokeSessionSubagentsResult = z.infer<typeof stepvokeSessionSubagentsResultSchema>;
/** 服务端 feature key 的取值域在协议里的 zod 形态（packages/shared/src/dynamic-workflow-feature.ts）。 */
export const stepvokeDynamicWorkflowModeSchema = z.enum(DYNAMIC_WORKFLOW_MODES);

export const stepvokeSessionCreateParamsSchema = z
  .object({
    additionalDirectories: z.array(nonEmptyString).max(256).optional(),
    sessionId: nonEmptyString.optional(),
    workspace: stepvokeWorkspaceRefSchema,
    // 受管 worktree 环境会话的执行 cwd（2026-12-15 批 4，specs/multi-user.md §8.2）：
    // host 服务侧 createSession（路径 B 成员私有 worker 会话 / 用户代理重建）经本字段
    // 把 workspace ref 的 workspacePath 覆盖为成员环境 cwd、workspace key 恒项目主目录
    // （与 v4 createSession payload.cwd 同一语义，legacy session/create 独立通道）。
    // 缺席 = cwd 即 workspacePath（既有行为零变化）。
    cwd: nonEmptyString.optional(),
    parentSessionId: nonEmptyString.optional(),
    // 创建来源（P2.5）：host 按 cron/off-peak 等入口下发 trigger/system；CLI 缺省补 user。
    // 内部处理机制，UI 不展示。与 validation.ts 的 stepvokeSessionCreationOriginSchema 同形。
    creationOrigin: z
      .object({
        kind: z.enum(["user", "agent", "trigger", "system"]),
        ref: nonEmptyString.optional(),
      })
      .strict()
      .optional(),
    // agent 会话身份（2026-11-20 worker 会话模型同构化，docs/worker-session-model.md）：
    // 主会话路径创建 worker 会话（触发器投递 / ContactAgent 投递）时下发 wkr-id；
    // 缺席 = master 会话。worker 的显示名由 CLI 按名册（workers.json）解析——注册表是
    // 身份唯一事实源，协议只传 id，不重复携带可变元数据。
    // partner 分支（2026-12-13，specs/partner-agents.md §5）：分管合伙人管理节点会话，
    // 由 host 校验 AppSettings 分管配置后下发 personId（CLI 不感知 AppSettings；配置
    // 是身份事实源，协议只传 id）。分管会话 workerIdentity 恒缺席——所有「管理节点」
    // 工具面门（ContactAgent master 变体 / ManageWorkers / WaitReply / opsPanel master
    // 变体）对分管天然点亮，分管特有逻辑只挂在 partnerIdentity 上。
    agentIdentity: z
      .union([
        z.object({ kind: z.literal("worker"), workerId: nonEmptyString }).strict(),
        z
          .object({
            kind: z.literal("partner"),
            personId: nonEmptyString,
            partnerName: nonEmptyString.optional(),
            /** 用户层提示词指针（host 按分管配置解析的项目内相对路径；缺席 = 无用户层）。 */
            userPromptPath: nonEmptyString.optional(),
          })
          .strict(),
      ])
      .optional(),
    mode: stepvokeSessionModeSchema.optional(),
    model: modelSelectionSchema.optional(),
    persistence: stepvokeSessionPersistenceSchema.optional(),
    thoughtLevel: nonEmptyString.optional(),
    titleGenerationEnabled: z.boolean().optional(),
    mcpServers: z.array(stepvokeProtocolMcpServerSchema).optional(),
    toolAllowlist: z.array(nonEmptyString).optional(),
    toolDenylist: z.array(nonEmptyString).optional(),
    importedHistory: stepvokeSessionImportHistorySchema.optional(),
    // host 只按本地服务装配/远程/端形态决定是否注册工具，不读取灰度；
    // 缺省不下发 = 不注册；灰度与套餐准入在实际创建的 Host handler 校验。
    offPeakToolEnabled: z.boolean().optional(),
    // 动态工作流灰度：与 offPeakToolEnabled 同一
    // 模式——host 裁决后下发，缺省不下发 = 不注册工作流工具簇（fail-closed）。
    dynamicWorkflowEnabled: z.boolean().optional(),
    // 灰度 mode 随布尔同行下发（launch.md「On demand: activation」）：`onDemand` 让 CLI 把十个
    // 工具推迟到会话首次 `/workflow` 才注册；缺席 = 按布尔行事（alwaysOn），供旧 Host 配对。
    dynamicWorkflowMode: stepvokeDynamicWorkflowModeSchema.optional(),
  })
  .strict();
export type StepvokeSessionCreateParams = z.infer<typeof stepvokeSessionCreateParamsSchema>;

export const stepvokeSessionResumeParamsSchema = z
  .object({
    additionalDirectories: z.array(nonEmptyString).max(256).optional(),
    sessionId: nonEmptyString,
    workspace: stepvokeWorkspaceRefSchema.optional(),
    // 旧 session 尚无 runtime/model_selection entry 时，由同 task 的索引元数据提供迁移 hint。
    thoughtLevel: nonEmptyString.optional(),
    mcpServers: z.array(stepvokeProtocolMcpServerSchema).optional(),
    // 冷恢复重建 runtime 时必须沿用 create 的工具面约束（否则会绕过 allow/deny，尤其 CUA 会话）。
    toolAllowlist: z.array(nonEmptyString).optional(),
    toolDenylist: z.array(nonEmptyString).optional(),
    // 与 create 同语义；resume 不带会导致冷恢复丢 Off-Peak 工具面。
    offPeakToolEnabled: z.boolean().optional(),
    // 与 create 同语义；resume 不带会导致冷恢复丢工作流工具簇。
    dynamicWorkflowEnabled: z.boolean().optional(),
    dynamicWorkflowMode: stepvokeDynamicWorkflowModeSchema.optional(),
  })
  .strict();
export type StepvokeSessionResumeParams = z.infer<typeof stepvokeSessionResumeParamsSchema>;

export const stepvokeSessionListParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema.optional(),
    sessionIds: z.array(nonEmptyString).min(1).max(64).optional(),
    limit: z.number().int().positive().optional(),
  })
  .strict();
export type StepvokeSessionListParams = z.infer<typeof stepvokeSessionListParamsSchema>;

export const stepvokeSessionSubagentsParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    endedCursor: nonEmptyString.optional(),
    endedLimit: z.number().int().positive().max(100).default(20),
  })
  .strict();
export type StepvokeSessionSubagentsParams = z.infer<typeof stepvokeSessionSubagentsParamsSchema>;

export const stepvokeUsageStatsParamsSchema = z
  .object({
    range: z.enum(APP_USAGE_RANGES),
    timeZone: z.string().optional(),
  })
  .strict();
export const stepvokeUsageStatsResultSchema = appUsageSnapshotSchema;
export const stepvokeTaskTokenUsageParamsSchema = z
  .object({
    sessionId: nonEmptyString,
  })
  .strict();
export const stepvokeTaskTokenUsageResultSchema = z
  .object({
    sessionId: nonEmptyString,
    totalTokens: z.number().int().nonnegative(),
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    reasoningTokens: z.number().int().nonnegative(),
    cacheCreationTokens: z.number().int().nonnegative(),
    cacheReadTokens: z.number().int().nonnegative(),
    modelRequestCount: z.number().int().nonnegative(),
    modelErrorCount: z.number().int().nonnegative(),
    inputBaselineBySource: z.record(z.string(), z.number().int().nonnegative()),
  })
  .strict();
export type StepvokeTaskTokenUsageResult = z.infer<typeof stepvokeTaskTokenUsageResultSchema>;

export const stepvokeSessionReadParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    deliveryKind: stepvokeDeliveryKindSchema.optional(),
    messageLimit: z.number().int().positive().optional(),
    afterSeq: z.number().int().nonnegative().optional(),
    // "index"：仅 task index resync 使用，返回剥离 tool/reasoning/data URL 大载荷的同结构 snapshot，
    // 结果禁止回写 UI 状态；缺省等同 "full"。
    contentProfile: z.enum(["full", "index"]).optional(),
  })
  .strict();
export type StepvokeSessionReadParams = z.infer<typeof stepvokeSessionReadParamsSchema>;

export const stepvokeSessionMessagesParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    afterMessageId: nonEmptyString.optional(),
    limit: z.number().int().positive().optional(),
  })
  .strict();
export type StepvokeSessionMessagesParams = z.infer<typeof stepvokeSessionMessagesParamsSchema>;

export const stepvokeSessionEventsParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    afterSeq: z.number().int().nonnegative().optional(),
    limit: z.number().int().positive().optional(),
  })
  .strict();
export type StepvokeSessionEventsParams = z.infer<typeof stepvokeSessionEventsParamsSchema>;

export const stepvokeSessionRuntimePreferencesScopeSchema = z.enum([
  "runtime-materialization",
  "user-execution",
]);
export type StepvokeSessionRuntimePreferencesScope = z.infer<
  typeof stepvokeSessionRuntimePreferencesScopeSchema
>;

// subagents/readRuntimeConfig 返回 Host 已解析的完整快照或显式内置回退，不再传 Markdown。
export {
  subagentRuntimeConfigSchema,
  type SubagentRuntimeConfig,
} from "../subagent-runtime-config.js";
export const stepvokeSubagentsReadRuntimeConfigParamsSchema = z
  .object({ sessionId: nonEmptyString, workspace: stepvokeWorkspaceRefSchema.optional() })
  .strict();

// agentContact/dispatch（2026-11-20 worker 会话同构化）：CLI→Host 反向请求。ContactAgent
// master↔worker 投递落到桌面任务服务（寻址创建/唤醒目标会话 + sendPrompt，机制同触发器
// 投递）；Host 回填目标会话 id 供续聊寻址与回复登记。
export const stepvokeAgentContactDispatchParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    workspace: stepvokeWorkspaceRefSchema.optional(),
    /** 目标智能体 id："master" 或 wkr-*。 */
    targetAgentId: nonEmptyString,
    /** 续聊目标会话 id；缺席 = 目标当前/最新会话，不存在则按身份创建。 */
    targetSessionId: nonEmptyString.optional(),
    /** 发起方会话 id（<system-status> fromSessionId）。 */
    fromSessionId: nonEmptyString,
    // partner = 分管用户代理（2026-12-14 回归九，specs/partner-agents.md §5）：用户代理
    // 经 ContactAgent 派发时 senderKind=partner（此前误标 master，worker 侧徽章失真）。
    senderKind: z.enum(["master", "worker", "partner"]),
    /** 发起方身份 id（worker = wkr-id；partner = 成员 personId；master 缺省，地址由 fromSessionId 承载）。 */
    senderId: nonEmptyString.optional(),
    /** 发起方显示名（<system-status> senderName，Host 侧再清洗）。 */
    senderDisplayName: nonEmptyString,
    /** 请求 id（2026-11-29 回复绑定）：needReply=true 的请求投递携带，随 <system-status>.requestId 进接收方输入。 */
    requestId: nonEmptyString.optional(),
    /**
     * 回复注入连线锚点（2026-12-09 消息流看板配套，specs/message-flow-board.md §5）：仅回复
     * 注入投递携带，随 <system-status>.replyToRequestId 进发起方输入——看板据此把回复线
     * 钉死到请求线。与 requestId 语义区分；正常请求投递与通知投递不携带。
     */
    replyToRequestId: nonEmptyString.optional(),
    /**
     * 发起轮的人类发起人（2026-12-11 多用户批 1，specs/multi-user.md §7）：Host 投递时
     * 并入接收方 <system-status>.userId（回路由/参与者数据面）；匿名发起缺席。
     */
    userId: nonEmptyString.optional(),
    /** 裸消息正文（2026-11-21 裸投递：原文原样，包装已移除；回复语义走 systemStatus）。 */
    message: nonEmptyString,
    needReply: z.boolean(),
  })
  .strict();
export type StepvokeAgentContactDispatchParams = z.infer<
  typeof stepvokeAgentContactDispatchParamsSchema
>;

// flowEvents/query（2026-12-09 消息流看板，specs/message-flow-board.md §4.1）：Host→CLI
// 只读聚合查询的 params/result。CLI 直扫会话库 + 待回复台账，把时间窗内的跨会话消息、
// 工具调用、轮边界、欠回复台账提炼成流事件数组（读视图，无独立持久化——spec §4 裁决）。
// 游标 = keyset（时间:消息 id），hasMore 续读；subagent_child 会话不扫（spec §2 裁决 6）。
export const stepvokeFlowEventsQueryParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    /** 时间窗下界（含，毫秒）；缺席 = 不限（全量模式）。 */
    fromMs: z.number().int().nonnegative().optional(),
    /** 时间窗上界（不含，毫秒）；缺席 = 不限。 */
    toMs: z.number().int().nonnegative().optional(),
    /** 续读游标（上一页 nextCursor）；缺席 = 从窗口头开始。 */
    cursor: nonEmptyString.optional(),
    /** 单页事件上限（默认 500，上限 2000）。 */
    limit: z.number().int().positive().max(2000).optional(),
  })
  .strict();
export type StepvokeFlowEventsQueryParams = z.infer<typeof stepvokeFlowEventsQueryParamsSchema>;

export const stepvokeFlowEventsQueryResultSchema = flowBoardQueryResultSchema;
export type StepvokeFlowEventsQueryResult = FlowBoardQueryResult;

// session/clearMessages（2026-11-20 触发器会话清空）：Host→CLI 请求。清空会话的全部
// 消息（会话主记录/标题/绑定保留），并把持久化身份重置为触发器当前订阅者——这是
// 旧会话身份纠偏的正道（只清消息不改身份，历史会话仍按旧身份装配）。workerIdentity
// null = 回到 master 会话；对象 = 落库指定身份；缺席 = 身份不动。运行中的会话拒绝
// 清空（返回 running，避免与在途 turn 写库互踩）。
export const stepvokeSessionClearMessagesParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    workerIdentity: z
      .object({ workerId: nonEmptyString, workerName: nonEmptyString.optional() })
      .strict()
      .nullable()
      .optional(),
  })
  .strict();
export type StepvokeSessionClearMessagesParams = z.infer<
  typeof stepvokeSessionClearMessagesParamsSchema
>;

export const stepvokeSessionClearMessagesResultSchema = z
  .object({
    cleared: z.boolean(),
    /** 会话正在运行（含在途交互）时拒绝清空，宿主转译为可读错误。 */
    running: z.boolean().optional(),
    clearedMessages: z.number().int().nonnegative(),
  })
  .strict();
export type StepvokeSessionClearMessagesResult = z.infer<
  typeof stepvokeSessionClearMessagesResultSchema
>;

export const stepvokeAgentContactDispatchResultSchema = z
  .object({
    status: z.enum(["delivered", "failed"]),
    /** 目标会话 id（创建/唤醒后的实际地址）。 */
    sessionId: nonEmptyString.optional(),
    error: nonEmptyString.optional(),
  })
  .strict();
export type StepvokeAgentContactDispatchResult = z.infer<
  typeof stepvokeAgentContactDispatchResultSchema
>;

// agentContact/stopSessionTurn（2026-11-29 InterruptAgent 配套工具）：CLI→Host 反向请求。
// 打断目标会话当前轮次、会话保留——Host 按目标会话快照发 v4 stop envelope（带 fresh
// expectedForegroundExecutionId），guard/队列 held/在途请求合成回复解除全部复用既有
// stop 链；打断原因随 note 落目标会话（docs/worker-session-model.md §2 配套节）。
export const stepvokeAgentContactStopTurnParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    workspace: stepvokeWorkspaceRefSchema.optional(),
    /** 目标会话 id（InterruptAgent.sessionId 原样；寻址零耦合，无回退）。 */
    targetSessionId: nonEmptyString,
    /** 发起方会话 id（自指守卫 + 日志归因）。 */
    callerSessionId: nonEmptyString,
    /** 发起方显示名（打断注记文案）。 */
    callerDisplayName: nonEmptyString,
    /** 打断原因（可空；随 stop note 落目标会话）。 */
    reason: nonEmptyString.optional(),
  })
  .strict();
export type StepvokeAgentContactStopTurnParams = z.infer<
  typeof stepvokeAgentContactStopTurnParamsSchema
>;

export const stepvokeAgentContactStopTurnResultSchema = z
  .object({
    /** interrupted=已打断当前轮；idle=目标空闲；not_found=会话不存在；rejected=守卫拒绝；failed=通道失败。 */
    status: z.enum(["interrupted", "idle", "not_found", "rejected", "failed"]),
    message: nonEmptyString.optional(),
    error: nonEmptyString.optional(),
  })
  .strict();
export type StepvokeAgentContactStopTurnResult = z.infer<
  typeof stepvokeAgentContactStopTurnResultSchema
>;

// triggerRuntime/installPackages（2026-11-22 python 主运行时改造）：CLI→Host 反向请求。
// ManageTriggers install_packages 落到触发器引擎（解释器/venv ensure + pip + 依赖台账 +
// 重启活跃 python 脚本）。分钟级网络操作——宿主侧无超时约束（请求在途直至完成/失败）。
export const stepvokeTriggerRuntimeInstallParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    workspace: stepvokeWorkspaceRefSchema.optional(),
    /** pip 包 spec 数组（contracts schema 已限非空、单条 ≤256、总数 ≤32）。 */
    packages: z.array(nonEmptyString).min(1).max(32),
  })
  .strict();
export type StepvokeTriggerRuntimeInstallParams = z.infer<
  typeof stepvokeTriggerRuntimeInstallParamsSchema
>;

export const stepvokeTriggerRuntimeInstallResultSchema = z
  .object({
    ok: z.boolean(),
    packages: z.array(nonEmptyString).optional(),
    error: nonEmptyString.optional(),
    outputTail: nonEmptyString.optional(),
    replayFailures: z.array(nonEmptyString).optional(),
    restartedTriggerIds: z.array(nonEmptyString).optional(),
  })
  .strict();
export type StepvokeTriggerRuntimeInstallResult = z.infer<
  typeof stepvokeTriggerRuntimeInstallResultSchema
>;

// triggerRuntime/routeEvents（2026-11-25 分发器裁决，specs/trigger-dispatcher-routing.md）：
// CLI→Host 反向请求——分发器会话的 RouteEvents 引用式标记。事件按 id 引用（内容不经
// 分发器的手）；unknown 事件原样回显（已降级直投或非本分发器批次），不阻塞已接受标记。
export const stepvokeTriggerRuntimeRouteEventsParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    workspace: stepvokeWorkspaceRefSchema.optional(),
    routes: z
      .array(
        z
          .object({
            eventIds: z.array(nonEmptyString).min(1).max(64),
            target: z.union([
              z.object({ kind: z.literal("new") }).strict(),
              z.object({ kind: z.literal("existing"), taskId: nonEmptyString }).strict(),
            ]),
          })
          .strict(),
      )
      .min(1)
      .max(16),
  })
  .strict();
export type StepvokeTriggerRuntimeRouteEventsParams = z.infer<
  typeof stepvokeTriggerRuntimeRouteEventsParamsSchema
>;

export const stepvokeTriggerRuntimeRouteEventsResultSchema = z
  .object({
    ok: z.boolean(),
    acceptedEventIds: z.array(nonEmptyString),
    unknownEventIds: z.array(nonEmptyString),
    error: nonEmptyString.optional(),
  })
  .strict();
export type StepvokeTriggerRuntimeRouteEventsResult = z.infer<
  typeof stepvokeTriggerRuntimeRouteEventsResultSchema
>;

// triggerRuntime/openLogin（2026-11-25 登录闭环，specs/trigger-browser-hosting.md §3.4）：
// CLI→Host 反向请求——ManageTriggers open_login。引擎拉起有头登录窗口（注入档案登录态，
// url 直接落在登录页而非空白新标签页），用户登录完成关闭窗口即落档；结果指引 agent 用
// set_status 重新启用触发器。分钟级人工操作——宿主侧无超时约束（请求在途直至关窗/超时/失败）。
export const stepvokeTriggerRuntimeOpenLoginParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    workspace: stepvokeWorkspaceRefSchema.optional(),
    triggerId: nonEmptyString,
    /** 登录会话落点（http/https URL）；缺省落空白新标签页，由用户自行导航。 */
    url: nonEmptyString.optional(),
  })
  .strict();
export type StepvokeTriggerRuntimeOpenLoginParams = z.infer<
  typeof stepvokeTriggerRuntimeOpenLoginParamsSchema
>;

export const stepvokeTriggerRuntimeOpenLoginResultSchema = z
  .object({
    ok: z.boolean(),
    profile: nonEmptyString.optional(),
    error: nonEmptyString.optional(),
    guidance: z.array(nonEmptyString).optional(),
  })
  .strict();
export type StepvokeTriggerRuntimeOpenLoginResult = z.infer<
  typeof stepvokeTriggerRuntimeOpenLoginResultSchema
>;

// partnerRosterScope（2026-12-16 名单裁剪，specs/partner-agents.md §5「可见智能体」/§12.18）：
// CLI→Host 反向请求——成员（分管）会话的名册可见集现查。勾选集 ∪ 名册自有（ownerId）的
// worker id 全集由 host 计算（配置事实源在 host AppSettings，CLI 不可达）；消费方 =
// Agent 工具名册投影（agent listing）与 partner 域清单——未授权 worker 在成员侧名单中
// 根本不出现，而不是「存在但被拒」（触达执法此前已在 host 派发面，本请求补齐枚举面）。
// port 缺席/查询失败 = 不过滤（fail-open，同执法面裁决；独立 CLI 无勾选集概念，天然放行）。
export const stepvokePartnerRosterScopeParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    workspace: stepvokeWorkspaceRefSchema.optional(),
    personId: nonEmptyString,
  })
  .strict();
export type StepvokePartnerRosterScopeParams = z.infer<
  typeof stepvokePartnerRosterScopeParamsSchema
>;

export const stepvokePartnerRosterScopeResultSchema = z
  .object({
    allowedAgentIds: z.array(nonEmptyString),
  })
  .strict();
export type StepvokePartnerRosterScopeResult = z.infer<
  typeof stepvokePartnerRosterScopeResultSchema
>;

// projectEnv/*（2026-12-03，specs/project-env-vars.md）：CLI→Host 反向请求族——
// ManageProjectEnv 工具经此落到 host 项目环境变量服务（IProjectEnvService；key 校验/
// 限额/机密加密与 merge 语义都在服务层）。actor 由 CLI 机制层（会话身份）派生随请求
// 携带，落库 updated_by（agent:master / agent:worker:<id>）；UI 写路径 updated_by=user。
const stepvokeProjectEnvActorSchema = z
  .object({ role: z.literal("agent"), agentId: nonEmptyString })
  .strict();
const stepvokeProjectEnvBaseShape = {
  sessionId: nonEmptyString,
  workspace: stepvokeWorkspaceRefSchema.optional(),
  actor: stepvokeProjectEnvActorSchema,
} as const;

export const stepvokeProjectEnvListParamsSchema = z
  .object(stepvokeProjectEnvBaseShape)
  .strict();
export type StepvokeProjectEnvListParams = z.infer<typeof stepvokeProjectEnvListParamsSchema>;

export const stepvokeProjectEnvSetParamsSchema = z
  .object({
    ...stepvokeProjectEnvBaseShape,
    key: nonEmptyString,
    value: z.string().max(PROJECT_ENV_MAX_VALUE_BYTES),
    isSecret: z.boolean().optional(),
    description: z.string().max(512).optional(),
    enabled: z.boolean().optional(),
  })
  .strict();
export type StepvokeProjectEnvSetParams = z.infer<typeof stepvokeProjectEnvSetParamsSchema>;

export const stepvokeProjectEnvDeleteParamsSchema = z
  .object({ ...stepvokeProjectEnvBaseShape, key: nonEmptyString })
  .strict();
export type StepvokeProjectEnvDeleteParams = z.infer<
  typeof stepvokeProjectEnvDeleteParamsSchema
>;

export const stepvokeProjectEnvListResultSchema = z
  .object({ vars: z.array(projectEnvVarSchema) })
  .strict();
export type StepvokeProjectEnvListResult = z.infer<typeof stepvokeProjectEnvListResultSchema>;

export const stepvokeProjectEnvSetResultSchema = z
  .object({ envVar: projectEnvVarSchema })
  .strict();
export type StepvokeProjectEnvSetResult = z.infer<typeof stepvokeProjectEnvSetResultSchema>;

export const stepvokeProjectEnvDeleteResultSchema = z.object({ ok: z.literal(true) }).strict();
export type StepvokeProjectEnvDeleteResult = z.infer<
  typeof stepvokeProjectEnvDeleteResultSchema
>;

// agentFiles/*（2026-12-13，specs/partner-agents.md §6/§7）：CLI→Host 反向请求族——
// ManageAgentFiles 工具与文件写 hook 经此落到 host 登记服务（IAgentFilesService；可见性
// 并集读面过滤、登记/墓碑/改名配对语义都在服务层）。actor（personId + writer）由 CLI
// 机制层派生随请求携带：personId 来自批 1 轮级 requesterUserId 链（缺省 owner），writer
// 来自会话身份（master / worker:<id>；分管会话同为 master——管理节点同构，域归属在
// workers.json）。server 侧由表驱动分发（opsPanel 同款范式）。
const stepvokeAgentFilesActorSchema = z
  .object({ personId: nonEmptyString, writer: nonEmptyString })
  .strict();
const stepvokeAgentFilesBaseShape = {
  sessionId: nonEmptyString,
  workspace: stepvokeWorkspaceRefSchema.optional(),
  actor: stepvokeAgentFilesActorSchema,
} as const;

export const stepvokeAgentFilesListParamsSchema = z
  .object({
    ...stepvokeAgentFilesBaseShape,
    includeDeleted: z.boolean().optional(),
    changedSinceMs: z.number().int().nonnegative().optional(),
  })
  .strict();
export type StepvokeAgentFilesListParams = z.infer<typeof stepvokeAgentFilesListParamsSchema>;

export const stepvokeAgentFilesRegisterParamsSchema = z
  .object({
    ...stepvokeAgentFilesBaseShape,
    relPath: nonEmptyString.max(512),
    contentHash: z.string().min(1).max(128).nullable().optional(),
    size: z.number().int().nonnegative().nullable().optional(),
    mtimeMs: z.number().int().nonnegative().nullable().optional(),
  })
  .strict();
export type StepvokeAgentFilesRegisterParams = z.infer<
  typeof stepvokeAgentFilesRegisterParamsSchema
>;

export const stepvokeAgentFilesSetStatusParamsSchema = z
  .object({
    ...stepvokeAgentFilesBaseShape,
    status: z.enum(["active", "deleted"]),
    fileId: nonEmptyString.optional(),
    relPath: nonEmptyString.max(512).optional(),
  })
  .strict();
export type StepvokeAgentFilesSetStatusParams = z.infer<
  typeof stepvokeAgentFilesSetStatusParamsSchema
>;

export const stepvokeAgentFilesSetAllowedUsersParamsSchema = z
  .object({
    ...stepvokeAgentFilesBaseShape,
    fileId: nonEmptyString.optional(),
    relPath: nonEmptyString.max(512).optional(),
    personIds: z.array(nonEmptyString).max(200),
  })
  .strict();
export type StepvokeAgentFilesSetAllowedUsersParams = z.infer<
  typeof stepvokeAgentFilesSetAllowedUsersParamsSchema
>;

export const stepvokeAgentFilesReconcileReportParamsSchema = z
  .object(stepvokeAgentFilesBaseShape)
  .strict();
export type StepvokeAgentFilesReconcileReportParams = z.infer<
  typeof stepvokeAgentFilesReconcileReportParamsSchema
>;

export const stepvokeAgentFilesMarkReconciledParamsSchema = z
  .object(stepvokeAgentFilesBaseShape)
  .strict();
export type StepvokeAgentFilesMarkReconciledParams = z.infer<
  typeof stepvokeAgentFilesMarkReconciledParamsSchema
>;

export const stepvokeAgentFilesListResultSchema = z
  .object({ entries: z.array(agentFileEntrySchema) })
  .strict();
export type StepvokeAgentFilesListResult = z.infer<typeof stepvokeAgentFilesListResultSchema>;

export const stepvokeAgentFilesEntryResultSchema = z
  .object({ entry: agentFileEntrySchema })
  .strict();
export type StepvokeAgentFilesEntryResult = z.infer<typeof stepvokeAgentFilesEntryResultSchema>;

export const stepvokeAgentFilesOkResultSchema = z
  .object({ ok: z.literal(true), reconciledAtMs: z.number().int().nonnegative().optional() })
  .strict();
export type StepvokeAgentFilesOkResult = z.infer<typeof stepvokeAgentFilesOkResultSchema>;

export const stepvokeAgentFilesReconcileReportResultSchema = z
  .object({
    watermarkMs: z.number().int().nonnegative(),
    diff: z.array(
      z
        .object({
          entry: agentFileEntrySchema,
          changedBy: z.array(
            z
              .object({
                personId: nonEmptyString,
                writer: nonEmptyString,
                at: nonEmptyString,
              })
              .strict(),
          ),
        })
        .strict(),
    ),
    selfHeal: z
      .object({
        registered: z.array(nonEmptyString),
        tombstoned: z.array(nonEmptyString),
        renamed: z.array(
          z.object({ from: nonEmptyString, to: nonEmptyString }).strict(),
        ),
      })
      .strict(),
  })
  .strict();
export type StepvokeAgentFilesReconcileReportResult = z.infer<
  typeof stepvokeAgentFilesReconcileReportResultSchema
>;

// opsPanel/*（2026-11-24 需求/审批/反馈面板 MVP）：CLI→Host 反向请求族。ManageOpsPanel
// 工具 → 面板服务（IOpsPanelService，权限矩阵 + worker 可见性在服务层强制）。actor 由
// CLI 机制层（会话身份）派生随请求携带；条目/视图形状直接组合 ops-panel 协议 schema
// （同包单一收口，与 contracts 的输出镜像由契约测试守一致）。
const stepvokeOpsPanelActorField = opsPanelActorSchema;
const stepvokeOpsPanelBaseShape = {
  sessionId: nonEmptyString,
  workspace: stepvokeWorkspaceRefSchema.optional(),
  actor: stepvokeOpsPanelActorField,
} as const;

export const stepvokeOpsPanelListEntriesParamsSchema = z
  .object(stepvokeOpsPanelBaseShape)
  .strict();
export type StepvokeOpsPanelListEntriesParams = z.infer<
  typeof stepvokeOpsPanelListEntriesParamsSchema
>;

export const stepvokeOpsPanelGetEntryParamsSchema = z
  .object({ ...stepvokeOpsPanelBaseShape, entryId: nonEmptyString })
  .strict();
export type StepvokeOpsPanelGetEntryParams = z.infer<typeof stepvokeOpsPanelGetEntryParamsSchema>;

export const stepvokeOpsPanelCreateEntryParamsSchema = z
  .object({
    ...stepvokeOpsPanelBaseShape,
    kind: z.enum(["review", "feedback"]),
    title: nonEmptyString,
    body: nonEmptyString,
    /**
     * 审核内容包清单（v2 重定位：一次提审 = 内容包多项清单，specs §2）。kind=review
     * 必填 1..N 项；index 由服务端分配（输入不传），判定字段（decision/note）仅服务端
     * 写入（用户 UI 专属），输入携带即协议违约。
     */
    items: z.array(reviewItemSchema).min(1).max(99).optional(),
    /**
     * 来源标记（2026-11-24 录入与来源拆分）：master 代录反馈时必传 "user"|"master"；
     * review 恒 master（服务层派生，不传）；worker 自录不传（机制层派生赢）。
     */
    author: z.enum(["user", "master"]).optional(),
  })
  .strict()
  .superRefine((params, ctx) => {
    if (params.kind === "review" && (params.items === undefined || params.items.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["items"],
        message: "createEntry with kind=review requires a non-empty items list.",
      });
    }
    if (params.kind === "feedback" && params.items !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["items"],
        message: "items is only valid for kind=review.",
      });
    }
  });
export type StepvokeOpsPanelCreateEntryParams = z.infer<
  typeof stepvokeOpsPanelCreateEntryParamsSchema
>;

export const stepvokeOpsPanelResolveFeedbackParamsSchema = z
  .object({
    ...stepvokeOpsPanelBaseShape,
    entryId: nonEmptyString,
    note: nonEmptyString.optional(),
  })
  .strict();
export type StepvokeOpsPanelResolveFeedbackParams = z.infer<
  typeof stepvokeOpsPanelResolveFeedbackParamsSchema
>;

// v2 重定位（2026-11-30）：decideRequirement 随需求退役删除；acknowledgeApproval 更名
// acknowledgeReview（审核包判定已执行确认，语义沿 v1 ack）。逐项判定（decideReview）
// 是用户 UI 专属动作，不进本协议族（agent 工具面）。
export const stepvokeOpsPanelAcknowledgeReviewParamsSchema = z
  .object({
    ...stepvokeOpsPanelBaseShape,
    entryId: nonEmptyString,
    note: nonEmptyString.optional(),
  })
  .strict();
export type StepvokeOpsPanelAcknowledgeReviewParams = z.infer<
  typeof stepvokeOpsPanelAcknowledgeReviewParamsSchema
>;

export const stepvokeOpsPanelViewResultSchema = opsPanelViewSchema;
export type StepvokeOpsPanelViewResult = z.infer<typeof stepvokeOpsPanelViewResultSchema>;

export const stepvokeOpsPanelEntryResultSchema = z.object({ entry: opsPanelEntrySchema }).strict();
export type StepvokeOpsPanelEntryResult = z.infer<typeof stepvokeOpsPanelEntryResultSchema>;

// opsPanel/* 进度族（2026-11-25 项目进度账本，specs/progress-ledger.md）：同一反向
// 请求族的进度分支——master 独占维护（服务层 assert），user 只读，worker 拒绝。
// update 的 body 允许空串（清空详情）；links 传空数组 = 清空链接。
export const stepvokeOpsPanelAppendProgressParamsSchema = z
  .object({
    ...stepvokeOpsPanelBaseShape,
    title: nonEmptyString,
    body: nonEmptyString.optional(),
    links: z.array(z.string().min(1).max(512)).max(8).optional(),
  })
  .strict();
export type StepvokeOpsPanelAppendProgressParams = z.infer<
  typeof stepvokeOpsPanelAppendProgressParamsSchema
>;

export const stepvokeOpsPanelUpdateProgressParamsSchema = z
  .object({
    ...stepvokeOpsPanelBaseShape,
    entryId: nonEmptyString,
    title: nonEmptyString.optional(),
    body: z.string().max(20_000).optional(),
    links: z.array(z.string().min(1).max(512)).max(8).optional(),
  })
  .strict();
export type StepvokeOpsPanelUpdateProgressParams = z.infer<
  typeof stepvokeOpsPanelUpdateProgressParamsSchema
>;

export const stepvokeOpsPanelDeleteProgressParamsSchema = z
  .object({ ...stepvokeOpsPanelBaseShape, entryId: nonEmptyString })
  .strict();
export type StepvokeOpsPanelDeleteProgressParams = z.infer<
  typeof stepvokeOpsPanelDeleteProgressParamsSchema
>;

export const stepvokeOpsPanelGetProgressViewParamsSchema = z
  .object(stepvokeOpsPanelBaseShape)
  .strict();
export type StepvokeOpsPanelGetProgressViewParams = z.infer<
  typeof stepvokeOpsPanelGetProgressViewParamsSchema
>;

export const stepvokeOpsPanelProgressViewResultSchema = progressViewSchema;
export type StepvokeOpsPanelProgressViewResult = z.infer<
  typeof stepvokeOpsPanelProgressViewResultSchema
>;

export const stepvokeOpsPanelProgressEntryResultSchema = z
  .object({ entry: progressEntrySchema })
  .strict();
export type StepvokeOpsPanelProgressEntryResult = z.infer<
  typeof stepvokeOpsPanelProgressEntryResultSchema
>;

export const stepvokeOpsPanelProgressDeleteResultSchema = z
  .object({ id: nonEmptyString })
  .strict();
export type StepvokeOpsPanelProgressDeleteResult = z.infer<
  typeof stepvokeOpsPanelProgressDeleteResultSchema
>;

export const STEPVOKE_SESSION_RUNTIME_PREFERENCES_REQUEST_TIMEOUT_MS = 15_000;

export const stepvokeSessionRequestRuntimePreferencesParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    scope: stepvokeSessionRuntimePreferencesScopeSchema,
    workspace: stepvokeWorkspaceRefSchema.optional(),
    // CLI 依据持久化父链给出目录来源；目标 sessionId 仍保留 child 身份。
    directorySessionId: nonEmptyString.optional(),
  })
  .strict();
export type StepvokeSessionRequestRuntimePreferencesParams = z.infer<
  typeof stepvokeSessionRequestRuntimePreferencesParamsSchema
>;

export const DEFAULT_STEPVOKE_MODEL_CONTEXT_BUDGET_STRATEGY = "preflight-v1" as const;

// 3.12.2：legacy 仅为旧协议接收兼容；Runtime 一律归一为上面的共享默认策略。
export const stepvokeModelContextBudgetStrategySchema = z.enum(["legacy", "preflight-v1"]);
export type StepvokeModelContextBudgetStrategy = z.infer<
  typeof stepvokeModelContextBudgetStrategySchema
>;

export const stepvokeSessionRuntimePreferencesResultSchema = z
  .object({
    additionalDirectories: z.array(nonEmptyString).max(256).optional(),
    nativeSearchEnhancementsEnabled: z.boolean(),
    toolSearchMode: appToolSearchModeSchema.default("off"),
    subagentRuntimeConfigEnabled: z.boolean().optional(),
    memoryEnabled: z.boolean().default(false),
    askUserQuestionAutoResolutionEnabled: z.boolean().default(true),
    integratedTerminalShell: integratedTerminalShellSelectionSchema.optional(),
    // 兼容旧 Host：缺少字段时在协议解析边界使用当前默认策略。
    modelContextBudgetStrategy: stepvokeModelContextBudgetStrategySchema.default(
      DEFAULT_STEPVOKE_MODEL_CONTEXT_BUDGET_STRATEGY,
    ),
  })
  .strict();
export type StepvokeSessionRuntimePreferencesResult = z.infer<
  typeof stepvokeSessionRuntimePreferencesResultSchema
>;

/**
 * App 在提交 prompt 前只读采集的 IAB 可见状态。该字段只用于 provider-visible
 * ambient context，不进入用户可见 transcript；内容有界，禁止携带页面正文或凭据。
 */
export const stepvokeBrowserAmbientContextSchema = z
  .object({
    tabCount: z.number().int().positive().max(100),
    currentUrl: z.string().trim().min(1).max(4096).optional(),
  })
  .strict();
export type StepvokeBrowserAmbientContext = z.infer<typeof stepvokeBrowserAmbientContextSchema>;

export const stepvokeSessionSendParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    modelSelection: modelSelectionSchema.optional(),
    modelExecution: modelExecutionSchema.optional(),
    inputId: nonEmptyString.optional(),
    queryId: nonEmptyString.optional(),
    content: z.string(),
    attachments: z.array(jsonObjectSchema).optional(),
    browserAmbientContext: stepvokeBrowserAmbientContextSchema.optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
    expectedProviderRevision: nonEmptyString.optional(),
    automationId: nonEmptyString.optional(),
    offPeakTaskId: nonEmptyString.optional(),
    offPeakRunType: z.enum(["init", "resume"]).optional(),
    botDeliveryTarget: stepvokeAutomationBotDeliveryTargetSchema.optional(),
    toolDenylist: z.array(nonEmptyString).optional(),
  })
  .strict()
  .superRefine((payload, context) => {
    if (payload.automationId && payload.offPeakTaskId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "automationId and offPeakTaskId are mutually exclusive",
      });
    }
    if (payload.offPeakRunType && !payload.offPeakTaskId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "offPeakRunType requires offPeakTaskId",
        path: ["offPeakRunType"],
      });
    }
    if (payload.modelExecution && !payload.modelSelection) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "modelExecution requires modelSelection",
        path: ["modelExecution"],
      });
    }
  });
export const stepvokeSessionSendResultSchema = z
  .object({
    sessionId: nonEmptyString,
    accepted: z.literal(true),
    stateRevision: z.number().int().nonnegative(),
  })
  .strict();
export type StepvokeSessionSendResult = z.infer<typeof stepvokeSessionSendResultSchema>;

export const stepvokeSessionHistoryTargetSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("turn"),
      turnIndex: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("message"),
      messageId: nonEmptyString,
    })
    .strict(),
  z
    .object({
      kind: z.literal("checkpoint"),
      checkpointId: nonEmptyString,
    })
    .strict(),
  z
    .object({
      kind: z.literal("latestCheckpoint"),
    })
    .strict(),
]);
export type StepvokeSessionHistoryTarget = z.infer<typeof stepvokeSessionHistoryTargetSchema>;

export const stepvokeSessionForkParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    target: stepvokeSessionHistoryTargetSchema.default({
      kind: "latestCheckpoint",
    }),
    expectedRevision: z.number().int().nonnegative().optional(),
  })
  .strict();
export type StepvokeSessionForkParams = z.infer<typeof stepvokeSessionForkParamsSchema>;

export const stepvokeSessionForkResultSchema = z
  .object({
    forkedSessionId: nonEmptyString,
    parentSessionId: nonEmptyString.optional(),
    targetMessageId: nonEmptyString.optional(),
    targetCheckpointId: nonEmptyString.optional(),
    response: z.string(),
    snapshot: stepvokeSessionStateSnapshotSchema,
  })
  .strict();
export type StepvokeSessionForkResult = z.infer<typeof stepvokeSessionForkResultSchema>;

export const stepvokeSessionCompactParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    inputId: nonEmptyString.optional(),
    instructions: z.string().optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
  })
  .strict();
export type StepvokeSessionCompactParams = z.infer<typeof stepvokeSessionCompactParamsSchema>;

export const stepvokeSessionCompactResultSchema = z
  .object({
    response: z.string(),
    snapshot: stepvokeSessionStateSnapshotSchema,
    compact: z
      .object({
        state: z.enum(["accepted", "already_running"]),
        inputId: nonEmptyString.optional(),
        operationId: nonEmptyString.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type StepvokeSessionCompactResult = z.infer<typeof stepvokeSessionCompactResultSchema>;

export const stepvokeSessionGoalActionSchema = z.enum([
  "show",
  "set",
  "replace",
  "pause",
  "resume",
  "clear",
]);
export type StepvokeSessionGoalAction = z.infer<typeof stepvokeSessionGoalActionSchema>;

export const stepvokeSessionGoalParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    inputId: nonEmptyString.optional(),
    action: stepvokeSessionGoalActionSchema,
    objective: z.string().optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
  })
  .strict();
export type StepvokeSessionGoalParams = z.infer<typeof stepvokeSessionGoalParamsSchema>;

export const stepvokeSessionGoalResultSchema = z
  .object({
    response: z.string(),
    snapshot: stepvokeSessionStateSnapshotSchema,
    startedTurn: z.boolean().optional(),
  })
  .strict();
export type StepvokeSessionGoalResult = z.infer<typeof stepvokeSessionGoalResultSchema>;

export const stepvokeSessionStopParamsSchema = z
  .object({
    sessionId: nonEmptyString,
  })
  .strict();
const stepvokeBackgroundTaskInfoStatusSchema = z.enum([
  "running",
  "completed",
  "failed",
  "timed_out",
  "cancelled",
  "spawn_error",
  "lost",
]);

export const stepvokeBackgroundTaskInfoSchema = z
  .object({
    taskId: nonEmptyString,
    toolCallId: nonEmptyString.optional(),
    toolName: nonEmptyString.optional(),
    taskKind: z.enum(["bash", "subagent"]).optional(),
    blocked: z.boolean().optional(),
    blockedReason: z.string().optional(),
    cancellable: z.boolean().optional(),
    cancelRequestedAt: protocolInstantSchema.optional(),
    command: z.string().optional(),
    description: z.string().optional(),
    status: stepvokeBackgroundTaskInfoStatusSchema,
    pid: z.number().int().positive().optional(),
    startedAt: protocolInstantSchema.optional(),
    completedAt: protocolInstantSchema.optional(),
    outputPath: z.string().optional(),
    stderrPersistedOutputPath: z.string().optional(),
    stdoutPersistedOutputPath: z.string().optional(),
    outputBytes: z.number().int().nonnegative().optional(),
    outputTruncated: z.boolean().optional(),
    outputTail: z.string().optional(),
    stderrBytes: z.number().int().nonnegative().optional(),
    stderrTail: z.string().optional(),
    stdoutBytes: z.number().int().nonnegative().optional(),
    stdoutTail: z.string().optional(),
    terminalId: nonEmptyString.optional(),
  })
  .strict();
export const stepvokeSessionCancelBackgroundTaskParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    taskId: nonEmptyString,
  })
  .strict();
export type StepvokeSessionCancelBackgroundTaskParams = z.infer<
  typeof stepvokeSessionCancelBackgroundTaskParamsSchema
>;

export const stepvokeSessionCancelBackgroundTaskResultSchema = z
  .object({
    cancelled: z.boolean(),
    reason: z.string().optional(),
    snapshot: stepvokeBackgroundTaskInfoSchema.optional(),
    status: stepvokeBackgroundTaskInfoStatusSchema,
    taskId: nonEmptyString,
  })
  .strict();
export type StepvokeSessionCancelBackgroundTaskResult = z.infer<
  typeof stepvokeSessionCancelBackgroundTaskResultSchema
>;

export const stepvokeSessionSetModelParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    model: modelSelectionSchema,
    expectedRevision: z.number().int().nonnegative().optional(),
    persistAsWorkspaceLastUsed: z.boolean().default(true),
  })
  .strict();
export type StepvokeSessionSetModelParams = z.infer<typeof stepvokeSessionSetModelParamsSchema>;

export const stepvokeSessionSetThoughtLevelParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    thoughtLevel: nonEmptyString.optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
    persistAsWorkspaceLastUsed: z.boolean().default(true),
  })
  .strict();
export type StepvokeSessionSetThoughtLevelParams = z.infer<
  typeof stepvokeSessionSetThoughtLevelParamsSchema
>;

export const stepvokeSessionSetModeParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    mode: stepvokeSessionModeSchema,
    expectedRevision: z.number().int().nonnegative().optional(),
  })
  .strict();
export type StepvokeSessionSetModeParams = z.infer<typeof stepvokeSessionSetModeParamsSchema>;

export const stepvokeSessionCloseParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    expectedPersistence: stepvokeSessionPersistenceSchema.optional(),
  })
  .strict();
export type StepvokeSessionCloseParams = z.infer<typeof stepvokeSessionCloseParamsSchema>;
export const stepvokeSessionCloseResultSchema = z
  .object({
    closed: z.boolean().optional(),
  })
  .strict();
export type StepvokeSessionCloseResult = z.infer<typeof stepvokeSessionCloseResultSchema>;
export const stepvokeWorkspaceReadPresentationParamsSchema = z
  .object({ workspace: stepvokeWorkspaceRefSchema })
  .strict();
export const stepvokeWorkspacePresentationSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    mode: stepvokeSessionModeSchema,
    slashCommands: z.array(stepvokeSlashCommandSchema),
  })
  .strict();
export type StepvokeWorkspacePresentation = z.infer<typeof stepvokeWorkspacePresentationSchema>;
const workspaceHookSha256DigestSchema = z.string().regex(/^[a-f0-9]{64}$/u);
export const stepvokeWorkspaceHookTrustGrantParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    bundleDigest: workspaceHookSha256DigestSchema,
    hookDeclarationDigest: workspaceHookSha256DigestSchema,
  })
  .strict();
export type StepvokeWorkspaceHookTrustGrantParams = z.infer<
  typeof stepvokeWorkspaceHookTrustGrantParamsSchema
>;
export const stepvokeWorkspaceHookTrustGrantReasonCodeSchema = z.enum([
  "workspace_hooks_blocked_by_policy",
  "workspace_hooks_bundle_changed",
  "workspace_hooks_snapshot_mismatch",
  "workspace_hooks_policy_requires_pretrust",
  "workspace_hooks_trust_store_corrupt",
  "workspace_hooks_config_unreadable",
]);
export type StepvokeWorkspaceHookTrustGrantReasonCode = z.infer<
  typeof stepvokeWorkspaceHookTrustGrantReasonCodeSchema
>;
export const stepvokeWorkspaceHookTrustGrantResultSchema = z
  .object({
    accepted: z.boolean(),
    reasonCode: stepvokeWorkspaceHookTrustGrantReasonCodeSchema.optional(),
  })
  .strict();
export type StepvokeWorkspaceHookTrustGrantResult = z.infer<
  typeof stepvokeWorkspaceHookTrustGrantResultSchema
>;
const stepvokeWorkspaceModelToolCallSchema = z
  .object({
    id: nonEmptyString,
    name: nonEmptyString,
    input: z.unknown(),
  })
  .strict();
const stepvokeWorkspaceModelMessageSchema = z.discriminatedUnion("role", [
  z.object({ role: z.literal("system"), content: z.string() }).strict(),
  z.object({ role: z.literal("user"), content: z.string() }).strict(),
  z
    .object({
      role: z.literal("assistant"),
      content: z.string(),
      toolCalls: z.array(stepvokeWorkspaceModelToolCallSchema).optional(),
    })
    .strict(),
  z
    .object({
      role: z.literal("tool"),
      content: z.string(),
      toolCallId: nonEmptyString,
      toolName: nonEmptyString,
      isError: z.boolean().optional(),
    })
    .strict(),
]);
const stepvokeWorkspaceModelToolSchema = z
  .object({
    name: nonEmptyString,
    description: z.string().optional(),
    inputSchema: z.record(z.string(), z.unknown()),
  })
  .strict();

export const stepvokeWorkspaceGenerateTextParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    selection: modelSelectionSchema,
    prompt: nonEmptyString.optional(),
    messages: z.array(stepvokeWorkspaceModelMessageSchema).min(1).optional(),
    tools: z.array(stepvokeWorkspaceModelToolSchema).optional(),
    querySource: nonEmptyString,
    maxOutputTokens: z.number().int().positive().optional(),
    operationId: nonEmptyString.optional(),
  })
  .strict()
  .refine((value) => value.prompt !== undefined || value.messages !== undefined, {
    message: "prompt 或 messages 至少需要提供一个",
  });
export const stepvokeWorkspaceGenerateTextResultSchema = z
  .object({
    text: z.string(),
    selection: modelSelectionSchema,
    toolCalls: z.array(stepvokeWorkspaceModelToolCallSchema).optional(),
    // 可选以兼容仍在运行的旧 app-server；新 CLI 始终返回结构化结束原因。
    finishReason: z.string().optional(),
    usage: z
      .object({
        inputTokens: z.number().nonnegative().optional(),
        outputTokens: z.number().nonnegative().optional(),
        totalTokens: z.number().nonnegative().optional(),
        cacheReadTokens: z.number().nonnegative().optional(),
        cacheWriteTokens: z.number().nonnegative().optional(),
        reasoningTokens: z.number().nonnegative().optional(),
        serverToolUse: z
          .object({
            webSearchRequests: z.number().nonnegative().optional(),
            webFetchRequests: z.number().nonnegative().optional(),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type StepvokeWorkspaceGenerateTextParams = z.infer<
  typeof stepvokeWorkspaceGenerateTextParamsSchema
>;
export type StepvokeWorkspaceModelMessage = z.infer<typeof stepvokeWorkspaceModelMessageSchema>;
export type StepvokeWorkspaceModelTool = z.infer<typeof stepvokeWorkspaceModelToolSchema>;
export type StepvokeWorkspaceGenerateTextResult = z.infer<
  typeof stepvokeWorkspaceGenerateTextResultSchema
>;
export const stepvokeWorkspaceCancelGenerateTextParamsSchema = z
  .object({ operationId: nonEmptyString })
  .strict();
export const stepvokeWorkspaceCancelGenerateTextResultSchema = z
  .object({ operationId: nonEmptyString, cancelled: z.boolean() })
  .strict();

export const stepvokeProviderTestModelConnectivityParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    selection: modelSelectionSchema,
  })
  .strict();
export const stepvokeProviderTestModelConnectivityResultSchema = z
  .object({ success: z.literal(true) })
  .strict();
export type StepvokeProviderTestModelConnectivityParams = z.infer<
  typeof stepvokeProviderTestModelConnectivityParamsSchema
>;
export type StepvokeProviderTestModelConnectivityResult = z.infer<
  typeof stepvokeProviderTestModelConnectivityResultSchema
>;

export const stepvokeProviderUpdateAccountConfigParamsSchema = z
  .object({
    revision: nonEmptyString,
    basedOnStepvokeBuiltinRevision: nonEmptyString,
    // Provider Config 的字段校验由 @stepvoke/provider 负责；协议层只约束可传输信封。
    providers: z.record(z.string(), z.unknown()),
    // 账号状态与 Overlay 必须一起传递，否则 Worker 会丢失非当前套餐的执行门禁。
    states: z.record(
      z.string(),
      z
        .object({
          availability: z.enum(["available", "pending", "unavailable", "unknown"]),
          entitled: z.boolean(),
          unavailableReason: accountProviderUnavailableReasonSchema.optional(),
          current: z.boolean().optional(),
          connectionKey: z.string().optional(),
          effectiveAt: z.number().finite().optional(),
        })
        .strict(),
    ),
  })
  .strict();
export const stepvokeProviderUpdateAccountConfigResultSchema = z
  .object({
    // 收到账号结果不代表配套 Built-in 已到达；应用版本只能读取 Registry 快照。
    receivedRevision: nonEmptyString,
    providerCount: z.number().int().nonnegative(),
    status: z.enum(["received", "unchanged"]),
  })
  .strict();
export type StepvokeProviderUpdateAccountConfigResult = z.infer<
  typeof stepvokeProviderUpdateAccountConfigResultSchema
>;
/** Worker 从所属 Environment 的正式 Config Store 重建进程内 Provider Registry。 */
export const stepvokeProviderRefreshRegistryParamsSchema = z
  .object({
    reason: nonEmptyString,
  })
  .strict();
export const stepvokeProviderRefreshRegistryResultSchema = z
  .object({
    refreshed: z.literal(true),
  })
  .strict();
export type StepvokeProviderRefreshRegistryParams = z.infer<
  typeof stepvokeProviderRefreshRegistryParamsSchema
>;
export type StepvokeProviderRefreshRegistryResult = z.infer<
  typeof stepvokeProviderRefreshRegistryResultSchema
>;
export const stepvokeInteractionPreferencesSchema = z
  .object({
    askUserQuestionAutoResolutionEnabled: z.boolean(),
  })
  .strict();
export type StepvokeInteractionPreferences = z.infer<typeof stepvokeInteractionPreferencesSchema>;

export const stepvokeWorkspaceUpdateInteractionPreferencesParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    preferences: stepvokeInteractionPreferencesSchema,
  })
  .strict();
export type StepvokeWorkspaceUpdateInteractionPreferencesParams = z.infer<
  typeof stepvokeWorkspaceUpdateInteractionPreferencesParamsSchema
>;

export const stepvokeWorkspaceUpdateInteractionPreferencesResultSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    askUserQuestionAutoResolutionEnabled: z.boolean(),
    snoozedInteractionCount: z.number().int().nonnegative(),
  })
  .strict();
export type StepvokeWorkspaceUpdateInteractionPreferencesResult = z.infer<
  typeof stepvokeWorkspaceUpdateInteractionPreferencesResultSchema
>;

export const stepvokeModelIoPreferencesSchema = z
  .object({
    fullRetentionEnabled: z.boolean(),
  })
  .strict();
export type StepvokeModelIoPreferences = z.infer<typeof stepvokeModelIoPreferencesSchema>;

export const stepvokeWorkspaceUpdateModelIoPreferencesParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    preferences: stepvokeModelIoPreferencesSchema,
  })
  .strict();
export type StepvokeWorkspaceUpdateModelIoPreferencesParams = z.infer<
  typeof stepvokeWorkspaceUpdateModelIoPreferencesParamsSchema
>;

export const stepvokeWorkspaceUpdateModelIoPreferencesResultSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    fullRetentionEnabled: z.boolean(),
    updatedSessionCount: z.number().int().nonnegative(),
  })
  .strict();
export type StepvokeWorkspaceUpdateModelIoPreferencesResult = z.infer<
  typeof stepvokeWorkspaceUpdateModelIoPreferencesResultSchema
>;

export const stepvokeWorkspaceUpdateOffPeakToolPolicyParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    enabled: z.boolean(),
  })
  .strict();
export type StepvokeWorkspaceUpdateOffPeakToolPolicyParams = z.infer<
  typeof stepvokeWorkspaceUpdateOffPeakToolPolicyParamsSchema
>;

export const stepvokeWorkspaceUpdateOffPeakToolPolicyResultSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    enabled: z.boolean(),
  })
  .strict();
export type StepvokeWorkspaceUpdateOffPeakToolPolicyResult = z.infer<
  typeof stepvokeWorkspaceUpdateOffPeakToolPolicyResultSchema
>;

// 动态工作流灰度门禁：workspace 级事实，
// 与 Off-Peak 同一套 host→CLI 同步模式；旧 CLI method-not-found → host 降级忽略。
export const stepvokeWorkspaceUpdateDynamicWorkflowPolicyParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    enabled: z.boolean(),
    // launch.md「On demand: activation」：mode 与布尔同行；缺席时 CLI 按布尔行事（alwaysOn）。
    mode: stepvokeDynamicWorkflowModeSchema.optional(),
  })
  .strict();
export type StepvokeWorkspaceUpdateDynamicWorkflowPolicyParams = z.infer<
  typeof stepvokeWorkspaceUpdateDynamicWorkflowPolicyParamsSchema
>;

export const stepvokeWorkspaceUpdateDynamicWorkflowPolicyResultSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    enabled: z.boolean(),
  })
  .strict();
export type StepvokeWorkspaceUpdateDynamicWorkflowPolicyResult = z.infer<
  typeof stepvokeWorkspaceUpdateDynamicWorkflowPolicyResultSchema
>;

export const stepvokePermissionRequestParamsSchema = z
  .object({
    requestId: nonEmptyString,
    sessionId: nonEmptyString,
    turnId: nonEmptyString.optional(),
    toolCallId: nonEmptyString,
    toolName: nonEmptyString,
    reason: z.string(),
    riskLevel: z.enum(["low", "medium", "high", "critical"]),
    input: z.unknown(),
    origin: stepvokeInteractionRequestOriginSchema.optional(),
    options: z.array(stepvokePermissionOptionSchema).min(1),
  })
  .strict();
export type StepvokePermissionRequestParams = z.infer<
  typeof stepvokePermissionRequestParamsSchema
>;

/** Agent 请求 app 枚举当前 workspace/session 可达且已完成握手的 browser backend。 */
export const stepvokeBrowserListParamsSchema = z
  .object({
    requestId: nonEmptyString,
    sessionId: nonEmptyString,
    turnId: nonEmptyString.optional(),
    workspaceKey: nonEmptyString,
    workspacePath: nonEmptyString,
    workspaceIdentity: nonEmptyString.optional(),
    remoteSessionId: nonEmptyString.optional(),
    clientMode: browserClientModeSchema,
    sessionContext: browserSessionContextKindSchema,
  })
  .strict();
export type StepvokeBrowserListParams = z.infer<typeof stepvokeBrowserListParamsSchema>;

export const stepvokeBrowserListResultSchema = browserBackendListResultSchema;
export type StepvokeBrowserListResult = z.infer<typeof stepvokeBrowserListResultSchema>;

/** Agent 把一条 browser-use 命令发送给 app 执行。 */
export const stepvokeBrowserExecuteParamsSchema = z
  .object({
    controlScopeId: nonEmptyString.optional(),
    requestId: nonEmptyString,
    sessionId: nonEmptyString,
    turnId: nonEmptyString.optional(),
    browserId: nonEmptyString.optional(),
    browserGeneration: z.number().int().nonnegative().optional(),
    workspaceKey: nonEmptyString.optional(),
    workspacePath: nonEmptyString.optional(),
    workspaceIdentity: nonEmptyString.optional(),
    remoteSessionId: nonEmptyString.optional(),
    clientMode: browserClientModeSchema.optional(),
    sessionContext: browserSessionContextKindSchema.optional(),
    command: browserCommandSchema,
  })
  .strict();
export type StepvokeBrowserExecuteParams = z.infer<typeof stepvokeBrowserExecuteParamsSchema>;

// browser command result 是 app/agent 的同源协议结果；其中 duplicate_request_id 用于在真正维护
// pending/running 生命周期的边界拒绝 correlation key 冲突，不能依赖上游 UUID 概率保证。
export const stepvokeBrowserExecuteResultSchema = browserCommandResultSchema;
export type StepvokeBrowserExecuteResult = z.infer<typeof stepvokeBrowserExecuteResultSchema>;

export const stepvokeUserInputOptionSchema = z
  .object({
    value: nonEmptyString,
    label: nonEmptyString,
    description: z.string().optional(),
    preview: z.string().optional(),
  })
  .strict();
export const stepvokeUserInputQuestionSchema = z
  .object({
    question: nonEmptyString,
    header: nonEmptyString,
    options: z.array(stepvokeUserInputOptionSchema).min(1),
    multiSelect: z.boolean().optional(),
  })
  .strict();
export type StepvokeUserInputQuestion = z.infer<typeof stepvokeUserInputQuestionSchema>;

export const stepvokeUserInputRequestParamsSchema = z
  .object({
    requestId: nonEmptyString,
    sessionId: nonEmptyString,
    turnId: nonEmptyString.optional(),
    toolCallId: nonEmptyString.optional(),
    toolName: nonEmptyString.optional(),
    prompt: z.string().optional(),
    questions: z.array(stepvokeUserInputQuestionSchema).min(1).optional(),
    input: z.unknown().optional(),
    origin: stepvokeInteractionRequestOriginSchema.optional(),
    schema: z.unknown().optional(),
  })
  .strict();
export type StepvokeUserInputRequestParams = z.infer<typeof stepvokeUserInputRequestParamsSchema>;

export const stepvokeUserInputResponseSchema = z
  .object({
    action: z.enum(["accept", "decline", "cancel"]),
    content: jsonObjectSchema.optional(),
    reason: z.string().optional(),
  })
  .strict();
export type StepvokeUserInputResponse = z.infer<typeof stepvokeUserInputResponseSchema>;

export const stepvokeProviderRuntimeHeadersRequestReasonSchema = z.enum(
  requestVerificationReasons,
);
export const stepvokeProviderRuntimeHeadersRequestParamsSchema = z
  .object({
    requestId: nonEmptyString,
    sessionId: nonEmptyString,
    turnId: nonEmptyString.optional(),
    workspace: stepvokeWorkspaceRefSchema,
    modelSelection: modelSelectionSchema,
    providerId: nonEmptyString,
    accountAccess: stepvokeProviderAccountAccessSchema.optional(),
    expectedAccountScope: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    rejectedProjectTokenFingerprint: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    reason: stepvokeProviderRuntimeHeadersRequestReasonSchema,
  })
  .strict();
export type StepvokeProviderRuntimeHeadersRequestParams = z.infer<
  typeof stepvokeProviderRuntimeHeadersRequestParamsSchema
>;

/** 请求取消只作用于同 workspace/session 的这一轮凭据刷新。 */
export const stepvokeProviderRuntimeHeadersCancelledSchema = z
  .object({
    requestId: nonEmptyString,
    sessionId: nonEmptyString,
    workspace: stepvokeWorkspaceRefSchema,
  })
  .strict();
export type StepvokeProviderRuntimeHeadersCancelled = z.infer<
  typeof stepvokeProviderRuntimeHeadersCancelledSchema
>;

// 标准 JSON-RPC error 保留旧版 schema 兼容，不向严格校验的 response 增加字段。
export const STEPVOKE_PROVIDER_CONFIG_NETWORK_ERROR = -32032;

export const stepvokeProviderRuntimeHeadersErrorCode = {
  configNetwork: "request_verification_config_network",
  configInvalid: "request_verification_config_invalid",
} as const;

export const stepvokeProviderRuntimeHeadersResponseSchema = z.discriminatedUnion(
  "headersApplied",
  [
    z
      .object({
        headersApplied: z.literal(true),
        // 合并重接：成功必须携带当前请求的鉴权材料，不依赖旧 Registry 已被写入。
        requestAuth: z
          .object({
            apiKey: nonEmptyString.optional(),
            apiKeyId: z.string().trim().min(1).optional(),
            accountScope: z
              .string()
              .regex(/^[a-f0-9]{64}$/)
              .optional(),
            headers: z.record(nonEmptyString, nonEmptyString).optional(),
          })
          .strict(),
        errorMessage: nonEmptyString.optional(),
      })
      .strict(),
    z
      .object({
        headersApplied: z.literal(false),
        errorMessage: nonEmptyString.optional(),
      })
      .strict(),
  ],
);
export type StepvokeProviderRuntimeHeadersResponse = z.infer<
  typeof stepvokeProviderRuntimeHeadersResponseSchema
>;

// ── 官方 Server MCP 鉴权──
// Agent 进程不是用户身份权威：它把 (pluginId, mcpKey, targetOrigin) 报给 host，由 host
// 解析当前 Coding Plan 凭证并回传本次请求的身份头。请求侧不含任何秘密。
// 与 interaction/requestProviderRuntimeHeaders 同类：Agent 发起、host 自动响应、零 UI。
//
// `consumer` 缺省为 `mcp-server`（旧版 agent 不带该字段），此时必须带 `mcpKey`；
// `plugin-command` 是官方插件命令进程经 agent 代理端点发起的请求，没有 MCP，不带 `mcpKey`，
// host 按「套餐可选」解析：没有套餐时只给 Stepvoke 登录身份（技术方案 5.8）。
export const stepvokeOfficialMcpAuthHeadersRequestParamsSchema = z
  .object({
    requestId: nonEmptyString,
    workspace: stepvokeWorkspaceRefSchema,
    pluginId: nonEmptyString,
    consumer: z.enum(OFFICIAL_AUTH_CONSUMER_KINDS).optional(),
    mcpKey: nonEmptyString.optional(),
    targetOrigin: nonEmptyString,
  })
  .strict()
  .superRefine((params, ctx) => {
    const isCommand = params.consumer === "plugin-command";
    if (isCommand && params.mcpKey !== undefined) {
      ctx.addIssue({
        code: "custom",
        message: "plugin-command must not carry mcpKey",
        path: ["mcpKey"],
      });
    }
    if (!isCommand && params.mcpKey === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "mcpKey is required for mcp-server",
        path: ["mcpKey"],
      });
    }
  });
export type StepvokeOfficialMcpAuthHeadersRequestParams = z.infer<
  typeof stepvokeOfficialMcpAuthHeadersRequestParamsSchema
>;

/**
 * 失败原因必须可枚举，避免调用方按文本分流；因此响应不含 errorMessage。
 *
 * `official_mcp_origin_untrusted` 是 host 侧二次校验的拒绝原因：`targetOrigin` 不等于当前
 * Stepvoke API origin。判定只看 origin，`pluginId` / `mcpKey` 仅用于日志归属。与"未登录/无凭据"
 * 分开，才能在排查时区分"被拒绝"和"没身份"。
 */
export const stepvokeOfficialMcpAuthFailureReasonSchema = z.enum(
  OFFICIAL_MCP_AUTH_PORT_FAILURE_REASONS,
);

export const stepvokeOfficialMcpAuthHeadersResponseSchema = z.discriminatedUnion("ok", [
  z
    .object({
      ok: z.literal(true),
      headers: z.record(z.string(), z.string()),
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      reason: stepvokeOfficialMcpAuthFailureReasonSchema,
    })
    .strict(),
]);
export type StepvokeOfficialMcpAuthHeadersResponse = z.infer<
  typeof stepvokeOfficialMcpAuthHeadersResponseSchema
>;

// ── Plugin management (list + enable/disable) ──
// 镜像 @stepvoke/contracts 的 PluginMetadata, 仅保留 UI 需要的可序列化字段。
export const stepvokePluginOptionValueSchema = z.union([z.string(), z.number(), z.boolean()]);
export type StepvokePluginOptionValue = z.infer<typeof stepvokePluginOptionValueSchema>;
export const stepvokePluginScopeSchema = z.enum(["user", "workspace"]);
export type StepvokePluginScope = z.infer<typeof stepvokePluginScopeSchema>;
export const stepvokePluginHookDetailSchema = z
  .object({
    event: nonEmptyString,
    matcher: z.string().optional(),
    type: z.enum(["command", "process"]),
    command: nonEmptyString,
    args: z.array(z.string()).optional(),
    async: z.boolean().optional(),
    shell: z.union([z.literal(true), z.string()]).optional(),
    timeout: z.number().positive().optional(),
    timeoutMs: z.number().int().positive().optional(),
    statusMessage: z.string().optional(),
    sourcePath: z.string(),
    runnable: z.boolean(),
  })
  .strict();
export const stepvokePluginUserConfigOptionSchema = z
  .object({
    default: stepvokePluginOptionValueSchema.optional(),
    description: z.string().optional(),
    required: z.boolean().optional(),
    sensitive: z.boolean().optional(),
    title: z.string().optional(),
    type: z.enum(["string", "number", "boolean", "directory", "file"]).optional(),
  })
  .strict();
export type StepvokePluginUserConfigOption = z.infer<typeof stepvokePluginUserConfigOptionSchema>;

// 组件类型与详情弹窗/市场详情共用的分组顺序保持一致：agent / command / skill / hook / mcp。
// 注意：这三个 schema 必须定义在 stepvokePluginInfoSchema 之前，因为后者（.strict()）的 components 字段引用了它们。
export const stepvokePluginComponentKindSchema = z.enum([
  "agent",
  "command",
  "skill",
  "hook",
  "mcp",
]);
export type StepvokePluginComponentKind = z.infer<typeof stepvokePluginComponentKindSchema>;

export const stepvokePluginComponentItemSchema = z
  .object({
    name: nonEmptyString,
    // 描述来自组件 frontmatter（SKILL.md / command / agent）或 manifest；缺失时省略，不伪造。
    description: z.string().optional(),
  })
  .strict();
export const stepvokePluginComponentGroupSchema = z
  .object({
    kind: stepvokePluginComponentKindSchema,
    items: z.array(stepvokePluginComponentItemSchema),
  })
  .strict();
export type StepvokePluginComponentGroup = z.infer<typeof stepvokePluginComponentGroupSchema>;

export const stepvokePluginUiSurfaceSchema = z
  .object({
    pluginId: nonEmptyString,
    pluginName: nonEmptyString,
    id: nonEmptyString.max(128),
    title: z.union([nonEmptyString, z.record(z.string(), z.string())]),
    icon: z.string().optional(),
    // 运行时 namespaced server 名（plugin:<name>:<server>），可直接用于 mcp/uiReadResource。
    server: nonEmptyString,
    resourceUri: nonEmptyString.max(2048),
    availability: z.literal("session"),
  })
  .strict();
export type StepvokePluginUiSurface = z.infer<typeof stepvokePluginUiSurfaceSchema>;

export const stepvokePluginInfoSchema = z
  .object({
    id: nonEmptyString,
    name: nonEmptyString,
    description: z.string().optional(),
    version: z.string().optional(),
    enabled: z.boolean(),
    source: nonEmptyString,
    marketplace: nonEmptyString,
    // manifest（plugin.json）的作者/主页回退字段；商店 listing 缺失时详情页信息区用它兜底。
    author: z.string().optional(),
    authorUrl: z.string().optional(),
    homepage: z.string().optional(),
    skillCount: z.number().int().nonnegative().optional(),
    skillRootCount: z.number().int().nonnegative(),
    commandRootCount: z.number().int().nonnegative(),
    // 权威组件清单（名称 + 可选描述），由 CLI 对插件根目录枚举得出，与启用态无关。
    // 详情 UI 直接展示，取代旧的「数量取协议、名称靠 UI 侧 join」脆弱方案。optional 兼容旧 payload。
    components: z.array(stepvokePluginComponentGroupSchema).optional(),
    uiSurfaces: z.array(stepvokePluginUiSurfaceSchema).optional(),
    declaredMcpServerNames: z.array(z.string()).optional(),
    hostMcpServerNames: z.array(z.string()).optional(),
    mcpServerNames: z.array(z.string()),
    hookDetails: z.array(stepvokePluginHookDetailSchema).optional(),
    rootPath: z.string(),
    userConfig: z.record(z.string(), stepvokePluginUserConfigOptionSchema).optional(),
    configuredOptions: z.record(z.string(), stepvokePluginOptionValueSchema).optional(),
    // 缺省表示 package 可用；missing 用于保留已声明但目标 Host 尚未物化的配置行。
    packageStatus: z.literal("missing").optional(),
    rootSource: stepvokePluginScopeSchema.optional(),
    enabledSource: stepvokePluginScopeSchema.optional(),
    optionSources: z.record(z.string(), stepvokePluginScopeSchema).optional(),
  })
  .strict();
export type StepvokePluginInfo = z.infer<typeof stepvokePluginInfoSchema>;

export const stepvokePluginDiagnosticSchema = z
  .object({
    code: z.string(),
    message: z.string(),
    severity: z.enum(["warning", "error"]).optional(),
    pluginId: z.string().optional(),
  })
  .strict();
export type StepvokePluginDiagnostic = z.infer<typeof stepvokePluginDiagnosticSchema>;

export const stepvokePluginsListParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    configScope: stepvokePluginScopeSchema.optional(),
  })
  .strict();
export const stepvokePluginsListResultSchema = z
  .object({
    plugins: z.array(stepvokePluginInfoSchema),
    diagnostics: z.array(stepvokePluginDiagnosticSchema),
  })
  .strict();
export type StepvokePluginsListResult = z.infer<typeof stepvokePluginsListResultSchema>;

// ── 插件 UI 面板入口──
// 工作区级只读投影：已启用插件清单 `ui.surfaces[]` 的合法条目；插件启停后 host 重新拉取。
export const stepvokePluginsListUiSurfacesParamsSchema = z
  .object({ workspace: stepvokeWorkspaceRefSchema })
  .strict();
export type StepvokePluginsListUiSurfacesParams = z.infer<
  typeof stepvokePluginsListUiSurfacesParamsSchema
>;
export const stepvokePluginsListUiSurfacesResultSchema = z
  .object({ surfaces: z.array(stepvokePluginUiSurfaceSchema) })
  .strict();
export type StepvokePluginsListUiSurfacesResult = z.infer<
  typeof stepvokePluginsListUiSurfacesResultSchema
>;

// ── Plugin 对话引用 catalog（docs/plugin-reference-mention.md）──
// Session-scoped 只读投影：带 sessionId → 该 Session 创建时冻结的身份 catalog；
// 不带 → workspace 当前 catalog（新建草稿 Picker）。身份与能力字段保持
// identifiers-only，不携带 rootPath/配置等；可选 icon/displayName(I18n)/description(I18n)
// 仅供 UI 展示与 Picker 搜索，不参与身份、权限或 runtime reminder。
export const stepvokePluginReferenceCatalogEntrySchema = z
  .object({
    // 仅 referenceCatalogWithCategory 返回；旧入口保持原结构。
    category: nonEmptyString.optional(),
    pluginId: nonEmptyString,
    name: nonEmptyString,
    marketplace: nonEmptyString,
    icon: z.string().optional(),
    // 商店 listing 的 display-only 本地化显示名投影（沿 icon 先例）：让 Picker 能按
    // 中文显示名搜索/展示；locale 解析复用 shared 的 plugin-display-name helper。
    displayName: z.string().optional(),
    displayNameI18n: z.record(z.string(), z.string()).optional(),
    // 仅供 Picker 展示，不进入能力身份或 model-only reminder。
    description: z.string().optional(),
    descriptionI18n: z.record(z.string(), z.string()).optional(),
    enabled: z.boolean(),
    // 非空 = 与其他 enabled Plugin 共享 manifest name 的 V1 fail closed 冲突：
    // Picker 禁选并展示原因，runtime 解析按 ambiguous 跳过。
    conflictingPluginIds: z.array(nonEmptyString),
    skillQualifiedNames: z.array(nonEmptyString),
    mcpServerNames: z.array(nonEmptyString),
    // 旧 Host 不投影该字段时按空数组兼容；只有新 Agent 会把它用于 reminder live 交集。
    subagentNames: z.array(nonEmptyString).default([]),
  })
  .strict();
export type StepvokePluginReferenceCatalogEntry = z.infer<
  typeof stepvokePluginReferenceCatalogEntrySchema
>;

export const stepvokePluginsReferenceCatalogParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    // 已有 Session 的 Picker 必须带 sessionId 才能拿到 session-owned catalog；
    // session 不存在时按协议错误 fail closed，禁止静默回退 workspace authority。
    sessionId: nonEmptyString.optional(),
  })
  .strict();
export type StepvokePluginsReferenceCatalogParams = z.infer<
  typeof stepvokePluginsReferenceCatalogParamsSchema
>;
export const stepvokePluginsReferenceCatalogResultSchema = z
  .object({
    authority: z.enum(["session", "workspace"]),
    plugins: z.array(stepvokePluginReferenceCatalogEntrySchema),
  })
  .strict();
export type StepvokePluginsReferenceCatalogResult = z.infer<
  typeof stepvokePluginsReferenceCatalogResultSchema
>;

// ── Skill 对话引用 catalog──
// 新草稿读取 workspace 当前目录；已有 Session 读取 AgentRuntime 首次 context
// 初始化时冻结的发现结果。该协议只承载 Composer 的只读引用投影，不替代 Settings
// 的 Skill 管理接口，也不持久化 runtime 快照。
export const stepvokeSkillReferenceCatalogEntrySchema = z
  .object({
    id: nonEmptyString,
    name: nonEmptyString,
    description: z.string(),
    path: nonEmptyString,
    scope: z.enum(["workspace", "user", "plugin"]),
    enabled: z.literal(true),
    pluginName: nonEmptyString.optional(),
  })
  .strict();
export type StepvokeSkillReferenceCatalogEntry = z.infer<
  typeof stepvokeSkillReferenceCatalogEntrySchema
>;

export const stepvokeSkillsReferenceCatalogParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    // 带 sessionId 时必须命中该进程内的 resident Session；未知 Session fail closed，
    // 禁止回退到 workspace 当前目录而把新 Skill 泄漏进旧对话。
    sessionId: nonEmptyString.optional(),
  })
  .strict();
export type StepvokeSkillsReferenceCatalogParams = z.infer<
  typeof stepvokeSkillsReferenceCatalogParamsSchema
>;
export const stepvokeSkillsReferenceCatalogResultSchema = z
  .object({
    authority: z.enum(["session", "workspace"]),
    skills: z.array(stepvokeSkillReferenceCatalogEntrySchema),
  })
  .strict();
export type StepvokeSkillsReferenceCatalogResult = z.infer<
  typeof stepvokeSkillsReferenceCatalogResultSchema
>;

// ── 已保存工作流的 GUI 中枢──
// workspace 级、无会话的五个方法，照 skills/referenceCatalog 的先例：每次调用现扫
// `<cwd>/.stepvoke/workflows/`（挂载时快照会漏掉手改的文件）。形状与 @stepvoke/contracts 的
// saved-workflow.ts 逐字对齐——依赖方向是 contracts → shared，所以这里结构化地再声明一遍，
// 而不是 import；两边的 strict 形状由 bootstrap 侧的协议测试互相钉住。
export const stepvokeSavedWorkflowArgTypeSchema = z.enum(["string", "number", "boolean", "json"]);
export type StepvokeSavedWorkflowArgType = z.infer<typeof stepvokeSavedWorkflowArgTypeSchema>;
export const stepvokeSavedWorkflowArgDeclarationSchema = z
  .object({
    type: stepvokeSavedWorkflowArgTypeSchema,
    description: z.string().optional(),
    required: z.boolean().optional(),
    default: z.unknown().optional(),
  })
  .strict();
export type StepvokeSavedWorkflowArgDeclaration = z.infer<
  typeof stepvokeSavedWorkflowArgDeclarationSchema
>;
export const stepvokeSavedWorkflowArgsDeclarationSchema = z.record(
  z.string(),
  stepvokeSavedWorkflowArgDeclarationSchema,
);
export type StepvokeSavedWorkflowArgsDeclaration = z.infer<
  typeof stepvokeSavedWorkflowArgsDeclarationSchema
>;
export const stepvokeSavedWorkflowMetaSchema = z
  .object({
    description: nonEmptyString,
    whenToUse: nonEmptyString.optional(),
    args: stepvokeSavedWorkflowArgsDeclarationSchema.optional(),
  })
  .strict();
export type StepvokeSavedWorkflowMeta = z.infer<typeof stepvokeSavedWorkflowMetaSchema>;
// 作用域两档：项目档落 `<cwd>/.stepvoke/workflows/`、全局档落 agent 机器的 `~/.stepvoke/workflows/`。作用域由文件所在目录推得，frontmatter 不存 scope。
export const stepvokeSavedWorkflowScopeSchema = z.enum(["project", "global"]);
export type StepvokeSavedWorkflowScope = z.infer<typeof stepvokeSavedWorkflowScopeSchema>;
export const stepvokeSavedWorkflowEntrySchema = z
  .object({
    name: nonEmptyString,
    description: z.string(),
    whenToUse: z.string().optional(),
    args: stepvokeSavedWorkflowArgsDeclarationSchema.optional(),
    scope: stepvokeSavedWorkflowScopeSchema,
    path: nonEmptyString,
  })
  .strict();
export type StepvokeSavedWorkflowEntry = z.infer<typeof stepvokeSavedWorkflowEntrySchema>;
export const stepvokeSavedWorkflowInvalidEntrySchema = z
  .object({ path: nonEmptyString, reason: nonEmptyString })
  .strict();
export type StepvokeSavedWorkflowInvalidEntry = z.infer<
  typeof stepvokeSavedWorkflowInvalidEntrySchema
>;
/** 名字非法 / 未找到 / frontmatter 坏 / 读错——与 core store 的 resolve 失败四态逐字对应。 */
export const stepvokeSavedWorkflowFailureReasonSchema = z.enum([
  "invalid_name",
  "not_found",
  "parse_error",
  "read_error",
]);
export type StepvokeSavedWorkflowFailureReason = z.infer<
  typeof stepvokeSavedWorkflowFailureReasonSchema
>;
const stepvokeSavedWorkflowFailureSchema = z
  .object({
    ok: z.literal(false),
    reason: stepvokeSavedWorkflowFailureReasonSchema,
    detail: z.string().optional(),
  })
  .strict();

export const stepvokeWorkflowsListParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    // 缺省即 `project`（本项目档）。给 `global` 时改扫本机 `~/.stepvoke/workflows/`；此时 `workspace`
    // 仍必填，但只是**载体运行时**——协议处理器对全局档不读它的路径。
    scope: stepvokeSavedWorkflowScopeSchema.optional(),
  })
  .strict();
export type StepvokeWorkflowsListParams = z.infer<typeof stepvokeWorkflowsListParamsSchema>;
export const stepvokeWorkflowsListResultSchema = z
  .object({
    workflows: z.array(stepvokeSavedWorkflowEntrySchema),
    invalid: z.array(stepvokeSavedWorkflowInvalidEntrySchema),
    // 扫过的目录（本地绝对路径），即使目录还不存在也回：GUI 的文件监听靠它 watch。
    dir: nonEmptyString,
  })
  .strict();
export type StepvokeWorkflowsListResult = z.infer<typeof stepvokeWorkflowsListResultSchema>;

export const stepvokeWorkflowsGetParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    name: nonEmptyString,
    // 缺省 `project`；`global` 时只查本机全局根。`workspace` 语义同 list（全局档只当载体）。
    scope: stepvokeSavedWorkflowScopeSchema.optional(),
  })
  .strict();
export type StepvokeWorkflowsGetParams = z.infer<typeof stepvokeWorkflowsGetParamsSchema>;
export const stepvokeWorkflowsGetResultSchema = z.union([
  z
    .object({
      ok: z.literal(true),
      name: nonEmptyString,
      path: nonEmptyString,
      scope: stepvokeSavedWorkflowScopeSchema,
      meta: stepvokeSavedWorkflowMetaSchema,
      /** 脚本本体（frontmatter 之后逐字节），即被类型检查与执行的那一份。 */
      script: z.string(),
    })
    .strict(),
  stepvokeSavedWorkflowFailureSchema,
]);
export type StepvokeWorkflowsGetResult = z.infer<typeof stepvokeWorkflowsGetResultSchema>;

export const stepvokeWorkflowsUpdateMetaParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    name: nonEmptyString,
    meta: stepvokeSavedWorkflowMetaSchema,
    // 缺省 `project`；`global` 时只写本机全局根那一份。`workspace` 语义同 list。
    scope: stepvokeSavedWorkflowScopeSchema.optional(),
  })
  .strict();
export type StepvokeWorkflowsUpdateMetaParams = z.infer<
  typeof stepvokeWorkflowsUpdateMetaParamsSchema
>;
export const stepvokeWorkflowsUpdateMetaResultSchema = z.union([
  z.object({ ok: z.literal(true), path: nonEmptyString }).strict(),
  stepvokeSavedWorkflowFailureSchema,
]);
export type StepvokeWorkflowsUpdateMetaResult = z.infer<
  typeof stepvokeWorkflowsUpdateMetaResultSchema
>;

export const stepvokeWorkflowsDeleteParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    name: nonEmptyString,
    // 缺省 `project`；`global` 时按 scope 选根删除（不再写死 roots[0]）。`workspace` 语义同 list。
    scope: stepvokeSavedWorkflowScopeSchema.optional(),
  })
  .strict();
export type StepvokeWorkflowsDeleteParams = z.infer<typeof stepvokeWorkflowsDeleteParamsSchema>;
export const stepvokeWorkflowsDeleteResultSchema = z.union([
  z.object({ ok: z.literal(true), path: nonEmptyString }).strict(),
  stepvokeSavedWorkflowFailureSchema,
]);
export type StepvokeWorkflowsDeleteResult = z.infer<typeof stepvokeWorkflowsDeleteResultSchema>;

export const STEPVOKE_WORKFLOWS_RUNS_MAX_LIMIT = 50;
export const stepvokeWorkflowsRunsParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    /** 只要这个名字的 run（`dwf_run.name` 字面等值）；缺省即本项目全部 run。 */
    name: nonEmptyString.optional(),
    limit: z.number().int().min(1).max(STEPVOKE_WORKFLOWS_RUNS_MAX_LIMIT),
    // 缺省 `project`：只查 `dwf_run.cwd === workspacePath` 的 run。`global` 时**不**按 cwd 过滤，
    // 跨所有项目取该名字的运行历史（全局工作流在任何项目里跑，历史因此跨 cwd）；结果行带 `cwd`
    // 供 GUI 标项目。`workspace` 语义同 list（全局档只当载体）。
    scope: stepvokeSavedWorkflowScopeSchema.optional(),
  })
  .strict();
export type StepvokeWorkflowsRunsParams = z.infer<typeof stepvokeWorkflowsRunsParamsSchema>;
// 三终态词汇：errored = 脚本之错，stopped = 被停下（可恢复）。
export const stepvokeSavedWorkflowRunStatusSchema = z.enum([
  "pending",
  "running",
  "completed",
  "errored",
  "stopped",
]);
export type StepvokeSavedWorkflowRunStatus = z.infer<typeof stepvokeSavedWorkflowRunStatusSchema>;
export const stepvokeSavedWorkflowRunStopReasonSchema = z.enum([
  "user",
  "model",
  "provider",
  "interrupted",
  "superseded",
]);
export const stepvokeSavedWorkflowRunSchema = z
  .object({
    runId: nonEmptyString,
    name: z.string().optional(),
    status: stepvokeSavedWorkflowRunStatusSchema,
    // `status === "stopped"` 才在场。
    stopReason: stepvokeSavedWorkflowRunStopReasonSchema.optional(),
    createdAt: z.number(),
    updatedAt: z.number(),
    spentTokens: z.number(),
    /** 发起它的会话与 CreateWorkflow 工具调用：有这两个才能从中枢打开实例详情。老行可缺。 */
    parentSessionId: z.string().optional(),
    toolCallId: z.string().optional(),
    args: z.record(z.string(), z.unknown()).optional(),
    // 实际运行的项目目录（`dwf_run.cwd`）。全局档的 `workflows/runs` 跨 cwd 查询，GUI 用它给
    // 每行标项目；项目档变体里它恒等于 workspacePath，GUI 可忽略。老行可缺。
    cwd: z.string().optional(),
    // 这次运行发布的**用户面产物**：中枢的运行历史行在
    // 状态词之后画一串 kind chips，详情页头部的「最近产物」条取最近一次 completed run 的这一份。
    // ⚠ 术语：这里的 artifact 是脚本经 `artifact.*` 发布给用户看的产出，不是脚本的顶层返回值。
    // 只带 chip 画得下的字段（≤ 8 件，取最新版的元数据）；字节与条目经 v4 查询按需读。
    // optional，照上面 `cwd` 的先例：老 CLI 不发，少一个键是退化不是错误。
    artifacts: z
      .array(
        z
          .object({
            id: nonEmptyString,
            kind: z.enum(["file", "markdown", "chart", "table", "metrics", "board"]),
            title: z.string().optional(),
            version: z.number(),
            contentType: z.string().optional(),
          })
          .strict(),
      )
      .max(8)
      .optional(),
  })
  .strict();
export type StepvokeSavedWorkflowRun = z.infer<typeof stepvokeSavedWorkflowRunSchema>;
export const stepvokeWorkflowsRunsResultSchema = z
  .object({
    runs: z.array(stepvokeSavedWorkflowRunSchema),
    /** 为真时才在场：还有更多 run 没进这一页（多取一条判定，不是 length === limit）。 */
    truncated: z.literal(true).optional(),
  })
  .strict();
export type StepvokeWorkflowsRunsResult = z.infer<typeof stepvokeWorkflowsRunsResultSchema>;

// workflows/move：把本机全局根的同名文件搬到 `workspace` 项目根。**只此一向**：项目→全局不是搬文件而是模型的概括（「提升为
// 全局」在该项目开新会话、经 SaveWorkflow 另存），所以没有 `to` 参数。同机同用户，rename 优先、EXDEV
// 回落 copy+unlink；逐字节搬，不改内容（frontmatter 不存 scope）；`move` 不覆盖——目标已存在即拒绝
// （覆盖是 SaveWorkflow 经确认窗才有的动作，不变式 7）。`workspace` 既是载体运行时也是目标项目。
export const stepvokeWorkflowsMoveParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    name: nonEmptyString,
  })
  .strict();
export type StepvokeWorkflowsMoveParams = z.infer<typeof stepvokeWorkflowsMoveParamsSchema>;
export const stepvokeWorkflowsMoveResultSchema = z.union([
  z
    .object({
      ok: z.literal(true),
      /** 源落点路径（全局根，搬走前）。 */
      from: nonEmptyString,
      /** 目标落点路径（项目根，搬到处）。 */
      to: nonEmptyString,
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      // target_exists：目标档已有同名（move 不覆盖）；not_found：源档没有这个名字；
      // read_error / write_error：搬运时的 I/O 失败；invalid_name：名字先验没过。
      reason: z.enum(["invalid_name", "not_found", "target_exists", "read_error", "write_error"]),
      path: z.string().optional(),
      detail: z.string().optional(),
    })
    .strict(),
]);
export type StepvokeWorkflowsMoveResult = z.infer<typeof stepvokeWorkflowsMoveResultSchema>;

// ── 从一次 run 保存工作流（docs/dynamic-workflow/transcript-and-notifications.md「Saving the
// run, and running it again」）──
// 完成卡的「直接保存」走这条：**不收脚本，只收 runId**——要写的那份正文是这次 run 实际执行的
// 脚本，agent 从 journal 记录（`scriptText`）里读。脚本不经 GUI 走一圈有两个后果值得写下来：
// 修订过的 run 存下的是**结算它的**那一份，而工具行入参被快照裁成预览的老对话也照样存得出
// 同样的字节。名字合法性、覆盖、遮��与类型检查全部复用 SaveWorkflow 的同一套实现（不变式 3）。
/** 另一档已有同名定义（遮蔽事实）；与 contracts 的 SavedWorkflowShadowing 逐字对齐。 */
export const stepvokeSavedWorkflowShadowingSchema = z.enum(["hides_global", "hidden_by_project"]);
export type StepvokeSavedWorkflowShadowing = z.infer<typeof stepvokeSavedWorkflowShadowingSchema>;

export const stepvokeWorkflowsSaveParamsSchema = z
  .object({
    // 两用：既是载体运行时，也是这次 run 的项目——journal 在它那里，项目根也在它那里。
    // 全局档同样带它（与 list/get 的「全局只当载体」不同）：脚本必须从这个 agent 的 journal 读。
    workspace: stepvokeWorkspaceRefSchema,
    runId: nonEmptyString,
    name: nonEmptyString,
    meta: stepvokeSavedWorkflowMetaSchema,
    // 缺省 `project`。
    scope: stepvokeSavedWorkflowScopeSchema.optional(),
    // 只有 GUI 已经把覆盖警告摆给用户看过时才为 true；缺省即「目标已存在就拒绝」——
    // 覆盖是用户的决定，不是一次保存的副作用（与 `workflows/move` 不覆盖同一条纪律）。
    overwrite: z.boolean().optional(),
  })
  .strict();
export type StepvokeWorkflowsSaveParams = z.infer<typeof stepvokeWorkflowsSaveParamsSchema>;
export const stepvokeWorkflowsSaveResultSchema = z.union([
  z
    .object({
      ok: z.literal(true),
      name: nonEmptyString,
      scope: stepvokeSavedWorkflowScopeSchema,
      path: nonEmptyString,
      /** 写的那一刻重新判定，不回抄入参里的 `overwrite`（与 SaveWorkflow 的 `overwritten` 同源）。 */
      overwritten: z.boolean(),
      shadowing: stepvokeSavedWorkflowShadowingSchema.optional(),
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      // run_not_found：journal 里没有这条 run；script_missing：老记录没存脚本原文；
      // target_exists：目标已存在而调用方没说覆盖；compile_failed：类型检查没过，一个字节都没写。
      reason: z.enum([
        "invalid_name",
        "run_not_found",
        "script_missing",
        "target_exists",
        "compile_failed",
        "write_error",
      ]),
      path: z.string().optional(),
      detail: z.string().optional(),
    })
    .strict(),
]);
export type StepvokeWorkflowsSaveResult = z.infer<typeof stepvokeWorkflowsSaveResultSchema>;

// ── 一次 run 对应哪个已保存工作流 ──
// 完成卡的「已保存」芯片与「再次运行」都问这一个问题，而答案**推导得来、不记在卡上**：重开
// 会话、换一个窗口保存、在对话里保存，都走同一条判定。判定住在 agent 一侧，因为两份事实
// （run 的 journal 记录与磁盘上的定义）都在那里；返回解析好的 entry，用户后来删掉的那一份
// 因此会自动不再算数。
/** 转写自对话的候选：模型用 `SaveWorkflow` 存过、并在入参里认领了这次 run。 */
export const stepvokeWorkflowsForRunCandidateSchema = z
  .object({ name: nonEmptyString, scope: stepvokeSavedWorkflowScopeSchema.optional() })
  .strict();
export type StepvokeWorkflowsForRunCandidate = z.infer<
  typeof stepvokeWorkflowsForRunCandidateSchema
>;
/** 候选上界：一次 run 在一段对话里被存过的次数远小于它。 */
export const STEPVOKE_WORKFLOWS_FOR_RUN_MAX_CANDIDATES = 8;
export const stepvokeWorkflowsForRunParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    runId: nonEmptyString,
    candidates: z
      .array(stepvokeWorkflowsForRunCandidateSchema)
      .max(STEPVOKE_WORKFLOWS_FOR_RUN_MAX_CANDIDATES)
      .optional(),
  })
  .strict();
export type StepvokeWorkflowsForRunParams = z.infer<typeof stepvokeWorkflowsForRunParamsSchema>;
export const stepvokeWorkflowsForRunResultSchema = z
  .object({
    /** 命中的定义；缺席即这次 run 还没有对应的已保存工作流。 */
    entry: stepvokeSavedWorkflowEntrySchema.optional(),
    /** 命中的是哪一条规则（诊断与测试用；UI 只看 entry 在不在）。 */
    match: z.enum(["candidate", "script", "name"]).optional(),
    /** 这次 run 跑时用的实参（journal 原样），供「再次运行」预填实参窗。 */
    runArgs: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export type StepvokeWorkflowsForRunResult = z.infer<typeof stepvokeWorkflowsForRunResultSchema>;

// 推荐 Prompt 的可信插件解析：UI 不拆解 stableId，也不从旧目录快照推断可安装性。
export const stepvokePluginSuggestedReferenceStatusSchema = z.enum([
  "ready",
  "disabled",
  "missing",
  "conflict",
  "unavailable",
]);
export type StepvokePluginSuggestedReferenceStatus = z.infer<
  typeof stepvokePluginSuggestedReferenceStatusSchema
>;
export const stepvokePluginOperationStateSchema = z.enum([
  "checking",
  "refreshing",
  "installing",
  "enabling",
  "cancelling",
  "cancelled",
  "complete",
  "failed",
]);
export type StepvokePluginOperationState = z.infer<typeof stepvokePluginOperationStateSchema>;
export const stepvokePluginOperationProgressNotificationSchema = z
  .object({
    operationId: nonEmptyString,
    state: z.literal("refreshing"),
  })
  .strict();
export type StepvokePluginOperationProgressNotification = z.infer<
  typeof stepvokePluginOperationProgressNotificationSchema
>;
export const stepvokePluginsResolveSuggestedReferenceParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    stableId: nonEmptyString,
    operationId: nonEmptyString,
    clientMode: stepvokeDeliveryKindSchema,
    deliveryKind: stepvokeDeliveryKindSchema,
  })
  .strict();
export type StepvokePluginsResolveSuggestedReferenceParams = z.infer<
  typeof stepvokePluginsResolveSuggestedReferenceParamsSchema
>;
export const stepvokePluginsSetEnabledParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    pluginId: nonEmptyString,
    enabled: z.boolean(),
    operationId: nonEmptyString.optional(),
    scope: stepvokePluginScopeSchema.optional(),
  })
  .strict();
export const stepvokePluginsSetEnabledResultSchema = z
  .object({
    plugin: stepvokePluginInfoSchema,
    enabled: z.boolean(),
  })
  .strict();
export type StepvokePluginsSetEnabledResult = z.infer<
  typeof stepvokePluginsSetEnabledResultSchema
>;

// 商店信息（Store Listing）：目录条目携带的展示性元数据（显示名/icon/分类/作者/链接/hero/
// 示例提示词），全部可选，UI 缺失时按降级矩阵处理（字母头像/隐藏区块/省略信息行）。
// i18n 采用 `<字段>I18n` map，locale 解析复用 shared 的 plugin-display-name helper。
export const stepvokePluginStoreListingSchema = z
  .object({
    displayName: z.string().optional(),
    displayNameI18n: z.record(z.string(), z.string()).optional(),
    descriptionI18n: z.record(z.string(), z.string()).optional(),
    icon: z.string().optional(),
    category: z.string().optional(),
    publisherType: z.enum(["official", "community"]).optional(),
    author: z.string().optional(),
    authorUrl: z.string().optional(),
    homepage: z.string().optional(),
    privacyPolicy: z.string().optional(),
    termsOfService: z.string().optional(),
    heroImage: z.string().optional(),
    examplePrompts: z.array(z.string()).optional(),
    examplePromptsI18n: z.record(z.string(), z.array(z.string())).optional(),
    /**
     * 需要付费套餐才好用的插件：市场目录条目声明 `requiresPaidPlan: true`，
     * UI 在标题右侧展示提示图标。描述的是「使用条件」而非「插件是收费商品」——
     * 不参与安装门禁与计费，命名也不绑定具体套餐商品名。
     */
    requiresPaidPlan: z.boolean().optional(),
  })
  .strict();
export type StepvokePluginStoreListing = z.infer<typeof stepvokePluginStoreListingSchema>;

export const stepvokePluginsResolveSuggestedReferenceResultSchema = z
  .object({
    stableId: nonEmptyString,
    status: stepvokePluginSuggestedReferenceStatusSchema,
    marketplace: nonEmptyString.optional(),
    pluginName: nonEmptyString.optional(),
    sourceTrust: z.literal("official").optional(),
    // 官方 Marketplace listing 的可选展示投影；不参与身份、安装或权限判断。
    icon: z.string().optional(),
    listing: stepvokePluginStoreListingSchema.optional(),
    diagnostics: z.array(stepvokePluginDiagnosticSchema),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.status !== "ready" && value.status !== "disabled" && value.status !== "missing") {
      return;
    }
    if (!value.marketplace || !value.pluginName || value.sourceTrust !== "official") {
      context.addIssue({
        code: "custom",
        message: "actionable suggested Plugin results require trusted install identity",
      });
    }
  });
export type StepvokePluginsResolveSuggestedReferenceResult = z.infer<
  typeof stepvokePluginsResolveSuggestedReferenceResultSchema
>;

export const stepvokePluginMarketplaceSummarySchema = z
  .object({
    id: nonEmptyString,
    name: nonEmptyString,
    source: jsonObjectSchema,
    description: z.string().optional(),
    lastUpdated: z.string().optional(),
    pluginCount: z.number().int().nonnegative(),
    isOfficial: z.boolean().optional(),
    // 目录顶层 featured 策展名单（商店「公开」分段 Featured 区）。
    featured: z.array(z.string()).optional(),
    refreshFailure: z
      .object({
        code: z.string(),
        failedAt: z.string(),
        message: z.string(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type StepvokePluginMarketplaceSummary = z.infer<
  typeof stepvokePluginMarketplaceSummarySchema
>;

export const stepvokeAvailablePluginSummarySchema = z
  .object({
    id: nonEmptyString,
    name: nonEmptyString,
    marketplace: nonEmptyString,
    description: z.string().optional(),
    version: z.string().optional(),
    installed: z.boolean(),
    componentTypes: z.array(z.string()).optional(),
    listing: stepvokePluginStoreListingSchema.optional(),
  })
  .strict();
export type StepvokeAvailablePluginSummary = z.infer<typeof stepvokeAvailablePluginSummarySchema>;

export const stepvokeInstalledPluginSummarySchema = z
  .object({
    id: nonEmptyString,
    name: nonEmptyString,
    marketplace: nonEmptyString,
    description: z.string().optional(),
    version: z.string().optional(),
    enabled: z.boolean(),
    scope: stepvokePluginScopeSchema,
    installPath: z.string().optional(),
    installedAt: z.string().optional(),
    componentTypes: z.array(z.string()).optional(),
    hookDetails: z.array(stepvokePluginHookDetailSchema).optional(),
    updateStatus: z.enum(["none", "update-available", "version-changed"]).optional(),
    latestVersion: z.string().optional(),
    listing: stepvokePluginStoreListingSchema.optional(),
  })
  .strict();
export type StepvokeInstalledPluginSummary = z.infer<typeof stepvokeInstalledPluginSummarySchema>;

export const stepvokePluginsOverviewParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    configScope: stepvokePluginScopeSchema.optional(),
  })
  .strict();
export const stepvokePluginsOverviewResultSchema = z
  .object({
    marketplaces: z.array(stepvokePluginMarketplaceSummarySchema),
    availablePlugins: z.array(stepvokeAvailablePluginSummarySchema),
    installedPlugins: z.array(stepvokeInstalledPluginSummarySchema),
    restorableBuiltins: z.array(stepvokeAvailablePluginSummarySchema),
    diagnostics: z.array(stepvokePluginDiagnosticSchema),
    capability: z
      .object({
        supported: z.boolean(),
        reason: z.string().optional(),
      })
      .strict(),
  })
  .strict();
export type StepvokePluginsOverviewResult = z.infer<typeof stepvokePluginsOverviewResultSchema>;

export const stepvokePluginsMarketplaceAddParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    source: nonEmptyString,
    dryRun: z.boolean().optional(),
    operationId: nonEmptyString.optional(),
  })
  .strict();
export const stepvokePluginsMarketplaceRemoveParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    marketplace: nonEmptyString,
  })
  .strict();
export const stepvokePluginsMarketplaceUpdateParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    marketplace: nonEmptyString.optional(),
    operationId: nonEmptyString.optional(),
  })
  .strict();
export const stepvokePluginsMarketplaceMutationResultSchema = z
  .object({
    marketplace: stepvokePluginMarketplaceSummarySchema.optional(),
    marketplaces: z.array(stepvokePluginMarketplaceSummarySchema).optional(),
    diagnostics: z.array(stepvokePluginDiagnosticSchema).optional(),
  })
  .strict();
export type StepvokePluginsMarketplaceMutationResult = z.infer<
  typeof stepvokePluginsMarketplaceMutationResultSchema
>;

export const stepvokePluginsInstallParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    pluginName: nonEmptyString,
    marketplace: nonEmptyString,
    scope: stepvokePluginScopeSchema.optional(),
    dryRun: z.boolean().optional(),
    operationId: nonEmptyString.optional(),
  })
  .strict();
export const stepvokePluginsCancelOperationParamsSchema = z
  .object({
    operationId: nonEmptyString,
  })
  .strict();
export type StepvokePluginsCancelOperationParams = z.infer<
  typeof stepvokePluginsCancelOperationParamsSchema
>;

export const stepvokePluginsCancelOperationResultSchema = z
  .object({
    operationId: nonEmptyString,
    cancelled: z.boolean(),
  })
  .strict();
export type StepvokePluginsCancelOperationResult = z.infer<
  typeof stepvokePluginsCancelOperationResultSchema
>;
export const stepvokePluginsUninstallParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    pluginId: nonEmptyString.optional(),
    pluginName: nonEmptyString.optional(),
    marketplace: nonEmptyString.optional(),
    removeCache: z.boolean().optional(),
  })
  .strict();
export const stepvokePluginsInstallResultSchema = z
  .object({
    installedPlugins: z.array(stepvokeInstalledPluginSummarySchema),
    dependencyClosure: z.array(z.string()),
    diagnostics: z.array(stepvokePluginDiagnosticSchema),
  })
  .strict();
export type StepvokePluginsInstallResult = z.infer<typeof stepvokePluginsInstallResultSchema>;

export const stepvokePluginsUninstallResultSchema = z
  .object({
    removedPlugin: stepvokeInstalledPluginSummarySchema.optional(),
    diagnostics: z.array(stepvokePluginDiagnosticSchema),
  })
  .strict();
export type StepvokePluginsUninstallResult = z.infer<typeof stepvokePluginsUninstallResultSchema>;

export const stepvokePluginsUpdateParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    pluginId: nonEmptyString.optional(),
    marketplace: nonEmptyString.optional(),
  })
  .strict();
export const stepvokePluginsRestoreBuiltinParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    pluginId: nonEmptyString,
  })
  .strict();
export const stepvokePluginsRestoreBuiltinResultSchema = z
  .object({
    pluginId: nonEmptyString,
    diagnostics: z.array(stepvokePluginDiagnosticSchema),
  })
  .strict();
export type StepvokePluginsRestoreBuiltinResult = z.infer<
  typeof stepvokePluginsRestoreBuiltinResultSchema
>;

export const stepvokePluginsConfigureParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    pluginId: nonEmptyString,
    options: jsonObjectSchema,
    clearOptionKeys: z.array(nonEmptyString).optional(),
    scope: stepvokePluginScopeSchema.optional(),
    dryRun: z.boolean().optional(),
  })
  .strict();
export const stepvokePluginsConfigureResultSchema = z
  .object({
    pluginId: nonEmptyString,
    diagnostics: z.array(stepvokePluginDiagnosticSchema),
  })
  .strict();
export type StepvokePluginsConfigureResult = z.infer<typeof stepvokePluginsConfigureResultSchema>;

export const stepvokePluginsResetConfigParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    pluginId: nonEmptyString,
    scope: stepvokePluginScopeSchema.optional(),
  })
  .strict();
export type StepvokePluginsResetConfigParams = z.infer<
  typeof stepvokePluginsResetConfigParamsSchema
>;

export const stepvokePluginsValidateParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    pluginName: nonEmptyString.optional(),
    marketplace: nonEmptyString.optional(),
    source: nonEmptyString.optional(),
  })
  .strict();
export const stepvokePluginsValidateResultSchema = z
  .object({
    ok: z.boolean(),
    diagnostics: z.array(stepvokePluginDiagnosticSchema),
    compatibility: z
      .object({
        runnable: z.array(z.string()),
        diagnosticOnly: z.array(z.string()),
        unsupported: z.array(z.string()),
      })
      .strict(),
  })
  .strict();
export type StepvokePluginsValidateResult = z.infer<typeof stepvokePluginsValidateResultSchema>;

// plugins/describe：按需枚举单个插件的组件「名称 + 描述」。
// 已安装插件读本地缓存目录；未安装候选按需解析/临时 clone 源后枚举再清理。
export const stepvokePluginsDescribeParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema,
    pluginName: nonEmptyString,
    marketplace: nonEmptyString,
  })
  .strict();
export const stepvokePluginsDescribeResultSchema = z
  .object({
    components: z.array(stepvokePluginComponentGroupSchema),
    diagnostics: z.array(stepvokePluginDiagnosticSchema).optional(),
    // 插件包内 plugin.json 的展示性回退字段；未安装候选详情页信息区在商店 listing 缺失时兜底。
    metadata: z
      .object({
        author: z.string().optional(),
        authorUrl: z.string().optional(),
        homepage: z.string().optional(),
        version: z.string().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type StepvokePluginsDescribeResult = z.infer<typeof stepvokePluginsDescribeResultSchema>;

export const stepvokeAutomationScheduleRuleSchema = z
  .object({
    unit: z.enum(["minute", "hourly", "daily", "weekly", "monthly", "yearly"]),
    interval: z.number().int().positive(),
    hour: z.number().int().min(0).max(23),
    minute: z.number().int().min(0).max(59),
    anchorAt: z.number().int(),
    weekdays: z.array(z.number().int().min(0).max(6)).optional(),
    monthDays: z.array(z.number().int().min(1).max(31)).optional(),
    /** yearly 用：1-12 人类月份。缺省回退 anchorAt 的月份（兼容未写该字段的旧记录）。 */
    months: z.array(z.number().int().min(1).max(12)).optional(),
    monthlyMode: z.enum(["date", "weekday"]).optional(),
  })
  .strict();
export type StepvokeAutomationScheduleRuleProtocol = z.infer<
  typeof stepvokeAutomationScheduleRuleSchema
>;

/** 会话侧长间隔周期 carrier 的 unit 枚举（与 scheduleRule.unit 同集）。 */
export const stepvokeAutomationIntervalUnitSchema = z.enum([
  "minute",
  "hourly",
  "daily",
  "weekly",
  "monthly",
  "yearly",
]);

export const stepvokeAutomationProtocolSchema = z
  .object({
    automationId: nonEmptyString,
    title: z.string(),
    cronExpr: nonEmptyString,
    prompt: nonEmptyString,
    modelSelection: modelSelectionSchema.optional(),
    mode: stepvokeTaskModeSchema.optional(),
    targetTaskId: nonEmptyString.optional(),
    enabled: z.boolean(),
    lifecycleStatus: z.enum(["active", "completed", "failed", "paused"]),
    nextRunAt: timestampMsSchema.optional(),
    lastRunAt: timestampMsSchema.optional(),
    runCount: z.number().int().nonnegative(),
    recurring: z.boolean(),
    maxRuns: z.number().int().positive().optional(),
    // 自定义重复规则；缺省时调度回退到解析 cronExpr。会话卡片必须读到本字段才能展示
    // cron 无法表达的真实间隔（如每50小时、每40天，兼容 cronExpr 只是 0 * * * *）。
    scheduleRule: stepvokeAutomationScheduleRuleSchema.optional(),
  })
  .strict();
export type StepvokeAutomationProtocol = z.infer<typeof stepvokeAutomationProtocolSchema>;

export const stepvokeAutomationCreateParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema.optional(),
    title: z.string().optional(),
    cronExpr: nonEmptyString,
    relativeDelayMinutes: z.number().int().positive().max(525_600).optional(),
    prompt: nonEmptyString,
    modelSelection: modelSelectionSchema.optional(),
    mode: stepvokeTaskModeSchema.optional(),
    targetTaskId: nonEmptyString.optional(),
    botDeliveryTarget: stepvokeAutomationBotDeliveryTargetSchema.optional(),
    recurring: z.boolean().optional(),
    maxRuns: z.number().int().positive().optional(),
    // 会话侧自定义重复 carrier：每 N 分钟/小时/天/周/月/年均通过此字段归一化为权威 scheduleRule，
    // cronExpr 仅作合法兼容展示。
    intervalUnit: stepvokeAutomationIntervalUnitSchema.optional(),
    interval: z.number().int().min(1).max(200).optional(),
  })
  .strict()
  // intervalUnit 与 interval 必须配对提交（只传一个无法确定真实间隔）。
  .refine((input) => (input.intervalUnit === undefined) === (input.interval === undefined), {
    message: "intervalUnit and interval must be set together",
    path: ["interval"],
  })
  // 周期 carrier 与一次性相对延迟语义冲突，禁止同传。
  .refine((input) => input.intervalUnit === undefined || input.relativeDelayMinutes === undefined, {
    message: "intervalUnit cannot combine with a relative delayMinutes",
    path: ["intervalUnit"],
  })
  .refine((input) => input.intervalUnit === undefined || input.recurring !== false, {
    message: "intervalUnit is a recurring carrier and cannot combine with recurring=false",
    path: ["recurring"],
  })
  .refine((input) => input.intervalUnit === undefined || input.maxRuns === undefined, {
    message: "intervalUnit is a recurring carrier and cannot combine with maxRuns",
    path: ["maxRuns"],
  });
export type StepvokeAutomationCreateProtocolParams = z.infer<
  typeof stepvokeAutomationCreateParamsSchema
>;

export const stepvokeAutomationCreateResultSchema = z
  .object({ automation: stepvokeAutomationProtocolSchema })
  .strict();
export type StepvokeAutomationCreateProtocolResult = z.infer<
  typeof stepvokeAutomationCreateResultSchema
>;

export const stepvokeAutomationUpdateParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema.optional(),
    automationId: nonEmptyString,
    title: nonEmptyString.optional(),
    cronExpr: nonEmptyString.optional(),
    prompt: nonEmptyString.optional(),
    recurring: z.boolean().optional(),
    maxRuns: z.number().int().positive().nullable().optional(),
    // 会话侧自定义重复 carrier（同 create 侧语义）。
    intervalUnit: stepvokeAutomationIntervalUnitSchema.optional(),
    interval: z.number().int().min(1).max(200).optional(),
  })
  .strict()
  .refine(
    (input) =>
      input.title !== undefined ||
      input.cronExpr !== undefined ||
      input.prompt !== undefined ||
      input.recurring !== undefined ||
      input.maxRuns !== undefined ||
      input.intervalUnit !== undefined,
    { message: "automation update requires at least one field" },
  )
  .refine((input) => input.maxRuns !== null || input.recurring === true, {
    message: "clearing maxRuns requires recurring=true",
    path: ["maxRuns"],
  })
  .refine((input) => input.recurring !== true || typeof input.maxRuns !== "number", {
    message: "recurring=true cannot be combined with a numeric maxRuns",
    path: ["maxRuns"],
  })
  // intervalUnit 与 interval 必须配对提交（同 create 侧语义）。
  .refine((input) => (input.intervalUnit === undefined) === (input.interval === undefined), {
    message: "intervalUnit and interval must be set together",
    path: ["interval"],
  })
  .refine((input) => input.intervalUnit === undefined || input.recurring !== false, {
    message: "intervalUnit is a recurring carrier and cannot combine with recurring=false",
    path: ["recurring"],
  })
  .refine(
    (input) =>
      input.intervalUnit === undefined ||
      input.maxRuns === undefined ||
      (input.maxRuns === null && input.recurring === true),
    {
      message:
        "intervalUnit is a recurring carrier and only allows maxRuns=null with recurring=true",
      path: ["maxRuns"],
    },
  );
export type StepvokeAutomationUpdateProtocolParams = z.infer<
  typeof stepvokeAutomationUpdateParamsSchema
>;
export const stepvokeAutomationUpdateResultSchema = z
  .object({ automation: stepvokeAutomationProtocolSchema })
  .strict();
export type StepvokeAutomationUpdateProtocolResult = z.infer<
  typeof stepvokeAutomationUpdateResultSchema
>;

export const stepvokeAutomationListParamsSchema = z
  .object({ workspace: stepvokeWorkspaceRefSchema.optional() })
  .strict();
export type StepvokeAutomationListProtocolParams = z.infer<
  typeof stepvokeAutomationListParamsSchema
>;
export const stepvokeAutomationListResultSchema = z
  .object({ automations: z.array(stepvokeAutomationProtocolSchema) })
  .strict();
export type StepvokeAutomationListProtocolResult = z.infer<
  typeof stepvokeAutomationListResultSchema
>;

export const stepvokeAutomationCheckTaskBindingParamsSchema = z
  .object({ workspace: stepvokeWorkspaceRefSchema.optional(), targetTaskId: nonEmptyString })
  .strict();
export type StepvokeAutomationCheckTaskBindingProtocolParams = z.infer<
  typeof stepvokeAutomationCheckTaskBindingParamsSchema
>;
export const stepvokeAutomationCheckTaskBindingResultSchema = z
  .object({ bound: z.boolean() })
  .strict();
export type StepvokeAutomationCheckTaskBindingProtocolResult = z.infer<
  typeof stepvokeAutomationCheckTaskBindingResultSchema
>;

export const stepvokeAutomationDeleteParamsSchema = z
  .object({ workspace: stepvokeWorkspaceRefSchema.optional(), automationId: nonEmptyString })
  .strict();
export type StepvokeAutomationDeleteProtocolParams = z.infer<
  typeof stepvokeAutomationDeleteParamsSchema
>;
export const stepvokeAutomationDeleteResultSchema = z.object({ deleted: z.boolean() }).strict();
export type StepvokeAutomationDeleteProtocolResult = z.infer<
  typeof stepvokeAutomationDeleteResultSchema
>;

// 执行轮自暂停（CronPauseSelf）：automationId 来自 CLI loop state，Host 只在当前 workspace
// 内做条件暂停（active 且 enabled 才转 paused）并回报是否生效。
export const stepvokeAutomationPauseParamsSchema = z
  .object({ workspace: stepvokeWorkspaceRefSchema.optional(), automationId: nonEmptyString })
  .strict();
export type StepvokeAutomationPauseProtocolParams = z.infer<
  typeof stepvokeAutomationPauseParamsSchema
>;
export const stepvokeAutomationPauseResultSchema = z.object({ paused: z.boolean() }).strict();
export type StepvokeAutomationPauseProtocolResult = z.infer<
  typeof stepvokeAutomationPauseResultSchema
>;

// ---- Off-Peak（闲时任务）会话内创建协议----
// 与 automation 兄弟并列（独立域，禁止互相复用标记/表）。workspace 由 host 端从
// 当前 session 的已协商 workspace 注入。permissionMode 只开放产品
// 四档词表（D29-4）；缺省解析在 host 端（D49-4：yolo / allowed_models 末位 / 最高推理档）。
export const stepvokeOffPeakPermissionModeSchema = z.enum([
  "build",
  "edit",
  "plan",
  "yolo",
  "guarded",
]);
export type StepvokeOffPeakProtocolPermissionMode = z.infer<
  typeof stepvokeOffPeakPermissionModeSchema
>;

export const stepvokeOffPeakCreateParamsSchema = z
  .object({
    workspace: stepvokeWorkspaceRefSchema.optional(),
    title: nonEmptyString,
    prompt: nonEmptyString,
    permissionMode: stepvokeOffPeakPermissionModeSchema.optional(),
    model: nonEmptyString.optional(),
    thoughtLevel: nonEmptyString.optional(),
    // 会话内创建绑定当前会话（对齐 automation/create 的 targetTaskId），由 CLI 端口填入。
    boundSessionId: nonEmptyString.optional(),
  })
  .strict();
export type StepvokeOffPeakCreateProtocolParams = z.infer<
  typeof stepvokeOffPeakCreateParamsSchema
>;

// 协议侧任务快照：轮尾卡片与 OffPeakList 的最小字段面。
// 不暴露 serverTicketId（跨边界禁带）。
export const stepvokeOffPeakTaskSnapshotSchema = z
  .object({
    offPeakTaskId: nonEmptyString,
    title: z.string(),
    status: z.enum(["queued", "paused", "running", "completed", "failed", "cancelled"]),
    queuePosition: z.number().int().positive().optional(),
    sessionId: nonEmptyString.optional(),
    createdAt: z.number().int().nonnegative(),
  })
  .strict();
export type StepvokeOffPeakTaskProtocolSnapshot = z.infer<
  typeof stepvokeOffPeakTaskSnapshotSchema
>;

// 失败分类跨协议保真（镜像 shared OffPeakTaskCreateResult 的判别联合，错误不降级为字符串）。
// model 白名单预校失败复用 client_validation 分类 + errorCode "model_not_allowed"，不扩分类枚举。
export const stepvokeOffPeakCreateResultSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), task: stepvokeOffPeakTaskSnapshotSchema }).strict(),
  z
    .object({
      ok: z.literal(false),
      failureStage: z.enum(["client_validation", "ticket_request", "local_persist"]),
      errorCategory: z.enum([
        "client_validation",
        "eligibility_3101",
        "quota_3103",
        "network",
        "invalid_response",
        "local_persist",
        "unknown",
      ]),
      errorCode: z.string(),
    })
    .strict(),
]);
export type StepvokeOffPeakCreateProtocolResult = z.infer<
  typeof stepvokeOffPeakCreateResultSchema
>;

export const stepvokeOffPeakListParamsSchema = z
  .object({ workspace: stepvokeWorkspaceRefSchema.optional() })
  .strict();
export type StepvokeOffPeakListProtocolParams = z.infer<typeof stepvokeOffPeakListParamsSchema>;
export const stepvokeOffPeakListResultSchema = z
  .object({ tasks: z.array(stepvokeOffPeakTaskSnapshotSchema) })
  .strict();
export type StepvokeOffPeakListProtocolResult = z.infer<typeof stepvokeOffPeakListResultSchema>;

// Session 运行实例生命周期；不同于 session/stop（停止生成）。
export const sessionLifecycleParamsSchema = z.object({ sessionId: z.string().min(1) }).strict();
export const sessionLifecycleActivationParamsSchema = sessionLifecycleParamsSchema.extend({
  workspace: stepvokeWorkspaceRefSchema.optional(),
});
export const sessionLifecycleStateSchema = z.enum([
  "unloaded",
  "starting",
  "ready",
  "stopping",
  "faulted",
]);
export const sessionLifecycleOperationSchema = z.enum(["ensureReady", "stop", "restart"]);
export const sessionLifecycleFailureSchema = z
  .object({
    operation: sessionLifecycleOperationSchema,
    code: z.string(),
    message: z.string(),
  })
  .strict();
export const sessionLifecycleSnapshotSchema = z
  .object({
    sessionId: z.string().min(1),
    state: sessionLifecycleStateSchema,
    generation: z.number().int().nonnegative().default(0),
    revision: z.number().int().nonnegative().default(0),
    lastError: sessionLifecycleFailureSchema.nullable(),
  })
  .strict();
export const sessionLifecycleResultSchema = z.object({ completed: z.literal(true) }).strict();
export type SessionLifecycleState = z.infer<typeof sessionLifecycleStateSchema>;
export type SessionLifecycleOperation = z.infer<typeof sessionLifecycleOperationSchema>;
export type SessionLifecycleFailure = z.infer<typeof sessionLifecycleFailureSchema>;
export type SessionLifecycleSnapshot = z.infer<typeof sessionLifecycleSnapshotSchema>;

export const stepvokeProtocolMethods = {
  sessionLifecycleChanged: "session/lifecycle/changed",
  sessionLifecycleGetState: "session/lifecycle/getState",
  sessionLifecycleEnsureReady: "session/lifecycle/ensureReady",
  sessionLifecycleStop: "session/lifecycle/stop",
  sessionLifecycleRestart: "session/lifecycle/restart",
  runtimeCapabilities: "runtime/capabilities",
  computerUseOperationEvent: "computer-use/operation-event",
  sessionCreate: "session/create",
  sessionResume: "session/resume",
  sessionList: "session/list",
  sessionSubagents: "session/subagents",
  sessionRequestRuntimePreferences: "session/requestRuntimePreferences",
  subagentsReadRuntimeConfig: "subagents/readRuntimeConfig",
  // agentContact/dispatch（2026-11-20 worker 会话同构化）：CLI→Host 反向请求。
  agentContactDispatch: "agentContact/dispatch",
  // agentContact/stopSessionTurn（2026-11-29 InterruptAgent 配套工具）：CLI→Host 反向请求——
  // 打断目标会话当前轮次（会话保留），host 复用 v4 stop 链收口。
  agentContactStopSessionTurn: "agentContact/stopSessionTurn",
  // triggerRuntime/installPackages（2026-11-22 python 主运行时改造）：CLI→Host 反向请求。
  triggerRuntimeInstallPackages: "triggerRuntime/installPackages",
  // triggerRuntime/routeEvents（2026-11-25 分发器裁决）：CLI→Host 反向请求——分发器会话
  // 的 RouteEvents 标记落到引擎 RouteMarkQueue（会话 key 反查 + routing 门控 + 兑现）。
  triggerRuntimeRouteEvents: "triggerRuntime/routeEvents",
  // triggerRuntime/openLogin（2026-11-25 登录闭环）：CLI→Host 反向请求——ManageTriggers
  // open_login 落到引擎 openTriggerLogin（有头登录窗口，关窗即落档）。
  triggerRuntimeOpenLogin: "triggerRuntime/openLogin",
  // partnerRosterScope（2026-12-16 名单裁剪，specs/partner-agents.md §5）：CLI→Host 反向
  // 请求——成员会话名册可见集现查（勾选集 ∪ 名册自有），枚举面裁剪的机制层事实源。
  partnerRosterScope: "partnerRosterScope",
  // opsPanel/*（2026-11-24 运营面板 MVP；v2 2026-11-30 重定位为审核/反馈）：CLI→Host
  // 反向请求族——ManageOpsPanel 工具经此落到 host 面板服务（权限矩阵 + worker 可见性
  // 在服务层强制）。v2：decideRequirement 随需求退役删除；acknowledgeApproval 更名
  // acknowledgeReview。
  opsPanelListEntries: "opsPanel/listEntries",
  opsPanelGetEntry: "opsPanel/getEntry",
  opsPanelCreateEntry: "opsPanel/createEntry",
  opsPanelResolveFeedback: "opsPanel/resolveFeedback",
  opsPanelAcknowledgeReview: "opsPanel/acknowledgeReview",
  // opsPanel/* 进度族（2026-11-25 项目进度账本，specs/progress-ledger.md）：CLI→Host
  // 反向请求——ManageOpsPanel 进度动作落到面板服务（master 独占，服务层 assert）。
  opsPanelAppendProgress: "opsPanel/appendProgress",
  opsPanelUpdateProgress: "opsPanel/updateProgress",
  opsPanelDeleteProgress: "opsPanel/deleteProgress",
  opsPanelGetProgressView: "opsPanel/getProgressView",
  // projectEnv/*（2026-12-03，specs/project-env-vars.md）：CLI→Host 反向请求族——
  // ManageProjectEnv 工具经此落到 host 项目环境变量服务（读写经服务层校验与加密）。
  projectEnvList: "projectEnv/list",
  projectEnvSet: "projectEnv/set",
  projectEnvDelete: "projectEnv/delete",
  // agentFiles/*（2026-12-13，specs/partner-agents.md §6/§7）：CLI→Host 反向请求族——
  // ManageAgentFiles 工具与文件写 hook 经此落到 host 登记服务（登记/可见性/对账机械步骤）。
  agentFilesList: "agentFiles/list",
  agentFilesRegister: "agentFiles/register",
  agentFilesSetStatus: "agentFiles/setStatus",
  agentFilesSetAllowedUsers: "agentFiles/setAllowedUsers",
  agentFilesReconcileReport: "agentFiles/reconcileReport",
  agentFilesMarkReconciled: "agentFiles/markReconciled",
  // flowEvents/query（2026-12-09 消息流看板，specs/message-flow-board.md）：Host→CLI 只读
  // 聚合查询——CLI 直扫会话库（message/part + 待回复台账）把窗口内跨会话消息与轮边界
  // 提炼成流事件数组。只读读视图（无独立持久化），游标 keyset 分页。
  flowEventsQuery: "flowEvents/query",
  sessionRead: "session/read",
  sessionMessages: "session/messages",
  sessionEvents: "session/events",
  sessionDebug: "session/debug",
  sessionSubscribe: "session/subscribe",
  // @deprecated（部分）：send 主路径已收敛 v4 sendText；仅剩 adapter 附件
  // 回退分支消费（v4 attachmentRef 上传/寄存命令面未建模），待附件命令面落地后移除。
  sessionSend: "session/send",
  // @deprecated：host 客户端方法已删（stop 已收敛 v4 stop 命令）。
  // wire case 留兼容（transport bypass 名单仍引用），随旧词整体删除时一并移除。
  sessionStop: "session/stop",
  // @deprecated：host 客户端方法已删（已收敛 v4 cancelBackgroundWork 命令）。
  // wire case 留兼容，随旧词整体删除时一并移除。
  sessionCancelBackgroundTask: "session/cancelBackgroundTask",
  // @deprecated：host 客户端方法已删（v4 forkAssistant 原生 handler 经
  // forkSessionAtMessage 钩子直调 server-operations.forkSession op）。wire case 与
  // fork params/result schema 保留＝op 存活面；fork record 归 v4 原生重写。
  sessionFork: "session/fork",
  sessionCompact: "session/compact",
  sessionGoal: "session/goal",
  sessionClearMessages: "session/clearMessages",
  sessionClose: "session/close",
  // setModel 仍被 stepvokeSessionService 的 desktop 旧链路消费；replayable
  // switchModelConfig 已直接由目标 Environment Registry 解析 Selection。
  sessionSetModel: "session/setModel",
  // replayable facade 的思考深度/模式已收敛 v4 switchModelConfig/
  // switchCollaborationMode；剩余消费 = stepvokeSessionService（desktop 旧链路，随
  // 桌面 v4 UI 收口清零）与 setMode 的 auto 值残留（v4 值域刻意排除 auto）。
  sessionSetThoughtLevel: "session/setThoughtLevel",
  sessionSetMode: "session/setMode",
  workspaceReadPresentation: "workspace/readPresentation",
  workspaceHookTrustGrant: "workspace/hooks/trustGrant",
  // 进程级 Account Provider Config 与 workspace 运行目录分离。
  providerUpdateAccountConfig: "provider/updateAccountConfig",
  providerRefreshRegistry: "provider/refreshRegistry",
  workspaceUpdateInteractionPreferences: "workspace/updateInteractionPreferences",
  workspaceUpdateModelIoPreferences: "workspace/updateModelIoPreferences",
  // Off-Peak 工具面门禁是 workspace 级事实（灰度 + 本地/远程），由 host 在 agent 就绪时同步；
  // CLI 对 legacy create/resume 与 v4 冷恢复统一读取。旧 CLI method-not-found → host 降级忽略。
  workspaceUpdateOffPeakToolPolicy: "workspace/updateOffPeakToolPolicy",
  // 动态工作流灰度门禁：同 Off-Peak 的同步模式。
  workspaceUpdateDynamicWorkflowPolicy: "workspace/updateDynamicWorkflowPolicy",
  // LLM 执行面在 CLI，直连不可行；消费仅 services 内部
  // （commit message），待 v4 workspace 查询/命令面覆盖后移除。
  workspaceGenerateText: "workspace/generateText",
  workspaceCancelGenerateText: "workspace/cancelGenerateText",
  providerTestModelConnectivity: "provider/testModelConnectivity",
  mcpList: "mcp/list",
  workspaceMcpTrust: "workspace/mcp/trust",
  mcpReadResource: "mcp/readResource",
  mcpUiOpenInstance: "mcp/uiOpenInstance",
  mcpUiCloseInstance: "mcp/uiCloseInstance",
  mcpUiValidateInstance: "mcp/uiValidateInstance",
  mcpUiSampling: "mcp/uiSampling",
  mcpUiCancelSampling: "mcp/uiCancelSampling",
  mcpUiCallTool: "mcp/uiCallTool",
  mcpUiCancelCall: "mcp/uiCancelCall",
  mcpUiReadResource: "mcp/uiReadResource",
  mcpUiListResources: "mcp/uiListResources",
  mcpUiListResourceTemplates: "mcp/uiListResourceTemplates",
  mcpUiSubscribeResource: "mcp/uiSubscribeResource",
  mcpUiUnsubscribeResource: "mcp/uiUnsubscribeResource",
  // App-Provided Tools：页面工具登记 / 注销，与模型调用的认领 / 回传（信箱投递走 v4 live 增量）。
  mcpUiRegisterAppTools: "mcp/uiRegisterAppTools",
  mcpUiUnregisterAppTools: "mcp/uiUnregisterAppTools",
  mcpUiClaimAppToolCall: "mcp/uiClaimAppToolCall",
  mcpUiResolveAppToolCall: "mcp/uiResolveAppToolCall",
  pluginsList: "plugins/list",
  pluginsReferenceCatalog: "plugins/referenceCatalog",
  pluginsListUiSurfaces: "plugins/listUiSurfaces",
  pluginsReferenceCatalogWithCategory: "plugins/referenceCatalogWithCategory",
  skillsReferenceCatalog: "skills/referenceCatalog",
  // 已保存工作流的 GUI 中枢：workspace 级、无会话。
  workflowsList: "workflows/list",
  workflowsGet: "workflows/get",
  workflowsUpdateMeta: "workflows/updateMeta",
  workflowsDelete: "workflows/delete",
  workflowsRuns: "workflows/runs",
  // 在项目档 / 全局档之间移动同名文件。
  workflowsMove: "workflows/move",
  // 完成卡的「直接保存」与「已保存」判定（docs/dynamic-workflow/transcript-and-notifications.md）：
  // 前者按 runId 从 journal 取脚本落盘，后者回答「这次 run 对应哪个已保存工作流」。
  workflowsSave: "workflows/save",
  workflowsForRun: "workflows/forRun",
  pluginsResolveSuggestedReference: "plugins/resolveSuggestedReference",
  pluginsSetEnabled: "plugins/setEnabled",
  pluginsOverview: "plugins/overview",
  pluginsMarketplaceAdd: "plugins/marketplace/add",
  pluginsMarketplaceRemove: "plugins/marketplace/remove",
  pluginsMarketplaceUpdate: "plugins/marketplace/update",
  pluginsInstall: "plugins/install",
  pluginsCancelOperation: "plugins/cancelOperation",
  pluginsUninstall: "plugins/uninstall",
  pluginsUpdate: "plugins/update",
  pluginsRestoreBuiltin: "plugins/restoreBuiltin",
  pluginsConfigure: "plugins/configure",
  pluginsResetConfig: "plugins/resetConfig",
  pluginsValidate: "plugins/validate",
  pluginsDescribe: "plugins/describe",
  automationCreate: "automation/create",
  topicResourceRead: "topic/resource/read",
  channelReply: "bot/channel/reply",
  topicResourceCancel: "topic/resource/cancel",
  automationUpdate: "automation/update",
  automationCheckTaskBinding: "automation/checkTaskBinding",
  automationList: "automation/list",
  automationDelete: "automation/delete",
  automationPause: "automation/pause",
  // Off-Peak 会话内创建：与 automation 兄弟并列的独立方法族。
  offPeakCreate: "offPeak/create",
  offPeakList: "offPeak/list",
  // @deprecated：host 消费已清零（stepvokeAgentService 改走 v4/usage/stats）。
  // 仅剩 CLI server 的 wire 兼容 case；随旧词整体删除时一并移除。
  usageStats: "usage/stats",
  // Stepvoke Protocol 对 agent 只暴露 session-first 方法；task 是 UI 投影概念，不能泄露进协议方法名。
  // @deprecated：host 已改走 v4/conversation/usage；后续与 usage/stats 一并移除。
  sessionUsage: "session/usage",
  // 资源管理器：CLI 回报其 MCP 子进程 pid 与插件归属（纯内存，无 I/O），采样在 Host 侧完成。
  processChildProcesses: "process/childProcesses",
  processNetworkCapture: "process/networkCapture",
  interactionRequestPermission: "interaction/requestPermission",
  interactionRequestUserInput: "interaction/requestUserInput",
  interactionRequestProviderRuntimeHeaders: "interaction/requestProviderRuntimeHeaders",
  interactionRequestOfficialMcpAuthHeaders: "interaction/requestOfficialMcpAuthHeaders",
  // browser-use 反向请求由 agent 发起，host 转给 main 中的 CDP executor。
  interactionBrowserList: "interaction/browserList",
  interactionBrowserExecute: "interaction/browserExecute",
} as const;

export type StepvokeProtocolMethod =
  (typeof stepvokeProtocolMethods)[keyof typeof stepvokeProtocolMethods];

export const stepvokeProtocolEmptyResultSchema = z.object({}).strict();

// 最新 V4 主链已不再依赖旧版全量方法表；这里仅保留仍被兼容测试和 browser broker
// 消费的最小契约集合，避免重新引入已移除的 legacy 方法。
export const stepvokeProtocolSessionMethodContracts = {
  [stepvokeProtocolMethods.mcpUiOpenInstance]: {
    params: stepvokeMcpUiOpenInstanceParamsSchema,
    result: stepvokeMcpUiOpenInstanceResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiCloseInstance]: {
    params: stepvokeMcpUiCloseInstanceParamsSchema,
    result: stepvokeMcpUiCloseInstanceResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiValidateInstance]: {
    params: stepvokeMcpUiCloseInstanceParamsSchema,
    result: stepvokeMcpUiResourceSubscriptionResultSchema,
  },
  [stepvokeProtocolMethods.workspaceHookTrustGrant]: {
    params: stepvokeWorkspaceHookTrustGrantParamsSchema,
    result: stepvokeWorkspaceHookTrustGrantResultSchema,
  },
  [stepvokeProtocolMethods.workspaceMcpTrust]: {
    params: stepvokeWorkspaceMcpTrustParamsSchema,
    result: stepvokeWorkspaceMcpTrustResultSchema,
  },
  [stepvokeProtocolMethods.mcpList]: {
    params: stepvokeMcpListParamsSchema,
    result: stepvokeMcpListResultSchema,
  },
  [stepvokeProtocolMethods.mcpReadResource]: {
    params: stepvokeMcpReadResourceParamsSchema,
    result: stepvokeMcpReadResourceResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiSampling]: {
    params: stepvokeMcpUiSamplingParamsSchema,
    result: stepvokeMcpUiSamplingResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiCancelSampling]: {
    params: stepvokeMcpUiCancelSamplingParamsSchema,
    result: stepvokeMcpUiCancelCallResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiCallTool]: {
    params: stepvokeMcpUiCallToolParamsSchema,
    result: stepvokeMcpUiCallToolResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiCancelCall]: {
    params: stepvokeMcpUiCancelCallParamsSchema,
    result: stepvokeMcpUiCancelCallResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiReadResource]: {
    params: stepvokeMcpUiReadResourceParamsSchema,
    result: stepvokeMcpUiReadResourceResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiListResources]: {
    params: stepvokeMcpUiListResourcesParamsSchema,
    result: stepvokeMcpUiListResourcesResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiListResourceTemplates]: {
    params: stepvokeMcpUiListResourcesParamsSchema,
    result: stepvokeMcpUiListResourceTemplatesResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiSubscribeResource]: {
    params: stepvokeMcpUiResourceSubscriptionParamsSchema,
    result: stepvokeMcpUiResourceSubscriptionResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiUnsubscribeResource]: {
    params: stepvokeMcpUiResourceSubscriptionParamsSchema,
    result: stepvokeMcpUiResourceSubscriptionResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiRegisterAppTools]: {
    params: stepvokeMcpUiRegisterAppToolsParamsSchema,
    result: stepvokeMcpUiRegisterAppToolsResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiUnregisterAppTools]: {
    params: stepvokeMcpUiUnregisterAppToolsParamsSchema,
    result: stepvokeMcpUiUnregisterAppToolsResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiClaimAppToolCall]: {
    params: stepvokeMcpUiClaimAppToolCallParamsSchema,
    result: stepvokeMcpUiAppToolAcceptedResultSchema,
  },
  [stepvokeProtocolMethods.mcpUiResolveAppToolCall]: {
    params: stepvokeMcpUiResolveAppToolCallParamsSchema,
    result: stepvokeMcpUiAppToolAcceptedResultSchema,
  },
  [stepvokeProtocolMethods.interactionBrowserList]: {
    params: stepvokeBrowserListParamsSchema,
    result: stepvokeBrowserListResultSchema,
  },
  [stepvokeProtocolMethods.interactionBrowserExecute]: {
    params: stepvokeBrowserExecuteParamsSchema,
    result: stepvokeBrowserExecuteResultSchema,
  },
} as const satisfies Partial<
  Record<StepvokeProtocolMethod, { params: z.ZodTypeAny; result: z.ZodTypeAny }>
>;

export type StepvokeProtocolSessionMethodContract =
  (typeof stepvokeProtocolSessionMethodContracts)[keyof typeof stepvokeProtocolSessionMethodContracts];

// 启动入口的独立存储命令与严格结果 schema，和 CLI 共用一份契约。
export {
  STORAGE_MIGRATION_COMMAND,
  storageMigrationReportSchema,
} from "../sqlite-migrations/contract.js";

/** 仅存储准备子进程的私有控制帧，原始路径不进入业务事件或遥测。 */
export const stepvokeStoragePreparationFrameSchema = z.discriminatedUnion("method", [
  z
    .object({
      method: z.literal("startup/storagePath"),
      params: z.object({ path: z.string().min(1).max(32768) }).strict(),
    })
    .strict(),
  z
    .object({ method: z.literal("startup/storagePrepared"), params: z.object({}).strict() })
    .strict(),
  z
    .object({
      method: z.literal("startup/storageState"),
      params: stepvokeStorageStartupStateSchema,
    })
    .strict(),
]);
export const stepvokeStoragePathReadySchema = z
  .object({ method: z.literal("startup/storagePathReady"), reuse: z.boolean().optional() })
  .strict();

// 桌面本地 TTFT 的严格事实合同；检查点不能替代实际内容帧。
export { localTtftFactsSchema } from "../local-ttft/contract.js";
// 群来源由可信 Host 注入，V4 命令与持久化输入使用相同运行时校验。
export {
  botIdentitySchema,
  botTopicInputMessageSchema,
  botGroupInputSourceSchema,
  type BotGroupInputSource,
} from "../bots.js";
export {
  botTopicContextSchema,
  botTopicMessageSchema,
  type BotTopicHistoryBatch,
  type BotTopicMessage,
} from "../bots.js";
