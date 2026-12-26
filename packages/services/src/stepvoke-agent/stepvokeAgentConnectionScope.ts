/* eslint-disable max-lines -- 三类 V4 topic 的同构 connection ownership 生命周期集中在单一 facade。 */
// V4 connection-scoped service facade：每个 RPC attachment 独立持有 subscription
// ownership；base service 仍只转发 CLI 事实，不在 host/main/relay 复制业务状态。
import { Emitter, Event as RpcEvent, type Event, type IDisposable } from "@stepvoke/rpc";
import {
  sanitizeSystemStatusName,
  systemStatusPayloadSchema,
  type PersonPrincipal,
  type SystemStatusPayload,
} from "@stepvoke/shared";
import {
  V4_WIRE_PROTOCOL_VERSION,
  clientHelloSchema,
  clientSupportsWorkflowRunDeltas,
  conversationTopic,
  sessionsIndexTopic,
  workspaceConfigTopic,
  type CommandAck,
  type ConversationTopicWireCandidate,
  type HelloMessage,
  type SessionsIndexTopicWireCandidate,
  type V4ConnectionFlowState,
  type WorkspaceConfigTopicWireCandidate,
} from "@stepvoke/shared/stepvoke-protocol-v4";
import type {
  IStepvokeAgentService,
  StepvokeAgentConversationResyncParams,
  StepvokeAgentConversationUnsubscribeParams,
  StepvokeAgentRuntimePolicy,
  StepvokeAgentWorkspaceTarget,
} from "./stepvokeAgent.js";
import type { MemberSendTargetResolution } from "../session/partnerSessionDirectoryContract.js";
import { isRemoteInputPredictionEnabled } from "./inputPredictionSwitch.js";

export type StepvokeAgentV4ClientMode = "desktop-continuous" | "web-remote-replayable";

export interface StepvokeAgentV4ConnectionContext {
  connectionId: string;
  clientMode: StepvokeAgentV4ClientMode;
  role?: "terminal-client" | "trusted-host-relay";
  /**
   * 连接携带的人类主体（2026-12-11 多用户批 1，specs/multi-user.md §5.2）：由 host 按
   * 鉴权结果写入（批 1 本机/手机恒 owner），与 connectionId/clientMode 同族——经
   * withTrustedConnection 清写进可信 carrier，UI 入参里的同名字段一律被清掉，客户端
   * 不可伪造。sendText/createSession 首输入在门面处按它盖印 <system-status> 人类身份。
   * 缺席（如独立 server 共享令牌连接）= 不盖印，行为与旧版一致。
   */
  principal?: PersonPrincipal;
  /**
   * 这条连接的 clientHello 声明了认得 `workflowRun.*` 键级增量。与 `clientMode` 同族：
   * 由本 facade 从握手事实写出，订阅入参里的同名字段一律被清掉——一个客户端认不认得增量
   * 是**连接**的事实，不是某一次订阅可以自选的口味。缺席 = 按旧消费者处理。
   */
  workflowRunDeltas?: boolean;
  historyFirst?: boolean;
}

const TRUSTED_CONNECTION_FIELD = "__stepvokeTrustedV4Connection";
const TRUSTED_UNSUBSCRIBE_ROUTE_FIELD = "__stepvokeTrustedV4UnsubscribeRoute";

type TrustedConnectionCarrier = {
  [TRUSTED_CONNECTION_FIELD]?: StepvokeAgentV4ConnectionContext;
};

export interface TrustedStepvokeAgentV4UnsubscribeRoute {
  topic: string;
  connectionId: string;
}

type TrustedUnsubscribeRouteCarrier = {
  [TRUSTED_UNSUBSCRIBE_ROUTE_FIELD]?: TrustedStepvokeAgentV4UnsubscribeRoute;
};

export function readTrustedStepvokeAgentV4UnsubscribeRoute(
  value: unknown,
): TrustedStepvokeAgentV4UnsubscribeRoute | null {
  if (typeof value !== "object" || value === null) return null;
  const route = (value as TrustedUnsubscribeRouteCarrier)[TRUSTED_UNSUBSCRIBE_ROUTE_FIELD];
  if (!route || typeof route.topic !== "string" || typeof route.connectionId !== "string") {
    return null;
  }
  return route;
}

/**
 * 该字段只在 host facade → base/remote service proxy 之间传递；facade 会覆盖所有
 * UI 入参中的同名字段，因此 renderer/mobile 不能伪造可信连接模式。
 */
export function readTrustedStepvokeAgentV4Connection(
  value: unknown,
): StepvokeAgentV4ConnectionContext | null {
  if (typeof value !== "object" || value === null) return null;
  const context = (value as TrustedConnectionCarrier)[TRUSTED_CONNECTION_FIELD];
  if (!context || typeof context.connectionId !== "string") return null;
  if (
    context.clientMode !== "desktop-continuous" &&
    context.clientMode !== "web-remote-replayable"
  ) {
    return null;
  }
  return {
    connectionId: context.connectionId,
    clientMode: context.clientMode,
    // 只认 true：缺席与 false 都是「旧消费者」，键在场与否是下游读端的判据。
    ...(context.workflowRunDeltas === true ? { workflowRunDeltas: true } : {}),
    ...(context.historyFirst === true ? { historyFirst: true } : {}),
    // principal 是 host 写入的可信事实，随 carrier 只读透传；客户端入参里的同名字段
    // 由 withTrustedConnection 清掉（伪造面与 clientMode 同规则）。
    ...(context.principal ? { principal: context.principal } : {}),
  };
}

function withTrustedConnection<T extends object>(
  value: T,
  context: StepvokeAgentV4ConnectionContext,
): T {
  const forwarded: Record<string, unknown> = {
    ...(value as unknown as Record<string, unknown>),
  };
  // 共享 service 暴露在多个 RPC port 上时，调用方曾能传 profile，且所有
  // port 共用 workspace fan-out。facade 必须先清掉所有可伪造字段，再写 host 真值。
  delete forwarded[TRUSTED_CONNECTION_FIELD];
  delete forwarded["connectionId"];
  delete forwarded["clientMode"];
  delete forwarded["deliveryProfile"];
  delete forwarded["subscriberScope"];
  // 人类主体（specs/multi-user.md §5.2）：与 clientMode 同族的可信位——只认 host
  // carrier 注入值，调用方顶层传入一律清掉。
  delete forwarded["principal"];
  // 与 clientMode 同族的可信位：UI 面的 subscribe 不能自己挑增量编码。
  delete forwarded["workflowRunDeltas"];
  delete forwarded["historyFirst"];
  forwarded[TRUSTED_CONNECTION_FIELD] = context;
  return forwarded as T;
}

function withTrustedUnsubscribeRoute<T extends object>(
  value: T,
  route: TrustedStepvokeAgentV4UnsubscribeRoute,
): T {
  const forwarded = {
    ...(value as unknown as Record<string, unknown>),
  };
  delete forwarded[TRUSTED_UNSUBSCRIBE_ROUTE_FIELD];
  forwarded[TRUSTED_UNSUBSCRIBE_ROUTE_FIELD] = route;
  return forwarded as T;
}

function workspaceKey(target: StepvokeAgentWorkspaceTarget): string {
  return target.workspaceIdentity?.trim() || target.workspacePath;
}

/**
 * 多用户人类身份盖印（2026-12-11 批 1，specs/multi-user.md §5.4）：host 连接门面在命令
 * 进入 base service 前，为「真实用户输入」补 `<system-status>` 人类身份——sendText
 * 缺 systemStatus 时、createSession.firstInput 缺 systemStatus 时。规则：
 * - 只认 host 按连接注入的 principal；调用方传入的 systemStatus 原样保留（agent 投递/
 *   触发器链路自带来源身份，不得覆盖——真实用户输入按契约不携带 systemStatus）；
 * - 仅 terminal-client（终端 UI 连接）盖印；trusted-host-relay 只搬运下游命令，下游
 *   host 的 attachment 自行盖印；
 * - principal 缺席（如独立 server 共享令牌连接）不盖印，行为与旧版一致。
 */
function stampPrincipalOnUserCommandEnvelope<T extends { type: string; payload: unknown }>(
  envelope: T,
  principal: PersonPrincipal | undefined,
): T {
  if (!principal) return envelope;
  const systemStatus: SystemStatusPayload = {
    sender: "user",
    userId: principal.personId,
    userRole: principal.role,
    ...(principal.displayName
      ? { senderName: sanitizeSystemStatusName(principal.displayName) }
      : {}),
  };
  if (envelope.type === "sendText") {
    const payload = envelope.payload as { systemStatus?: SystemStatusPayload };
    if (payload.systemStatus) return envelope;
    return { ...envelope, payload: { ...payload, systemStatus } } as T;
  }
  if (envelope.type === "createSession") {
    const payload = envelope.payload as {
      firstInput?: { systemStatus?: SystemStatusPayload };
    };
    if (!payload.firstInput || payload.firstInput.systemStatus) return envelope;
    return {
      ...envelope,
      payload: { ...payload, firstInput: { ...payload.firstInput, systemStatus } },
    } as T;
  }
  return envelope;
}

function workspaceTarget(target: StepvokeAgentWorkspaceTarget): StepvokeAgentWorkspaceTarget {
  return {
    workspacePath: target.workspacePath,
    ...(target.workspaceIdentity ? { workspaceIdentity: target.workspaceIdentity } : {}),
  };
}

/**
 * 分管合伙人身份注入（2026-12-13 二轮裁决，specs/partner-agents.md §5）：成员连接的
 * v4 createSession 补 agentIdentity（host 真值——调用方传入一律覆盖）；已有既有会话
 * （existingSessionId 在场）不注入——该路径已被复用重定向接管；owner 连接、解析缺席、
 * 非分管成员均原样返回（缺省直连 master，零迁移零回归）。
 */
async function injectPartnerSessionIdentityOnCreateSession<
  T extends { type: string; payload: unknown },
>(
  envelope: T,
  _workspacePath: string,
  principal: PersonPrincipal | undefined,
  resolution: PartnerIdentityResolution | undefined,
): Promise<T> {
  if (envelope.type !== "createSession" || principal?.role !== "member" || !resolution) {
    return envelope;
  }
  if (resolution.existingSessionId) {
    // 复用重定向路径不注入（不新建）；保险面——理论上不会走到。
    return envelope;
  }
  const payload = envelope.payload as Record<string, unknown>;
  return {
    ...envelope,
    payload: {
      ...payload,
      agentIdentity: {
        kind: "partner",
        personId: resolution.personId,
        ...(resolution.partnerName ? { partnerName: resolution.partnerName } : {}),
        ...(resolution.userPromptPath ? { userPromptPath: resolution.userPromptPath } : {}),
      },
    },
  } as T;
}

/** 分管路由解析结果（host 装配按成员注册表现查；2026-12-13 二轮裁决后凡非机主成员即分管）。 */
export interface PartnerIdentityResolution {
  personId: string;
  partnerName?: string;
  userPromptPath?: string;
  /**
   * 该成员在该工作区已存在的用户代理会话。**已被 2026-12-17 用户裁决废止**
   * （「成员行为与主用户完全一致，新建会话就是新建会话」——UA 组新建对话恒新建，
   * 路由复用退役；specs/multi-user.md §8.2 裁决 4）：字段保留仅为兼容旧宿主装配，
   * 连接门面不再消费它做重定向。
   */
  existingSessionId?: string;
}

/** 成员受管环境解析结果（2026-12-15 批 4，specs/multi-user.md §8.2 环境隔离）。 */
export interface MemberWorktreeResolution {
  /** 会话执行 cwd（成员环境内与项目主目录同构的相对位置）。 */
  cwd: string;
  /** 环境根（tasks.worktree_root 落库 / master 规程认知用）。 */
  worktreeRoot: string;
}

type SubscriptionKind = "conversation" | "sessions-index" | "workspace-config";

interface OwnedSubscription {
  kind: SubscriptionKind;
  ownershipKey: string;
  subscriptionId: string;
  topic: string;
  connectionId: string;
  clientMode: StepvokeAgentV4ClientMode;
  target: StepvokeAgentWorkspaceTarget;
}

interface ConnectionFlowRoute {
  key: string;
  target: StepvokeAgentWorkspaceTarget;
  connection: StepvokeAgentV4ConnectionContext;
}

type RoutedTopicFrame =
  | ConversationTopicWireCandidate
  | SessionsIndexTopicWireCandidate
  | WorkspaceConfigTopicWireCandidate;

interface PendingOwnership {
  kind: SubscriptionKind;
  target: StepvokeAgentWorkspaceTarget;
  topic: string;
  frames: RoutedTopicFrame[];
  stagedBytes: number;
  overflowReason: string | null;
  runtimeGeneration: number;
  invalidatedByRuntimeRestart: boolean;
}

interface RoutedFrameEvent {
  emitter: Emitter<RoutedTopicFrame>;
  upstream: IDisposable;
}

// ACK 窗口只覆盖控制面竞态，不替代 subscriber buffer/resync。这里按帧数和
// JSON 字节双限额暂存，避免异常 peer 在 subscribe pending 期间无限占用 host 内存。
const MAX_PENDING_OWNERSHIP_FRAMES = 1_024;
const MAX_PENDING_OWNERSHIP_BYTES = 32 * 1024 * 1024;
const MAX_DOWNSTREAM_CONNECTION_ID_LENGTH = 256;

function assertConnectionId(connectionId: string): void {
  if (
    connectionId.trim().length === 0 ||
    connectionId.length > MAX_DOWNSTREAM_CONNECTION_ID_LENGTH
  ) {
    throw new Error("fault.connection.invalidConnectionId");
  }
}

function namespaceRelayConnectionId(
  upstreamConnectionId: string,
  downstreamConnectionId: string,
): string {
  // 长度前缀消除 `a/b + c` 与 `a + b/c` 这类分隔符碰撞；connectionId 只作
  // opaque route key，不需要业务层解析。
  return `relay:${upstreamConnectionId.length}:${upstreamConnectionId}${downstreamConnectionId.length}:${downstreamConnectionId}`;
}

function frameBytes(frame: RoutedTopicFrame): number {
  return new TextEncoder().encode(JSON.stringify(frame)).byteLength;
}

function deliveryProfileFor(
  clientMode: StepvokeAgentV4ClientMode,
): HelloMessage["deliveryProfile"] {
  return clientMode === "desktop-continuous" ? "continuous" : "replayable";
}

function createHello(context: StepvokeAgentV4ConnectionContext): HelloMessage {
  const continuous = context.clientMode === "desktop-continuous";
  return {
    kind: "hello",
    protocolVersion: V4_WIRE_PROTOCOL_VERSION,
    connectionId: context.connectionId,
    clientMode: context.clientMode,
    deliveryProfile: deliveryProfileFor(context.clientMode),
    serverTime: Date.now(),
    capabilities: {
      nativeDialogs: continuous,
      localTerminal: continuous,
      binaryFrames: false,
      compression: "none",
      workspaceHookReview: true,
      independentPlanState: true,
      genUiContext: true,
      // 本 Host 会转发 `workflowRun.*` 键级增量；客户端见到它才能在 clientHello 里回声明
      // （那个 capabilities 是 .strict() 的，反过来会让老 Host 握不上手）。
      workflowRunDeltas: true,
      historyFirst: true,
      // 手机远控输入预测：受 Host 开关控制；缺席/false 时手机不得发起 inputPrediction。
      inputPrediction: isRemoteInputPredictionEnabled(),
      // 手机任务列表预加载：rowsRange 支持 residency=resident-only（只读热会话）。
      residentRowsRange: true,
    },
    auth: {},
  };
}

export interface StepvokeAgentConnectionScope {
  readonly service: IStepvokeAgentService;
  /** MessagePort/transport sideband only；不是 UI-facing RPC。 */
  setTransportFlowState(state: V4ConnectionFlowState): Promise<void>;
  dispose(): Promise<void>;
}

/** 为单个 host/server RPC attachment 建立可信 V4 facade。 */
export function createStepvokeAgentConnectionScope(
  base: IStepvokeAgentService,
  context: StepvokeAgentV4ConnectionContext,
  options?: {
    /**
     * 分管路由解析（2026-12-13 二轮裁决，specs/partner-agents.md §5）：成员连接
     * createSession 时按成员身份解析分管（personId + 显示名 + 既有会话 id）。
     * 缺席 = 无路由（成员缺省直连 master，零回归）。
     */
    resolvePartnerSessionIdentity?(
      principal: PersonPrincipal,
      workspacePath: string,
    ): Promise<PartnerIdentityResolution | undefined>;
    /**
     * 成员用户代理会话恒新建（2026-12-17 用户裁决，specs/multi-user.md §8.2 裁决 4）：
     * 成员 createSession（无 targetWorkerId = UA 目标）时经目录服务**恒新建** UA 会话
     * （cwd=成员环境 + partner 身份 + 四章同盖），随后走 ensureSessionReady + sendText
     * 转发（ACK 合成 createSession 形状）。缺席（旧宿主/测试形态）= 回落身份注入兜底
     * （行为回批 5 前）。
     */
    createMemberPartnerSession?(params: {
      workspacePath: string;
      personId: string;
      partnerName?: string;
    }): Promise<{ sessionId: string }>;
    /**
     * 成员受管环境解析（2026-12-15 批 4，specs/multi-user.md §8.2 环境隔离）：成员连接
     * createSession 时确保该人该项目的 worktree 环境存在（幂等 ensure + CLI 能力探测，
     * 均由 host 装配实现）。返回 cwd（信封 payload.cwd）+ worktreeRoot（会话任务落库
     * tasks.worktree_root）。失败 = 抛错（环境创建失败/非 git 仓库/能力缺席，成员会话
     * 拒建——fail-closed，绝不回落主目录执行）；选项缺席 = 无环境隔离（测试形态/旧宿主）。
     */
    resolveMemberWorktreeCwd?(
      principal: PersonPrincipal,
      workspacePath: string,
    ): Promise<MemberWorktreeResolution>;
    /**
     * 发送目标路由（2026-12-15 批 4，specs/multi-user.md §3.3/§12.17 会话按用户隔离）：
     * sendText 的会话归属判定。forbidden = 拒绝（非本人创建的会话，无改投——2026-12-15
     * 用户裁决终态）。缺席 = 不执法（测试形态/旧宿主）。
     */
    resolveSendTextTarget?(
      principal: PersonPrincipal,
      workspacePath: string,
      sessionId: string,
    ): Promise<MemberSendTargetResolution>;
    /**
     * 成员私有 worker 会话**恒新建**（2026-12-16 用户裁决，specs/multi-user.md §12.18）：
     * 成员 createSession 携带 targetWorkerId（worker 分组「新建对话」草稿）时消费——
     * 可见性勾选集执法 + cwd=成员环境 + 创建即归属章。缺席 = 不执法（测试形态/旧宿主）。
     */
    ensureMemberWorkerSession?(params: {
      workspacePath: string;
      personId: string;
      workerId: string;
    }): Promise<{ sessionId: string; created: boolean }>;
    /**
     * 机主 worker 组新建对话的名册执法（2026-12-25 机主对齐成员行为，specs/multi-user.md
     * §12.18）：owner createSession 携带 targetWorkerId（worker 分组「新建对话」）时消费
     * ——命中名册且 active 返回摘要（门面翻成 agentIdentity={kind:"worker"}，会话真带
     * worker 身份）；未命中/停用/读册异常返回 null（拒绝新建——fail-closed，绝不落成无
     * 身份 master 会话摆进 worker 组）。缺席（旧宿主/测试形态）= 不消费不注入（行为回
     * 本批前）。
     */
    resolveOwnerWorkerIdentity?(params: {
      workspacePath: string;
      workerId: string;
    }): Promise<{ workerId: string; workerName?: string } | null>;
    /**
     * 参与台账记账（specs/multi-user.md §6.1「与我相关」数据面）：用户输入被接受后
     * 记录 (workspace, taskId, personId)。缺席 = 不记账（测试形态/旧宿主）。
     */
    recordSessionActivity?(params: {
      workspacePath: string;
      taskId: string;
      personId: string;
    }): Promise<void>;
  },
): StepvokeAgentConnectionScope {
  assertConnectionId(context.connectionId);
  const role = context.role ?? "terminal-client";
  const owned = new Map<string, OwnedSubscription>();
  const routeKeyByOwnership = new Map<string, string>();
  const pendingByOwnership = new Map<string, Set<PendingOwnership>>();
  const routedFrameEvents = new Map<string, RoutedFrameEvent>();
  const runtimeGenerationByWorkspaceKey = new Map<string, number>();
  let disposed = false;
  // trusted relay 已在外层 transport（stdio / Node-only WS role header）完成身份
  // 选择；终端 UI 仍必须走 hello → clientHello。
  let handshakeComplete = role === "trusted-host-relay";
  let helloIssued = role === "trusted-host-relay";
  let boundClientId: string | null = null;
  /** clientHello 里的增量声明；trusted relay 没有自己的 clientHello，只搬运下游的。 */
  let clientWorkflowRunDeltas = false;
  let clientHistoryFirst = false;
  let commandQueryWorkspaceKey: string | null = null;
  let currentTransportFlowState: V4ConnectionFlowState = "drained";
  let flowClosed = false;
  let flowUpdateChain = Promise.resolve();
  const forwardedFlowStateByRoute = new Map<string, V4ConnectionFlowState>();
  /** attachment 曾触及的 workspace route 留到 port dispose，保证无 subscription 也能 trusted closed。 */
  const attachmentFlowRoutes = new Map<string, ConnectionFlowRoute>();

  const forwardedConnection = (params: unknown): StepvokeAgentV4ConnectionContext => {
    const downstream = readTrustedStepvokeAgentV4Connection(params);
    if (role === "trusted-host-relay" && downstream) {
      assertConnectionId(downstream.connectionId);
      return {
        connectionId: namespaceRelayConnectionId(context.connectionId, downstream.connectionId),
        clientMode: downstream.clientMode,
        // 增量位属于**下游那一端**：relay 自己不消费帧，只把下游 clientHello 的声明带上去。
        ...(downstream.workflowRunDeltas === true ? { workflowRunDeltas: true } : {}),
        ...(downstream.historyFirst === true ? { historyFirst: true } : {}),
      };
    }
    return {
      connectionId: context.connectionId,
      clientMode: context.clientMode,
      // 本连接的 principal 随可信 carrier 下传（base service 据此记录盖印事实）；
      // relay 分支不下传——下游 host 的 attachment 才是 principal 的所有者。
      ...(context.principal ? { principal: context.principal } : {}),
      ...(clientWorkflowRunDeltas ? { workflowRunDeltas: true } : {}),
      ...(clientHistoryFirst ? { historyFirst: true } : {}),
    };
  };

  const assertOpen = () => {
    if (disposed) throw new Error("fault.connection.closed");
  };
  const assertReady = () => {
    assertOpen();
    if (!handshakeComplete) throw new Error("fault.connection.handshakeRequired");
  };
  // 分管复用重定向（2026-12-13 二轮裁决，specs/partner-agents.md §5 路由复用）：成员
  // createSession 命中既有用户代理会话时改投 sendText 到该会话（firstInput 随行；纯
  // 草稿 create 无 firstInput 则不投递），ACK 以原 commandId 合成 createSession 形状
  // 返回——UI 的 pending createSession 按 commandId 关联，会话绑定到既有用户代理。
  const forwardPartnerReuseCreateSession = async (
    target: IStepvokeAgentService,
    commandParams: Parameters<IStepvokeAgentService["sendConversationCommandV4"]>[0],
    stampedEnvelope: { type: string; payload: unknown; commandId: string },
    resolution: PartnerIdentityResolution,
  ): Promise<CommandAck> => {
    const sessionId = resolution.existingSessionId!;
    const payload = stampedEnvelope.payload as {
      firstInput?: {
        text?: string;
        attachments?: unknown;
        modelSelection?: unknown;
        mode?: unknown;
        planEnabled?: boolean;
        systemStatus?: unknown;
      };
    };
    const firstInput = payload.firstInput;
    if (firstInput?.text !== undefined) {
      // 复用转发就绪前置（2026-12-16 真机回归，specs/multi-user.md §12.18）：复用目标可能是
      // 「已持久化但本轮 CLI 未驻留」的冷会话（CLI 重启后成员首次发送）——v4 命令面的
      // sessionExists 是驻留表，冷会话的 sendText 会被 inbox 判 proto.sessionNotFound（owner
      // 的 UI 恒先订阅再发送，不踩此坑）。生命周期 ensureReady 幂等把会话拉起（驻留 no-op；
      // 归属校验认可受管 worktree cwd 经 resolver 映射回主目录），失败原样抛出——成员看到
      // 结构化错误而不是静默转圈。CLI 侧 prepareDecision 不能兜这个底：非驻留 child 会话
      // （subagent_child 等）必须保持 sessionNotFound 拒绝语义（SAT27/SAT28），且不能为
      // detached 会话物化出第二个 runtime。
      await target.ensureSessionReady({
        workspacePath: commandParams.workspacePath,
        ...(commandParams.workspaceIdentity
          ? { workspaceIdentity: commandParams.workspaceIdentity }
          : {}),
        sessionId,
      });
      const sendEnvelope = {
        ...stampedEnvelope,
        sessionId,
        type: "sendText",
        payload: {
          text: firstInput.text,
          ...(firstInput.attachments !== undefined ? { attachments: firstInput.attachments } : {}),
          ...(firstInput.modelSelection !== undefined
            ? { modelSelection: firstInput.modelSelection }
            : {}),
          ...(firstInput.mode !== undefined ? { mode: firstInput.mode } : {}),
          ...(firstInput.planEnabled !== undefined
            ? { planEnabled: firstInput.planEnabled }
            : {}),
          ...(firstInput.systemStatus !== undefined
            ? { systemStatus: firstInput.systemStatus }
            : {}),
        },
      };
      const forwardAck = await target.sendConversationCommandV4(
        withTrustedConnection(
          { ...commandParams, envelope: sendEnvelope } as typeof commandParams,
          forwardedConnection(commandParams),
        ),
      );
      const inputAccepted = forwardAck.result?.type === "inputAccepted" ? forwardAck.result : undefined;
      // 参与台账：重定向复用同样记账（成员在该会话发过言）。
      if (options?.recordSessionActivity && context.principal) {
        void options
          .recordSessionActivity({
            workspacePath: commandParams.workspacePath,
            taskId: sessionId,
            personId: context.principal.personId,
          })
          .catch(() => undefined);
      }
      return {
        ...forwardAck,
        commandId: stampedEnvelope.commandId,
        result: {
          type: "createSession",
          sessionId,
          ...(inputAccepted
            ? {
                input: {
                  delivery: inputAccepted.delivery,
                  inputId: inputAccepted.inputId,
                  ...(inputAccepted.messageId ? { messageId: inputAccepted.messageId } : {}),
                },
              }
            : {}),
        },
      };
    }
    // 纯草稿 create（无 firstInput）：创建意图 = 「给我会话地址」——既有会话即答案。
    return {
      commandId: stampedEnvelope.commandId,
      status: "accepted",
      revisionAtDecision: 0,
      result: { type: "createSession", sessionId },
    };
  };
  // 参与台账记账（specs/multi-user.md §6.1）：用户输入被接受后 fire-and-forget 记账。
  const recordSessionActivityBestEffort = (
    stampedEnvelope: { type: string; payload: unknown; sessionId?: unknown },
    ack: CommandAck,
    commandParams: { workspacePath: string },
  ): void => {
    if (
      !options?.recordSessionActivity ||
      !context.principal ||
      ack.status !== "accepted" ||
      typeof stampedEnvelope.sessionId !== "string"
    ) {
      return;
    }
    const isUserSend = stampedEnvelope.type === "sendText";
    const isCreateWithInput =
      stampedEnvelope.type === "createSession" &&
      Boolean((stampedEnvelope.payload as { firstInput?: unknown }).firstInput) &&
      ack.result?.type === "createSession";
    if (!isUserSend && !isCreateWithInput) return;
    void options
      .recordSessionActivity({
        workspacePath: commandParams.workspacePath,
        taskId: isUserSend ? (stampedEnvelope.sessionId as string) : (ack.result as { sessionId: string }).sessionId,
        personId: context.principal.personId,
      })
      .catch(() => undefined);
  };
  const routeKey = (
    kind: SubscriptionKind,
    target: StepvokeAgentWorkspaceTarget,
    topic: string,
    subscriptionId: string,
    connectionId: string,
  ) => `${kind}\0${workspaceKey(target)}\0${topic}\0${subscriptionId}\0${connectionId}`;
  const ownershipKey = (
    kind: SubscriptionKind,
    target: StepvokeAgentWorkspaceTarget,
    topic: string,
  ) => `${kind}\0${workspaceKey(target)}\0${topic}`;
  const routedEventKey = (kind: SubscriptionKind, target: StepvokeAgentWorkspaceTarget) =>
    `${kind}\0${workspaceKey(target)}`;
  const flowRouteKey = (target: StepvokeAgentWorkspaceTarget, connectionId: string) =>
    `${workspaceKey(target)}\0${connectionId}`;
  const flowRouteForEntry = (entry: OwnedSubscription): ConnectionFlowRoute => ({
    key: flowRouteKey(entry.target, entry.connectionId),
    target: entry.target,
    connection: {
      connectionId: entry.connectionId,
      clientMode: entry.clientMode,
    } satisfies StepvokeAgentV4ConnectionContext,
  });
  const currentFlowRoutes = () => {
    const routes = new Map<string, ConnectionFlowRoute>(attachmentFlowRoutes);
    for (const entry of owned.values()) {
      const route = flowRouteForEntry(entry);
      routes.set(route.key, route);
    }
    return routes;
  };
  const forwardFlowRoute = async (
    route: ConnectionFlowRoute,
    state: V4ConnectionFlowState,
  ): Promise<void> => {
    if (forwardedFlowStateByRoute.get(route.key) === state) return;
    await base.setConnectionFlowStateV4(
      withTrustedConnection(
        {
          ...workspaceTarget(route.target),
          state,
        },
        route.connection,
      ),
    );
    forwardedFlowStateByRoute.set(route.key, state);
  };
  const applyTransportFlowState = async (state: V4ConnectionFlowState): Promise<void> => {
    if (flowClosed && state !== "closed") return;
    currentTransportFlowState = state;
    if (state === "closed") flowClosed = true;
    for (const route of currentFlowRoutes().values()) {
      await forwardFlowRoute(route, state);
    }
  };
  const enqueueTransportFlowState = (state: V4ConnectionFlowState): Promise<void> => {
    if (disposed || (flowClosed && state !== "closed")) return Promise.resolve();
    const update = flowUpdateChain.then(() => applyTransportFlowState(state));
    // 快速 SAT→DRN 与 close 必须保持提交顺序；单次 RPC 失败不能打断后续
    // close 清理，但调用方仍会收到该次 update 的 rejection。
    flowUpdateChain = update.catch(() => {});
    return update;
  };
  const syncCurrentFlowForEntry = async (entry: OwnedSubscription): Promise<void> => {
    if (currentTransportFlowState !== "saturated") return;
    await forwardFlowRoute(flowRouteForEntry(entry), "saturated");
  };
  const closeUnusedFlowRoute = async (entry: OwnedSubscription): Promise<void> => {
    const route = flowRouteForEntry(entry);
    if (currentFlowRoutes().has(route.key)) return;
    if (forwardedFlowStateByRoute.has(route.key)) {
      await forwardFlowRoute(route, "closed");
      forwardedFlowStateByRoute.delete(route.key);
    }
  };
  const remember = (subscriptionId: string, entry: OwnedSubscription): void => {
    const key = routeKey(entry.kind, entry.target, entry.topic, subscriptionId, entry.connectionId);
    const previous = routeKeyByOwnership.get(entry.ownershipKey);
    if (previous) owned.delete(previous);
    routeKeyByOwnership.set(entry.ownershipKey, key);
    owned.set(key, entry);
  };
  const findBySubscription = (
    kind: SubscriptionKind,
    target: StepvokeAgentWorkspaceTarget,
    subscriptionId: string,
    expectedRoute: TrustedStepvokeAgentV4UnsubscribeRoute | null,
  ): OwnedSubscription | null => {
    const expectedWorkspaceKey = workspaceKey(target);
    const matches = [...owned.values()].filter(
      (entry) =>
        entry.kind === kind &&
        entry.subscriptionId === subscriptionId &&
        workspaceKey(entry.target) === expectedWorkspaceKey &&
        (!expectedRoute ||
          (entry.topic === expectedRoute.topic &&
            entry.connectionId === expectedRoute.connectionId)),
    );
    // terminal UI 只传 subId；若它在同 method/workspace 内碰撞，宁可拒绝猜测。
    // trusted relay 则使用下游 facade 写入的 topic/connection 精确命中。
    return matches.length === 1 ? matches[0]! : null;
  };
  const ownsFrame = (
    kind: SubscriptionKind,
    target: StepvokeAgentWorkspaceTarget,
    frame: { subscriptionId: string; topic: string },
  ) => {
    const expectedWorkspaceKey = workspaceKey(target);
    return [...owned.values()].some(
      (entry) =>
        entry.kind === kind &&
        entry.subscriptionId === frame.subscriptionId &&
        entry.topic === frame.topic &&
        workspaceKey(entry.target) === expectedWorkspaceKey,
    );
  };
  const forwardedUnsubscribeRoute = (
    params: unknown,
  ): TrustedStepvokeAgentV4UnsubscribeRoute | null => {
    if (role !== "trusted-host-relay") return null;
    const downstream = readTrustedStepvokeAgentV4UnsubscribeRoute(params);
    if (!downstream) return null;
    assertConnectionId(downstream.connectionId);
    return {
      topic: downstream.topic,
      connectionId: namespaceRelayConnectionId(context.connectionId, downstream.connectionId),
    };
  };
  const beginPendingOwnership = (
    kind: SubscriptionKind,
    target: StepvokeAgentWorkspaceTarget,
    topic: string,
  ): PendingOwnership => {
    const pending: PendingOwnership = {
      kind,
      target: workspaceTarget(target),
      topic,
      frames: [],
      stagedBytes: 0,
      overflowReason: null,
      runtimeGeneration: runtimeGenerationByWorkspaceKey.get(workspaceKey(target)) ?? 0,
      invalidatedByRuntimeRestart: false,
    };
    const key = ownershipKey(kind, target, topic);
    const group = pendingByOwnership.get(key) ?? new Set<PendingOwnership>();
    group.add(pending);
    pendingByOwnership.set(key, group);
    return pending;
  };
  const removePendingOwnership = (pending: PendingOwnership): void => {
    const key = ownershipKey(pending.kind, pending.target, pending.topic);
    const group = pendingByOwnership.get(key);
    group?.delete(pending);
    if (group?.size === 0) pendingByOwnership.delete(key);
  };
  const discardPendingOwnership = (pending: PendingOwnership): void => {
    removePendingOwnership(pending);
    pending.frames.length = 0;
    pending.stagedBytes = 0;
    pending.overflowReason = null;
  };
  const stageFrame = (pending: PendingOwnership, frame: RoutedTopicFrame): void => {
    if (pending.overflowReason || pending.invalidatedByRuntimeRestart) return;
    const bytes = frameBytes(frame);
    if (
      pending.frames.length + 1 > MAX_PENDING_OWNERSHIP_FRAMES ||
      pending.stagedBytes + bytes > MAX_PENDING_OWNERSHIP_BYTES
    ) {
      // 旧 ACK staging 超限时 shift 最旧帧，会把一个
      // logical frame 变成永久缺片。溢出必须清空整批并显式失败。
      pending.frames.length = 0;
      pending.stagedBytes = 0;
      pending.overflowReason = "fault.subscription.initialFrameStagingOverflow";
      return;
    }
    pending.frames.push(frame);
    pending.stagedBytes += bytes;
  };
  const routeIncomingFrame = (
    kind: SubscriptionKind,
    target: StepvokeAgentWorkspaceTarget,
    frame: RoutedTopicFrame,
    emitter: Emitter<RoutedTopicFrame>,
  ): void => {
    if (ownsFrame(kind, target, frame)) {
      emitter.fire(frame);
      return;
    }
    const group = pendingByOwnership.get(ownershipKey(kind, target, frame.topic));
    if (!group) return;
    for (const pending of group) stageFrame(pending, frame);
  };
  const routedEvent = <T extends RoutedTopicFrame>(
    kind: SubscriptionKind,
    target: StepvokeAgentWorkspaceTarget,
    source: Event<T>,
  ): Event<T> => {
    const key = routedEventKey(kind, target);
    let route = routedFrameEvents.get(key);
    if (!route) {
      const emitter = new Emitter<RoutedTopicFrame>();
      route = {
        emitter,
        upstream: source((frame) => routeIncomingFrame(kind, target, frame, emitter)),
      };
      routedFrameEvents.set(key, route);
    }
    return route.emitter.event as Event<T>;
  };
  const forget = (entry: OwnedSubscription): void => {
    const key = routeKey(
      entry.kind,
      entry.target,
      entry.topic,
      entry.subscriptionId,
      entry.connectionId,
    );
    owned.delete(key);
    if (routeKeyByOwnership.get(entry.ownershipKey) === key) {
      routeKeyByOwnership.delete(entry.ownershipKey);
    }
  };
  const unsubscribeBase = (
    entry: OwnedSubscription,
    runtimePolicy?: StepvokeAgentRuntimePolicy,
  ): Promise<void> => {
    const params: StepvokeAgentConversationUnsubscribeParams = {
      ...entry.target,
      subscriptionId: entry.subscriptionId,
      ...(runtimePolicy ? { runtimePolicy } : {}),
    };
    const forwarded = withTrustedUnsubscribeRoute(params, {
      topic: entry.topic,
      connectionId: entry.connectionId,
    });
    switch (entry.kind) {
      case "conversation":
        return base.unsubscribeConversationV4(forwarded);
      case "sessions-index":
        return base.unsubscribeSessionsIndexV4(forwarded);
      case "workspace-config":
        return base.unsubscribeWorkspaceConfigV4(forwarded);
    }
  };
  const unsubscribeOwnedEntry = async (
    entry: OwnedSubscription,
    runtimePolicy?: StepvokeAgentRuntimePolicy,
  ): Promise<void> => {
    forget(entry);
    try {
      // trusted relay 以 owned route 校验 flow control。最后一个 subscription
      // 必须先 closed 再 unsubscribe；反序会让上游先忘 owner，closed 被拒绝后留下 paused connection。
      await closeUnusedFlowRoute(entry);
    } finally {
      await unsubscribeBase(entry, runtimePolicy);
    }
  };
  const resyncBase = (entry: OwnedSubscription, params: StepvokeAgentConversationResyncParams) => {
    const forwarded = withTrustedUnsubscribeRoute(params, {
      topic: entry.topic,
      connectionId: entry.connectionId,
    });
    switch (entry.kind) {
      case "conversation":
        return base.resyncConversationV4(forwarded);
      case "sessions-index":
        return base.resyncSessionsIndexV4(forwarded);
      case "workspace-config":
        return base.resyncWorkspaceConfigV4(forwarded);
    }
  };
  const resyncOwned = (kind: SubscriptionKind, params: StepvokeAgentConversationResyncParams) => {
    assertReady();
    const entry = findBySubscription(
      kind,
      params,
      params.subscriptionId,
      forwardedUnsubscribeRoute(params),
    );
    if (!entry) return Promise.reject(new Error("fault.subscription.notOwned"));
    return resyncBase(entry, params);
  };
  const rememberAfterSubscribe = async (
    subscriptionId: string,
    entry: Omit<OwnedSubscription, "subscriptionId">,
    pending: PendingOwnership,
  ): Promise<void> => {
    removePendingOwnership(pending);
    const complete = { ...entry, subscriptionId };
    if (
      pending.invalidatedByRuntimeRestart ||
      pending.runtimeGeneration !==
        (runtimeGenerationByWorkspaceKey.get(workspaceKey(entry.target)) ?? 0)
    ) {
      // 旧 runtime 的迟到 ACK 可能与新 runtime 复用同一 subId。
      // 这里只丢本地 owner，绝不能向新 runtime 反向 unsubscribe 同名 subscription。
      discardPendingOwnership(pending);
      throw new Error("fault.subscription.runtimeRestarted");
    }
    if (disposed) {
      // port close 与 subscribe ACK 可并发；迟到 ACK 不能在已关闭 facade
      // 重新登记 owner，必须立即反向 unsubscribe。
      discardPendingOwnership(pending);
      await unsubscribeBase(complete).catch(() => {});
      throw new Error("fault.connection.closed");
    }
    if (pending.overflowReason) {
      const reason = pending.overflowReason;
      discardPendingOwnership(pending);
      await unsubscribeBase(complete).catch(() => {});
      throw new Error(reason);
    }
    remember(subscriptionId, complete);
    try {
      // 当前 transport 已 saturated 时，订阅 ACK 才让 trusted downstream route 成为事实；
      // 必须在此补发一次 SAT，不能等待下一个 high-water edge。
      await syncCurrentFlowForEntry(complete);
    } catch (error) {
      forget(complete);
      await unsubscribeBase(complete).catch(() => {});
      throw error;
    }
    const route = routedFrameEvents.get(routedEventKey(entry.kind, entry.target));
    if (!route) return;
    // CLI notification 可能先于 RPC subscribe response 抵达 host。旧实现
    // 直到 await 返回才登记 owner，早帧会被永久丢弃；同 topic 双端 pending 时也不能
    // 猜 owner。ACK 后只释放 ACK subscriptionId 对应帧，保留原到达顺序。
    for (const frame of pending.frames) {
      if (frame.subscriptionId === subscriptionId && ownsFrame(entry.kind, entry.target, frame)) {
        route.emitter.fire(frame);
      }
    }
    pending.frames.length = 0;
    pending.stagedBytes = 0;
  };

  const invalidateWorkspaceRuntime = (invalidatedWorkspaceKey: string, generation: number) => {
    runtimeGenerationByWorkspaceKey.set(invalidatedWorkspaceKey, generation);
    // runtime 内 subscription 已全部消失；本地 owner 直接 forget，不向新 runtime 清理。
    for (const entry of owned.values()) {
      if (workspaceKey(entry.target) === invalidatedWorkspaceKey) forget(entry);
    }
    for (const key of forwardedFlowStateByRoute.keys()) {
      if (key.startsWith(`${invalidatedWorkspaceKey}\0`)) {
        forwardedFlowStateByRoute.delete(key);
      }
    }
    const invalidatedPending = [...pendingByOwnership.values()]
      .flatMap((group) => [...group])
      .filter((pending) => workspaceKey(pending.target) === invalidatedWorkspaceKey);
    for (const pending of invalidatedPending) {
      pending.invalidatedByRuntimeRestart = true;
      // 从 routing group 摘除，避免旧 ACK 永不到达时继续为新 runtime 每帧积压；
      // pending 对象仍由原 Promise continuation 持有，可据 generation 拒绝迟到 ACK。
      removePendingOwnership(pending);
      pending.frames.length = 0;
      pending.stagedBytes = 0;
    }
  };

  const hasRuntimeLifecycle = Boolean(base.onAgentRuntimeLifecycle);
  const runtimeLifecycleDisposable = base.onAgentRuntimeLifecycle?.((event) => {
    if (event.state === "available") {
      // 首次冷启动的 subscribe 会先登记 pending，再由同一次启动发布
      // available(gen1)，最后才收到 ACK。available 不是旧 ownership 的失效边界；
      // 若在这里推进 generation，会把当前 runtime 的合法 ACK 误判成 restart。
      // 真正的换代一定先发布 unavailable，由下方分支清理旧 owner/pending。
      return;
    }
    // attachment facade 若只监听 restart，runtime 退出但未重启时就会保留旧 owner，
    // 后续 UI cleanup 会重建 unsubscribe 参数并误走启动型 client；因此 unavailable 直接失效本地 owner。
    invalidateWorkspaceRuntime(event.workspaceKey, event.runtimeIdentity.generation);
  });
  const runtimeRestartDisposable = hasRuntimeLifecycle
    ? undefined
    : base.onAgentRuntimeRestarted?.(({ workspaceKey: restarted }) => {
        const nextGeneration = (runtimeGenerationByWorkspaceKey.get(restarted) ?? 0) + 1;
        invalidateWorkspaceRuntime(restarted, nextGeneration);
      });

  const overrides: Partial<IStepvokeAgentService> = {
    onDynamicSessionLifecycle(params) {
      return (listener) =>
        base.onDynamicSessionLifecycle(params)((snapshot) => {
          if (snapshot.state === "stopping") {
            const topic = conversationTopic(snapshot.sessionId);
            const key = workspaceKey(params);
            // 只清当前 session 的 owner；不能使其他任务或 sessions-index 的订阅失效。
            for (const entry of owned.values()) {
              if (workspaceKey(entry.target) === key && entry.topic === topic) forget(entry);
            }
            for (const group of [...pendingByOwnership.values()]) {
              for (const pending of [...group]) {
                if (workspaceKey(pending.target) !== key || pending.topic !== topic) continue;
                pending.invalidatedByRuntimeRestart = true;
                removePendingOwnership(pending);
                pending.frames.length = 0;
                pending.stagedBytes = 0;
              }
            }
          }
          listener(snapshot);
        });
    },
    async helloConversationV4() {
      assertOpen();
      helloIssued = true;
      return createHello(context);
    },
    async initializeConversationV4(clientHello) {
      assertOpen();
      if (!helloIssued) throw new Error("fault.connection.helloRequired");
      const parsed = clientHelloSchema.parse(clientHello);
      if (boundClientId !== null && boundClientId !== parsed.clientId) {
        throw new Error("fault.connection.clientChanged");
      }
      boundClientId = parsed.clientId;
      clientWorkflowRunDeltas = clientSupportsWorkflowRunDeltas(parsed);
      clientHistoryFirst = parsed.capabilities?.historyFirst === true;
      handshakeComplete = true;
    },
    async setConnectionFlowStateV4(params) {
      assertOpen();
      if (role !== "trusted-host-relay") {
        throw new Error("fault.connection.flowControlForbidden");
      }
      const downstream = readTrustedStepvokeAgentV4Connection(params);
      if (!downstream) throw new Error("fault.connection.flowControlUntrusted");
      const forwarded = forwardedConnection(params);
      const ownsRoute =
        attachmentFlowRoutes.has(flowRouteKey(params, forwarded.connectionId)) ||
        [...owned.values()].some(
          (entry) =>
            workspaceKey(entry.target) === workspaceKey(params) &&
            entry.connectionId === forwarded.connectionId,
        );
      if (!ownsRoute) throw new Error("fault.subscription.notOwned");
      await base.setConnectionFlowStateV4(withTrustedConnection(params, forwarded));
    },
    async sendConversationCommandV4(params) {
      assertOpen();
      if (role === "terminal-client") {
        assertReady();
        if (params.envelope.clientId !== boundClientId) {
          // 旧 facade 未覆盖 command 入口，未握手调用与伪造 clientId 都会
          // 直达 CLI；静默覆盖又会破坏 command 幂等归属，因此明确拒绝不一致。
          throw new Error("fault.command.clientMismatch");
        }
      }
      // command 过去只校验 envelope.clientId，却没有像订阅、附件一样注入
      // host 真值，导致 mobile 可伪造顶层 clientMode，且 relay 下游身份在 command 链路丢失。
      // envelope 仍原样透传；可信连接上下文只通过 host 内部 carrier 传给 base service。
      // 多用户盖印（specs/multi-user.md §5.4）：真实用户输入按连接 principal 补人类身份
      // （systemStatus 缺席才盖，agent 投递不碰）；盖印结果随 envelope 进 base 的
      // schema parse（systemStatus 在 sendText/firstInput schema 内，保留面）。
      const stampedEnvelope = stampPrincipalOnUserCommandEnvelope(
        params.envelope,
        role === "terminal-client" ? context.principal : undefined,
      );
      // 会话按用户隔离执法（2026-12-15 批 4，specs/multi-user.md §3.3/§12.17）：人类输入
      // （terminal-client）按目标会话归属判定——仅本人名下会话（meta partnerPersonId 章 =
      // 本人）原样投递；其余一律拒绝（2026-12-15 用户裁决收口：owner 侧 master/worker
      // 共享会话、他人归属会话、机主对成员会话——直接拒绝无改投，静默改投的「消息消失后
      // 出现在别处」困惑真机实锤）。agent 投递（trusted-host-relay / 服务面直调）不经此门
      // ——master ContactAgent 向成员会话投递照常可达（§3.3「agent 投递不受限」）。
      let routedUserEnvelope = stampedEnvelope;
      if (
        stampedEnvelope.type === "sendText" &&
        role === "terminal-client" &&
        context.principal &&
        options?.resolveSendTextTarget &&
        typeof stampedEnvelope.sessionId === "string"
      ) {
        const routing = await options.resolveSendTextTarget(
          context.principal,
          params.workspacePath,
          stampedEnvelope.sessionId,
        );
        if (routing.kind === "forbidden") {
          throw new Error(`fault.command.sessionNotOwned (${routing.reason})`);
        }
        // 2026-12-15 用户裁决终态：无改投（master/worker 共享会话对成员一律拒绝）。
        // 成员跟 worker 对话走 worker 分组「新建对话」→ createSession targetWorkerId。
      }
      // 成员私有 worker 会话入口（specs/multi-user.md §12.18 恒新建，2026-12-16
      // 用户裁决）：成员在 worker 分组「新建对话」，草稿预热 createSession 随带
      // targetWorkerId（UI 从 draft 组 stepvoke-worker-<id> 解析）——host 门面在此
      // 执法新建（可见性勾选集 + cwd=成员环境 + 创建即归属章 + 激活章），提前 return 重定向
      // （UA 复用同款）。owner 连接不消费（owner 在 worker 组新建 = 既有行为零变化）。
      // 伪造面无害：worker 必须在勾选集内，会话落在成员本人环境/分支。
      if (
        routedUserEnvelope.type === "createSession" &&
        role === "terminal-client" &&
        context.principal?.role === "member" &&
        options?.ensureMemberWorkerSession &&
        typeof (routedUserEnvelope.payload as { targetWorkerId?: unknown }).targetWorkerId ===
          "string"
      ) {
        const targetWorkerId = (routedUserEnvelope.payload as { targetWorkerId: string })
          .targetWorkerId;
        const workerSession = await options.ensureMemberWorkerSession({
          workspacePath: params.workspacePath,
          personId: context.principal.personId,
          workerId: targetWorkerId,
        });
        return forwardPartnerReuseCreateSession(
          base,
          params,
          stampedEnvelope,
          {
            existingSessionId: workerSession.sessionId,
            personId: context.principal.personId,
          },
        );
      }
      // 机主 worker 组新建对话（2026-12-25 机主对齐成员行为，specs/multi-user.md §12.18）：
      // owner createSession 携带 targetWorkerId（UI 从 draft 组 stepvoke-worker-<id> 解析）
      // 时名册执法并翻成 agentIdentity={kind:"worker"}——此前 owner 连接不消费该字段，
      // 机主在 worker 组新建落成无身份 master 会话，却按 UI placement 摆进 worker 组，
      // 模型按 master 身份作答（真机实锤：会话自称项目总管、把目标 worker 说成别人）。
      // 名册未命中即拒绝（fail-closed）；选项缺席（旧宿主/测试形态）不消费，行为回本批前。
      if (
        routedUserEnvelope.type === "createSession" &&
        role === "terminal-client" &&
        context.principal?.role !== "member" &&
        options?.resolveOwnerWorkerIdentity &&
        typeof (routedUserEnvelope.payload as { targetWorkerId?: unknown }).targetWorkerId ===
          "string"
      ) {
        const targetWorkerId = (routedUserEnvelope.payload as { targetWorkerId: string })
          .targetWorkerId;
        const identity = await options.resolveOwnerWorkerIdentity({
          workspacePath: params.workspacePath,
          workerId: targetWorkerId,
        });
        if (!identity) {
          throw new Error(`fault.command.workerNotFound (${targetWorkerId})`);
        }
        // agentIdentity 是 host 真值注入面（schema 注释：连接门面外的同名字段来源受
        // strict schema 拒绝）；targetWorkerId 原样保留（additive，CLI 侧只认 agentIdentity）。
        routedUserEnvelope = {
          ...routedUserEnvelope,
          payload: {
            ...(routedUserEnvelope.payload as Record<string, unknown>),
            agentIdentity: {
              kind: "worker" as const,
              workerId: identity.workerId,
            },
          },
        };
      }
      // 分管合伙人路由（2026-12-13 二轮裁决 → **2026-12-17 用户裁决改判**，specs/
      // partner-agents.md §5 + specs/multi-user.md §8.2 裁决 4）：成员 UA 组新建对话
      // **恒新建**——「成员行为与主用户完全一致，新建会话就是新建会话」，路由复用废止
      // （真机实锤：新消息静默落旧 UA 会话被用户纠正，与 worker 恒新建同一裁决逻辑）。
      // 目录服务恒新建（cwd=成员环境 + partner 身份 + 四章同盖），随后 ensureSessionReady
      // + sendText 转发（ACK 合成 createSession 形状，UI 首发导航照常收敛）；预建链保留
      // 作成员首个 UA 会话。resolvePartnerSessionIdentity 降级为显示名数据面（复用查询
      // 退役）。选项缺席（旧宿主/测试形态）= 走下方身份注入兜底（行为回批 5 前）。
      const partnerResolution =
        routedUserEnvelope.type === "createSession" &&
        role === "terminal-client" &&
        context.principal?.role === "member" &&
        options?.resolvePartnerSessionIdentity
          ? await options.resolvePartnerSessionIdentity(context.principal, params.workspacePath)
          : undefined;
      if (
        routedUserEnvelope.type === "createSession" &&
        role === "terminal-client" &&
        context.principal?.role === "member" &&
        options?.createMemberPartnerSession
      ) {
        const partnerSession = await options.createMemberPartnerSession({
          workspacePath: params.workspacePath,
          personId: context.principal.personId,
          ...(partnerResolution?.partnerName
            ? { partnerName: partnerResolution.partnerName }
            : {}),
        });
        return forwardPartnerReuseCreateSession(base, params, stampedEnvelope, {
          existingSessionId: partnerSession.sessionId,
          personId: context.principal.personId,
        });
      }
      // 成员环境隔离（2026-12-15 批 4，specs/multi-user.md §8.2 裁决 1/裁决 4）：成员新建
      // 会话一律落本人受管环境——ensure 幂等（同人同项目复用），cwd 进信封 payload（CLI
      // workspace ref 覆盖执行路径、workspace key 保持项目主目录），worktreeRoot 随可信
      // params 落 tasks.worktree_root（在库豁免 + master 规程认知面）。路径 B（成员对可见
      // worker 的私有会话）走服务面 resolveSendTarget 创建（cwd 由目录服务注入），复用
      // 重定向（上方提前 return）不建新会话，均无需环境。远端 workspace 身份不支持成员
      // 环境（0.0.7 远端成员面未接线；真远端场景随 StepvokeCloud 接线时补）——显式拒绝，
      // 不做静默回落。
      const memberWorktree =
        routedUserEnvelope.type === "createSession" &&
        role === "terminal-client" &&
        context.principal?.role === "member" &&
        !params.workspaceIdentity &&
        options?.resolveMemberWorktreeCwd
          ? await options.resolveMemberWorktreeCwd(context.principal, params.workspacePath)
          : undefined;
      const routedEnvelope = await injectPartnerSessionIdentityOnCreateSession(
        routedUserEnvelope,
        params.workspacePath,
        role === "terminal-client" ? context.principal : undefined,
        partnerResolution,
      );
      // host 真值纪律：cwd 恒由 host 解析结果覆盖（调用方传入的同名字段一律覆盖）。
      const worktreeEnvelope =
        memberWorktree && routedEnvelope.type === "createSession"
          ? {
              ...routedEnvelope,
              payload: {
                ...(routedEnvelope.payload as Record<string, unknown>),
                cwd: memberWorktree.cwd,
              },
            }
          : routedEnvelope;
      const forwarded = {
        ...(worktreeEnvelope === params.envelope
          ? params
          : ({ ...params, envelope: worktreeEnvelope } as typeof params)),
        // tasks.worktree_root 落库（specs/multi-user.md §8.1）：prepareSessionCreation
        // 链自动透传到 reserveCreatedTask（在库豁免 cwd-not-in-roots）。
        ...(memberWorktree ? { worktreeRoot: memberWorktree.worktreeRoot } : {}),
      } as typeof params;
      const ack = await base.sendConversationCommandV4(
        withTrustedConnection(forwarded, forwardedConnection(params)),
      );
      // 参与台账记账（specs/multi-user.md §6.1「与我相关」数据面）：fire-and-forget，
      // 失败不影响发送链（审计数据面，下一条输入重试自然补上）。路由改写后的会话记账
      // （路径 B 私有会话 / 用户代理改投）以改投目标为准。
      recordSessionActivityBestEffort(routedUserEnvelope, ack, params);
      return ack;
    },
    async queryConversationCommandsV4(params) {
      assertReady();
      // 纯时钟探测不查询任何 command，不能抢占/改变业务查询的 workspace 绑定。
      if (params.clock)
        return base.queryConversationCommandsV4(
          withTrustedConnection(params, forwardedConnection(params)),
        );
      const requestedWorkspaceKey = workspaceKey(params);
      if (commandQueryWorkspaceKey !== null && commandQueryWorkspaceKey !== requestedWorkspaceKey) {
        throw new Error("fault.command.queryForeignWorkspace");
      }
      commandQueryWorkspaceKey = requestedWorkspaceKey;
      return base.queryConversationCommandsV4(
        withTrustedConnection(params, forwardedConnection(params)),
      );
    },
    async backgroundBashOutputV4(params) {
      assertReady();
      return base.backgroundBashOutputV4(
        withTrustedConnection(params, forwardedConnection(params)),
      );
    },
    async conversationRowsRangeV4(params) {
      assertReady();
      return base.conversationRowsRangeV4(
        withTrustedConnection(params, forwardedConnection(params)),
      );
    },
    async attachmentBeginV4(params) {
      assertReady();
      const forwarded = forwardedConnection(params);
      const result = await base.attachmentBeginV4(withTrustedConnection(params, forwarded));
      if (result.state === "staging") {
        if (disposed || flowClosed) {
          // begin ACK 可能晚于 port close。若此时再登记 route，closed 已经错过它，
          // CLI 会留下只能等 TTL 的半上传；先用同 trusted identity abort，再拒绝迟到结果。
          await base.attachmentAbortV4(withTrustedConnection(params, forwarded)).catch(() => {});
          throw new Error("fault.connection.closed");
        }
        const route: ConnectionFlowRoute = {
          key: flowRouteKey(params, forwarded.connectionId),
          target: workspaceTarget(params),
          connection: forwarded,
        };
        attachmentFlowRoutes.set(route.key, route);
        if (currentTransportFlowState === "saturated") {
          try {
            await forwardFlowRoute(route, "saturated");
          } catch (error) {
            attachmentFlowRoutes.delete(route.key);
            await base.attachmentAbortV4(withTrustedConnection(params, forwarded)).catch(() => {});
            throw error;
          }
        }
      }
      return result;
    },
    async attachmentReadV4(params) {
      assertReady();
      return base.attachmentReadV4(withTrustedConnection(params, forwardedConnection(params)));
    },
    async conversationAttachmentReadV4(params) {
      assertReady();
      return base.conversationAttachmentReadV4(
        withTrustedConnection(params, forwardedConnection(params)),
      );
    },
    async conversationAttachmentStatV4(params) {
      assertReady();
      return base.conversationAttachmentStatV4(
        withTrustedConnection(params, forwardedConnection(params)),
      );
    },
    async attachmentPreviewSourceV4(params) {
      assertReady();
      return base.attachmentPreviewSourceV4(
        withTrustedConnection(params, forwardedConnection(params)),
      );
    },
    async attachmentChunkV4(params) {
      assertReady();
      return base.attachmentChunkV4(withTrustedConnection(params, forwardedConnection(params)));
    },
    async attachmentCommitV4(params) {
      assertReady();
      const forwarded = forwardedConnection(params);
      return base.attachmentCommitV4(withTrustedConnection(params, forwarded));
    },
    async attachmentAbortV4(params) {
      assertReady();
      const forwarded = forwardedConnection(params);
      await base.attachmentAbortV4(withTrustedConnection(params, forwarded));
    },
    async subscribeConversationV4(params) {
      assertReady();
      const forwarded = forwardedConnection(params);
      const topic = conversationTopic(params.sessionId);
      const pending = beginPendingOwnership("conversation", params, topic);
      try {
        const result = await base.subscribeConversationV4(withTrustedConnection(params, forwarded));
        await rememberAfterSubscribe(
          result.ack.subscriptionId,
          {
            kind: "conversation",
            ownershipKey: `conversation\0${workspaceKey(params)}\0${topic}\0${forwarded.connectionId}`,
            topic,
            connectionId: forwarded.connectionId,
            clientMode: forwarded.clientMode,
            target: workspaceTarget(params),
          },
          pending,
        );
        return result;
      } catch (error) {
        discardPendingOwnership(pending);
        throw error;
      }
    },
    async unsubscribeConversationV4(params) {
      const entry = findBySubscription(
        "conversation",
        params,
        params.subscriptionId,
        forwardedUnsubscribeRoute(params),
      );
      if (!entry) return;
      await unsubscribeOwnedEntry(entry, params.runtimePolicy);
    },
    async resyncConversationV4(params) {
      return resyncOwned("conversation", params);
    },
    onDynamicConversationFrame(params) {
      return routedEvent<ConversationTopicWireCandidate>(
        "conversation",
        params,
        base.onDynamicConversationFrame(params),
      );
    },
    onDynamicLocalTtftFacts(params) {
      assertOpen();
      if (
        role !== "terminal-client" ||
        context.clientMode !== "desktop-continuous" ||
        params.workspaceIdentity?.trim() ||
        params.remoteSessionId
      )
        return RpcEvent.None;
      return base.onDynamicLocalTtftFacts(workspaceTarget(params));
    },
    onDynamicConversationTelemetryFact(params) {
      assertOpen();
      // 可信 clientMode 来自 host attachment；Web/mobile/relay 即使能读权威对话态，
      // 也不能借共享 workspace emitter 安装生产 telemetry reporter。
      const downstream = readTrustedStepvokeAgentV4Connection(params);
      const relayDesktopDownstream =
        role === "trusted-host-relay" && downstream?.clientMode === "desktop-continuous";
      if (
        context.clientMode !== "desktop-continuous" ||
        (role !== "terminal-client" && !relayDesktopDownstream)
      ) {
        return RpcEvent.None;
      }
      // renderer 的 workspace supervisor 会先于 V4 hello/initialize 挂载。
      // telemetry emitter 本身不发起协议请求，允许可信 desktop 提前监听，避免动态
      // Event 在 handshake 前抛错并让 host channel 退出；live fact 仍只会在 ingest 后产生。
      // 远程 workspace 还会经过 trusted host relay；这里沿用已有 trusted carrier 传递
      // 下游 clientMode/namespace connectionId，relay 自身没有可信下游时仍保持拒绝。
      return base.onDynamicConversationTelemetryFact(
        withTrustedConnection(workspaceTarget(params), forwardedConnection(params)),
      );
    },
    onDynamicPluginUiToolResult() {
      assertOpen();
      // 页面创建只属于本地桌面；手机回放和 relay 不拥有原生 guest。
      if (role !== "terminal-client" || context.clientMode !== "desktop-continuous")
        return RpcEvent.None;
      return base.onDynamicPluginUiToolResult();
    },
    onDynamicCuaPermissionObservation() {
      assertOpen();
      // 权限弹窗是本地桌面副作用；手机 replay attachment 只能消费可恢复对话事实。
      if (role !== "terminal-client" || context.clientMode !== "desktop-continuous") {
        return RpcEvent.None;
      }
      return base.onDynamicCuaPermissionObservation();
    },
    onDynamicProcessResourceSample() {
      assertOpen();
      // CLI 资源样本只供远端 Desktop Host relay 回传 main；renderer/mobile attachment
      // 不消费该事件，也不能把它引入 continuous/replayable 消息面。
      if (role !== "trusted-host-relay") {
        return RpcEvent.None;
      }
      return base.onDynamicProcessResourceSample();
    },
    onDynamicToolExecResource() {
      // 完成事实与会话交付无关，禁止进入 continuous/replayable attachment。
      if (disposed || role !== "trusted-host-relay") return RpcEvent.None;
      return base.onDynamicToolExecResource();
    },
    onDynamicMcpResourceSamples() {
      // 资源事实不属于会话流，桌面 continuous 与手机 replayable attachment 均不能订阅。
      if (disposed || role !== "trusted-host-relay") return RpcEvent.None;
      return base.onDynamicMcpResourceSamples();
    },
    onDynamicRemoteConversationTelemetry() {
      if (disposed || role !== "trusted-host-relay") return RpcEvent.None;
      return base.onDynamicRemoteConversationTelemetry();
    },
    onDynamicMcpTelemetry() {
      assertOpen();
      // MCP 遥测与 CLI 资源样本共用可信 Host relay 边界，不进入 renderer/mobile 会话链路。
      if (role !== "trusted-host-relay") {
        return RpcEvent.None;
      }
      return base.onDynamicMcpTelemetry();
    },
    async subscribeSessionsIndexV4(params) {
      assertReady();
      const forwarded = forwardedConnection(params);
      const topic = sessionsIndexTopic(workspaceKey(params));
      const pending = beginPendingOwnership("sessions-index", params, topic);
      try {
        const result = await base.subscribeSessionsIndexV4(
          withTrustedConnection(params, forwarded),
        );
        await rememberAfterSubscribe(
          result.ack.subscriptionId,
          {
            kind: "sessions-index",
            ownershipKey: `sessions-index\0${topic}\0${forwarded.connectionId}`,
            topic,
            connectionId: forwarded.connectionId,
            clientMode: forwarded.clientMode,
            target: workspaceTarget(params),
          },
          pending,
        );
        return result;
      } catch (error) {
        discardPendingOwnership(pending);
        throw error;
      }
    },
    async unsubscribeSessionsIndexV4(params) {
      const entry = findBySubscription(
        "sessions-index",
        params,
        params.subscriptionId,
        forwardedUnsubscribeRoute(params),
      );
      if (!entry) return;
      await unsubscribeOwnedEntry(entry, params.runtimePolicy);
    },
    async resyncSessionsIndexV4(params) {
      return resyncOwned("sessions-index", params);
    },
    onDynamicSessionsIndexFrame(params) {
      return routedEvent<SessionsIndexTopicWireCandidate>(
        "sessions-index",
        params,
        base.onDynamicSessionsIndexFrame(params),
      );
    },
    async subscribeWorkspaceConfigV4(params) {
      assertReady();
      const forwarded = forwardedConnection(params);
      const topic = workspaceConfigTopic(workspaceKey(params));
      const pending = beginPendingOwnership("workspace-config", params, topic);
      try {
        const result = await base.subscribeWorkspaceConfigV4(
          withTrustedConnection(params, forwarded),
        );
        await rememberAfterSubscribe(
          result.ack.subscriptionId,
          {
            kind: "workspace-config",
            ownershipKey: `workspace-config\0${topic}\0${forwarded.connectionId}`,
            topic,
            connectionId: forwarded.connectionId,
            clientMode: forwarded.clientMode,
            target: workspaceTarget(params),
          },
          pending,
        );
        return result;
      } catch (error) {
        discardPendingOwnership(pending);
        throw error;
      }
    },
    async unsubscribeWorkspaceConfigV4(params) {
      const entry = findBySubscription(
        "workspace-config",
        params,
        params.subscriptionId,
        forwardedUnsubscribeRoute(params),
      );
      if (!entry) return;
      await unsubscribeOwnedEntry(entry, params.runtimePolicy);
    },
    async resyncWorkspaceConfigV4(params) {
      return resyncOwned("workspace-config", params);
    },
    onDynamicWorkspaceConfigFrame(params) {
      return routedEvent<WorkspaceConfigTopicWireCandidate>(
        "workspace-config",
        params,
        base.onDynamicWorkspaceConfigFrame(params),
      );
    },
  };

  const service = new Proxy(base, {
    get(target, property, receiver) {
      const override = Reflect.get(overrides, property, receiver);
      if (override !== undefined) return override;
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  return {
    service,
    setTransportFlowState(state) {
      return enqueueTransportFlowState(state);
    },
    async dispose() {
      if (disposed) return;
      // close 必须排在已入队 SAT/DRN 之后；即使控制 RPC 失败也继续 owned cleanup。
      await enqueueTransportFlowState("closed").catch(() => {});
      if (disposed) return;
      disposed = true;
      handshakeComplete = false;
      helloIssued = false;
      boundClientId = null;
      clientWorkflowRunDeltas = false;
      const entries = Array.from(owned.values());
      owned.clear();
      routeKeyByOwnership.clear();
      for (const group of pendingByOwnership.values()) {
        for (const pending of group) {
          pending.frames.length = 0;
          pending.stagedBytes = 0;
          pending.overflowReason = null;
        }
      }
      pendingByOwnership.clear();
      for (const route of routedFrameEvents.values()) {
        route.upstream.dispose();
        route.emitter.dispose();
      }
      routedFrameEvents.clear();
      runtimeLifecycleDisposable?.dispose();
      runtimeRestartDisposable?.dispose();
      runtimeGenerationByWorkspaceKey.clear();
      attachmentFlowRoutes.clear();
      forwardedFlowStateByRoute.clear();
      await Promise.allSettled(entries.map((entry) => unsubscribeBase(entry)));
    },
  };
}

// Share RPC 复用同一内部 carrier 写入规则，不能复制一套连接身份拼装。
export { withTrustedConnection as withTrustedStepvokeAgentV4Connection };
