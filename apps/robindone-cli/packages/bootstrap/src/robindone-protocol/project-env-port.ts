import type {
  ProjectEnvRuntimePort,
  ProjectEnvListRequest,
  ProjectEnvSetRequest,
  ProjectEnvDeleteRequest,
  ProjectEnvPortListResult,
  ProjectEnvPortVarResult,
  ProjectEnvPortDeleteResult,
} from "@robindone/contracts";
import {
  robindoneProtocolMethods,
  robindoneProjectEnvListParamsSchema,
  robindoneProjectEnvSetParamsSchema,
  robindoneProjectEnvDeleteParamsSchema,
  robindoneProjectEnvListResultSchema,
  robindoneProjectEnvSetResultSchema,
  robindoneProjectEnvDeleteResultSchema,
} from "@robindone/shared";
import {
  protocolTraceFromTraceContext,
  requireSession,
  type RobinDoneProtocolAgentServerContext,
  type RobinDoneProtocolClientRequestOptions,
} from "./server-types.js";

/**
 * ProtocolProjectEnvPort —— ProjectEnvRuntimePort 的 CLI 侧实现（2026-12-03，
 * specs/project-env-vars.md）：ManageProjectEnv 每个动作转成 projectEnv/* 反向请求，
 * 由 Host 落到 env 服务（IProjectEnvService，key 校验/限额/机密加密在服务层强制）。
 * actor 由 handler 按会话身份机制层派生后随请求携带（落库 updated_by）；请求在途直至
 * 完成/失败（本地 SQLite 写 + 引擎变更桥，协议逐请求超时不适用）；独立 CLI（无 Host）
 * 时 requestClient 失败 → handler 报错引导（诚实拒绝）。ops-panel-port 同款机制。
 */
export function createProtocolProjectEnvPort(
  context: RobinDoneProtocolAgentServerContext,
): ProjectEnvRuntimePort {
  // 会话锚点 + 工作区信封 + trace 选项（ops-panel-port 同构）：requireSession 顺带校验
  // 会话在册；workspace 信封只在有身份/远端标记时携带。
  const envelope = (
    request: ProjectEnvListRequest,
  ): { workspaceEnvelope: Record<string, unknown>; requestOptions: RobinDoneProtocolClientRequestOptions } => {
    const record = requireSession(context, request.sessionId);
    const workspaceIdentity = record.workspace.workspaceIdentity?.trim() || undefined;
    const remoteSessionId = record.workspace.remoteSessionId?.trim() || undefined;
    return {
      workspaceEnvelope:
        workspaceIdentity || remoteSessionId
          ? {
              workspacePath: record.workspace.workspacePath,
              ...(workspaceIdentity ? { workspaceIdentity } : {}),
              ...(remoteSessionId ? { remoteSessionId } : {}),
            }
          : {},
      requestOptions: request.trace
        ? { trace: protocolTraceFromTraceContext(request.trace) }
        : {},
    };
  };
  return {
    async list(request: ProjectEnvListRequest): Promise<ProjectEnvPortListResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        robindoneProtocolMethods.projectEnvList,
        robindoneProjectEnvListParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
        }),
        robindoneProjectEnvListResultSchema,
        requestOptions,
      );
    },
    async set(request: ProjectEnvSetRequest): Promise<ProjectEnvPortVarResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        robindoneProtocolMethods.projectEnvSet,
        robindoneProjectEnvSetParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          key: request.key,
          value: request.value,
          ...(request.isSecret !== undefined ? { isSecret: request.isSecret } : {}),
          ...(request.description !== undefined ? { description: request.description } : {}),
          ...(request.enabled !== undefined ? { enabled: request.enabled } : {}),
        }),
        robindoneProjectEnvSetResultSchema,
        requestOptions,
      );
    },
    async delete(request: ProjectEnvDeleteRequest): Promise<ProjectEnvPortDeleteResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        robindoneProtocolMethods.projectEnvDelete,
        robindoneProjectEnvDeleteParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          key: request.key,
        }),
        robindoneProjectEnvDeleteResultSchema,
        requestOptions,
      );
    },
  };
}

// ---- context 级单例（opsPanelState 同款）：端口无状态，单例只为减少对象 churn 并对齐
// 既有模式。 ----

interface ProtocolProjectEnvState {
  port: ProjectEnvRuntimePort;
}

const stateByContext = new WeakMap<RobinDoneProtocolAgentServerContext, ProtocolProjectEnvState>();

export function projectEnvState(
  context: RobinDoneProtocolAgentServerContext,
): ProtocolProjectEnvState {
  let state = stateByContext.get(context);
  if (!state) {
    state = { port: createProtocolProjectEnvPort(context) };
    stateByContext.set(context, state);
  }
  return state;
}
