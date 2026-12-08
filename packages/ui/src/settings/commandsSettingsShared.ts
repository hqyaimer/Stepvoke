import {
  STEPVOKE_AGENT_PROVIDER,
  STEPVOKE_COMMAND_AGENT_SOURCES,
  type StepvokeProvider,
  type CommandAgentSource,
} from "@stepvoke/shared";

export const COMMAND_AGENT_SOURCES = [
  ...STEPVOKE_COMMAND_AGENT_SOURCES,
] as const satisfies readonly CommandAgentSource[];

export const COMMAND_AGENT_SOURCE_META: Record<
  CommandAgentSource,
  {
    labelId: string;
    provider: StepvokeProvider;
    pathHint: string;
  }
> = {
  stepvokeAgent: {
    labelId: "settings.commands.source.stepvokeAgent",
    pathHint: "~/.stepvoke/commands",
    provider: STEPVOKE_AGENT_PROVIDER,
  },
};
