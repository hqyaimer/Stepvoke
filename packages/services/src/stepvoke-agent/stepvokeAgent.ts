import type { PluginUiToolResultNotification } from "@stepvoke/shared/mcp-apps";
import type {
  BackgroundBashOutputResult,
  SessionDebugSnapshot,
  StepvokeSessionContentProfile,
} from "@stepvoke/shared";
/* eslint-disable max-lines -- Stepvoke agent service 接口集中声明 protocol/session/workspace 方法，拆分会增加 service descriptor 迁移成本。 */
import type { RemoteConversationTelemetryEvent } from "@stepvoke/shared/conversation-telemetry";
import type { Event, IDisposable } from "@stepvoke/rpc";
import { ServiceChannels } from "@stepvoke/shared";
import type {
  AppUsageRange,
  AppUsageSnapshot,
  StepvokeTaskTokenUsageResult,
  StepvokeSessionClearMessagesResult,
  FlowBoardQueryResult,
} from "@stepvoke/shared";
import type { DynamicWorkflowMode } from "@stepvoke/shared";
import type { StepvokeSessionCreationOrigin } from "@stepvoke/shared";
import type { StepvokeAutomation, StepvokeAutomationRun } from "@stepvoke/shared";
import type {
  StepvokeStorageStartupState,
  StepvokeDeliveryKind,
  StepvokeAgentMcpServer,
  StepvokeBackgroundTurnAttribution,
  TraceId,
  StepvokeSessionCompactResult,
  StepvokeSessionGoalAction,
  StepvokeSessionGoalResult,
  StepvokeMessageWithParts,
  ModelSelection,
  StepvokeSessionImportHistory,
  StepvokePermissionRequestParams,
  AgentLaneResourceSample,
  StepvokeMcpTelemetryEvent,
  StepvokeMcpResourceSample,
  StepvokeToolExecResource,
  StepvokeProcessChildProcess,
  StepvokeMcpListResult,
  WorkspaceMcpTrustDecision,
  StepvokeWorkspaceMcpTrustResult,
  StepvokePluginsListResult,
  StepvokePluginsOverviewResult,
  StepvokePluginsMarketplaceMutationResult,
  StepvokePluginsInstallResult,
  StepvokePluginsReferenceCatalogResult,
  StepvokeSkillsReferenceCatalogResult,
  StepvokeMcpReadResourceResult,
  StepvokeMcpUiCallToolResult,
  StepvokeMcpUiCancelCallResult,
  StepvokeMcpUiReadResourceResult,
  StepvokeMcpUiListResourcesResult,
  StepvokeMcpUiAppToolAcceptedResult,
  StepvokeMcpUiRegisterAppToolsResult,
  StepvokeMcpUiUnregisterAppToolsResult,
  StepvokeMcpUiListResourceTemplatesResult,
  StepvokePluginsListUiSurfacesResult,
  StepvokeWorkflowsDeleteResult,
  StepvokeWorkflowsForRunResult,
  StepvokeWorkflowsGetResult,
  StepvokeWorkflowsListResult,
  StepvokeWorkflowsMoveResult,
  StepvokeWorkflowsRunsResult,
  StepvokeWorkflowsSaveResult,
  StepvokeWorkflowsUpdateMetaResult,
  StepvokePluginsUninstallResult,
  StepvokePluginsRestoreBuiltinResult,
  StepvokePluginsConfigureResult,
  StepvokePluginsDescribeResult,
  StepvokePluginsValidateResult,
  StepvokePluginsSetEnabledResult,
  StepvokePluginsCancelOperationResult,
  StepvokePluginOperationProgressNotification,
  StepvokeProviderRuntimeHeadersRequestParams,
  RequestVerificationConfig,
  StepvokeProviderRuntimeHeadersCancelled,
  StepvokeProviderTestModelConnectivityParams,
  StepvokeProviderTestModelConnectivityResult,
  StepvokeUserInputRequestParams,
  StepvokeUserInputResponse,
  StepvokeSessionEvent,
  StepvokeSessionInfo,
  StepvokeSessionMode,
  StepvokeSessionPersistence,
  StepvokeSessionSendResult,
  StepvokeSessionRequestRuntimePreferencesParams,
  StepvokeSessionRuntimePreferencesResult,
  StepvokeSessionStateSnapshot,
  StepvokeSessionSubagentsResult,
  StepvokeStateUpdatedNotification,
  StepvokeTaskClientMode,
  StepvokeBrowserAmbientContext,
  StepvokeWorkspacePresentation,
  StepvokeWorkspaceGenerateTextResult,
  StepvokeWorkspaceGenerateTextParams,
  StepvokeWorkspaceHookTrustGrantResult,
  StepvokeAutomationBotDeliveryTarget,
} from "@stepvoke/shared";
import type {
  ClientHello,
  CommandAck,
  CommandEnvelope,
  CommandKey,
  CommandsQueryResult,
  ConversationTopicWireCandidate,
  ConversationTelemetryFact,
  CuaPermissionObservation,
  ConversationRowTarget,
  HelloMessage,
  SessionsIndexTopicWireCandidate,
  SessionsIndexReconcileResult,
  V4AttachmentBeginResult,
  V4AttachmentChunkResult,
  V4AttachmentCommitResult,
  V4AttachmentPreviewSourceResult,
  V4AttachmentReadResult,
  V4ConversationAttachmentReadResult,
  V4ConversationAttachmentStatResult,
  V4ConnectionFlowState,
  V4ConversationFileChangesResult,
  V4ConversationFileRewindPreviewResult,
  V4ConversationInputPredictionResult,
  V4ConversationPlansResult,
  V4ConversationWorkflowRunEventsResult,
  V4ConversationWorkflowRunArtifactDataResult,
  V4ConversationWorkflowRunArtifactReadResult,
  V4ConversationWorkflowRunArtifactsResult,
  V4ConversationWorkflowRunNodeResultResult,
  V4ConversationWorkflowRunWorkspaceResult,
  V4ConversationWorkflowRunsResult,
  V4ConversationRowsRangeResult,
  V4ConversationResyncResult,
  V4ConversationSubscribeResult,
  V4SessionsIndexSubscribeResult,
  V4WorkspaceConfigSubscribeResult,
  WorkspaceConfigTopicWireCandidate,
} from "@stepvoke/shared/stepvoke-protocol-v4";
import type {
  V4SessionDataMeasureResult,
  V4SessionDataParams,
  V4SessionDataPurgeResult,
} from "@stepvoke/shared/stepvoke-protocol-v4";
import { createServiceDescriptor } from "../descriptors.js";

export * from "./stepvokeAgentPluginParams.js";
export * from "./stepvokeAgentWorkflowParams.js";
import type {
  StepvokeAgentAddPluginMarketplaceParams,
  StepvokeAgentAutomationIdParams,
  StepvokeAgentCancelPluginOperationParams,
  StepvokeAgentConfigurePluginParams,
  StepvokeAgentResetPluginConfigParams,
  StepvokeAgentCreateAutomationParams,
  StepvokeAgentDeleteAutomationRunParams,
  StepvokeAgentDescribePluginParams,
  StepvokeAgentInstallPluginParams,
  StepvokeAgentListMcpServerStatusesParams,
  StepvokeAgentPluginViewParams,
  StepvokeAgentPluginReferenceCatalogParams,
  StepvokeAgentSkillReferenceCatalogParams,
  StepvokeAgentReadMcpResourceParams,
  StepvokeAgentReadMcpResourceForUiParams,
  StepvokeAgentListMcpResourcesForUiParams,
  StepvokeAgentAppToolCallForUiParams,
  StepvokeAgentAppToolInstanceForUiParams,
  StepvokeAgentRegisterAppToolsForUiParams,
  StepvokeAgentResolveAppToolCallForUiParams,
  StepvokeAgentMcpResourceSubscriptionForUiParams,
  StepvokeAgentCallMcpToolForUiParams,
  StepvokeAgentCancelMcpToolCallForUiParams,
  StepvokeAgentResolveSuggestedPluginReferenceParams,
  StepvokeAgentRemovePluginMarketplaceParams,
  StepvokeAgentRestoreBuiltinPluginParams,
  StepvokeAgentSetPluginEnabledParams,
  StepvokeAgentSetAutomationEnabledParams,
  StepvokeAgentUninstallPluginParams,
  StepvokeAgentUpdatePluginMarketplaceParams,
  StepvokeAgentUpdatePluginParams,
  StepvokeAgentUpdateAutomationParams,
  StepvokeAgentValidatePluginParams,
  StepvokeAgentWorkspaceTarget,
} from "./stepvokeAgentPluginParams.js";
import type {
  StepvokeAgentDeleteSavedWorkflowParams,
  StepvokeAgentFindSavedWorkflowForRunParams,
  StepvokeAgentGetSavedWorkflowParams,
  StepvokeAgentListSavedWorkflowRunsParams,
  StepvokeAgentListSavedWorkflowsParams,
  StepvokeAgentMoveSavedWorkflowParams,
  StepvokeAgentSaveSavedWorkflowFromRunParams,
  StepvokeAgentUpdateSavedWorkflowMetaParams,
} from "./stepvokeAgentWorkflowParams.js";

export interface StepvokeAgentSessionTarget extends StepvokeAgentWorkspaceTarget {
  sessionId: string;
}

/**
 * 清空会话消息（2026-11-20 触发器会话清空）：会话主记录/标题/绑定保留，消息与
 * todo 归零；workerIdentityTo 同时重置持久化身份（触发器订阅者变更/旧会话身份
 * 纠偏）。null = 清除为 master；缺席 = 身份不动。
 */
export interface StepvokeAgentClearSessionMessagesParams extends StepvokeAgentSessionTarget {
  workerIdentityTo?: { workerId: string; workerName?: string } | null;
}

export interface StepvokeAgentResumeSessionParams extends StepvokeAgentSessionTarget {
  additionalDirectories?: string[];
  model?: ModelSelection;
  thoughtLevel?: string;
  mcpServers?: StepvokeAgentMcpServer[];
  // 冷恢复会重建 runtime，工具面隔离必须和 create 保持同一安全边界（CUA 只放行 stepvoke-cua 工具、
  // 禁 Bash 等）。否则 resume 后模型可见工具面/执行权限会比创建时更宽。
  toolAllowlist?: string[];
  toolDenylist?: string[];
}

export interface StepvokeAgentInitializeResult {
  available: boolean;
  workspaceKey: string;
  protocolName?: string;
  protocolVersion?: number;
  transportKind?: "stdio" | "websocket";
  reason?: string;
  reasonCode?: "provider_not_ready";
}

export interface StepvokeAgentRunAutomationNowResult {
  status: "queued" | "duplicate";
}

export interface StepvokeAgentWorkspaceRuntimeIdentity {
  generation: number;
  identity: string;
  processId?: number;
  workspaceKey: string;
}

export const STEPVOKE_AGENT_RUNTIME_UNAVAILABLE_CODE = "STEPVOKE_AGENT_RUNTIME_UNAVAILABLE";

export type StepvokeAgentRuntimePolicy = "start-if-needed" | "existing-only";

export interface StepvokeAgentRuntimeLifecycleEvent extends StepvokeAgentWorkspaceTarget {
  workspaceKey: string;
  runtimeIdentity: StepvokeAgentWorkspaceRuntimeIdentity;
  state: "available" | "unavailable";
}

export type StepvokeAgentCuaPermissionObservation = CuaPermissionObservation &
  StepvokeAgentWorkspaceTarget;

export interface StepvokeAgentCreateSessionParams extends StepvokeAgentWorkspaceTarget {
  projectId?: string | null;
  additionalDirectories?: string[];
  sessionId?: string;
  sessionTraceId?: TraceId;
  parentSessionId?: string;
  /** 创建来源（P2.5）：cron→trigger、off-peak→system；CLI 侧缺省补 user。内部机制，UI 不展示。 */
  creationOrigin?: StepvokeSessionCreationOrigin;
  /**
   * agent 会话身份（2026-11-20 worker 会话同构化，docs/worker-session-model.md）：worker
   * 会话经主会话路径创建时下发 wkr-id；CLI 按名册解析校验显示名。2026-12-13 合伙人制
   * 加宽 partner 分支（specs/partner-agents.md §5）：host 侧为成员幂等自建用户代理会话
   * 时下发 personId（成员连接的消息发送走连接门面注入，不走本参数）。旧 CLI strict
   * schema 不认时可降级省略（同 creationOrigin 兼容模式）。
   */
  agentIdentity?: { kind: "worker"; workerId: string } | { kind: "partner"; personId: string; partnerName?: string };
  mode?: StepvokeSessionMode;
  model?: ModelSelection;
  persistence?: StepvokeSessionPersistence;
  thoughtLevel?: string;
  /** automation 执行会话关闭模型二次命名，保持首条用户 query 作为稳定标题。 */
  titleGenerationEnabled?: boolean;
  mcpServers?: StepvokeAgentMcpServer[];
  toolAllowlist?: string[];
  toolDenylist?: string[];
  importedHistory?: StepvokeSessionImportHistory;
}

export interface StepvokeAgentListSessionsParams extends StepvokeAgentWorkspaceTarget {
  sessionIds?: string[];
  runtimePolicy?: StepvokeAgentRuntimePolicy;
  limit?: number;
}

export interface StepvokeAgentListSessionSubagentsParams extends StepvokeAgentSessionTarget {
  endedCursor?: string;
  endedLimit?: number;
  /** 远程 workspace 的宿主连接身份；只用于选择现有 Host，不进入 CLI wire query。 */
  remoteSessionId?: string;
}

export interface StepvokeAgentAppUsageParams {
  range: AppUsageRange;
  timeZone?: string;
}

export interface StepvokeAgentTaskTokenUsageParams extends StepvokeAgentSessionTarget {}

export interface StepvokeAgentReadSessionParams extends StepvokeAgentSessionTarget {
  deliveryKind?: StepvokeDeliveryKind;
  messageLimit?: number;
  afterSeq?: number;
  /** 被动索引/观察者只能读取现有 runtime，禁止为了读快照拉起 session。 */
  runtimePolicy?: StepvokeAgentRuntimePolicy;
  /** "index" 仅供 task index：返回剥离大载荷的同结构 snapshot，禁止回写 UI 状态。 */
  contentProfile?: StepvokeSessionContentProfile;
}

export interface StepvokeAgentReadSessionMessagesParams extends StepvokeAgentSessionTarget {
  afterMessageId?: string;
  limit?: number;
}

export interface StepvokeAgentReadSessionEventsParams extends StepvokeAgentSessionTarget {
  afterSeq?: number;
  limit?: number;
}

export type StepvokeAgentReadWorkspacePresentationParams = StepvokeAgentWorkspaceTarget;

export interface StepvokeAgentGrantWorkspaceHookTrustParams extends StepvokeAgentWorkspaceTarget {
  bundleDigest: string;
  hookDeclarationDigest: string;
}

export interface StepvokeAgentSendPromptParamsBase extends StepvokeAgentSessionTarget {
  modelSelection?: ModelSelection;
  modelExecution?: import("@stepvoke/shared/stepvoke-protocol-v4").CommandPayloadMap["sendText"]["modelExecution"];
  inputId?: string;
  queryId?: string;
  messageId?: string;
  sessionTraceId?: TraceId;
  content: string;
  attachments?: Record<string, unknown>[];
  /** provider-only 的当前 IAB 状态；UI/session persistence 仍使用 content 原文。 */
  browserAmbientContext?: StepvokeBrowserAmbientContext;
  clientMode?: StepvokeTaskClientMode;
  expectedRevision?: number;
  expectedProviderRevision?: string;
  runtimeProviderHeaders?: Record<string, string>;
  toolDenylist?: string[];
  /** Bot 来源 turn 的稳定回推地址；只在当前 turn 内供 CronCreate 读取。 */
  botDeliveryTarget?: StepvokeAutomationBotDeliveryTarget;
}

export type StepvokeAgentSendPromptParams = StepvokeAgentSendPromptParamsBase &
  StepvokeBackgroundTurnAttribution;

export interface StepvokeAgentCompactParams extends StepvokeAgentSessionTarget {
  inputId?: string;
  instructions?: string;
  expectedRevision?: number;
}

export interface StepvokeAgentGoalParams extends StepvokeAgentSessionTarget {
  inputId?: string;
  action: StepvokeSessionGoalAction;
  objective?: string;
  expectedRevision?: number;
}

export interface StepvokeAgentSetModelParams extends StepvokeAgentSessionTarget {
  model: ModelSelection;
  expectedRevision?: number;
  persistAsWorkspaceLastUsed?: boolean;
}

export interface StepvokeAgentSetThoughtLevelParams extends StepvokeAgentSessionTarget {
  thoughtLevel?: string;
  expectedRevision?: number;
  persistAsWorkspaceLastUsed?: boolean;
}

export interface StepvokeAgentSetModeParams extends StepvokeAgentSessionTarget {
  mode: StepvokeSessionMode;
  expectedRevision?: number;
}

export interface StepvokeAgentGenerateWorkspaceTextParams extends StepvokeAgentWorkspaceTarget {
  selection: StepvokeWorkspaceGenerateTextParams["selection"];
  prompt?: string;
  messages?: StepvokeWorkspaceGenerateTextParams["messages"];
  tools?: StepvokeWorkspaceGenerateTextParams["tools"];
  querySource: string;
  maxOutputTokens?: number;
  signal?: AbortSignal;
  /**
   * 协议层 RPC 超时。thinking 模型的长请求会超过协议 client 默认的
   * 3 分钟；调用方必须把自身 deadline 透传到这里，否则默认超时先触发、
   * 还会被 onRequestTimeout 误判 stale 杀进程。
   */
  requestTimeoutMs?: number;
}

export interface StepvokeAgentTestModelConnectivityParams extends StepvokeAgentWorkspaceTarget {
  selection: StepvokeProviderTestModelConnectivityParams["selection"];
  signal?: AbortSignal;
}

// 合并时曾混用 Agent 完整鉴权响应；UI 只能回传请求校验，账号鉴权必须由 Host 合成。
export type ProviderRuntimeHeadersUiResponse =
  | { headersApplied: true; runtimeProviderHeaders: Record<string, string>; errorMessage?: string }
  | { headersApplied: false; errorMessage?: string };

export interface StepvokeAgentRespondProviderRuntimeHeadersParams extends StepvokeAgentSessionTarget {
  requestId: string;
  response: ProviderRuntimeHeadersUiResponse;
}

export interface StepvokeAgentSessionRuntimePreferencesRequest extends StepvokeSessionRequestRuntimePreferencesParams {
  requestId: string;
}

export interface StepvokeAgentRespondSessionRuntimePreferencesParams {
  requestId: string;
  resolution:
    | { status: "resolved"; preferences: StepvokeSessionRuntimePreferencesResult }
    | { status: "failed"; message: string };
}

export interface StepvokeAgentSessionSubscribeParams extends StepvokeAgentSessionTarget {
  deliveryKind: StepvokeDeliveryKind;
  afterSeq?: number;
  includeSnapshot?: boolean;
  eventCoalescing?: {
    mode: "background-summary";
    intervalMs?: number;
  };
}

// ── v4 conversation 通道（竖切）──
// host 只做转发：subscribe/unsubscribe/command 透传给 CLI v4 gateway，
// v4/conversation/frame 通知按 workspace fan-out 给 renderer。

export interface StepvokeAgentConversationSubscribeParams extends StepvokeAgentSessionTarget {
  retryInitialization?: string;
  /** 水位不变量：仅当客户端真持有该时刻一致状态才允许带。 */
  base?: { logEpoch: string; seq: number };
  visibility?: "foreground" | "background";
}

export interface StepvokeAgentConversationUnsubscribeParams extends StepvokeAgentWorkspaceTarget {
  subscriptionId: string;
  runtimePolicy?: StepvokeAgentRuntimePolicy;
}

export interface StepvokeAgentConversationResyncParams extends StepvokeAgentWorkspaceTarget {
  subscriptionId: string;
  base: { logEpoch: string; seq: number } | null;
  forceSnapshot?: boolean;
  runtimePolicy?: StepvokeAgentRuntimePolicy;
}

/** 行分页 query（rows/range）：按游标向上取一窗历史行。 */
export interface StepvokeAgentConversationRowsRangeParams extends StepvokeAgentSessionTarget {
  /** 取 rowId < beforeRowId 的行；缺省 = 从当前尾部向前。 */
  beforeRowId?: number;
  /** 1..rowsRangeMaxLimit（200）。 */
  limit: number;
  /**
   * 手机预加载：只读热会话。工作区 CLI 未运行、执行端不支持、会话不在内存都报
   * proto.sessionNotResident，不拉起进程、不冷恢复。
   */
  residency?: "resident-only";
}

/** 当前有效分支里的终态 ExitPlanMode 目录。 */
export type StepvokeAgentConversationPlansParams = StepvokeAgentSessionTarget;

/** 手机远控输入预测（ghost hint）；线格式见 docs/web-remote-control/mobile-input-prediction.md。 */
export interface StepvokeAgentConversationInputPredictionParams extends StepvokeAgentSessionTarget {
  /** 手机当前看到的会话 revision；参与 CLI 侧缓存键，回包据此丢弃过期结果。 */
  revision: number;
  /** 当前草稿；缺省/空 = 预测下一条输入，非空 = 续写草稿。 */
  draft?: string;
  /** 手机侧请求 id，原样回声，用于丢弃过期回包。 */
  requestId?: string;
}

/** workflow run 的事件日志分页（详情页审计面）；cursor = journal sequence。 */
export interface StepvokeAgentConversationWorkflowRunEventsParams extends StepvokeAgentSessionTarget {
  runId: string;
  afterSequence?: number;
  limit?: number;
}

/** dwf run 的枚举（重启后的发现查询）。 */
export interface StepvokeAgentConversationWorkflowRunsParams extends StepvokeAgentSessionTarget {
  limit?: number;
}

// ── dwf 用户面产物──
// ⚠ 术语：artifact = 脚本经 `artifact.*` 发布给**用户**看的产出（文件 / markdown / 预置看板），
// 不是 run 的顶层返回值（引擎内部对后者的同名叫法）。

/** 产物清单；UI 冷恢复与中枢详情的 durable 读法。 */
export interface StepvokeAgentConversationWorkflowRunArtifactsParams extends StepvokeAgentSessionTarget {
  runId: string;
}

/** 预置看板的取数面；cursor = journal sequence（严格大于）。 */
export interface StepvokeAgentConversationWorkflowRunArtifactDataParams extends StepvokeAgentSessionTarget {
  runId: string;
  artifactId: string;
  afterSequence?: number;
  limit?: number;
}

/** 内容产物的字节，一次一块（≤ 512 KiB，形状逐字照 attachmentRead）。 */
export interface StepvokeAgentConversationWorkflowRunArtifactReadParams extends StepvokeAgentSessionTarget {
  runId: string;
  artifactId: string;
  version: number;
  offset: number;
  limit: number;
}

// ── dwf 工作区 transcript──
/** 轻行清单：一个 run 的 files.* / git.* / world.run 行，不带正文。 */
export interface StepvokeAgentConversationWorkflowRunWorkspaceParams extends StepvokeAgentSessionTarget {
  runId: string;
}

/** 一个工作区节点的正文，按 maxBytes 保形有界化（缺省与上限在 CLI 网关侧）。 */
export interface StepvokeAgentConversationWorkflowRunNodeResultParams extends StepvokeAgentSessionTarget {
  runId: string;
  siteId: string;
  ordinal: number;
  maxBytes?: number;
}

export interface StepvokeAgentBackgroundBashOutputParams extends StepvokeAgentSessionTarget {
  workId: string;
}

export interface StepvokeAgentConversationFileChangesParams extends StepvokeAgentSessionTarget {
  target: ConversationRowTarget;
  baseRevision: number;
  baseLogEpoch: string;
}

export interface StepvokeAgentConversationFileRewindPreviewParams extends StepvokeAgentSessionTarget {
  target: ConversationRowTarget;
  baseRevision: number;
  baseLogEpoch: string;
}

export interface StepvokeAgentConversationCommandParams extends StepvokeAgentWorkspaceTarget {
  /** 仅 Host 消费；显式 NULL 表示全局任务，不向 CLI 发送项目概念。 */
  projectId?: string | null;
  envelope: CommandEnvelope;
  /** 仅 host 内部用于 Browser Use runtime 边界，不进入 v4 wire envelope。 */
  clientMode?: StepvokeTaskClientMode;
}

export interface StepvokeAgentCommandsQueryParams extends StepvokeAgentWorkspaceTarget {
  clock?: true;
  commands: CommandKey[];
}

/** UI 不携带 connectionId；connection scope 以 trusted carrier 注入 wire identity。 */
export interface StepvokeAgentAttachmentBeginParams extends StepvokeAgentSessionTarget {
  uploadId: string;
  fileName: string;
  mime: string;
  totalBytes: number;
  totalChunks: number;
  checksum: string;
}

export interface StepvokeAgentAttachmentChunkParams extends StepvokeAgentSessionTarget {
  uploadId: string;
  chunkIndex: number;
  dataBase64: string;
}

export interface StepvokeAgentAttachmentTerminalParams extends StepvokeAgentSessionTarget {
  uploadId: string;
}

export interface StepvokeAgentAttachmentReadParams extends StepvokeAgentSessionTarget {
  ref: string;
  target?: ConversationRowTarget;
  attachmentIndex?: number;
  offset: number;
  limit: number;
}

export interface StepvokeAgentConversationAttachmentReadParams extends StepvokeAgentSessionTarget {
  ref: string;
  target: ConversationRowTarget;
  attachmentIndex: number;
  offset: number;
  limit: number;
}

export interface StepvokeAgentConversationAttachmentStatParams extends StepvokeAgentSessionTarget {
  ref: string;
  target: ConversationRowTarget;
  attachmentIndex: number;
}

export interface StepvokeAgentAttachmentPreviewSourceParams extends StepvokeAgentSessionTarget {
  ref: string;
  target?: ConversationRowTarget;
  attachmentIndex?: number;
}

/** host scope 内部 transport 控制面；connectionId 只能经 trusted carrier 注入。 */
export interface StepvokeAgentConnectionFlowParams extends StepvokeAgentWorkspaceTarget {
  state: V4ConnectionFlowState;
}

/** sessions-index：workspace 级列表订阅（无 sessionId 维度）。 */
export interface StepvokeAgentSessionsIndexSubscribeParams extends StepvokeAgentWorkspaceTarget {
  base?: { logEpoch: string; seq: number };
  visibility?: "foreground" | "background";
  /**
   * 订阅者作用域后缀：CLI 侧重订阅替换按 (connectionId, topic) 判定，
   * host 进程内多个独立消费者（renderer 侧栏 / task-index syncer）订阅同一 topic 时
   * 必须用不同 connectionId，否则互相替换对方的订阅代际。缺省共享 host 连接 id。
   */
  subscriberScope?: string;
  /**
   * task-list 等被动观察者必须使用 existing-only；runtime 不存在时返回稳定 unavailable，
   * 禁止为了建立列表订阅而启动 Agent。缺省保持显式会话入口的旧行为。
   */
  runtimePolicy?: StepvokeAgentRuntimePolicy;
}

/** workspace-config：workspace 级配置目录订阅（config options + slash 目录）。 */
export interface StepvokeAgentWorkspaceConfigSubscribeParams extends StepvokeAgentWorkspaceTarget {
  base?: { logEpoch: string; seq: number };
  visibility?: "foreground" | "background";
  subscriberScope?: string;
  runtimePolicy?: StepvokeAgentRuntimePolicy;
}

/** Host 为 App 应答方绑定的本次配置；不扩展 Agent wire 协议。 */
export type StepvokeAgentProviderRuntimeHeadersRequest =
  StepvokeProviderRuntimeHeadersRequestParams & {
    requestVerificationConfig?: RequestVerificationConfig;
  };

export type StepvokeAgentServiceEvent =
  | { type: "session.event"; event: StepvokeSessionEvent }
  | { type: "state.updated"; notification: StepvokeStateUpdatedNotification }
  | { type: "permission.request"; request: StepvokePermissionRequestParams }
  | { type: "userInput.request"; request: StepvokeUserInputRequestParams }
  | {
      type: "userInput.response";
      requestId: string;
      response: StepvokeUserInputResponse;
    }
  | { type: "providerRuntimeHeaders.request"; request: StepvokeAgentProviderRuntimeHeadersRequest }
  | { type: "snapshot"; snapshot: StepvokeSessionStateSnapshot };

export interface StepvokeAgentAppRuntimePreferences {
  askUserQuestionAutoResolutionEnabled: boolean;
  modelIoFullRetentionEnabled?: boolean;
}

export interface StepvokeAgentLocalRuntimeChildProcesses {
  pid: number;
  provider: string;
  workspacePath: string;
  lane?: string;
  children: StepvokeProcessChildProcess[];
}

export interface StepvokeAgentStorageStartupSnapshot {
  generation: number;
  state: StepvokeStorageStartupState | null;
}

export interface IStepvokeAgentService {
  /** 控制面不需要账号或模型，且不发送普通协议请求。 */
  prepareStorage(params: StepvokeAgentWorkspaceTarget): Promise<void>;
  getStorageStartupState(
    params: StepvokeAgentWorkspaceTarget,
  ): Promise<StepvokeAgentStorageStartupSnapshot | null>;
  onDynamicStorageStartupState(
    params: StepvokeAgentWorkspaceTarget,
  ): Event<StepvokeAgentStorageStartupSnapshot>;
  initialize(params: StepvokeAgentWorkspaceTarget): Promise<StepvokeAgentInitializeResult>;
  /**
   * 同步 App 全局运行时偏好到所有已活动 workspace；不得为此启动空闲 Agent。
   */
  syncAppRuntimePreferences(preferences: StepvokeAgentAppRuntimePreferences): Promise<void>;
  /**
   * 动态工作流用户选择变化的信号（docs/dynamic-workflow/launch.md「The user's choice」）：Host 重新计算
   * 生效模式并串行重发 workspace/updateDynamicWorkflowPolicy。有本机设置权威的 Host 以设置文件为准；
   * desktop-attached remote Host 以传入值为准（缺席 = 跟随服务端）。不得为此启动空闲 Agent。
   */
  syncDynamicWorkflowUserMode(params: { mode?: DynamicWorkflowMode }): Promise<void>;
  getWorkspaceRuntimeIdentity(
    params: StepvokeAgentWorkspaceTarget,
  ): Promise<StepvokeAgentWorkspaceRuntimeIdentity>;
  createSession(params: StepvokeAgentCreateSessionParams): Promise<StepvokeSessionStateSnapshot>;
  resumeSession(params: StepvokeAgentResumeSessionParams): Promise<StepvokeSessionStateSnapshot>;
  /** 清空会话消息（可选：旧 wire/测试 double 可缺席）；运行中的会话返回 running 拒绝。 */
  clearSessionMessages?(
    params: StepvokeAgentClearSessionMessagesParams,
  ): Promise<StepvokeSessionClearMessagesResult>;
  listSessions(params: StepvokeAgentListSessionsParams): Promise<StepvokeSessionInfo[]>;
  listSessionSubagents(
    params: StepvokeAgentListSessionSubagentsParams,
  ): Promise<StepvokeSessionSubagentsResult>;
  getAppUsageStats(params: StepvokeAgentAppUsageParams): Promise<AppUsageSnapshot>;
  /** 项目数据删除前的测量：只读，用本机已有 runtime 或管理面进程，不为某个项目拉起 Agent。 */
  measureSessionData?(params: V4SessionDataParams): Promise<V4SessionDataMeasureResult>;
  /**
   * 彻底删除会话与目录记忆。workspace 已有 Agent 进程时交给它（它持有会话运行态，能判断运行中
   * 并释放已加载会话）；否则交给管理面进程。只用于本机。
   */
  purgeSessionData?(
    params: V4SessionDataParams & { workspace: StepvokeAgentWorkspaceTarget },
  ): Promise<V4SessionDataPurgeResult>;
  getTaskTokenUsage(
    params: StepvokeAgentTaskTokenUsageParams,
  ): Promise<StepvokeTaskTokenUsageResult>;
  readSession(params: StepvokeAgentReadSessionParams): Promise<StepvokeSessionStateSnapshot>;
  readSessionMessages(
    params: StepvokeAgentReadSessionMessagesParams,
  ): Promise<StepvokeMessageWithParts[]>;
  readSessionDebug(params: StepvokeAgentSessionTarget): Promise<SessionDebugSnapshot>;
  readSessionEvents(
    params: StepvokeAgentReadSessionEventsParams,
  ): Promise<StepvokeSessionEvent[]>;
  /**
   * 消息流看板只读聚合查询（2026-12-09，specs/message-flow-board.md §4.1）：窗口内跨会话
   * 消息/工具调用/轮边界/台账欠回复记录 → 流事件。可选（旧 wire/测试 double 可缺席）。
   */
  queryFlowEvents?(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    fromMs?: number;
    toMs?: number;
    limit?: number;
  }): Promise<FlowBoardQueryResult>;
  readWorkspacePresentation(
    params: StepvokeAgentReadWorkspacePresentationParams,
  ): Promise<StepvokeWorkspacePresentation>;
  /** 无 task/session 的 Settings 预信任；Agent 会重新发现并校验 canonical snapshot。 */
  grantWorkspaceHookTrust(
    params: StepvokeAgentGrantWorkspaceHookTrustParams,
  ): Promise<StepvokeWorkspaceHookTrustGrantResult>;
  setWorkspaceMcpTrust(
    params: WorkspaceMcpTrustDecision,
  ): Promise<StepvokeWorkspaceMcpTrustResult>;
  listMcpServerStatuses(
    params: StepvokeAgentListMcpServerStatusesParams,
  ): Promise<StepvokeMcpListResult>;
  listPlugins(params: StepvokeAgentPluginViewParams): Promise<StepvokePluginsListResult>;
  /**
   * Plugin 对话引用 catalog：session-scoped 只读投影。
   * 走 workspace 级 agent client（session 记录只存在于该进程），不走独立插件管理进程。
   */
  getPluginReferenceCatalog(
    params: StepvokeAgentPluginReferenceCatalogParams,
  ): Promise<StepvokePluginsReferenceCatalogResult>;
  /** Composer Skill 引用 catalog；带 sessionId 时读取该 runtime 的冻结快照。 */
  getSkillReferenceCatalog(
    params: StepvokeAgentSkillReferenceCatalogParams,
  ): Promise<StepvokeSkillsReferenceCatalogResult>;
  /** 插件 UI：读取插件 MCP 的 `ui://` 资源；走 session 所在 workspace agent 进程。 */
  openMcpUiInstance(
    params: import("../plugin-ui-bridge/contract.js").PluginUiPrepareSandboxParams & {
      accountContext?: string;
    },
  ): Promise<import("@stepvoke/shared/mcp-apps").McpAppInstance>;
  validateMcpUiInstance(
    params: import("../plugin-ui-bridge/contract.js").PluginUiPluginScope,
  ): Promise<void>;
  recycleMcpUiInstance(
    params: import("../plugin-ui-bridge/contract.js").PluginUiPluginScope,
  ): Promise<boolean>;
  closeMcpUiInstance(
    params: import("../plugin-ui-bridge/contract.js").PluginUiPluginScope,
  ): Promise<void>;
  readMcpResource(
    params: StepvokeAgentReadMcpResourceParams,
  ): Promise<StepvokeMcpReadResourceResult>;
  /** 插件 UI：UI 发起的工具调用；复用既有权限审批，不产生 transcript row。 */
  sampleMcpApp(
    params: import("../plugin-ui-bridge/samplingContract.js").PluginUiSamplingParams,
  ): Promise<import("@stepvoke/shared/mcp-apps").McpAppsSamplingResult>;
  cancelMcpAppSampling(
    params: import("../plugin-ui-bridge/samplingContract.js").PluginUiCancelSamplingParams,
  ): Promise<{ cancelled: boolean }>;
  callMcpToolForUi(
    params: StepvokeAgentCallMcpToolForUiParams,
  ): Promise<StepvokeMcpUiCallToolResult>;
  /** 插件 UI 取消带 callId 的进行中 UI 工具调用；agent 侧 abort 到 MCP client。 */
  cancelMcpToolCallForUi(
    params: StepvokeAgentCancelMcpToolCallForUiParams,
  ): Promise<StepvokeMcpUiCancelCallResult>;
  /** 插件 UI 页面发起的 `resources/read`，agent 侧限同插件服务器、8 MiB、mimeType 白名单。 */
  readMcpResourceForUi(
    params: StepvokeAgentReadMcpResourceForUiParams,
  ): Promise<StepvokeMcpUiReadResourceResult>;
  /** 插件 UI 页面发起的 resources/list、resources/templates/list、subscribe、unsubscribe 代理。 */
  listMcpResourcesForUi(
    params: StepvokeAgentListMcpResourcesForUiParams,
  ): Promise<StepvokeMcpUiListResourcesResult>;
  listMcpResourceTemplatesForUi(
    params: StepvokeAgentListMcpResourcesForUiParams,
  ): Promise<StepvokeMcpUiListResourceTemplatesResult>;
  subscribeMcpResourceForUi(
    params: StepvokeAgentMcpResourceSubscriptionForUiParams,
  ): Promise<void>;
  unsubscribeMcpResourceForUi(
    params: StepvokeAgentMcpResourceSubscriptionForUiParams,
  ): Promise<void>;
  /** App-Provided Tools：页面工具登记 / 注销与模型调用的认领 / 回传（信箱投递走 v4 live 增量）。 */
  registerAppToolsForUi(
    params: StepvokeAgentRegisterAppToolsForUiParams,
  ): Promise<StepvokeMcpUiRegisterAppToolsResult>;
  unregisterAppToolsForUi(
    params: StepvokeAgentAppToolInstanceForUiParams,
  ): Promise<StepvokeMcpUiUnregisterAppToolsResult>;
  claimAppToolCallForUi(
    params: StepvokeAgentAppToolCallForUiParams,
  ): Promise<StepvokeMcpUiAppToolAcceptedResult>;
  resolveAppToolCallForUi(
    params: StepvokeAgentResolveAppToolCallForUiParams,
  ): Promise<StepvokeMcpUiAppToolAcceptedResult>;
  /** 插件 UI 工作区级面板入口（已启用插件清单 `ui.surfaces[]`）。 */
  listPluginUiSurfaces(
    params: StepvokeAgentWorkspaceTarget,
  ): Promise<StepvokePluginsListUiSurfacesResult>;
  // 已保存工作流的 GUI 中枢：workspace 级、无会话，每次调用现扫 `<cwd>/.stepvoke/workflows/`。
  // 全局档传 `scope: "global"`：带 workspace 就用它当载体，不带则由 services 层自选本机载体运行时。
  listSavedWorkflows(
    params: StepvokeAgentListSavedWorkflowsParams,
  ): Promise<StepvokeWorkflowsListResult>;
  getSavedWorkflow(
    params: StepvokeAgentGetSavedWorkflowParams,
  ): Promise<StepvokeWorkflowsGetResult>;
  updateSavedWorkflowMeta(
    params: StepvokeAgentUpdateSavedWorkflowMetaParams,
  ): Promise<StepvokeWorkflowsUpdateMetaResult>;
  deleteSavedWorkflow(
    params: StepvokeAgentDeleteSavedWorkflowParams,
  ): Promise<StepvokeWorkflowsDeleteResult>;
  listSavedWorkflowRuns(
    params: StepvokeAgentListSavedWorkflowRunsParams,
  ): Promise<StepvokeWorkflowsRunsResult>;
  // 在项目档 / 全局档之间移动同名文件：
  // `workspace` 是载体（移到项目传目标项目、移到全局传源项目），`to` 是落点档；不覆盖已存在的目标。
  moveSavedWorkflow(
    params: StepvokeAgentMoveSavedWorkflowParams,
  ): Promise<StepvokeWorkflowsMoveResult>;
  // 完成卡的「直接保存」（docs/dynamic-workflow/transcript-and-notifications.md）：按 runId 从
  // journal 取这次 run 实际跑过的脚本落盘，不经模型回合。两者都必带 workspace（journal 在那里）。
  saveSavedWorkflowFromRun(
    params: StepvokeAgentSaveSavedWorkflowFromRunParams,
  ): Promise<StepvokeWorkflowsSaveResult>;
  /** 这次 run 对应哪个已保存工作流（推导，不记忆）；顺带回 run 的实参供「再次运行」预填。 */
  findSavedWorkflowForRun(
    params: StepvokeAgentFindSavedWorkflowForRunParams,
  ): Promise<StepvokeWorkflowsForRunResult>;
  resolveSuggestedPluginReference(
    params: StepvokeAgentResolveSuggestedPluginReferenceParams,
  ): Promise<import("@stepvoke/shared").StepvokePluginsResolveSuggestedReferenceResult>;
  /** 推荐项 Plugin 首次本地检查缺失后的 operation-scoped 刷新进度。 */
  onDynamicPluginOperationProgress(
    operationId: string,
  ): Event<StepvokePluginOperationProgressNotification>;
  getPluginsOverview(
    params: StepvokeAgentPluginViewParams,
  ): Promise<StepvokePluginsOverviewResult>;
  /**
   * 资源管理器：枚举本 Host 内全部本地 Agent 进程（含 plugin / mcp-status 泳道），
   * 并向每个存活 runtime 请求 `process/childProcesses`；单个 runtime 失败只让它的 children 为空。
   */
  collectLocalRuntimeChildProcesses(
    signal?: AbortSignal,
  ): Promise<StepvokeAgentLocalRuntimeChildProcesses[]>;
  addPluginMarketplace(
    params: StepvokeAgentAddPluginMarketplaceParams,
  ): Promise<StepvokePluginsMarketplaceMutationResult>;
  removePluginMarketplace(
    params: StepvokeAgentRemovePluginMarketplaceParams,
  ): Promise<StepvokePluginsMarketplaceMutationResult>;
  updatePluginMarketplace(
    params: StepvokeAgentUpdatePluginMarketplaceParams,
  ): Promise<StepvokePluginsMarketplaceMutationResult>;
  installPlugin(params: StepvokeAgentInstallPluginParams): Promise<StepvokePluginsInstallResult>;
  cancelPluginOperation(
    params: StepvokeAgentCancelPluginOperationParams,
  ): Promise<StepvokePluginsCancelOperationResult>;
  uninstallPlugin(
    params: StepvokeAgentUninstallPluginParams,
  ): Promise<StepvokePluginsUninstallResult>;
  updatePlugin(params: StepvokeAgentUpdatePluginParams): Promise<StepvokePluginsInstallResult>;
  restoreBuiltinPlugin(
    params: StepvokeAgentRestoreBuiltinPluginParams,
  ): Promise<StepvokePluginsRestoreBuiltinResult>;
  configurePlugin(
    params: StepvokeAgentConfigurePluginParams,
  ): Promise<StepvokePluginsConfigureResult>;
  resetPluginConfig(
    params: StepvokeAgentResetPluginConfigParams,
  ): Promise<StepvokePluginsConfigureResult>;
  validatePlugin(
    params: StepvokeAgentValidatePluginParams,
  ): Promise<StepvokePluginsValidateResult>;
  describePlugin(
    params: StepvokeAgentDescribePluginParams,
  ): Promise<StepvokePluginsDescribeResult>;
  setPluginEnabled(
    params: StepvokeAgentSetPluginEnabledParams,
  ): Promise<StepvokePluginsSetEnabledResult>;
  // ---- 定时任务(automation)管理 ----
  listAutomations(params: StepvokeAgentWorkspaceTarget): Promise<StepvokeAutomation[]>;
  listAllAutomations(): Promise<StepvokeAutomation[]>;
  createAutomation(params: StepvokeAgentCreateAutomationParams): Promise<StepvokeAutomation>;
  updateAutomation(
    params: StepvokeAgentUpdateAutomationParams,
  ): Promise<StepvokeAutomation | null>;
  deleteAutomation(params: StepvokeAgentAutomationIdParams): Promise<void>;
  setAutomationEnabled(params: StepvokeAgentSetAutomationEnabledParams): Promise<void>;
  restartAutomation(params: StepvokeAgentAutomationIdParams): Promise<void>;
  runAutomationNow(
    params: StepvokeAgentAutomationIdParams,
  ): Promise<StepvokeAgentRunAutomationNowResult>;
  listAutomationRuns(params: StepvokeAgentAutomationIdParams): Promise<StepvokeAutomationRun[]>;
  deleteAutomationRun(params: StepvokeAgentDeleteAutomationRunParams): Promise<void>;
  generateWorkspaceText(
    params: StepvokeAgentGenerateWorkspaceTextParams,
  ): Promise<StepvokeWorkspaceGenerateTextResult>;
  testModelConnectivity(
    params: StepvokeAgentTestModelConnectivityParams,
  ): Promise<StepvokeProviderTestModelConnectivityResult>;
  /**
   * @deprecated：send 主路径已收敛 v4 sendText 命令。仅剩两个消费点——
   * adapter 带附件输入回退（待附件命令面落地后移除）与 stepvokeSessionService
   * pass-through；新代码禁止回用。
   */
  sendPrompt(params: StepvokeAgentSendPromptParams): Promise<StepvokeSessionSendResult>;
  compactSession(params: StepvokeAgentCompactParams): Promise<StepvokeSessionCompactResult>;
  goalSession(params: StepvokeAgentGoalParams): Promise<StepvokeSessionGoalResult>;
  closeSession(
    params: StepvokeAgentSessionTarget & { expectedPersistence?: "deferred" | "immediate" },
  ): Promise<boolean>;
  setModel(params: StepvokeAgentSetModelParams): Promise<StepvokeSessionStateSnapshot>;
  setThoughtLevel(
    params: StepvokeAgentSetThoughtLevelParams,
  ): Promise<StepvokeSessionStateSnapshot>;
  setMode(params: StepvokeAgentSetModeParams): Promise<StepvokeSessionStateSnapshot>;
  respondProviderRuntimeHeaders(
    params: StepvokeAgentRespondProviderRuntimeHeadersParams,
  ): Promise<void>;
  respondSessionRuntimePreferences(
    params: StepvokeAgentRespondSessionRuntimePreferencesParams,
  ): Promise<void>;
  /**
   * v4 UI 的 Start Plan runtime-auth bridge 只需要本地 pending request 事件，
   * 不能为此额外打开旧 `session/subscribe`，否则会把旧 replay/continuous 读路径
   * 重新带回 v4 pane。
   */
  onDynamicProviderRuntimeHeadersRequest(
    params: StepvokeAgentSessionTarget,
  ): Event<StepvokeAgentProviderRuntimeHeadersRequest>;
  /**
   * Start Plan runtime headers 的 workspace 级订阅入口（生产应答方使用）。
   * Bug 原因（2026-08-16 web 远控卡死）：session 级入口只随桌面 pane 挂载订阅，
   * web 远控新建会话在桌面没有 pane、web 端无应答方，请求校验请求滞留 pending，
   * 任务永久「工作中」。桌面窗口用本入口为每个打开的 workspace tab 维持常驻应答方；
   * 订阅时先注册 live listener 再按 workspaceKey 前缀补投 pending，与 session 级同语义。
   */
  onDynamicWorkspaceProviderRuntimeHeadersRequest(
    params: StepvokeAgentWorkspaceTarget,
  ): Event<StepvokeAgentProviderRuntimeHeadersRequest>;
  /** 只投递本 workspace 的校验取消，不属于 conversation stream。 */
  onDynamicWorkspaceProviderRuntimeHeadersCancelled(
    params: StepvokeAgentWorkspaceTarget,
  ): Event<StepvokeProviderRuntimeHeadersCancelled>;
  onDynamicSessionRuntimePreferencesRequest(): Event<StepvokeAgentSessionRuntimePreferencesRequest>;
  /**
   * CLI 进程级资源样本，带 services 打的 lane 标签（CLI 自己不知道 lane）。
   * 使用 dynamic event 避免 RPC 服务在无人订阅时缓冲周期事件；
   * 该事件不属于 session/conversation continuous 或 replayable 状态。
   */
  onDynamicProcessResourceSample(): Event<AgentLaneResourceSample>;
  /** MCP 进程生命周期与低频内存事件，仅供可信 Host relay 上报 ARMS。 */
  /** 仅 trusted Host relay 订阅；手机统计不依赖 renderer 生命周期。 */
  onDynamicRemoteConversationTelemetry(): Event<RemoteConversationTelemetryEvent>;

  onDynamicMcpTelemetry(): Event<StepvokeMcpTelemetryEvent>;
  /** MCP 进程树资源事实，只供可信 Host 汇总上报。 */
  onDynamicMcpResourceSamples(): Event<StepvokeMcpResourceSample[]>;
  /** Bash 完成事实，仅可信 Host 资源旁路订阅。 */
  onDynamicToolExecResource(): Event<StepvokeToolExecResource>;
  /**
   * @deprecated 旧协议订阅面（session/subscribe + session/event + state.updated）。
   * task-index syncer 已迁 v4 sessions-index/workspace-config 帧；
   * 仅剩 stepvokeTaskServiceAdapter.onDynamicTaskEvent（replayable 读路径）消费。
   * 写路径已收敛 v4 命令面；本订阅是读路径投影源。
   */
  onDynamicSessionEvent(
    params: StepvokeAgentSessionSubscribeParams,
  ): Event<StepvokeAgentServiceEvent>;
  // ── v4 conversation 通道（竖切）──
  /** RPC attachment 建立后先读取 host 可信 hello。 */
  helloConversationV4(): Promise<HelloMessage>;
  /** hello 校验后回送 clientHello；metadata 不能覆盖 connection mode/profile。 */
  initializeConversationV4(clientHello: ClientHello): Promise<void>;
  /** 仅供 trusted host relay/facade；terminal RPC caller 必须被 connection scope 拒绝。 */
  setConnectionFlowStateV4(params: StepvokeAgentConnectionFlowParams): Promise<void>;
  subscribeConversationV4(
    params: StepvokeAgentConversationSubscribeParams,
  ): Promise<V4ConversationSubscribeResult>;
  resyncConversationV4(
    params: StepvokeAgentConversationResyncParams,
  ): Promise<V4ConversationResyncResult>;
  unsubscribeConversationV4(params: StepvokeAgentConversationUnsubscribeParams): Promise<void>;
  /** rows/range 行分页 query（loadOlder 游标向上补历史）。 */
  conversationRowsRangeV4(
    params: StepvokeAgentConversationRowsRangeParams,
  ): Promise<V4ConversationRowsRangeResult>;
  conversationPlansV4(
    params: StepvokeAgentConversationPlansParams,
  ): Promise<V4ConversationPlansResult>;
  /** 输入预测：只读、无状态；Host 开关关闭 / 无运行时 / 失败一律回空结果，不抛错。 */
  conversationInputPredictionV4(
    params: StepvokeAgentConversationInputPredictionParams,
  ): Promise<V4ConversationInputPredictionResult>;
  /** workflow run 事件日志分页；与 plans 同族（只读、无状态、超时重发安全）。 */
  conversationWorkflowRunEventsV4(
    params: StepvokeAgentConversationWorkflowRunEventsParams,
  ): Promise<V4ConversationWorkflowRunEventsResult>;
  /** workflow run 枚举；journal-backed 的重启后发现面。 */
  conversationWorkflowRunsV4(
    params: StepvokeAgentConversationWorkflowRunsParams,
  ): Promise<V4ConversationWorkflowRunsResult>;
  /** workflow run 的用户面产物清单；与 plans 同族（只读、无状态、超时重发安全）。 */
  conversationWorkflowRunArtifactsV4(
    params: StepvokeAgentConversationWorkflowRunArtifactsParams,
  ): Promise<V4ConversationWorkflowRunArtifactsResult>;
  /** 预置看板的条目分页；hook 以 itemCount 变化为信号增量拉取。 */
  conversationWorkflowRunArtifactDataV4(
    params: StepvokeAgentConversationWorkflowRunArtifactDataParams,
  ): Promise<V4ConversationWorkflowRunArtifactDataResult>;
  /** 内容产物的字节，一次一块；授权在 CLI 侧（journal 行才是取字节的依据）。 */
  conversationWorkflowRunArtifactReadV4(
    params: StepvokeAgentConversationWorkflowRunArtifactReadParams,
  ): Promise<V4ConversationWorkflowRunArtifactReadResult>;
  /** dwf 工作区 transcript 的清单。 */
  conversationWorkflowRunWorkspaceV4(
    params: StepvokeAgentConversationWorkflowRunWorkspaceParams,
  ): Promise<V4ConversationWorkflowRunWorkspaceResult>;
  /** 一个工作区节点的有界正文。 */
  conversationWorkflowRunNodeResultV4(
    params: StepvokeAgentConversationWorkflowRunNodeResultParams,
  ): Promise<V4ConversationWorkflowRunNodeResultResult>;
  backgroundBashOutputV4(
    params: StepvokeAgentBackgroundBashOutputParams,
  ): Promise<BackgroundBashOutputResult>;
  conversationFileChangesV4(
    params: StepvokeAgentConversationFileChangesParams,
  ): Promise<V4ConversationFileChangesResult>;
  conversationFileRewindPreviewV4(
    params: StepvokeAgentConversationFileRewindPreviewParams,
  ): Promise<V4ConversationFileRewindPreviewResult>;
  sendConversationCommandV4(params: StepvokeAgentConversationCommandParams): Promise<CommandAck>;
  queryConversationCommandsV4(
    params: StepvokeAgentCommandsQueryParams,
  ): Promise<CommandsQueryResult>;
  attachmentBeginV4(params: StepvokeAgentAttachmentBeginParams): Promise<V4AttachmentBeginResult>;
  attachmentChunkV4(params: StepvokeAgentAttachmentChunkParams): Promise<V4AttachmentChunkResult>;
  attachmentCommitV4(
    params: StepvokeAgentAttachmentTerminalParams,
  ): Promise<V4AttachmentCommitResult>;
  attachmentAbortV4(params: StepvokeAgentAttachmentTerminalParams): Promise<void>;
  /** Desktop local 已发送视频 source query；远端与 Web 返回 chunked。 */
  attachmentPreviewSourceV4(
    params: StepvokeAgentAttachmentPreviewSourceParams,
  ): Promise<V4AttachmentPreviewSourceResult>;
  /** 已发送 image/video 只读分块查询；connection scope 注入可信 workspace 连接。 */
  attachmentReadV4(params: StepvokeAgentAttachmentReadParams): Promise<V4AttachmentReadResult>;
  /** Share 读取 userInput 附件，允许 text/plain 等非媒体类型。 */
  conversationAttachmentReadV4(
    params: StepvokeAgentConversationAttachmentReadParams,
  ): Promise<V4ConversationAttachmentReadResult>;
  /** Share 选择阶段只读 userInput 附件元数据，不读取完整内容。 */
  conversationAttachmentStatV4(
    params: StepvokeAgentConversationAttachmentStatParams,
  ): Promise<V4ConversationAttachmentStatResult>;
  getSessionLifecycle(
    params: StepvokeAgentSessionTarget,
  ): Promise<import("@stepvoke/shared").SessionLifecycleSnapshot | null>;
  ensureSessionReady(params: StepvokeAgentSessionTarget): Promise<void>;
  stopSessionRuntime(params: StepvokeAgentSessionTarget): Promise<void>;
  restartSessionRuntime(params: StepvokeAgentSessionTarget): Promise<void>;
  /** 独立于可被释放的 conversation publisher 的生命周期事实。 */
  onDynamicSessionLifecycle(
    params: StepvokeAgentWorkspaceTarget,
  ): Event<import("@stepvoke/shared").SessionLifecycleSnapshot>;
  /** workspace 级下行帧流（v4/conversation/frame），renderer 侧按 topic 自行路由。 */
  onDynamicConversationFrame(
    params: StepvokeAgentWorkspaceTarget,
  ): Event<ConversationTopicWireCandidate>;
  /** workspace 级 live telemetry 事实；connection facade 仅向可信 desktop-continuous 下游暴露。 */
  onDynamicLocalTtftFacts(
    params: StepvokeAgentWorkspaceTarget,
  ): Event<import("@stepvoke/shared").LocalTtftFacts>;
  onDynamicConversationTelemetryFact(
    params: StepvokeAgentWorkspaceTarget,
  ): Event<ConversationTelemetryFact>;
  /** Host 消费驻留 CLI 的闲时生命周期；不参与聊天快照恢复。 */
  onDynamicOffPeakLifecycle(
    params: StepvokeAgentWorkspaceTarget,
  ): Event<import("@stepvoke/shared").OffPeakLifecycleNotification>;
  controlOffPeakExecutionV4(
    params: StepvokeAgentWorkspaceTarget & {
      control: import("@stepvoke/shared").OffPeakControlParams;
    },
  ): Promise<import("@stepvoke/shared").OffPeakControlResult>;
  /** 当前窗口全部本地 live task 的 CUA 权限观察；历史、远程与 replayable 不在此事件面。 */
  onDynamicCuaPermissionObservation(): Event<StepvokeAgentCuaPermissionObservation>;
  /** 本地桌面窗口创建插件页面，不依赖 conversation 订阅。 */
  onDynamicPluginUiToolResult(): Event<
    PluginUiToolResultNotification & { workspacePath: string; workspaceIdentity?: string }
  >;
  /** 只读 CLI 持久事实；不恢复会话运行实例。旧远端可以不提供此能力。 */
  reconcileSessionsIndexV4?(
    params: StepvokeAgentWorkspaceTarget & { sessionIds: string[] },
  ): Promise<SessionsIndexReconcileResult>;
  // ── M5 sessions-index 通道（列表活性）──
  subscribeSessionsIndexV4(
    params: StepvokeAgentSessionsIndexSubscribeParams,
  ): Promise<V4SessionsIndexSubscribeResult>;
  resyncSessionsIndexV4(
    params: StepvokeAgentConversationResyncParams,
  ): Promise<V4ConversationResyncResult>;
  unsubscribeSessionsIndexV4(params: StepvokeAgentConversationUnsubscribeParams): Promise<void>;
  /** workspace 级 sessions-index 下行帧流（与 conversation 同一通知，按 topic 前缀分流）。 */
  onDynamicSessionsIndexFrame(
    params: StepvokeAgentWorkspaceTarget,
  ): Event<SessionsIndexTopicWireCandidate>;
  // ── workspace-config 通道（配置目录活性；task-index syncer 消费）──
  subscribeWorkspaceConfigV4(
    params: StepvokeAgentWorkspaceConfigSubscribeParams,
  ): Promise<V4WorkspaceConfigSubscribeResult>;
  resyncWorkspaceConfigV4(
    params: StepvokeAgentConversationResyncParams,
  ): Promise<V4ConversationResyncResult>;
  unsubscribeWorkspaceConfigV4(params: StepvokeAgentConversationUnsubscribeParams): Promise<void>;
  /** workspace 级 workspace-config 下行帧流（与 conversation 同一通知，按 topic 前缀分流）。 */
  onDynamicWorkspaceConfigFrame(
    params: StepvokeAgentWorkspaceTarget,
  ): Event<WorkspaceConfigTopicWireCandidate>;
  /**
   * （CLI 重连重订）：agent 进程换代通知（超时回收/崩溃后重新拉起）。
   * v4 订阅活在 CLI 进程内存，进程换代即失效；订阅方（task-index syncer 等）
   * 收到后必须对该 workspaceKey 重发 subscribe，否则帧流静默中断。
   */
  onAgentRuntimeRestarted(listener: (event: { workspaceKey: string }) => void): IDisposable;
  /**
   * Agent client 在 service 内完成登记后发布 available，当前 client 关闭后发布 unavailable。
   * 这是被动 observer attach/detach 的唯一生命周期信号，不表达用户使用租约。
   */
  onAgentRuntimeLifecycle?: (
    listener: (event: StepvokeAgentRuntimeLifecycleEvent) => void,
  ) => IDisposable;
  /** 当前 desktop-local CUA turn 是否仍在执行，用于 Helper recovery 避免中途回收 Agent。 */
  hasActiveCuaOperationTurn(): boolean;
  disposeWorkspace(
    params: StepvokeAgentWorkspaceTarget & { releasePreparation?: boolean },
  ): Promise<void>;
  disposeAll(): void;
}

export const IStepvokeAgentService = createServiceDescriptor<IStepvokeAgentService>(
  ServiceChannels.StepvokeAgent,
);
