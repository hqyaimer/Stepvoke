import { normalizeAgentProfiles, type AgentProfile } from "./profile.js";
import type { ModelSelection, TraceContext } from "@robindone/contracts";

export interface AgentDefinitionsSnapshot {
  readonly activeAgents: readonly Readonly<AgentProfile>[];
  /**
   * 模型方案 subtask 槽位缺省（specs/model-presets.md §5 注入点 5）：随 Host 快照每父轮
   * 刷新；缺席 = 无方案（subagent 维持父继承既有链）。仅在 profile 无显式模型且无执行
   * override 时作为父继承之前的缺省。
   */
  readonly presetSubtaskModelSelection?: ModelSelection;
}

/** 同步读取已发布的内存快照；加载、覆盖和移除由提供方负责。 */
export type GetAgentDefinitions = () => AgentDefinitionsSnapshot;

export type LoadAgentDefinitions = (input: {
  signal: AbortSignal;
  traceContext: TraceContext;
}) => Promise<AgentDefinitionsSnapshot>;

/** 新父上下文替换快照；加载失败由 turn 收尾，不能吞掉断连错误后继续请求模型。 */
export function createTurnAgentDefinitions(
  getInitial: GetAgentDefinitions,
  load?: LoadAgentDefinitions,
) {
  let snapshot: AgentDefinitionsSnapshot | undefined;
  return {
    get: (): AgentDefinitionsSnapshot => snapshot ?? getInitial(),
    async prepare(input: Parameters<LoadAgentDefinitions>[0]): Promise<void> {
      if (!load) return;
      const next = await load(input);
      input.signal.throwIfAborted();
      snapshot = structuredClone(next);
    },
  };
}

export function createAgentDefinitionsReader(
  profiles: readonly AgentProfile[],
  options: Parameters<typeof normalizeAgentProfiles>[1] = {},
  presetSubtaskModelSelection?: ModelSelection,
): GetAgentDefinitions {
  const snapshot: AgentDefinitionsSnapshot = {
    activeAgents: normalizeAgentProfiles(profiles, options),
    ...(presetSubtaskModelSelection ? { presetSubtaskModelSelection } : {}),
  };
  return () => snapshot;
}
