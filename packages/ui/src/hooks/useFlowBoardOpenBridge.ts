import { useEffect } from "react";
import { useFlowBoardOpenStore } from "@/store/flowBoardOpenStore.js";

/**
 * 订阅「打开消息流看板」请求并交给 App 层主视图导航（2026-12-09，specs/message-flow-board.md）。
 * 按 workspaceKey 匹配后调用 onOpen（= handleOpenMessageFlowBoard：入导航历史 + 切主视图），
 * 再消费请求；与 useModelTrajectoryOpenBridge 同款。
 */
export function useFlowBoardOpenBridge(ownWorkspaceKey: string, onOpen: () => void): void {
  useEffect(() => {
    const handlePending = (
      pendingRequest: ReturnType<typeof useFlowBoardOpenStore.getState>["pendingRequest"],
    ) => {
      if (!pendingRequest || pendingRequest.workspaceKey !== ownWorkspaceKey) {
        return;
      }
      onOpen();
      useFlowBoardOpenStore.getState().consumeRequest(pendingRequest.requestId);
    };

    // 订阅期间可能已有 pending 请求（点击与挂载存在竞态），先处理一次当前值。
    handlePending(useFlowBoardOpenStore.getState().pendingRequest);
    return useFlowBoardOpenStore.subscribe((state) => {
      handlePending(state.pendingRequest);
    });
  }, [onOpen, ownWorkspaceKey]);
}
