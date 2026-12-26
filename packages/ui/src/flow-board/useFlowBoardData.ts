import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FlowBoardQueryResult } from "@stepvoke/shared";
import { useServices } from "@/hooks/useServices.js";
import { logger } from "@/logger.js";

/**
 * 消息流看板数据 hook（2026-12-09，specs/message-flow-board.md §4.1）：调 host 侧只读
 * 聚合查询 + 打开期间定时轻刷新（实时性；关页即断，不驻留连接——spec §8.11）。
 * 服务缺席（旧 host / 测试 double）按不可用降级，不给假数据。
 */

export type FlowBoardWindow = "24h" | "7d" | "30d" | "all";

const WINDOW_MS: Record<Exclude<FlowBoardWindow, "all">, number> = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

const REFRESH_INTERVAL_MS = 10_000;
// 单页事件上限与 CLI 缺省一致。真机首验：2000 节点全量渲染 DOM 是 10 秒空窗的主因
// （节点 + SVG 连线无虚拟化），500 在全量模式下仍够铺满数屏，超出走截断提示缩窗。
const QUERY_LIMIT = 500;

export interface FlowBoardData {
  result: FlowBoardQueryResult | null;
  /** true = 服务缺席（旧 host）；渲染降级提示。 */
  unavailable: boolean;
  loading: boolean;
  error: boolean;
  /** 最近一次查询失败的错误信息（页面透出，吞掉细节只会让空窗无法诊断）。 */
  errorMessage: string | null;
  truncated: boolean;
  refresh: () => void;
}

export function useFlowBoardData({
  workspacePath,
  workspaceIdentity,
  window: windowKey,
  paused,
}: {
  workspacePath: string;
  workspaceIdentity?: string;
  window: FlowBoardWindow;
  /** 只看异常等纯前端筛选不重查；reserved 供未来服务端筛选。 */
  paused?: boolean;
}): FlowBoardData {
  const { stepvokeAgentService } = useServices();
  const [state, setState] = useState<{
    result: FlowBoardQueryResult | null;
    error: boolean;
    errorMessage: string | null;
  }>({ result: null, error: false, errorMessage: null });
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);
  const disposedRef = useRef(false);
  // workspace 分代（2026-12-26 项目切换残留修复）：refresh 依赖 workspacePath，切换项目
  // 会拆装 effect 并重查，但 A 项目在途查询的迟返回包仍可能写进 B 的 state——按 workspace
  // 分代，仅当代号匹配才落 state；loadingRef 在切 workspace 时同步复位，防 A 的在途
  // 查询把 B 的首查吞掉（同一 ref 跨项目共享的历史窗口）。
  const workspaceGenerationRef = useRef(0);
  const lastWorkspaceKey = `${workspacePath}\u0000${workspaceIdentity ?? ""}`;
  const lastWorkspaceKeyRef = useRef(lastWorkspaceKey);
  if (lastWorkspaceKeyRef.current !== lastWorkspaceKey) {
    lastWorkspaceKeyRef.current = lastWorkspaceKey;
    workspaceGenerationRef.current += 1;
    loadingRef.current = false;
    // 迟到的 A 代结果因代号失配不再写入；立即清空旧数据，B 的首查落地前不显示 A 的看板。
    setState({ result: null, error: false, errorMessage: null });
  }
  const generationAtFetchRef = useRef(workspaceGenerationRef.current);
  // 窗口起点必须按 windowKey 记忆化：裸 Date.now() 每次渲染都是新值 → refresh 身份
  // 每渲染都变 → useEffect([refresh]) 每渲染拆装并立刻重查 → 「查询→setState→渲染→
  // 再查询」死循环（2026-12-09 真机实锤：CLI 日志 128 次 delta/分钟，页面被查询风暴
  // 连带全量重渲染拖死——「加载慢」的真凶，不是查询慢也不是构建慢）。
  const fromMs = useMemo(
    () => (windowKey === "all" ? undefined : Date.now() - WINDOW_MS[windowKey]),
    [windowKey],
  );

  const refresh = useCallback(async () => {
    if (paused || loadingRef.current || !stepvokeAgentService.queryFlowEvents) return;
    loadingRef.current = true;
    generationAtFetchRef.current = workspaceGenerationRef.current;
    setLoading(true);
    const startedAt = Date.now();
    try {
      const result = await stepvokeAgentService.queryFlowEvents({
        workspacePath,
        workspaceIdentity,
        fromMs,
        limit: QUERY_LIMIT,
      });
      logger.warn("Flow board query elapsed", {
        event: "flow_board.query_elapsed",
        workspacePath,
        elapsedMs: Date.now() - startedAt,
        events: result.events.length,
      });
      if (
        !disposedRef.current &&
        generationAtFetchRef.current === workspaceGenerationRef.current
      ) {
        setState({ result, error: false, errorMessage: null });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn("Flow board query failed", {
        event: "flow_board.query_failed",
        workspacePath,
        elapsedMs: Date.now() - startedAt,
        errorMessage: message,
      });
      if (
        !disposedRef.current &&
        generationAtFetchRef.current === workspaceGenerationRef.current
      ) {
        setState((prev) => ({ result: prev.result, error: true, errorMessage: message }));
      }
    } finally {
      if (generationAtFetchRef.current === workspaceGenerationRef.current) {
        loadingRef.current = false;
        if (!disposedRef.current) setLoading(false);
      }
    }
    // fromMs 记忆化后仅随窗口档位变化；workspace 变更重查。
  }, [paused, stepvokeAgentService, workspacePath, workspaceIdentity, fromMs]);

  useEffect(() => {
    disposedRef.current = false;
    void refresh();
    const timer = setInterval(() => void refresh(), REFRESH_INTERVAL_MS);
    return () => {
      disposedRef.current = true;
      clearInterval(timer);
    };
  }, [refresh]);

  const manualRefresh = useCallback(() => void refresh(), [refresh]);

  return {
    result: state.result,
    unavailable: !stepvokeAgentService.queryFlowEvents,
    loading,
    error: state.error,
    errorMessage: state.errorMessage,
    truncated: state.result?.hasMore ?? false,
    refresh: manualRefresh,
  };
}
