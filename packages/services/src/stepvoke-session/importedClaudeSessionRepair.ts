import type { StepvokeSessionStateSnapshot } from "@stepvoke/shared";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import { repairImportedClaudeSessionSnapshot } from "#src/session/claude-native/importedClaudeHistoryRepair.js";
import type { IStepvokeAgentService } from "#src/stepvoke-agent/stepvokeAgent.js";
import type {
  StepvokeSessionReadParams,
  StepvokeSessionResumeParams,
} from "#src/stepvoke-session/stepvokeSession.js";

const logger = createServiceLogger("stepvoke-session-service");

export async function repairEmptyImportedClaudeSessionSnapshot(params: {
  agentService: IStepvokeAgentService;
  snapshot: StepvokeSessionStateSnapshot;
  target: StepvokeSessionResumeParams | StepvokeSessionReadParams;
}): Promise<StepvokeSessionStateSnapshot> {
  const repaired = await repairImportedClaudeSessionSnapshot({
    snapshot: params.snapshot,
    target: {
      workspacePath: params.target.workspacePath,
      workspaceIdentity: params.target.workspaceIdentity,
      taskId: params.target.sessionId,
      ...("mcpServers" in params.target && params.target.mcpServers
        ? { mcpServers: params.target.mcpServers }
        : {}),
    },
    createSession: (input) => params.agentService.createSession(input),
    onRepair: (history) => {
      logger.warn(
        undefined,
        `[stepvoke-session-service] Claude 导入 session 历史异常，按 ${history.source} 回填 taskId=${params.target.sessionId}`,
      );
    },
  });
  return repaired ?? params.snapshot;
}
