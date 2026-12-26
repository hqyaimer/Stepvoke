import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Bot,
  MessageSquare,
  RefreshCw,
  TriangleAlert,
  User,
  Zap,
} from "lucide-react";
import type { FlowBoardEvent, FlowLane, ProgressEntry } from "@stepvoke/shared";
import { LOCAL_OWNER_PERSON_ID } from "@stepvoke/shared";
import { useStepvokeIntl } from "@/i18n/index.js";
import { logger } from "@/logger.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { TASK_GROUP_COLOR_CLASS, type StepvokeTaskGroupColor } from "@/project-sidebar/grouped/types.js";
import { FLOW_LANE_HEADER_HEIGHT, FLOW_LANE_WIDTH, FLOW_ROW_PITCH } from "./flowBoardModel.js";
import {
  buildFlowBoardLayout,
  flowLaneKey,
  isAbnormalEvent,
  isSynthesizedTakeover,
  type FlowBoardEdge,
  type FlowBoardLane,
  type FlowBoardLayout,
  type FlowBoardNode,
} from "./flowBoardModel.js";
import { useFlowBoardData, type FlowBoardWindow } from "./useFlowBoardData.js";

/**
 * 消息流看板整页主视图（2026-12-09，specs/message-flow-board.md）。
 *
 * 项目级只读时序图：竖向顺序轴 + 参与者泳道（用户 / 主智能体 / 每个 worker 一列），
 * 节点 = 跨会话消息与轮执行条，连线 = 跨会话消息传递（requestId/replyToRequestId 锚定）。
 * 点击节点跳到对应会话（看板状态随导航历史保持）；样式纪律见 reference/ZCode/DESIGN.md
 * （text-ui-* 字号轴、组色头像、workflow token 族细线）。
 */

const WINDOW_OPTIONS: Array<{ key: FlowBoardWindow; labelId: string }> = [
  { key: "24h", labelId: "flowBoard.window24h" },
  { key: "7d", labelId: "flowBoard.window7d" },
  { key: "30d", labelId: "flowBoard.window30d" },
  { key: "all", labelId: "flowBoard.windowAll" },
];

/** 走线空隙扩宽（2026-12-10 用户裁决「要走线的位置间距拉大」）：水平段要横穿泳道的
 * 行间空隙额外加高这么多，线从空隙中线穿过，不再擦过/压过消息块。 */
const FLOW_PASS_GAP = 16;

/** 进度分隔带高度（2026-12-10 用户裁决「基于进度分段，中间加灰色文字分隔」）：
 * 账本条目在总览时间轴上插入全宽分隔，上下各留约 13px 边距（带高 36 = 分隔行 ~14
 * + 上下余量）。与走线扩宽同界时叠加。 */
const FLOW_DIVIDER_GAP = 36;

/** 进度账本只读投影（运营面板进度 tab 同源同款；嵌入无服务回退空表）。刷新 =
 * 挂载拉取 + `state:ops-panel` 广播（append/update_progress 都会广播），不加轮询——
 * 看板主数据已有 10s 轮询，分隔随下次广播/重挂载跟进。 */
function useFlowBoardProgress(workspacePath: string): ProgressEntry[] {
  const services = useBaseWorkspaceServices();
  const [entries, setEntries] = useState<ProgressEntry[]>([]);
  useEffect(() => {
    const service = services.opsPanelService;
    if (!service) return undefined;
    let cancelled = false;
    const refresh = async () => {
      try {
        const view = await service.getProgressView({ workspacePath, actor: { role: "user" } });
        if (!cancelled) setEntries(view.entries);
      } catch {
        // 只读投影读不到保持空表（remote 场景），不打日志刷屏。
      }
    };
    void refresh();
    const subscription = services.broadcastService.onMessage((event: { channel: string }) => {
      if (event.channel === "state:ops-panel") void refresh();
    });
    return () => {
      cancelled = true;
      subscription.dispose();
    };
  }, [services, workspacePath]);
  return entries;
}

/** 组色只读投影（SessionPane useAgentGroupColors 同源同款；嵌入无服务回退空表）。 */
function useFlowBoardGroupColors(): (lane: FlowLane) => StepvokeTaskGroupColor | undefined {
  const services = useBaseWorkspaceServices();
  const [colors, setColors] = useState<ReadonlyMap<string, StepvokeTaskGroupColor>>(() => new Map());
  useEffect(() => {
    const service = services.taskGroupService;
    if (!service) return undefined;
    let cancelled = false;
    const refresh = async () => {
      try {
        const structure = await service.read();
        if (cancelled) return;
        const next = new Map<string, StepvokeTaskGroupColor>();
        for (const group of structure.groups) next.set(group.id, group.color);
        setColors(next);
      } catch {
        // 只读投影读不到保持空表（remote 场景），不打日志刷屏。
      }
    };
    void refresh();
    const subscription = services.broadcastService.onMessage((event: { channel: string }) => {
      if (event.channel === "state:task-groups") void refresh();
    });
    return () => {
      cancelled = true;
      subscription.dispose();
    };
  }, [services]);
  // 必须稳定回调：裸闭包每次渲染都是新身份，下游 layout useMemo 会每渲染全量重算
  // （2026-12-09「加载慢」归因第二刀，与 useFlowBoardData 的 fromMs 循环同类）。
  return useCallback(
    (lane: FlowLane) => {
      if (lane.kind === "worker" && lane.id) {
        return colors.get(`stepvoke-worker-${lane.id}`);
      }
      if (lane.kind === "master") {
        for (const [groupId, color] of colors) {
          if (groupId.startsWith("stepvoke-main-agent-")) return color;
        }
      }
      return undefined;
    },
    [colors],
  );
}

function formatClock(atMs: number): string {
  const date = new Date(atMs);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** 执行条时长（spec §3.5：轮时长写在执行条上；endedAt 缺席 = 进行中）。 */
function formatSpanDuration(startMs: number, endMs: number | undefined): string {
  if (endMs === undefined || endMs <= startMs) return "";
  const seconds = Math.round((endMs - startMs) / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m${String(seconds % 60).padStart(2, "0")}s`;
}

function NodeIcon({ event, className }: { event: FlowBoardEvent; className: string }) {
  switch (event.kind) {
    case "user_message":
      return <User className={className} />;
    case "contact_request":
    case "agent_input":
      return <MessageSquare className={className} />;
    case "interrupt":
      return <Zap className={className} />;
    case "pending_reply":
      return <TriangleAlert className={className} />;
    case "turn_span":
      return <Bot className={className} />;
  }
}

function nodeSummary(intl: { formatMessage: (d: { id: string }) => string }, event: FlowBoardEvent): string {
  switch (event.kind) {
    case "user_message":
    case "contact_request":
    case "interrupt":
    case "agent_input":
      return event.summary;
    case "pending_reply":
      return intl.formatMessage({ id: "flowBoard.pendingReplyBadge" });
    case "turn_span":
      return intl.formatMessage({ id: "flowBoard.turnLabel" });
  }
}

function nodeToneClass(event: FlowBoardEvent): string {
  // 用户接管通知标黄（2026-12-10 用户裁决「接管改为黄色，异常才是红色」）：接管是
  // 用户动作不是异常；轮次失败/会话关闭/重启中断等异常类合成通知保持 destructive。
  if (isSynthesizedTakeover(event)) {
    return "border-warning/60 bg-warning/10 text-warning";
  }
  if (isAbnormalEvent(event)) {
    return "border-destructive/60 bg-destructive/10 text-destructive";
  }
  switch (event.kind) {
    case "turn_span":
      return "border-border bg-surface text-foreground-subtle";
    case "agent_input":
      // 通知类投递（replyExpected=false）用弱化样式与请求区分（spec §3.3 虚线语义）。
      return event.replyExpected === false
        ? "border-border border-dashed bg-surface text-foreground-subtle"
        : "border-border bg-surface text-foreground";
    default:
      return "border-border bg-surface text-foreground";
  }
}

function FlowNode({
  node,
  laneIndex,
  rowOffsets,
  onOpenTask,
  onHover,
  intl,
}: {
  node: FlowBoardNode;
  laneIndex: number;
  rowOffsets: number[];
  onOpenTask: (sessionId: string) => void;
  onHover: (nodeId: string | null) => void;
  intl: { formatMessage: (d: { id: string }) => string };
}) {
  const x = laneIndex * FLOW_LANE_WIDTH + 12;
  const y = FLOW_LANE_HEADER_HEIGHT + node.row * FLOW_ROW_PITCH + (rowOffsets[node.row] ?? 0) + 4;
  const event = node.event;
  const isTurn = event.kind === "turn_span";
  const spanDuration = isTurn && event.kind === "turn_span" ? formatSpanDuration(node.at, event.endedAt) : null;
  // 执行条文本 = 时长 · 轮内最后一条有内容消息的开头（2026-12-10 真机反馈）——
  // 光秃秃的时长/省略号无法辨认这一轮干了什么。已结束但轮内没有任何文本输出的轮
  // （纯工具调用轮，真机 2026-12-10「光有时间的消息」取证）标注"无文本输出"自解释。
  const noTextOutput =
    isTurn && event.kind === "turn_span" && event.endedAt !== undefined && !event.summary;
  const spanText =
    isTurn && event.kind === "turn_span"
      ? [
          spanDuration,
          event.summary ?? "",
          noTextOutput ? intl.formatMessage({ id: "flowBoard.spanNoText" }) : "",
        ]
          .filter(Boolean)
          .join(" · ")
      : null;
  return (
    <button
      type="button"
      data-flow-board-node={node.id}
      onClick={() => onOpenTask(node.sessionId)}
      onMouseEnter={() => onHover(node.id)}
      onMouseLeave={() => onHover(null)}
      title={`${formatClock(node.at)} · ${nodeSummary(intl, event)}`}
      className={[
        "absolute flex max-w-[calc(100%-24px)] items-center gap-1.5 rounded-md border px-2 py-0.5",
        "text-ui-xs transition-colors hover:bg-surface-hover",
        isTurn ? "h-4" : "h-6",
        nodeToneClass(event),
      ].join(" ")}
      style={{ left: x, top: y, width: isTurn ? FLOW_LANE_WIDTH - 36 : FLOW_LANE_WIDTH - 24 }}
    >
      {!isTurn ? <NodeIcon event={event} className="size-3 shrink-0" /> : null}
      {!isTurn ? (
        <span className="truncate">{nodeSummary(intl, event)}</span>
      ) : (
        <span className="truncate text-ui-xs text-foreground-subtlest">
          {spanText || "…"}
        </span>
      )}
      {!isTurn ? <span className="ml-auto shrink-0 text-ui-xs text-foreground-subtlest">{formatClock(node.at)}</span> : null}
    </button>
  );
}

function FlowEdges({
  layout,
  laneIndexByKey,
  rowOffsets,
  hoveredNodeId,
}: {
  layout: FlowBoardLayout;
  laneIndexByKey: Map<string, number>;
  rowOffsets: number[];
  hoveredNodeId: string | null;
}) {
  const height =
    FLOW_LANE_HEADER_HEIGHT + layout.rowCount * FLOW_ROW_PITCH + (rowOffsets[layout.rowCount] ?? 0) + 24;
  const width = Math.max(1, layout.lanes.length * FLOW_LANE_WIDTH);
  // 节点（泳道,行）索引：锚点取块中心、请求线落点近邻吸附用。
  const nodeByLaneRow = new Map(layout.nodes.map((n) => [`${n.laneKey}:${n.row}`, n] as const));
  const rowTopY = (row: number) =>
    FLOW_LANE_HEADER_HEIGHT + row * FLOW_ROW_PITCH + (rowOffsets[row] ?? 0);
  const anchorY = (laneKey: string, row: number): number => {
    const node = nodeByLaneRow.get(`${laneKey}:${row}`);
    if (!node) return rowTopY(row) + 16;
    return rowTopY(node.row) + (node.event.kind === "turn_span" ? 12 : 16);
  };
  // 请求线的落点在接收泳道、块在发送泳道（同 at 的投递行）——±1 行近邻吸附到接收
  // 泳道的执行条/块中心，箭头正落在接收方的条上而非行间空隙。
  const anchorYWithSnap = (laneKey: string, row: number): number => {
    if (nodeByLaneRow.has(`${laneKey}:${row}`)) return anchorY(laneKey, row);
    for (const delta of [-1, 1]) {
      if (nodeByLaneRow.has(`${laneKey}:${row + delta}`)) return anchorY(laneKey, row + delta);
    }
    return anchorY(laneKey, row);
  };
  // 扩宽空隙的中线（2026-12-10 用户裁决）：上一行 h-6 块的下缘与下一行块上缘的中点，
  // 水平横穿段走在中线，块间空隙已按 FLOW_PASS_GAP 加高。
  const gapCenterY = (boundary: number): number => {
    const blockBottom = rowTopY(boundary) + 28;
    const nextBlockTop = rowTopY(boundary + 1) + 4;
    return (blockBottom + nextBlockTop) / 2;
  };
  // 悬停高亮（2026-12-10 用户裁决：基础线调浅、悬停消息块时加重其连线）：端点匹配——
  // 发出端精确；到达端若该格无节点（请求线悬空落点）按 ±1 行吸附匹配（与几何吸附同规）。
  const hoveredNode = hoveredNodeId ? layout.nodes.find((n) => n.id === hoveredNodeId) : undefined;
  const isHighlighted = (edge: FlowBoardEdge): boolean => {
    if (!hoveredNode) return false;
    if (edge.fromLaneKey === hoveredNode.laneKey && edge.fromRow === hoveredNode.row) return true;
    if (edge.toLaneKey !== hoveredNode.laneKey) return false;
    if (edge.toRow === hoveredNode.row) return true;
    return (
      !nodeByLaneRow.has(`${edge.toLaneKey}:${edge.toRow}`) &&
      Math.abs(edge.toRow - hoveredNode.row) === 1
    );
  };
  // 高亮线最后渲染（不被其它线埋住）。
  const orderedEdges = hoveredNode
    ? [...layout.edges].sort((a, b) => Number(isHighlighted(b)) - Number(isHighlighted(a)))
    : layout.edges;
  return (
    <svg className="pointer-events-none absolute inset-0" width={width} height={height}>
      {orderedEdges.map((edge) => {
        const fromIndex = laneIndexByKey.get(edge.fromLaneKey);
        const toIndex = laneIndexByKey.get(edge.toLaneKey);
        if (fromIndex === undefined || toIndex === undefined) return null;
        if (edge.kind === "dispatcher-route" && edge.fromLaneKey === edge.toLaneKey) return null;
        // 直角连线（2026-12-10 用户裁决）：阅读语义固定——接收块一律左缘入线，发送块
        // 一律右缘出线；行号全局唯一（每行至多一个节点）。
        // 下游（master→worker / user→worker）：发送块右缘出线 → 右沟槽垂直 → 接收块
        // 左缘入线。上游（worker→master 回报，草图裁决）：发送块右缘出线 → 右沟槽垂直
        // → 行间空隙横穿（空隙按需扩宽，永不压块）→ 接收块左沟槽垂直 → 左缘入线。
        // 同行跨多列（分发器路由/打断）与上游同构：出发右缘 → 沟槽 → 该行下方空隙
        // 横穿 → 接收块左缘。
        const leftward = toIndex < fromIndex;
        const sameRowCrossLane =
          !leftward && toIndex - fromIndex >= 2 && edge.fromRow === edge.toRow;
        const y1 = anchorY(edge.fromLaneKey, edge.fromRow);
        const y2 = anchorYWithSnap(edge.toLaneKey, edge.toRow);
        let pathD: string;
        let x2: number;
        if (leftward || sameRowCrossLane) {
          const x1 = fromIndex * FLOW_LANE_WIDTH + FLOW_LANE_WIDTH - 12;
          const channel1 = fromIndex * FLOW_LANE_WIDTH + FLOW_LANE_WIDTH;
          const channel2 = toIndex * FLOW_LANE_WIDTH;
          x2 = toIndex * FLOW_LANE_WIDTH + 12;
          // 横穿空隙：上游线走两端行号中点的空隙；同行程走该行下方的空隙。
          const passRow = leftward ? Math.floor((edge.fromRow + edge.toRow) / 2) : edge.fromRow;
          pathD = `M ${x1} ${y1} H ${channel1} V ${gapCenterY(passRow)} H ${channel2} V ${y2} H ${x2}`;
        } else {
          const x1 = fromIndex * FLOW_LANE_WIDTH + FLOW_LANE_WIDTH - 12;
          const channel = fromIndex * FLOW_LANE_WIDTH + FLOW_LANE_WIDTH;
          x2 = toIndex * FLOW_LANE_WIDTH + 12;
          pathD = `M ${x1} ${y1} H ${channel} V ${y2} H ${x2}`;
        }
        // 连线深浅用实色表达（2026-12-10 用户裁决：透明度会在重叠段叠加越画越深）：
        // 基础 = flow-edge 浅灰实色；悬停命中的线换前景色加重置顶，其余压暗一档换
        // flow-edge-dim。推断线与精确线**同色**（2026-12-10 用户裁决「虚线的颜色要跟
        // 实线一致」），线型（虚线）是唯一区分——dim 色虚线在浅主题里浅到读成"空槽"。
        // 异常/打断保持 destructive 实色。
        const highlighted = isHighlighted(edge);
        const stroke =
          edge.kind === "interrupt" || edge.abnormal
            ? "var(--color-destructive)"
            : highlighted
              ? "var(--color-foreground)"
              : hoveredNode
                ? "var(--color-flow-edge-dim)"
                : "var(--color-flow-edge)";
        const dash = edge.kind === "interrupt" || edge.inferred ? "4 3" : undefined;
        return (
          <g key={edge.id}>
            <path
              d={pathD}
              fill="none"
              stroke={stroke}
              strokeWidth={highlighted ? 2 : 1.5}
              strokeDasharray={dash}
            />
            <circle cx={x2} cy={y2} r={highlighted ? 3 : 2.5} fill={stroke} />
          </g>
        );
      })}
    </svg>
  );
}

export function FlowBoardPage({
  workspacePath,
  workspaceIdentity,
  onOpenTask,
}: {
  workspacePath: string;
  workspaceIdentity?: string;
  /** 节点点击 → 打开对应会话（导航回 chat 主视图；spec §6.2）。 */
  onOpenTask: (sessionId: string) => void;
}) {
  const { intl } = useStepvokeIntl();
  // 默认窗 = 全部 + 进入置底（2026-12-10 用户裁决：点进来直接看最新进度，不被 24h
  // 窗截断、也不停在顶部）。
  const [windowKey, setWindowKey] = useState<FlowBoardWindow>("all");
  const [onlyIssues, setOnlyIssues] = useState(false);
  // 悬停消息块 → 加重其连线（2026-12-10 用户裁决：基础线调浅 + 悬停聚焦）。
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastScrollKeyRef = useRef<string | null>(null);
  const groupColorOf = useFlowBoardGroupColors();
  const progressEntries = useFlowBoardProgress(workspacePath);
  const data = useFlowBoardData({ workspacePath, workspaceIdentity, window: windowKey });

  // 泳道列头显示名（2026-12-10 用户裁决：master 显示「主智能体」、user 显示「用户」）。
  // worker 列沿用其名；模型层 laneLabel 保持键语义，展示层做本地化替换。
  // 多用户（2026-12-11 specs/multi-user.md §6.3）：user 泳道按人分裂——owner 列显示
  // 「机主」，成员列显示其名快照（缺名回退 personId）。
  const laneDisplayName = (lane: FlowBoardLane): string => {
    if (lane.lane.kind === "user") {
      if (!lane.lane.id) return intl.formatMessage({ id: "flowBoard.laneUser" });
      if (lane.lane.id === LOCAL_OWNER_PERSON_ID) {
        return intl.formatMessage({ id: "flowBoard.laneOwner" });
      }
      return lane.lane.name ?? lane.lane.id;
    }
    if (lane.lane.kind === "master") return intl.formatMessage({ id: "flowBoard.laneMaster" });
    if (lane.lane.kind === "system") return intl.formatMessage({ id: "flowBoard.laneSystem" });
    return lane.label;
  };

  const layout = useMemo(() => {
    if (!data.result) return undefined;
    // 渲染侧计时（2026-12-09「加载慢」归因）：与 flow_board.query_elapsed 配对，
    // 区分查询耗时与布局/渲染耗时。
    const startedAt = Date.now();
    const built = buildFlowBoardLayout(data.result, groupColorOf);
    logger.warn("Flow board layout elapsed", {
      event: "flow_board.layout_elapsed",
      workspacePath,
      elapsedMs: Date.now() - startedAt,
      nodes: built.nodes.length,
      edges: built.edges.length,
      lanes: built.lanes.length,
    });
    return built;
  }, [data.result, groupColorOf, workspacePath]);

  const visibleNodes = useMemo(() => {
    if (!layout) return [];
    return onlyIssues ? layout.nodes.filter((node) => isAbnormalEvent(node.event)) : layout.nodes;
  }, [layout, onlyIssues]);

  const laneIndexByKey = useMemo(() => {
    const map = new Map<string, number>();
    layout?.lanes.forEach((lane, index) => map.set(lane.key, index));
    return map;
  }, [layout]);

  // 走线横穿边界（2026-12-10 用户裁决「要走线的位置间距拉大」）：上游线（向左跨列）
  // 用两端行号中点的空隙；同行跨多列的线（分发器路由/打断）用该行下方的空隙。多根
  // 线共用同一边界时只扩一次。
  const passBoundaries = useMemo(() => {
    const set = new Set<number>();
    if (!layout) return set;
    for (const edge of layout.edges) {
      const fromIndex = laneIndexByKey.get(edge.fromLaneKey);
      const toIndex = laneIndexByKey.get(edge.toLaneKey);
      if (fromIndex === undefined || toIndex === undefined) continue;
      if (toIndex < fromIndex) {
        set.add(Math.floor((edge.fromRow + edge.toRow) / 2));
      } else if (toIndex - fromIndex >= 2 && edge.fromRow === edge.toRow) {
        set.add(edge.fromRow);
      }
    }
    return set;
  }, [layout, laneIndexByKey]);

  // 进度分隔（2026-12-10 用户裁决「基于运营面板进度账本分段，中间加灰色文字分隔」）：
  // 每个账本条目在其 createdAt（落账时刻 = 相关消息之后）之后的首个节点前插一条全宽
  // 分隔；账本按 rowid 时间正序，底部为最新。首节点之前无界可挂（条目早于一切消息，
  // 如系统锚「项目初始化」）跳过；同界多条目合并标题。
  const progressDividers = useMemo(() => {
    if (!layout || progressEntries.length === 0) return [];
    const byBoundary = new Map<number, string[]>();
    for (const entry of progressEntries) {
      const at = Date.parse(entry.createdAt);
      if (!Number.isFinite(at)) continue;
      const node = layout.nodes.find((n) => n.at >= at);
      if (!node || node.row === 0) continue;
      const boundary = node.row - 1;
      const titles = byBoundary.get(boundary) ?? [];
      titles.push(entry.title);
      byBoundary.set(boundary, titles);
    }
    return [...byBoundary.entries()]
      .map(([boundary, titles]) => ({ boundary, label: titles.join(" / ") }))
      .sort((a, b) => a.boundary - b.boundary);
  }, [layout, progressEntries]);

  // 行号 → y 偏移表：边界 b 的扩宽/分隔带加在行 b 与 b+1 之间，行号更大的行整体下移。
  const rowOffsets = useMemo(() => {
    const dividerBoundaries = new Set(progressDividers.map((d) => d.boundary));
    const offsets: number[] = new Array((layout?.rowCount ?? 0) + 2).fill(0);
    let acc = 0;
    for (let row = 0; row < offsets.length; row += 1) {
      offsets[row] = acc;
      if (passBoundaries.has(row)) acc += FLOW_PASS_GAP;
      if (dividerBoundaries.has(row)) acc += FLOW_DIVIDER_GAP;
    }
    return offsets;
  }, [layout, passBoundaries, progressDividers]);

  // 分隔带几何（与 FlowEdges 的走线空隙同一坐标系）：带 = 上一行块下缘 → 下一行块
  // 上缘的整个空隙，整带垫背景色（2026-12-10 用户裁决「给这整个线的覆盖范围都加背景
  // 色」）。渲染分两层：带（背景+灰线）垫在连线之下遮泳道列线；标题文字垫在连线之
  // 上遮穿行的走线——线可以从带上跨过，但不会穿过文字。
  const dividerBand = (boundary: number): { top: number; height: number } => {
    const top = FLOW_LANE_HEADER_HEIGHT + boundary * FLOW_ROW_PITCH + (rowOffsets[boundary] ?? 0) + 28;
    const nextTop = FLOW_LANE_HEADER_HEIGHT + (boundary + 1) * FLOW_ROW_PITCH + (rowOffsets[boundary + 1] ?? 0) + 4;
    return { top, height: nextTop - top };
  };

  // 进入看板/切换时间窗后置底（2026-12-10 用户裁决「置底显示最新的进度」）：最新消息
  // 与最新进度分隔都在底部。只在「首次拿到布局」和「换窗」时触发——10s 轮询会换出新的
  // layout 对象，不能每次都把用户拽回底部（ref 记录已滚的键防重复）。
  useEffect(() => {
    if (!layout) return;
    const key = `${workspacePath}:${windowKey}`;
    if (lastScrollKeyRef.current === key) return;
    lastScrollKeyRef.current = key;
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [layout, workspacePath, windowKey]);

  const height =
    FLOW_LANE_HEADER_HEIGHT +
    (layout?.rowCount ?? 0) * FLOW_ROW_PITCH +
    (rowOffsets[rowOffsets.length - 1] ?? 0) +
    24;
  const width = Math.max(1, (layout?.lanes.length ?? 0) * FLOW_LANE_WIDTH);

  return (
    <div className="flex h-full min-h-0 flex-col" data-flow-board-page={workspacePath}>
      {/* 工具条（spec §6.2）：时间窗 + 只看异常 + 刷新。 */}
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2">
        <h2 className="text-ui-base font-medium">{intl.formatMessage({ id: "flowBoard.title" })}</h2>
        <div className="ml-4 flex items-center rounded-lg border border-border p-0.5">
          {WINDOW_OPTIONS.map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => setWindowKey(option.key)}
              className={[
                "rounded-md px-2 py-1 text-ui-xs",
                windowKey === option.key
                  ? "bg-selected text-foreground"
                  : "text-foreground-subtle hover:bg-surface-hover",
              ].join(" ")}
            >
              {intl.formatMessage({ id: option.labelId })}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setOnlyIssues((v) => !v)}
          className={[
            "flex items-center gap-1.5 rounded-md border px-2 py-1 text-ui-xs",
            onlyIssues
              ? "border-warning/60 bg-warning/10 text-warning"
              : "border-border text-foreground-subtle hover:bg-surface-hover",
          ].join(" ")}
        >
          <TriangleAlert className="size-3" />
          {intl.formatMessage({ id: "flowBoard.onlyIssues" })}
        </button>
        <div className="ml-auto flex items-center gap-2">
          {data.loading ? (
            <RefreshCw className="size-3.5 animate-spin text-foreground-subtlest" />
          ) : null}
          <button
            type="button"
            onClick={data.refresh}
            className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-ui-xs text-foreground-subtle hover:bg-surface-hover"
          >
            <RefreshCw className="size-3" />
            {intl.formatMessage({ id: "flowBoard.refresh" })}
          </button>
        </div>
      </div>

      {/* 主体：泳道图（横向滚动；顺序轴等高行）。进入/换窗置底（useEffect 滚到 scrollHeight）。 */}
      {/* 修复原因：macOS 上全局 `* { scrollbar-color }` 会让 Chromium 忽略 ::-webkit-scrollbar
          常驻经典滚动条改用平台悬浮式（静止时不可见，横轴入口等于消失，用户报"无法横向滚动"；
          Windows 经典常驻所以正常）。data-flow-board-scroll 配合 styles.css 重置 scrollbar-color
          恢复常驻滚动条；overscroll-x-none 防止 macOS 触控板在横向边缘（scrollLeft=0）横扫时
          手势落到浏览器 overscroll（无历史可回退，表现为纹丝不动）。 */}
      <div
        ref={scrollRef}
        data-flow-board-scroll=""
        className="min-h-0 flex-1 overflow-auto overscroll-x-none [scrollbar-gutter:stable]"
      >
        {data.unavailable ? (
          <div className="p-6 text-ui-sm text-foreground-subtle">
            {intl.formatMessage({ id: "flowBoard.unavailable" })}
          </div>
        ) : layout === undefined ? (
          <div className="p-6 text-ui-sm text-foreground-subtle">
            {data.error
              ? `${intl.formatMessage({ id: "flowBoard.loadFailed" })}${data.errorMessage ? ` (${data.errorMessage})` : ""}`
              : intl.formatMessage({ id: "flowBoard.loading" })}
          </div>
        ) : visibleNodes.length === 0 ? (
          <div className="p-6 text-ui-sm text-foreground-subtle">
            {intl.formatMessage({
              id: onlyIssues ? "flowBoard.emptyIssues" : "flowBoard.empty",
            })}
          </div>
        ) : (
          <div className="relative" style={{ width, height }}>
            {/* 泳道列分隔 + 列头。 */}
            {layout.lanes.map((lane, index) => (
              <div key={lane.key}>
                <div
                  className="absolute top-0 flex h-full flex-col border-l border-border"
                  style={{ left: index * FLOW_LANE_WIDTH, width: FLOW_LANE_WIDTH }}
                >
                  <div
                    className="flex items-center gap-2 border-b border-border px-3 py-2"
                    style={{ height: FLOW_LANE_HEADER_HEIGHT }}
                  >
                    <span
                      className={[
                        "flex size-6 items-center justify-center rounded-full",
                        lane.colorClass ?? "bg-surface text-foreground-subtle",
                      ].join(" ")}
                    >
                      {lane.lane.kind === "user" ? (
                        <User className="size-3.5" />
                      ) : (
                        <Bot className="size-3.5" />
                      )}
                    </span>
                    <span className="truncate text-ui-sm font-medium" title={laneDisplayName(lane)}>
                      {laneDisplayName(lane)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
            {/* 进度分隔·底层带（spec §6.2）：整带垫背景色遮泳道列线，居中灰线贯穿；垫在
                连线之下——走线可从带上跨过。 */}
            {progressDividers.map(({ boundary }) => {
              const band = dividerBand(boundary);
              return (
                <div
                  key={`progress-band:${boundary}`}
                  className="pointer-events-none absolute left-0 flex w-full items-center bg-background"
                  style={{ top: band.top, height: band.height }}
                >
                  <div className="h-px w-full bg-border" />
                </div>
              );
            })}
            <FlowEdges
              layout={layout}
              laneIndexByKey={laneIndexByKey}
              rowOffsets={rowOffsets}
              hoveredNodeId={hoveredNodeId}
            />
            {/* 进度分隔·上层标题（spec §6.2）：文字垫背景色遮住穿行的走线。 */}
            {progressDividers.map(({ boundary, label }) => {
              const band = dividerBand(boundary);
              return (
                <div
                  key={`progress-label:${boundary}`}
                  className="pointer-events-none absolute left-0 flex w-full items-center justify-center"
                  style={{ top: band.top, height: band.height }}
                >
                  <span
                    className="max-w-[40%] truncate bg-background px-2 text-ui-xs text-foreground-subtlest"
                    title={label}
                  >
                    {label}
                  </span>
                </div>
              );
            })}
            {visibleNodes.map((node) => {
              const laneIndex = laneIndexByKey.get(node.laneKey);
              if (laneIndex === undefined) return null;
              return (
                <FlowNode
                  key={node.id}
                  node={node}
                  laneIndex={laneIndex}
                  rowOffsets={rowOffsets}
                  onOpenTask={onOpenTask}
                  onHover={setHoveredNodeId}
                  intl={intl}
                />
              );
            })}
          </div>
        )}
      </div>

      {data.truncated ? (
        <div className="shrink-0 border-t border-border px-4 py-1.5 text-ui-xs text-warning">
          {intl.formatMessage({ id: "flowBoard.truncated" })}
        </div>
      ) : null}
    </div>
  );
}

// flowLaneKey 保留导出（泳道键单点定义；未来多用户分裂列时共用）。
export { flowLaneKey };
