import { useEffect } from "react";
import { useTriggerHistoryOpenStore } from "@/store/triggerHistoryOpenStore.js";

/**
 * 订阅「打开触发记录页」请求并交给 App 层主视图导航（2026-12-21，docs/trigger-system.md
 * 「触发记录整页视图」节）。按 workspaceKey 匹配后调用 onOpen（= handleOpenTriggerHistory：
 * 入导航历史 + 切主视图 + 记下目标条目 id），再消费请求；与 useFlowBoardOpenBridge 同款。
 */
export function useTriggerHistoryOpenBridge(
  ownWorkspaceKey: string,
  onOpen: (triggerEntryId: string) => void,
): void {
  useEffect(() => {
    const handlePending = (
      pendingRequest: ReturnType<
        typeof useTriggerHistoryOpenStore.getState
      >["pendingRequest"],
    ) => {
      if (!pendingRequest || pendingRequest.workspaceKey !== ownWorkspaceKey) {
        return;
      }
      onOpen(pendingRequest.triggerEntryId);
      useTriggerHistoryOpenStore.getState().consumeRequest(pendingRequest.requestId);
    };

    // 订阅期间可能已有 pending 请求（点击与挂载存在竞态），先处理一次当前值。
    handlePending(useTriggerHistoryOpenStore.getState().pendingRequest);
    return useTriggerHistoryOpenStore.subscribe((state) => {
      handlePending(state.pendingRequest);
    });
  }, [onOpen, ownWorkspaceKey]);
}
