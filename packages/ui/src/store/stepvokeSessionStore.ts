/**
 * Stepvoke session UI 状态 store
 *
 * 一个 tab 对应一个 workspace，所以聊天相关状态也必须按 workspace 分桶保存。
 * 这样切换标签页时，当前任务、输入中的草稿态和初始化状态才不会互相串台。
 */
import { create } from "zustand";
import { shouldExposeE2EStoreBridge } from "@/lib/e2eStoreBridge.js";
import { type StepvokeSessionStoreState } from "./stepvokeSessionStoreTypes.js";
import { getWorkspaceState } from "./stepvokeSessionStoreSelectors.js";
import { createNavigationSlice } from "./stepvokeSessionStoreNavigation.js";
import { createTaskSlice } from "./stepvokeSessionStoreTaskSlice.js";
import { createWorkspaceSlice } from "./stepvokeSessionStoreWorkspaceSlice.js";
import { uiMemoryDiagnosticsRegistry } from "@/lib/memoryDiagnostics.js";

export const useStepvokeSessionStore = create<StepvokeSessionStoreState>()((set, get) => ({
  workspaces: {},
  ...createNavigationSlice(set, get),
  ...createWorkspaceSlice(set),
  ...createTaskSlice(set),
  getWorkspaceState: (workspacePath: string, workspaceIdentity?: string) =>
    getWorkspaceState(get(), workspacePath, workspaceIdentity),
}));

type StepvokeSessionStoreE2EBridge = typeof useStepvokeSessionStore;

declare global {
  interface Window {
    __stepvokeSessionStoreE2E?: StepvokeSessionStoreE2EBridge;
  }
}

if (shouldExposeE2EStoreBridge()) {
  // E2E 诊断入口必须由 WDIO 显式打开，不能复用 STEPVOKE_ENV=test，避免产品测试环境暴露可变全局 store。
  window.__stepvokeSessionStoreE2E = useStepvokeSessionStore;
}

// ────────────────────────────────────────────
// Re-exports: 保持外部 `from '@/store/stepvokeSessionStore'` 的导入路径继续工作
// ────────────────────────────────────────────
export * from "./stepvokeSessionStoreTypes.js";
export * from "./stepvokeSessionStoreSelectors.js";
// Re-export navigation types used externally:
export type {
  TaskNavigationHistory,
  TaskNavEntry,
  WorkspaceNavEntry,
} from "@/lib/taskNavigationHistory.js";

// 内存诊断计数器：workspace 桶全仓无删除路径，先落日志。
uiMemoryDiagnosticsRegistry.register("sessionStore", () => ({
  workspaces: Object.keys(useStepvokeSessionStore.getState().workspaces).length,
}));
