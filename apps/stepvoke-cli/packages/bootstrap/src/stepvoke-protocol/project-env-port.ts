import type {
  ProjectEnvRuntimePort,
  ProjectEnvListRequest,
  ProjectEnvSetRequest,
  ProjectEnvDeleteRequest,
  ProjectEnvPortListResult,
  ProjectEnvPortVarResult,
  ProjectEnvPortDeleteResult,
} from "@stepvoke/contracts";
import {
  stepvokeProtocolMethods,
  stepvokeProjectEnvListParamsSchema,
  stepvokeProjectEnvSetParamsSchema,
  stepvokeProjectEnvDeleteParamsSchema,
  stepvokeProjectEnvListResultSchema,
  stepvokeProjectEnvSetResultSchema,
  stepvokeProjectEnvDeleteResultSchema,
  resolveWorkspaceKey,
} from "@stepvoke/shared";
import {
  protocolTraceFromTraceContext,
  requireSession,
  type StepvokeProtocolAgentServerContext,
  type StepvokeProtocolClientRequestOptions,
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
  context: StepvokeProtocolAgentServerContext,
): ProjectEnvRuntimePort {
  // 会话锚点 + 工作区信封 + trace 选项（ops-panel-port 同构）：requireSession 顺带校验
  // 会话在册；workspace 信封只在有身份/远端标记时携带。
  const envelope = (
    request: ProjectEnvListRequest,
  ): { workspaceEnvelope: Record<string, unknown>; requestOptions: StepvokeProtocolClientRequestOptions } => {
    const record = requireSession(context, request.sessionId);
    const workspaceIdentity = record.workspace.workspaceIdentity?.trim() || undefined;
    const remoteSessionId = record.workspace.remoteSessionId?.trim() || undefined;
    // 修复（2026-12-10）：workspace 信封此前把 workspacePath/identity 平铺在 params
    // 顶层，而协议 schema（stepvokeWorkspaceRefSchema，strict）声明的是嵌套 workspace
    // 对象且必填 workspaceKey——带身份/远端标记的会话会被判 unrecognized_keys。
    // 改为嵌套 ref（trigger-runtime-port 同款形制）并按 resolveWorkspaceKey 补
    // workspaceKey；本地无身份会话信封仍为空，线上行为不变。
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
    async list(request: ProjectEnvListRequest): Promise<ProjectEnvPortListResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.projectEnvList,
        stepvokeProjectEnvListParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
        }),
        stepvokeProjectEnvListResultSchema,
        requestOptions,
      );
    },
    async set(request: ProjectEnvSetRequest): Promise<ProjectEnvPortVarResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.projectEnvSet,
        stepvokeProjectEnvSetParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          key: request.key,
          value: request.value,
          ...(request.isSecret !== undefined ? { isSecret: request.isSecret } : {}),
          ...(request.description !== undefined ? { description: request.description } : {}),
          ...(request.enabled !== undefined ? { enabled: request.enabled } : {}),
        }),
        stepvokeProjectEnvSetResultSchema,
        requestOptions,
      );
    },
    async delete(request: ProjectEnvDeleteRequest): Promise<ProjectEnvPortDeleteResult> {
      const { workspaceEnvelope, requestOptions } = envelope(request);
      return await context.requestClient(
        stepvokeProtocolMethods.projectEnvDelete,
        stepvokeProjectEnvDeleteParamsSchema.parse({
          sessionId: request.sessionId,
          ...workspaceEnvelope,
          actor: request.actor,
          key: request.key,
        }),
        stepvokeProjectEnvDeleteResultSchema,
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

const stateByContext = new WeakMap<StepvokeProtocolAgentServerContext, ProtocolProjectEnvState>();

export function projectEnvState(
  context: StepvokeProtocolAgentServerContext,
): ProtocolProjectEnvState {
  let state = stateByContext.get(context);
  if (!state) {
    state = { port: createProtocolProjectEnvPort(context) };
    stateByContext.set(context, state);
  }
  return state;
}
