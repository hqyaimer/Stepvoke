import {
  STEPVOKE_AGENT_PROVIDER,
  STEPVOKE_AGENT_PROVIDER_LABEL,
  type StepvokeProvider,
} from "@stepvoke/shared";

export const STEPVOKE_AGENT_PROVIDERS: StepvokeProvider[] = [STEPVOKE_AGENT_PROVIDER];

export const STEPVOKE_AGENT_PROVIDER_LABELS: Record<StepvokeProvider, string> = {
  glm: STEPVOKE_AGENT_PROVIDER_LABEL,
};

export function supportsStepvokeSessionFork(provider: StepvokeProvider): boolean {
  void provider;
  // 功能开关：fork 入口恢复对所有 Stepvoke provider 开放；实际可操作性仍由 task 状态、
  // assistant 目标和运行中保护 guard 控制，避免把 active/failed 分支暴露为可 fork。
  return true;
}

export function shouldHideStepvokeSessionForkAction(provider: StepvokeProvider): boolean {
  return !supportsStepvokeSessionFork(provider);
}
