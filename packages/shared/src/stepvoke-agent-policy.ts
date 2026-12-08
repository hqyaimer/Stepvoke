import { z } from "zod";
import type { CommandAgentSource } from "./command-types.js";
import type { StepvokeProvider } from "./stepvoke-task-types-core.js";

export const STEPVOKE_AGENT_PROVIDER = "glm" satisfies StepvokeProvider;
export const STEPVOKE_AGENT_PROVIDER_LABEL = "Stepvoke Agent";
export const STEPVOKE_COMMAND_AGENT_SOURCE = "stepvokeAgent" satisfies CommandAgentSource;

/**
 * 解析持久化/relay 数据时的 provider 归一 schema：
 * 已移除的第三方 provider 历史值仅作为归一化输入保留，统一收敛为 glm；
 * 其它非法值保持拒绝，与收窄前的校验边界一致。
 */
export const legacyStepvokeProviderSchema = z
  .enum(["claude", "opencode", "gemini", "codex", "glm"])
  .transform((): typeof STEPVOKE_AGENT_PROVIDER => STEPVOKE_AGENT_PROVIDER);

export const STEPVOKE_ENABLED_AGENT_PROVIDERS = [
  STEPVOKE_AGENT_PROVIDER,
] as const satisfies readonly StepvokeProvider[];

export const STEPVOKE_COMMAND_AGENT_SOURCES = [
  STEPVOKE_COMMAND_AGENT_SOURCE,
] as const satisfies readonly CommandAgentSource[];

export function normalizeAgentProviderToStepvokeAgent(
  _provider?: StepvokeProvider | null,
): StepvokeProvider {
  return STEPVOKE_AGENT_PROVIDER;
}

export function normalizeAgentProvidersToStepvokeAgent(
  _providers?: ReadonlyArray<StepvokeProvider> | null,
): StepvokeProvider[] {
  return [...STEPVOKE_ENABLED_AGENT_PROVIDERS];
}

export function normalizeCommandAgentSourceToStepvokeAgent(
  _agentSource?: CommandAgentSource | null,
): CommandAgentSource {
  return STEPVOKE_COMMAND_AGENT_SOURCE;
}

export function isStepvokeAgentProvider(
  provider: StepvokeProvider | null | undefined,
): provider is typeof STEPVOKE_AGENT_PROVIDER {
  return provider === STEPVOKE_AGENT_PROVIDER;
}
