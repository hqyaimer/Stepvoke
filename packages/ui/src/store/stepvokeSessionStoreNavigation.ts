/**
 * Stepvoke Session Store 导航切片 —— 任务前进/后退历史管理
 *
 * 从 stepvokeSessionStore.ts 拆分出来，封装所有任务导航相关的初始状态和 action。
 * 通过 createNavigationSlice(set, get) 返回可直接展开到 store 的对象。
 */
import { Emitter } from "@stepvoke/rpc";
import {
  createTaskNavigationHistory,
  goBack as navGoBack,
  goForward as navGoForward,
  pushAutomationsNavEntry,
  pushPluginStoreNavEntry,
  pushProjectEnvVarsNavEntry,
  pushMessageFlowBoardNavEntry,
  pushTriggerHistoryNavEntry,
  removeTaskFromHistory,
  type AutomationsNavigationTab,
  type WorkspaceNavEntry,
  type TaskNavEntry,
} from "@/lib/taskNavigationHistory.js";
import type { StepvokeSessionStoreState } from "./stepvokeSessionStoreTypes.js";

type SetFn = (
  partial:
    | StepvokeSessionStoreState
    | Partial<StepvokeSessionStoreState>
    | ((
        state: StepvokeSessionStoreState,
      ) => StepvokeSessionStoreState | Partial<StepvokeSessionStoreState>),
) => void;
type GetFn = () => StepvokeSessionStoreState;

// 查看事实只由完整导航提交发布；tab 激活与历史游标移动都可能暴露缓存任务，不能代替提交。
const taskNavigationCommitted = new Emitter<TaskNavEntry>();
export const onTaskNavigationCommitted = taskNavigationCommitted.event;
export function notifyTaskNavigationCommitted(target: Omit<TaskNavEntry, "kind">): void {
  taskNavigationCommitted.fire({ kind: "task", ...target });
}

/**
 * 创建导航切片，供 store creator 展开使用：
 * `...createNavigationSlice(set, get)`
 */
export function createNavigationSlice(set: SetFn, get: GetFn) {
  return {
    taskNavHistory: createTaskNavigationHistory(),

    taskNavPushAutomations: (
      workspacePath: string,
      workspaceIdentity?: string,
      automationId?: string,
      automationTab?: AutomationsNavigationTab,
    ) => {
      set((state) => ({
        taskNavHistory: pushAutomationsNavEntry(
          state.taskNavHistory,
          workspacePath,
          workspaceIdentity,
          automationId,
          automationTab,
        ),
      }));
    },

    taskNavPushPluginStore: (workspacePath: string, workspaceIdentity?: string) => {
      set((state) => ({
        taskNavHistory: pushPluginStoreNavEntry(
          state.taskNavHistory,
          workspacePath,
          workspaceIdentity,
        ),
      }));
    },

    // 项目环境变量表（2026-12-03，specs/project-env-vars.md）：与 automations 同款入栈。
    taskNavPushProjectEnvVars: (workspacePath: string, workspaceIdentity?: string) => {
      set((state) => ({
        taskNavHistory: pushProjectEnvVarsNavEntry(
          state.taskNavHistory,
          workspacePath,
          workspaceIdentity,
        ),
      }));
    },

    // 消息流看板（2026-12-09，specs/message-flow-board.md）：同款入栈。
    taskNavPushMessageFlowBoard: (workspacePath: string, workspaceIdentity?: string) => {
      set((state) => ({
        taskNavHistory: pushMessageFlowBoardNavEntry(
          state.taskNavHistory,
          workspacePath,
          workspaceIdentity,
        ),
      }));
    },

    // 触发记录整页（2026-12-21，docs/trigger-system.md「触发记录整页视图」）：同款入栈；
    // triggerEntryId 使前进/后退能还原到同一触发器的记录页。
    taskNavPushTriggerHistory: (
      workspacePath: string,
      triggerEntryId: string,
      workspaceIdentity?: string,
    ) => {
      set((state) => ({
        taskNavHistory: pushTriggerHistoryNavEntry(
          state.taskNavHistory,
          workspacePath,
          triggerEntryId,
          workspaceIdentity,
        ),
      }));
    },

    taskNavGoBack: (): WorkspaceNavEntry | null => {
      const state = get();
      const result = navGoBack(state.taskNavHistory);
      if (!result) {
        return null;
      }

      set({ taskNavHistory: result.history });
      return result.entry;
    },

    taskNavGoForward: (): WorkspaceNavEntry | null => {
      const state = get();
      const result = navGoForward(state.taskNavHistory);
      if (!result) {
        return null;
      }

      set({ taskNavHistory: result.history });
      return result.entry;
    },

    removeTaskFromNavHistory: (taskId: string) => {
      set((state) => ({
        taskNavHistory: removeTaskFromHistory(state.taskNavHistory, taskId),
      }));
    },
  };
}
