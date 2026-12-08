import type { StepvokeSessionStateSnapshot } from "@stepvoke/shared";
import type {
  StepvokeSessionWorkspaceTarget,
  StepvokeTaskTarget,
} from "#src/stepvoke-session/stepvokeSession.js";

function getWorkspaceKey(target: StepvokeSessionWorkspaceTarget): string {
  return target.workspaceIdentity?.trim() || target.workspacePath;
}

function getSessionScopedKey(target: StepvokeTaskTarget): string {
  return `${getWorkspaceKey(target)}\0${target.sessionId}`;
}

export function createStepvokeDeferredDraftRegistry() {
  const sessionKeys = new Set<string>();

  return {
    remember(
      params: StepvokeSessionWorkspaceTarget,
      snapshot: StepvokeSessionStateSnapshot,
    ): void {
      sessionKeys.add(
        getSessionScopedKey({
          workspacePath: snapshot.session.workspace.workspacePath,
          workspaceIdentity:
            snapshot.session.workspace.workspaceIdentity ?? params.workspaceIdentity,
          sessionId: snapshot.session.sessionId,
        }),
      );
    },

    has(target: StepvokeTaskTarget): boolean {
      return sessionKeys.has(getSessionScopedKey(target));
    },

    forget(target: StepvokeTaskTarget): void {
      sessionKeys.delete(getSessionScopedKey(target));
    },
  };
}
