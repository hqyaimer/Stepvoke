import type { PartnerRosterScopeRuntimePort } from "@stepvoke/contracts";
import {
  stepvokePartnerRosterScopeParamsSchema,
  stepvokePartnerRosterScopeResultSchema,
  stepvokeProtocolMethods,
  resolveWorkspaceKey,
} from "@stepvoke/shared";
import {
  protocolTraceFromTraceContext,
  requireSession,
  type StepvokeProtocolAgentServerContext,
} from "./server-types.js";

/**
 * ProtocolPartnerRosterScopePort —— PartnerRosterScopeRuntimePort 的 CLI 侧实现（2026-12-16
 * 名单裁剪，specs/partner-agents.md §5）：成员会话的名册可见集现查转 partnerRosterScope
 * 反向请求，由 Host 现查「勾选集 ∪ 名册自有」（配置事实源在 host AppSettings）。消费方 =
 * Agent 工具名册投影（agent listing）与 partner 域清单——未授权 worker 在成员侧名单中
 * 根本不出现。独立 CLI（无 Host）时端口缺席 = 不过滤（fail-open）。15s TTL 缓存：域清单
 * /名册投影每轮都可能反查，host 现查成本一次设置 + 名册读；机主改勾选最迟 15s 反映到
 * 枚举面（派发触达执法不受本缓存影响——那是每派发现查）。
 */
export function createProtocolPartnerRosterScopePort(
  context: StepvokeProtocolAgentServerContext,
): PartnerRosterScopeRuntimePort {
  const cache = new Map<string, { ids: string[]; at: number }>();
  return {
    async allowedAgentIds({ sessionId, workspacePath, personId, trace }) {
      const record = requireSession(context, sessionId);
      const cacheKey = `${record.workspace.workspacePath}|${personId}`;
      const cached = cache.get(cacheKey);
      if (cached && Date.now() - cached.at < SCOPE_CACHE_TTL_MS) return cached.ids;
      const workspaceIdentity = record.workspace.workspaceIdentity?.trim() || undefined;
      const remoteSessionId = record.workspace.remoteSessionId?.trim() || undefined;
      const result = await context.requestClient(
        stepvokeProtocolMethods.partnerRosterScope,
        stepvokePartnerRosterScopeParamsSchema.parse({
          sessionId,
          ...(workspaceIdentity || remoteSessionId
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
            : {}),
          personId,
        }),
        stepvokePartnerRosterScopeResultSchema,
        trace ? { trace: protocolTraceFromTraceContext(trace) } : {},
      );
      cache.set(cacheKey, { ids: result.allowedAgentIds, at: Date.now() });
      return result.allowedAgentIds;
    },
  };
}

const SCOPE_CACHE_TTL_MS = 15_000;

// ---- context 级单例（projectEnvState 同款）：端口自身带 TTL 缓存，单例只为减少对象
// churn 并对齐既有模式。 ----

interface ProtocolPartnerRosterScopeState {
  port: PartnerRosterScopeRuntimePort;
}

const stateByContext = new WeakMap<
  StepvokeProtocolAgentServerContext,
  ProtocolPartnerRosterScopeState
>();

export function partnerRosterScopeState(
  context: StepvokeProtocolAgentServerContext,
): ProtocolPartnerRosterScopeState {
  let state = stateByContext.get(context);
  if (!state) {
    state = { port: createProtocolPartnerRosterScopePort(context) };
    stateByContext.set(context, state);
  }
  return state;
}
