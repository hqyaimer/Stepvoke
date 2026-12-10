import { create } from "zustand";

/**
 * 打开「消息流看板」主视图的请求桥接 store（2026-12-09，specs/message-flow-board.md §6.1）。
 *
 * 背景：触发入口在会话行悬停按钮 / 右键菜单里，挂载位置很深；而看板是项目级整页主视图
 * （WorkspaceMainView，状态在 App 根）。为避免把一个新回调贯穿整棵任务列表树，照
 * modelTrajectoryStore 同款桥模式：入口写入 pending 请求，App 层 bridge hook 订阅并消费
 * （按 workspaceKey 匹配，避免多 workspace 实例串开）。
 */
export interface FlowBoardOpenRequest {
  /** 唯一请求 id，保证连续点击也能触发消费。 */
  requestId: string;
  /** workspaceIdentity?.trim() || workspacePath，用于匹配目标 workspace。 */
  workspaceKey: string;
}

interface FlowBoardOpenStoreState {
  pendingRequest: FlowBoardOpenRequest | null;
  requestOpen: (request: Omit<FlowBoardOpenRequest, "requestId">) => void;
  consumeRequest: (requestId: string) => void;
}

let requestSeq = 0;

export const useFlowBoardOpenStore = create<FlowBoardOpenStoreState>((set) => ({
  pendingRequest: null,
  requestOpen: (request) => {
    requestSeq += 1;
    set({
      pendingRequest: { ...request, requestId: `flow-board-open:${requestSeq}` },
    });
  },
  consumeRequest: (requestId) => {
    set((state) =>
      state.pendingRequest?.requestId === requestId ? { pendingRequest: null } : state,
    );
  },
}));
