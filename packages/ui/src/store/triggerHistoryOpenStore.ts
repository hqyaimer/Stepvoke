import { create } from "zustand";

/**
 * 打开「触发记录」整页主视图的请求桥接 store（2026-12-21，docs/trigger-system.md
 * 「触发记录整页视图」节）。
 *
 * 背景：触发入口在侧栏触发器文件夹的条目行里（无绑定会话的条目：fixed 档 / 从未触发 /
 * system 对账轮），而记录页是整页主视图（WorkspaceMainView，状态在 App 根）。照
 * flowBoardOpenStore 同款桥模式：入口写入 pending 请求，App 层 bridge hook 订阅并消费
 * （按 workspaceKey 匹配，避免多 workspace 实例串开）。
 */
export interface TriggerHistoryOpenRequest {
  /** 唯一请求 id，保证连续点击也能触发消费。 */
  requestId: string;
  /** workspaceIdentity?.trim() || workspacePath，用于匹配目标 workspace。 */
  workspaceKey: string;
  /** 触发器条目 id（组条目 = trigger-group 前缀的组 id，页面按成员触发器并集聚合）。 */
  triggerEntryId: string;
}

interface TriggerHistoryOpenStoreState {
  pendingRequest: TriggerHistoryOpenRequest | null;
  requestOpen: (request: Omit<TriggerHistoryOpenRequest, "requestId">) => void;
  consumeRequest: (requestId: string) => void;
}

let requestSeq = 0;

export const useTriggerHistoryOpenStore = create<TriggerHistoryOpenStoreState>((set) => ({
  pendingRequest: null,
  requestOpen: (request) => {
    requestSeq += 1;
    set({
      pendingRequest: { ...request, requestId: `trigger-history-open:${requestSeq}` },
    });
  },
  consumeRequest: (requestId) => {
    set((state) =>
      state.pendingRequest?.requestId === requestId ? { pendingRequest: null } : state,
    );
  },
}));
