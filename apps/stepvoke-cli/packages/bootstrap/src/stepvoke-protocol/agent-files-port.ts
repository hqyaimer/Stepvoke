import type {
  AgentFilesRuntimePort,
  AgentFilesListRequest,
  AgentFilesRegisterRequest,
  AgentFilesSetStatusRequest,
  AgentFilesSetAllowedUsersRequest,
  AgentFilesReconcileReportRequest,
  AgentFilesMarkReconciledRequest,
  AgentFilesPortListResult,
  AgentFilesPortEntryResult,
  AgentFilesPortOkResult,
  AgentFilesPortReconcileReportResult,
} from "@stepvoke/contracts";
import {
  stepvokeProtocolMethods,
  stepvokeAgentFilesListParamsSchema,
  stepvokeAgentFilesRegisterParamsSchema,
  stepvokeAgentFilesSetStatusParamsSchema,
  stepvokeAgentFilesSetAllowedUsersParamsSchema,
  stepvokeAgentFilesReconcileReportParamsSchema,
  stepvokeAgentFilesMarkReconciledParamsSchema,
  stepvokeAgentFilesListResultSchema,
  stepvokeAgentFilesEntryResultSchema,
  stepvokeAgentFilesOkResultSchema,
  stepvokeAgentFilesReconcileReportResultSchema,
  resolveWorkspaceKey,
} from "@stepvoke/shared";
import {
  protocolTraceFromTraceContext,
  requireSession,
  type StepvokeProtocolAgentServerContext,
  type StepvokeProtocolClientRequestOptions,
} from "./server-types.js";

/**
 * ProtocolAgentFilesPort —— AgentFilesRuntimePort 的 CLI 侧实现（2026-12-13，
 * specs/partner-agents.md §6/§7）：ManageAgentFiles 与文件写 hook 每个动作转成
 * agentFiles/* 反向请求，由 Host 落到登记服务（IAgentFilesService，可见性/登记/墓碑/
 * 改名配对语义在服务层强制）。actor（personId + writer + domain）由 handler 按会话身份
 * 机制层派生后随请求携带；请求在途直至完成/失败（中央 SQLite 写，协议逐请求超时不适用）；
 * 独立 CLI（无 Host）时 requestClient 失败 → handler 报错引导（诚实拒绝）。
 * project-env-port 同款机制（workspace 信封嵌套 ref 形制见其 2026-12-10 修复注释）。
 */
export function createProtocolAgentFilesPort(
  context: StepvokeProtocolAgentServerContext,
): AgentFilesRuntimePort {
  const envelope = (
    request: AgentFilesListRequest,
  ): { workspaceEnvelope: Record<string, unknown>; requestOptions: StepvokeProtocolClientRequestOptions } => {
    const record = requireSession(context, request.sessionId);
    const workspaceIdentity = record.workspace.workspaceIdentity?.trim() || undefined;
    const remoteSessionId = record.workspace.remoteSessionId?.trim() || undefined;
    return {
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
    async list(request: AgentFilesListRequest): Promise<AgentFilesPortListResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.agentFilesList,
        stepvokeAgentFilesListParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          ...(request.includeDeleted !== undefined ? { includeDeleted: request.includeDeleted } : {}),
          ...(request.changedSinceMs !== undefined ? { changedSinceMs: request.changedSinceMs } : {}),
        }),
        stepvokeAgentFilesListResultSchema,
        requestOptions,
      );
    },
    async register(request: AgentFilesRegisterRequest): Promise<AgentFilesPortEntryResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.agentFilesRegister,
        stepvokeAgentFilesRegisterParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          relPath: request.relPath,
          ...(request.contentHash !== undefined ? { contentHash: request.contentHash } : {}),
          ...(request.size !== undefined ? { size: request.size } : {}),
          ...(request.mtimeMs !== undefined ? { mtimeMs: request.mtimeMs } : {}),
        }),
        stepvokeAgentFilesEntryResultSchema,
        requestOptions,
      );
    },
    async setStatus(request: AgentFilesSetStatusRequest): Promise<AgentFilesPortOkResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.agentFilesSetStatus,
        stepvokeAgentFilesSetStatusParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          status: request.status,
          ...(request.fileId !== undefined ? { fileId: request.fileId } : {}),
          ...(request.relPath !== undefined ? { relPath: request.relPath } : {}),
        }),
        stepvokeAgentFilesOkResultSchema,
        requestOptions,
      );
    },
    async setAllowedUsers(
      request: AgentFilesSetAllowedUsersRequest,
    ): Promise<AgentFilesPortEntryResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.agentFilesSetAllowedUsers,
        stepvokeAgentFilesSetAllowedUsersParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          ...(request.fileId !== undefined ? { fileId: request.fileId } : {}),
          ...(request.relPath !== undefined ? { relPath: request.relPath } : {}),
          personIds: request.personIds,
        }),
        stepvokeAgentFilesEntryResultSchema,
        requestOptions,
      );
    },
    async reconcileReport(
      request: AgentFilesReconcileReportRequest,
    ): Promise<AgentFilesPortReconcileReportResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.agentFilesReconcileReport,
        stepvokeAgentFilesReconcileReportParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
        }),
        stepvokeAgentFilesReconcileReportResultSchema,
        requestOptions,
      );
    },
    async markReconciled(request: AgentFilesMarkReconciledRequest): Promise<AgentFilesPortOkResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.agentFilesMarkReconciled,
        stepvokeAgentFilesMarkReconciledParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
        }),
        stepvokeAgentFilesOkResultSchema,
        requestOptions,
      );
    },
  };
}

// ---- context 级单例（projectEnvState 同款）：端口无状态，单例只为减少对象 churn 并对齐
// 既有模式。 ----

interface ProtocolAgentFilesState {
  port: AgentFilesRuntimePort;
}

const stateByContext = new WeakMap<StepvokeProtocolAgentServerContext, ProtocolAgentFilesState>();

export function agentFilesState(
  context: StepvokeProtocolAgentServerContext,
): ProtocolAgentFilesState {
  let state = stateByContext.get(context);
  if (!state) {
    state = { port: createProtocolAgentFilesPort(context) };
    stateByContext.set(context, state);
  }
  return state;
}
