import type {
  TriggerRuntimeInstallRequest,
  TriggerRuntimeInstallResult,
  TriggerRuntimeOpenLoginRequest,
  TriggerRuntimeOpenLoginResult,
  TriggerRuntimePort,
  TriggerRuntimeRouteEventsRequest,
  TriggerRuntimeRouteEventsResult,
} from "@stepvoke/contracts";
import {
  stepvokeProtocolMethods,
  stepvokeTriggerRuntimeInstallParamsSchema,
  stepvokeTriggerRuntimeInstallResultSchema,
  stepvokeTriggerRuntimeOpenLoginParamsSchema,
  stepvokeTriggerRuntimeOpenLoginResultSchema,
  stepvokeTriggerRuntimeRouteEventsParamsSchema,
  stepvokeTriggerRuntimeRouteEventsResultSchema,
  resolveWorkspaceKey,
} from "@stepvoke/shared";
import {
  protocolTraceFromTraceContext,
  requireSession,
  type StepvokeProtocolAgentServerContext,
  type StepvokeProtocolClientRequestOptions,
} from "./server-types.js";

/**
 * ProtocolTriggerRuntimePort —— TriggerRuntimePort 的 CLI 侧实现（2026-11-22 python 主
 * 运行时改造，docs/trigger-python-runtime.md §3.3）：ManageTriggers install_packages 每次
 * 转成 triggerRuntime/installPackages 反向请求，由 Host 落到触发器引擎（解释器/venv
 * ensure + pip + 依赖台账 + 重启活跃 python 脚本）。请求在途直至完成/失败（分钟级 pip，
 * 协议逐请求超时不适用）；独立 CLI（无 Host）时 requestClient 失败 → handler 报错引导
 * （诚实拒绝）。agentContactDispatch 同款机制（server-types 的 requestClient 信封路由）。
 * 2026-11-25 分发器裁决：routeEvents 同机制——RouteEvents 标记转 triggerRuntime/routeEvents
 * 反向请求，宿主落到引擎 routeEvents（会话 key 反查 + routing 门控 + RouteMarkQueue 兑现）。
 */
export function createProtocolTriggerRuntimePort(
  context: StepvokeProtocolAgentServerContext,
): TriggerRuntimePort {
  return {
    async installPackages(
      request: TriggerRuntimeInstallRequest,
    ): Promise<TriggerRuntimeInstallResult> {
      const record = requireSession(context, request.sessionId);
      const workspaceIdentity = record.workspace.workspaceIdentity?.trim() || undefined;
      const remoteSessionId = record.workspace.remoteSessionId?.trim() || undefined;
      return await context.requestClient(
        stepvokeProtocolMethods.triggerRuntimeInstallPackages,
        stepvokeTriggerRuntimeInstallParamsSchema.parse({
          sessionId: request.sessionId,
          ...(workspaceIdentity || remoteSessionId
            ? {
                workspace: {
                  workspacePath: record.workspace.workspacePath,
                  ...(workspaceIdentity ? { workspaceIdentity } : {}),
                  ...(remoteSessionId ? { remoteSessionId } : {}),
                  // strict ref 必填 workspaceKey（2026-12-10 补）：此前缺该字段，带身份/
                  // 远端标记的会话触发的安装/路由/登录请求会被 schema 拒绝。
                  workspaceKey: resolveWorkspaceKey({
                    workspacePath: record.workspace.workspacePath,
                    ...(workspaceIdentity ? { workspaceIdentity } : {}),
                  }),
                },
              }
            : {}),
          packages: request.packages,
        }),
        stepvokeTriggerRuntimeInstallResultSchema,
        buildRequestOptions(request.trace),
      );
    },
    async routeEvents(
      request: TriggerRuntimeRouteEventsRequest,
    ): Promise<TriggerRuntimeRouteEventsResult> {
      const record = requireSession(context, request.sessionId);
      const workspaceIdentity = record.workspace.workspaceIdentity?.trim() || undefined;
      const remoteSessionId = record.workspace.remoteSessionId?.trim() || undefined;
      return await context.requestClient(
        stepvokeProtocolMethods.triggerRuntimeRouteEvents,
        stepvokeTriggerRuntimeRouteEventsParamsSchema.parse({
          sessionId: request.sessionId,
          ...(workspaceIdentity || remoteSessionId
            ? {
                workspace: {
                  workspacePath: record.workspace.workspacePath,
                  ...(workspaceIdentity ? { workspaceIdentity } : {}),
                  ...(remoteSessionId ? { remoteSessionId } : {}),
                  // strict ref 必填 workspaceKey（2026-12-10 补）：此前缺该字段，带身份/
                  // 远端标记的会话触发的安装/路由/登录请求会被 schema 拒绝。
                  workspaceKey: resolveWorkspaceKey({
                    workspacePath: record.workspace.workspacePath,
                    ...(workspaceIdentity ? { workspaceIdentity } : {}),
                  }),
                },
              }
            : {}),
          routes: request.routes,
        }),
        stepvokeTriggerRuntimeRouteEventsResultSchema,
        buildRequestOptions(request.trace),
      );
    },
    async openLogin(
      request: TriggerRuntimeOpenLoginRequest,
    ): Promise<TriggerRuntimeOpenLoginResult> {
      const record = requireSession(context, request.sessionId);
      const workspaceIdentity = record.workspace.workspaceIdentity?.trim() || undefined;
      const remoteSessionId = record.workspace.remoteSessionId?.trim() || undefined;
      return await context.requestClient(
        stepvokeProtocolMethods.triggerRuntimeOpenLogin,
        stepvokeTriggerRuntimeOpenLoginParamsSchema.parse({
          sessionId: request.sessionId,
          ...(workspaceIdentity || remoteSessionId
            ? {
                workspace: {
                  workspacePath: record.workspace.workspacePath,
                  ...(workspaceIdentity ? { workspaceIdentity } : {}),
                  ...(remoteSessionId ? { remoteSessionId } : {}),
                  // strict ref 必填 workspaceKey（2026-12-10 补）：此前缺该字段，带身份/
                  // 远端标记的会话触发的安装/路由/登录请求会被 schema 拒绝。
                  workspaceKey: resolveWorkspaceKey({
                    workspacePath: record.workspace.workspacePath,
                    ...(workspaceIdentity ? { workspaceIdentity } : {}),
                  }),
                },
              }
            : {}),
          triggerId: request.triggerId,
          ...(request.url !== undefined ? { url: request.url } : {}),
        }),
        stepvokeTriggerRuntimeOpenLoginResultSchema,
        buildRequestOptions(request.trace),
      );
    },
  };
}

// ---- context 级单例（agentContactState 同款）：createWorkspaceStepvokeApp 每个 app
// 都会取一次端口；端口无状态，单例只为减少对象 churn 并对齐既有模式。 ----

interface ProtocolTriggerRuntimeState {
  port: TriggerRuntimePort;
}

const stateByContext = new WeakMap<StepvokeProtocolAgentServerContext, ProtocolTriggerRuntimeState>();

export function triggerRuntimeState(
  context: StepvokeProtocolAgentServerContext,
): ProtocolTriggerRuntimeState {
  let state = stateByContext.get(context);
  if (!state) {
    state = { port: createProtocolTriggerRuntimePort(context) };
    stateByContext.set(context, state);
  }
  return state;
}

function buildRequestOptions(
  traceContext: TriggerRuntimeInstallRequest["trace"],
): StepvokeProtocolClientRequestOptions {
  return traceContext ? { trace: protocolTraceFromTraceContext(traceContext) } : {};
}
