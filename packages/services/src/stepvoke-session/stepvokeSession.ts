import { ServiceChannels } from "@stepvoke/shared";
import type {
  TraceId,
  StepvokeAgentMcpServer,
  StepvokeDeliveryKind,
  StepvokeMessageWithParts,
  ModelSelection,
  StepvokePermissionRequestParams,
  StepvokeProviderRuntimeHeadersRequestParams,
  StepvokeUserInputRequestParams,
  StepvokeUserInputResponse,
  StepvokeSessionInfo,
  StepvokeSessionImportHistory,
  StepvokeSessionEvent,
  StepvokeSessionMode,
  StepvokeSessionPersistence,
  StepvokeSessionStateSnapshot,
  StepvokeStateUpdatedNotification,
  StepvokeWorkspacePresentation,
} from "@stepvoke/shared";
import { createServiceDescriptor } from "#src/descriptors.js";
import type { ProviderRuntimeHeadersUiResponse } from "#src/stepvoke-agent/stepvokeAgent.js";

export interface StepvokeSessionWorkspaceTarget {
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
}

export type StepvokeSessionReadWorkspacePresentationParams = StepvokeSessionWorkspaceTarget;

export interface StepvokeTaskTarget extends StepvokeSessionWorkspaceTarget {
  sessionId: string;
}

export interface StepvokeSessionCreateParams extends StepvokeSessionWorkspaceTarget {
  /** 仅导入事务使用的预分配 ID；普通新会话继续由 Agent 分配。 */
  sessionId?: string;
  sessionTraceId?: TraceId;
  parentSessionId?: string;
  mode?: StepvokeSessionMode;
  model?: ModelSelection;
  persistence?: StepvokeSessionPersistence;
  thoughtLevel?: string;
  mcpServers?: StepvokeAgentMcpServer[];
  importedHistory?: StepvokeSessionImportHistory;
}

export interface StepvokeSessionResumeParams extends StepvokeTaskTarget {
  model?: ModelSelection;
  thoughtLevel?: string;
  mcpServers?: StepvokeAgentMcpServer[];
  /**
   * 默认广播 resume 得到的历史快照，并让 shadow 订阅请求初始 snapshot。
   * 续聊发送前的 runtime 预恢复会关闭它，避免旧终态快照覆盖本地已开始的新输入运行态。
   */
  broadcastSnapshot?: boolean;
}

export interface StepvokeSessionListParams extends StepvokeSessionWorkspaceTarget {
  limit?: number;
}

export interface StepvokeSessionReadParams extends StepvokeTaskTarget {
  deliveryKind?: StepvokeDeliveryKind;
  messageLimit?: number;
  afterSeq?: number;
}

export interface StepvokeSessionMessagesParams extends StepvokeTaskTarget {
  afterMessageId?: string;
  limit?: number;
}

export interface StepvokeSessionEventsParams extends StepvokeTaskTarget {
  afterSeq?: number;
  limit?: number;
}

export interface StepvokeSessionSetModelParams extends StepvokeTaskTarget {
  model: ModelSelection;
  expectedRevision?: number;
  persistAsWorkspaceLastUsed?: boolean;
}

export interface StepvokeSessionSetThoughtLevelParams extends StepvokeTaskTarget {
  thoughtLevel?: string;
  expectedRevision?: number;
  persistAsWorkspaceLastUsed?: boolean;
}

export interface StepvokeSessionSetModeParams extends StepvokeTaskTarget {
  mode: StepvokeSessionMode;
  expectedRevision?: number;
}

export interface StepvokeSessionRespondProviderRuntimeHeadersParams extends StepvokeTaskTarget {
  requestId: string;
  response: ProviderRuntimeHeadersUiResponse;
}

export interface StepvokeSessionSubscribeParams extends StepvokeTaskTarget {
  deliveryKind: StepvokeDeliveryKind;
  afterSeq?: number;
  includeSnapshot?: boolean;
  eventCoalescing?: {
    mode: "background-summary";
    intervalMs?: number;
  };
}

export type StepvokeSessionServiceEvent =
  | { type: "session.event"; event: StepvokeSessionEvent }
  | { type: "state.updated"; notification: StepvokeStateUpdatedNotification }
  | { type: "permission.request"; request: StepvokePermissionRequestParams }
  | { type: "userInput.request"; request: StepvokeUserInputRequestParams }
  | {
      type: "userInput.response";
      requestId: string;
      response: StepvokeUserInputResponse;
    }
  | {
      type: "providerRuntimeHeaders.request";
      request: StepvokeProviderRuntimeHeadersRequestParams;
    }
  | { type: "snapshot"; snapshot: StepvokeSessionStateSnapshot };

export interface StepvokeSessionInitializeResult {
  available: boolean;
  workspaceKey: string;
  protocolName?: string;
  protocolVersion?: number;
  transportKind?: "stdio" | "websocket";
  reason?: string;
  reasonCode?: "provider_not_ready";
}

export interface StepvokeSessionWorkspaceRuntimeIdentity {
  generation: number;
  identity: string;
  processId?: number;
  workspaceKey: string;
}

export interface IStepvokeSessionService {
  initializeWorkspace(
    params: StepvokeSessionWorkspaceTarget,
  ): Promise<StepvokeSessionInitializeResult>;
  getWorkspaceRuntimeIdentity(
    params: StepvokeSessionWorkspaceTarget,
  ): Promise<StepvokeSessionWorkspaceRuntimeIdentity>;
  readWorkspacePresentation(
    params: StepvokeSessionReadWorkspacePresentationParams,
  ): Promise<StepvokeWorkspacePresentation>;
  createSession(params: StepvokeSessionCreateParams): Promise<StepvokeSessionStateSnapshot>;
  resumeSession(params: StepvokeSessionResumeParams): Promise<StepvokeSessionStateSnapshot>;
  listSessions(params: StepvokeSessionListParams): Promise<StepvokeSessionInfo[]>;
  readSession(params: StepvokeSessionReadParams): Promise<StepvokeSessionStateSnapshot>;
  readSessionMessages(params: StepvokeSessionMessagesParams): Promise<StepvokeMessageWithParts[]>;
  readSessionEvents(params: StepvokeSessionEventsParams): Promise<StepvokeSessionEvent[]>;
  promoteDeferredDraftSession(params: StepvokeTaskTarget): Promise<void>;
  closeSession(params: StepvokeTaskTarget): Promise<void>;
  closeDeferredDraftSession(params: StepvokeTaskTarget): Promise<boolean>;
  setModel(params: StepvokeSessionSetModelParams): Promise<StepvokeSessionStateSnapshot>;
  setThoughtLevel(
    params: StepvokeSessionSetThoughtLevelParams,
  ): Promise<StepvokeSessionStateSnapshot>;
  setMode(params: StepvokeSessionSetModeParams): Promise<StepvokeSessionStateSnapshot>;
  respondProviderRuntimeHeaders(
    params: StepvokeSessionRespondProviderRuntimeHeadersParams,
  ): Promise<void>;
  // M5 删波次 2：onDynamicSessionEvent（旧 session/subscribe 词表的 renderer 订阅面）
  // 已删除——v4 UI 走 agentService 的 conversation/sessions-index 帧通道，
  // 该方法在 renderer 侧已无任何调用者（grep packages/ui packages/desktop 为零）。
}

export const IStepvokeSessionService = createServiceDescriptor<IStepvokeSessionService>(
  ServiceChannels.StepvokeSession,
);
