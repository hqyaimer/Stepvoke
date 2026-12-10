import type {
  OpsPanelRuntimePort,
  OpsPanelListEntriesRequest,
  OpsPanelGetEntryRequest,
  OpsPanelCreateEntryRequest,
  OpsPanelResolveFeedbackRequest,
  OpsPanelAcknowledgeReviewRequest,
  OpsPanelAppendProgressRequest,
  OpsPanelUpdateProgressRequest,
  OpsPanelDeleteProgressRequest,
  OpsPanelPortView,
  OpsPanelPortEntryResult,
  OpsPanelPortProgressView,
  OpsPanelPortProgressEntryResult,
  OpsPanelPortProgressDeleteResult,
} from "@stepvoke/contracts";
import {
  stepvokeProtocolMethods,
  stepvokeOpsPanelListEntriesParamsSchema,
  stepvokeOpsPanelGetEntryParamsSchema,
  stepvokeOpsPanelCreateEntryParamsSchema,
  stepvokeOpsPanelResolveFeedbackParamsSchema,
  stepvokeOpsPanelAcknowledgeReviewParamsSchema,
  stepvokeOpsPanelAppendProgressParamsSchema,
  stepvokeOpsPanelUpdateProgressParamsSchema,
  stepvokeOpsPanelDeleteProgressParamsSchema,
  stepvokeOpsPanelGetProgressViewParamsSchema,
  stepvokeOpsPanelViewResultSchema,
  stepvokeOpsPanelEntryResultSchema,
  stepvokeOpsPanelProgressViewResultSchema,
  stepvokeOpsPanelProgressEntryResultSchema,
  stepvokeOpsPanelProgressDeleteResultSchema,
  resolveWorkspaceKey,
} from "@stepvoke/shared";
import {
  protocolTraceFromTraceContext,
  requireSession,
  type StepvokeProtocolAgentServerContext,
  type StepvokeProtocolClientRequestOptions,
} from "./server-types.js";

/**
 * ProtocolOpsPanelPort —— OpsPanelRuntimePort 的 CLI 侧实现（2026-11-24 运营面板 MVP；
 * v2 2026-11-30 重定位）：ManageOpsPanel 每个动作转成 opsPanel/* 反向请求，由 Host 落
 * 到面板服务（IOpsPanelService，权限矩阵 + worker 可见性在服务层强制）。actor 由 handler
 * 按会话身份机制层派生后随请求携带；请求在途直至完成/失败（面板动作是本地 SQLite +
 * 可能的会话唤醒投递，协议逐请求超时不适用）；独立 CLI（无 Host）时 requestClient 失败
 * → handler 报错引导（诚实拒绝）。triggerRuntimePort 同款机制（server-types 的
 * requestClient 信封路由）。
 */
export function createProtocolOpsPanelPort(
  context: StepvokeProtocolAgentServerContext,
): OpsPanelRuntimePort {
  // 会话锚点 + 工作区信封 + trace 选项（trigger-runtime-port 同构）：requireSession
  // 顺带校验会话在册；workspace 信封只在有身份/远端标记时携带（与 installPackages 一致）。
  const envelope = (
    request: OpsPanelListEntriesRequest,
  ): { workspaceEnvelope: Record<string, unknown>; requestOptions: StepvokeProtocolClientRequestOptions } => {
    const record = requireSession(context, request.sessionId);
    const workspaceIdentity = record.workspace.workspaceIdentity?.trim() || undefined;
    const remoteSessionId = record.workspace.remoteSessionId?.trim() || undefined;
    return {
      // 修复（2026-12-10）：与 project-env-port 同款——workspace 信封改嵌套 ref 并补
      // workspaceKey（此前平铺顶层字段会被 strict schema 判 unrecognized_keys）。
      workspaceEnvelope:
        workspaceIdentity || remoteSessionId
          ? {
              workspace: {
                workspacePath: record.workspace.workspacePath,
                ...(workspaceIdentity ? { workspaceIdentity } : {}),
                ...(remoteSessionId ? { remoteSessionId } : {}),
                workspaceKey: resolveWorkspaceKey({
                  workspacePath: record.workspace.workspacePath,
                  ...(workspaceIdentity ? { workspaceIdentity } : {}),
                }),
              },
            }
          : {},
      requestOptions: request.trace
        ? { trace: protocolTraceFromTraceContext(request.trace) }
        : {},
    };
  };
  return {
    async listEntries(request: OpsPanelListEntriesRequest): Promise<OpsPanelPortView> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.opsPanelListEntries,
        stepvokeOpsPanelListEntriesParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
        }),
        stepvokeOpsPanelViewResultSchema,
        requestOptions,
      );
    },
    async getEntry(request: OpsPanelGetEntryRequest): Promise<OpsPanelPortEntryResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.opsPanelGetEntry,
        stepvokeOpsPanelGetEntryParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          entryId: request.entryId,
        }),
        stepvokeOpsPanelEntryResultSchema,
        requestOptions,
      );
    },
    async createEntry(request: OpsPanelCreateEntryRequest): Promise<OpsPanelPortEntryResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.opsPanelCreateEntry,
        stepvokeOpsPanelCreateEntryParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          kind: request.kind,
          title: request.title,
          body: request.body,
          // 审核内容包清单（v2 重定位：一次提审 = 内容包多项清单；index/判定字段服务端收口）。
          ...(request.items !== undefined ? { items: request.items } : {}),
          // 来源标记（2026-11-24 录入与来源拆分）：master 代录反馈必传 user|master。
          // 2026-11-25 实测缺陷（P1-2）：此处漏转发 author，工具链六段唯独这一段断——
          // 服务层按"缺 author"误报，master 的 create_feedback 完全不可用。
          ...(request.author !== undefined ? { author: request.author } : {}),
        }),
        stepvokeOpsPanelEntryResultSchema,
        requestOptions,
      );
    },
    async resolveFeedback(
      request: OpsPanelResolveFeedbackRequest,
    ): Promise<OpsPanelPortEntryResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.opsPanelResolveFeedback,
        stepvokeOpsPanelResolveFeedbackParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          entryId: request.entryId,
          ...(request.note !== undefined ? { note: request.note } : {}),
        }),
        stepvokeOpsPanelEntryResultSchema,
        requestOptions,
      );
    },
    async acknowledgeReview(
      request: OpsPanelAcknowledgeReviewRequest,
    ): Promise<OpsPanelPortEntryResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.opsPanelAcknowledgeReview,
        stepvokeOpsPanelAcknowledgeReviewParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          entryId: request.entryId,
          ...(request.note !== undefined ? { note: request.note } : {}),
        }),
        stepvokeOpsPanelEntryResultSchema,
        requestOptions,
      );
    },
    // ---- 进度账本（2026-11-25，specs/progress-ledger.md）：master 独占维护 ----
    async getProgressView(request: OpsPanelListEntriesRequest): Promise<OpsPanelPortProgressView> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.opsPanelGetProgressView,
        stepvokeOpsPanelGetProgressViewParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
        }),
        stepvokeOpsPanelProgressViewResultSchema,
        requestOptions,
      );
    },
    async appendProgress(
      request: OpsPanelAppendProgressRequest,
    ): Promise<OpsPanelPortProgressEntryResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.opsPanelAppendProgress,
        stepvokeOpsPanelAppendProgressParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          title: request.title,
          ...(request.body !== undefined ? { body: request.body } : {}),
          ...(request.links !== undefined ? { links: request.links } : {}),
        }),
        stepvokeOpsPanelProgressEntryResultSchema,
        requestOptions,
      );
    },
    async updateProgress(
      request: OpsPanelUpdateProgressRequest,
    ): Promise<OpsPanelPortProgressEntryResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.opsPanelUpdateProgress,
        stepvokeOpsPanelUpdateProgressParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          entryId: request.entryId,
          ...(request.title !== undefined ? { title: request.title } : {}),
          ...(request.body !== undefined ? { body: request.body } : {}),
          ...(request.links !== undefined ? { links: request.links } : {}),
        }),
        stepvokeOpsPanelProgressEntryResultSchema,
        requestOptions,
      );
    },
    async deleteProgress(
      request: OpsPanelDeleteProgressRequest,
    ): Promise<OpsPanelPortProgressDeleteResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.opsPanelDeleteProgress,
        stepvokeOpsPanelDeleteProgressParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          entryId: request.entryId,
        }),
        stepvokeOpsPanelProgressDeleteResultSchema,
        requestOptions,
      );
    },
  };
}

// ---- context 级单例（triggerRuntimeState 同款）：createWorkspaceStepvokeApp 每个 app
// 都会取一次端口；端口无状态，单例只为减少对象 churn 并对齐既有模式。 ----

interface ProtocolOpsPanelState {
  port: OpsPanelRuntimePort;
}

const stateByContext = new WeakMap<StepvokeProtocolAgentServerContext, ProtocolOpsPanelState>();

export function opsPanelState(context: StepvokeProtocolAgentServerContext): ProtocolOpsPanelState {
  let state = stateByContext.get(context);
  if (!state) {
    state = { port: createProtocolOpsPanelPort(context) };
    stateByContext.set(context, state);
  }
  return state;
}
