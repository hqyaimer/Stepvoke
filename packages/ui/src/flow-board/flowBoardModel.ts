import { LOCAL_OWNER_PERSON_ID, type FlowBoardEvent, type FlowBoardQueryResult, type FlowLane } from "@stepvoke/shared";
import { TASK_GROUP_COLOR_CLASS, type StepvokeTaskGroupColor } from "@/project-sidebar/grouped/types.js";

/**
 * 消息流看板图模型（2026-12-09，specs/message-flow-board.md §3）。
 *
 * 纯派生函数：流事件 → 泳道/节点/连线 + 顺序轴坐标。看板是读视图，本模块不含任何
 * 状态；事件缺字段（旧行）按降级样式渲染，不伪造归属（spec §4.2）。
 */

export const FLOW_LANE_WIDTH = 230;
export const FLOW_ROW_PITCH = 30;
export const FLOW_LANE_HEADER_HEIGHT = 44;
/** 陈旧未终态执行条的隐藏阈值（2026-12-10 真机反馈「…是什么消息」）。 */
const FLOW_STALE_SPAN_MS = 60 * 60_000;

export interface FlowBoardLane {
  key: string;
  lane: FlowLane;
  label: string;
  colorClass?: string;
}

export interface FlowBoardNode {
  id: string;
  laneKey: string;
  sessionId: string;
  at: number;
  event: FlowBoardEvent;
  row: number;
}

export interface FlowBoardEdge {
  id: string;
  fromLaneKey: string;
  toLaneKey: string;
  fromRow: number;
  toRow: number;
  /** user-turn = 用户消息 → 它开启的轮执行条（2026-12-10 用户裁决：非 contact 关系也要连线）。 */
  kind: "request" | "reply" | "synthetic" | "notification" | "interrupt" | "dispatcher-route" | "user-turn";
  /**
   * 旧数据退化推断（spec §4.2）：requestId 锚点是 2026-11-29 才加入的契约，此前的
   * ContactAgent 往返只有工具行（含目标会话回填）与输入行（无锚）——按「目标会话 +
   * 时间先后」推断落点画线，UI 用虚线弱化样式标示「推断非精确」。inferred=true。
   */
  inferred?: boolean;
  /** 连线异常态（spec §3.4）：渲染 warning/error 色 + 进「只看异常」筛选。 */
  abnormal: boolean;
}

export interface FlowBoardLayout {
  lanes: FlowBoardLane[];
  nodes: FlowBoardNode[];
  edges: FlowBoardEdge[];
  rowCount: number;
}

/** 泳道键（spec §3.1：sender 类型 + sender id；多用户后 user 泳道按 personId 分裂）。 */
export function flowLaneKey(lane: FlowLane): string {
  if (lane.kind === "worker" && lane.id) return `worker:${lane.id}`;
  if (lane.kind === "user" && lane.id) return `user:${lane.id}`;
  return lane.kind;
}

function laneLabel(lane: FlowLane): string {
  if (lane.kind === "user") return lane.name ?? lane.id ?? "user";
  if (lane.kind === "master") return "master";
  if (lane.kind === "worker") return lane.name ?? lane.id ?? "worker";
  if (lane.kind === "system") return "system";
  return "?";
}

/**
 * 事件 → 图模型。groupColorOf(lane) 把 master/worker 泳道映射到侧栏组色
 * （与 mailbox 徽章同一份色映射）。
 */
export function buildFlowBoardLayout(
  result: FlowBoardQueryResult,
  groupColorOf?: (lane: FlowLane) => StepvokeTaskGroupColor | undefined,
): FlowBoardLayout {
  // 泳道收集：user / master / 每个 worker（spec §3.1：只给窗口内实际出现的参与者建列）。
  const laneByKey = new Map<string, FlowBoardLane>();
  const ensureLane = (lane: FlowLane): string => {
    const key = flowLaneKey(lane);
    if (!laneByKey.has(key)) {
      const color = groupColorOf?.(lane);
      laneByKey.set(key, {
        key,
        lane,
        label: laneLabel(lane),
        ...(color ? { colorClass: TASK_GROUP_COLOR_CLASS[color] } : {}),
      });
    }
    return key;
  };

  const nodes: FlowBoardNode[] = [];
  const inputByRequestId = new Map<string, FlowBoardNode>();
  const sessionsById = new Map(result.sessions.map((s) => [s.sessionId, s]));

  const laneOfSession = (sessionId: string): { key: string; lane: FlowLane } | undefined => {
    const session = sessionsById.get(sessionId);
    if (!session) return undefined;
    return { key: ensureLane(session.lane), lane: session.lane };
  };

  for (const event of result.events) {
    switch (event.kind) {
      case "contact_request": {
        const laneKey = ensureLane(event.lane);
        const node: FlowBoardNode = {
          id: `req:${event.requestId}`,
          laneKey,
          sessionId: event.sessionId,
          at: event.at,
          event,
          row: 0,
        };
        nodes.push(node);
        // 必须 break（2026-12-10 真机取证）：贯穿到 agent_input 会把同一事件推两次——
        // 每条发送消息渲染成同文本双节点、各画一条线汇聚到同一目标（「两条消息连到
        // 一个消息」），且近重合的两根半透明线叠加成黑粗线。记录数据里只有一条。
        break;
      }
      case "agent_input": {
        // 投递行渲染在「接收会话所属泳道」（2026-12-10 改判，取代 spec §3.2 旧发送方
        // 泳道语义）：消息在哪个会话落地就在哪列出现。旧语义下投递行与发送方的请求
        // 节点同列同文本（真机「两条一样」），请求线的落点也得靠 ±2 行吸附补偿。
        const inputSessionLane = laneOfSession(event.sessionId);
        const laneKey = inputSessionLane ? inputSessionLane.key : ensureLane(event.lane);
        const node: FlowBoardNode = {
          id: `in:${event.sessionId}:${event.at}:${nodes.length}`,
          laneKey,
          sessionId: event.sessionId,
          at: event.at,
          event,
          row: 0,
        };
        nodes.push(node);
        if (event.requestId) {
          inputByRequestId.set(event.requestId, node);
        }
        break;
      }
      case "user_message": {
        // 多用户泳道分裂（2026-12-11 specs/multi-user.md §6.3）：按事件携带的发送人
        // 身份建列（v6 派生恒带 userId，owner 兜底）；旧记录（v5 之前）缺 userId 时
        // 退回单一 user 列（读宽容，不伪造归属）。
        const laneKey = ensureLane(
          event.userId ? { kind: "user", id: event.userId, ...(event.userName ? { name: event.userName } : {}) } : { kind: "user" },
        );
        nodes.push({
          id: `usr:${event.sessionId}:${event.at}:${nodes.length}`,
          laneKey,
          sessionId: event.sessionId,
          at: event.at,
          event,
          row: 0,
        });
        break;
      }
      case "interrupt": {
        const laneKey = ensureLane(event.lane);
        nodes.push({
          id: `itp:${event.sessionId}:${event.at}:${nodes.length}`,
          laneKey,
          sessionId: event.sessionId,
          at: event.at,
          event,
          row: 0,
        });
        break;
      }
      case "turn_span": {
        const sessionLane = laneOfSession(event.sessionId);
        if (!sessionLane) break;
        // 陈旧未终态执行条不渲染（2026-12-10 真机反馈「…是什么消息」）：无 endedAt 且
        // 无摘要的旧条是中断/死会话轮的派生残影（spec §10 终态精确判定后置），画出来
        // 只是神秘占位；近期未收尾 = 执行中，保留"…"。
        if (
          !event.endedAt &&
          !event.summary &&
          event.at < Date.now() - FLOW_STALE_SPAN_MS
        ) {
          break;
        }
        nodes.push({
          id: `trn:${event.sessionId}:${event.at}:${nodes.length}`,
          laneKey: sessionLane.key,
          sessionId: event.sessionId,
          at: event.at,
          event,
          row: 0,
        });
        break;
      }
      case "pending_reply": {
        // 台账锚在欠回复方会话泳道（spec §3.4：异常态标记）。
        const sessionLane = laneOfSession(event.sessionId);
        if (!sessionLane) break;
        nodes.push({
          id: `pr:${event.requestId}`,
          laneKey: sessionLane.key,
          sessionId: event.sessionId,
          at: event.at,
          event,
          row: 0,
        });
        break;
      }
    }
  }

  // 会话内节点索引（请求配对用；行号未分配，节点按事件序 = 会话内时间序）。
  const nodesBySessionAsc = new Map<string, FlowBoardNode[]>();
  const spansBySessionAsc = new Map<string, FlowBoardNode[]>();
  for (const node of nodes) {
    let list = nodesBySessionAsc.get(node.sessionId);
    if (!list) {
      list = [];
      nodesBySessionAsc.set(node.sessionId, list);
    }
    list.push(node);
    if (node.event.kind === "turn_span") {
      let spans = spansBySessionAsc.get(node.sessionId);
      if (!spans) {
        spans = [];
        spansBySessionAsc.set(node.sessionId, spans);
      }
      spans.push(node);
    }
  }

  // 请求 → 落点决策 + 同文本投递行折叠（2026-12-10 用户裁决「回报的结束那一条消息
  // 不要展示回报的内容（完全相等），应该展示回报后输出的内容」）：投递行与发送方的
  // 请求节点同源同文本，再画一遍就是重复。当投递行恰好开启了一个处理轮（轮开始行与
  // 投递行精确同刻，真机取证 master 会话三例皆如此），折叠投递行、请求线直接落到该
  // 轮执行条——执行条摘要即投递后接收方输出的内容；忙时并入在跑轮的投递（无同刻
  // 轮）保留投递行不动（落回在跑轮会画出时间倒挂的线）。
  const landingByRequest = new Map<string, { node: FlowBoardNode; inferred: boolean }>();
  const suppressedDeliveries = new Set<string>();
  for (const node of nodes) {
    if (node.event.kind !== "contact_request") continue;
    const request = node.event;
    // 锚定：目标会话里的投递行（发起方自己会话里的同 requestId 工具调用消息行不算，
    // 2026-12-10 取证）；旧数据无锚退化为同文本投递行（前缀 24 字符相等、时间在后）。
    const anchored = inputByRequestId.get(request.requestId);
    const received =
      anchored && anchored.sessionId !== node.sessionId
        ? anchored
        : request.targetSessionId
          ? (nodesBySessionAsc.get(request.targetSessionId) ?? []).find(
              (n) =>
                n.at >= request.at &&
                n.event.kind === "agent_input" &&
                n.event.summary.slice(0, 24) === request.summary.slice(0, 24),
            )
          : undefined;
    if (!received) {
      // 投递行缺席（忙时合并投递、被用户代发取代等）→ 落目标会话下一个处理轮。
      const span = request.targetSessionId
        ? spansBySessionAsc.get(request.targetSessionId)?.find((s) => s.at >= request.at)
        : undefined;
      if (span) landingByRequest.set(node.id, { node: span, inferred: !anchored });
      continue;
    }
    const exactSpan = spansBySessionAsc
      .get(received.sessionId)
      ?.find((s) => s.at === received.at);
    if (exactSpan && exactSpan.at > request.at) {
      landingByRequest.set(node.id, { node: exactSpan, inferred: !anchored });
      suppressedDeliveries.add(received.id);
    } else {
      landingByRequest.set(node.id, { node: received, inferred: !anchored });
    }
  }

  // 时间轴先行（2026-12-10 真机修正「连线塌缩成顶部一条横线」）：行号必须在连线配对
  // 之前分配——旧实现先配边后排行，配边时所有节点还拿着占位 row=0，每条边读写到的
  // 都是 0（顺序轴等高行号，spec §3.5）。
  const sorted = [...nodes]
    .filter((n) => !suppressedDeliveries.has(n.id))
    .sort((a, b) => a.at - b.at || a.sessionId.localeCompare(b.sessionId));
  sorted.forEach((node, index) => {
    node.row = index;
  });

  // 连线配对（spec §3.3）：
  // - request：contact_request → 投递行 / 投递行开启的处理轮（同文本投递行已折叠，
  //   决策见上方）；锚点缺失时虚线弱化（inferred）；
  // - user-turn：用户消息 → 它开启的轮执行条（2026-12-10 用户裁决：非 contact 关系
  //   也要连线——「用户对 master 说的话指向 master 的回复」）；
  // - dispatcher-route：事件途经分发器会话（viaDispatcherSessionId）。
  // - reply/synthetic 反向线已移除（2026-12-10 用户裁决「不需要把回报跟来源反向连接」）：
  //   连线只沿时间向下（请求 → 投递/处理轮 → 下一条），回报不再回连来源。
  const edges: FlowBoardEdge[] = [];
  const rowOf = (node: FlowBoardNode | undefined): number | undefined =>
    node === undefined ? undefined : node.row;

  for (const node of sorted) {
    if (node.event.kind === "contact_request") {
      const request = node.event;
      const landing = landingByRequest.get(node.id);
      const landingRow = rowOf(landing?.node);
      if (landing && landingRow !== undefined && landingRow > node.row) {
        edges.push({
          id: `edge-req:${request.requestId}`,
          fromLaneKey: node.laneKey,
          // 连线落点 = 接收会话所属泳道（投递行折叠后即其处理轮所在泳道）：线从发送
          // 列右缘跨到接收列左缘，两端各在自己的泳道。
          toLaneKey: laneOfSession(landing.node.sessionId)?.key ?? landing.node.laneKey,
          fromRow: node.row,
          toRow: landingRow,
          kind: "request",
          ...(landing.inferred ? { inferred: true } : {}),
          abnormal: request.status === "failed",
        });
      }
    }
    if (node.event.kind === "agent_input" && node.event.viaDispatcherSessionId) {
      const dispatcherLane = laneOfSession(node.event.viaDispatcherSessionId);
      if (dispatcherLane) {
        edges.push({
          id: `edge-disp:${node.id}`,
          fromLaneKey: dispatcherLane.key,
          toLaneKey: laneOfSession(node.sessionId)?.key ?? node.laneKey,
          fromRow: node.row,
          toRow: node.row,
          kind: "dispatcher-route",
          abnormal: false,
        });
      }
    }
    if (node.event.kind === "interrupt") {
      const targetLane = laneOfSession(node.event.targetSessionId);
      if (targetLane) {
        edges.push({
          id: `edge-itp:${node.id}`,
          fromLaneKey: node.laneKey,
          toLaneKey: targetLane.key,
          fromRow: node.row,
          toRow: node.row,
          kind: "interrupt",
          abnormal: node.event.status === "interrupted",
        });
      }
    }
  }

  // 回复/合成线已移除（2026-12-10 用户裁决「不需要把回报跟来源反向连接，看着太乱」）：
  // 连线只沿时间向下（调用 → 投递 → 执行条 → 下一请求），不再从回报/合成通知反向连回
  // 来源请求。真机取证另见错配实例——master 请求的投递行被回复推断误配成 worker 报告
  // 的「回复」（两者都从 master 会话指向 worker 会话，结构上无法区分）。合成通知节点
  // 仍以红色异常态呈现（synthesized 标记保留在节点上）。

  // user-turn 连线（2026-12-10 用户裁决）：用户消息 → 它开启的轮执行条（执行条即该轮
  // 回复的折叠形态）。配对锚 = 派生同源性——span 与 user 行出自同一源行，(sessionId, at)
  // 精确相等；span 被陈旧隐藏时查不到落点，不画悬空线。
  const spanBySessionStart = new Map<string, FlowBoardNode>();
  for (const node of sorted) {
    if (node.event.kind === "turn_span") {
      spanBySessionStart.set(`${node.sessionId}:${node.event.at}`, node);
    }
  }
  for (const node of sorted) {
    if (node.event.kind !== "user_message") continue;
    const span = spanBySessionStart.get(`${node.sessionId}:${node.event.at}`);
    if (!span || span.row <= node.row) continue;
    edges.push({
      id: `edge-uturn:${node.id}`,
      fromLaneKey: node.laneKey,
      toLaneKey: laneOfSession(node.sessionId)?.key ?? node.laneKey,
      fromRow: node.row,
      toRow: span.row,
      kind: "user-turn",
      abnormal: false,
    });
  }

  // 落点吸附与悬空清理（2026-12-10 真机「连了空气」）：请求线的落点取「目标会话所属
  // 泳道」，但投递节点可能画在发送方泳道（sender 泳道语义，spec §3.2）——落点格无
  // 节点时，在落点泳道 ±2 行内吸附最近节点（目标会话处理该投递的执行条通常紧邻）；
  // ±2 内仍无节点则删线（指向空气的线比没有线更误导）。
  const nodeByLaneRow = new Map(sorted.map((n) => [`${n.laneKey}:${n.row}`, n] as const));
  for (const edge of edges) {
    if (nodeByLaneRow.has(`${edge.toLaneKey}:${edge.toRow}`)) continue;
    let bestRow: number | undefined;
    let bestDist: number | undefined;
    for (const node of sorted) {
      if (node.laneKey !== edge.toLaneKey) continue;
      const dist = Math.abs(node.row - edge.toRow);
      if (dist <= 2 && (bestDist === undefined || dist < bestDist)) {
        bestRow = node.row;
        bestDist = dist;
      }
    }
    if (bestRow !== undefined) edge.toRow = bestRow;
  }
  const anchoredEdges = edges.filter((edge) =>
    nodeByLaneRow.has(`${edge.toLaneKey}:${edge.toRow}`),
  );

  // 泳道列序（spec §3.1）：user → master → worker（按首现时间）。
  const firstAppearance = new Map<string, number>();
  for (const node of sorted) {
    if (!firstAppearance.has(node.laneKey)) firstAppearance.set(node.laneKey, node.at);
  }
  // 列序（2026-12-11 用户裁决，specs/message-flow-board.md §3.1 修订）：主用户（机主）
  // → 其他用户（按首现）→ 主智能体 → workers（按首现）→ system → unknown。
  // 批 1 起 user 泳道键带身份（user:<personId>），裸 "user" 只剩旧记录无身份兜底列。
  const orderRank = (key: string): number => {
    if (key === "user" || key === `user:${LOCAL_OWNER_PERSON_ID}`) return 0;
    if (key.startsWith("user:")) return 1;
    if (key === "master") return 2;
    if (key === "system") return 4;
    if (key === "unknown" || key === "?") return 5;
    return 3;
  };
  const lanes = [...laneByKey.values()].sort((a, b) => {
    const rankDiff = orderRank(a.key) - orderRank(b.key);
    if (rankDiff !== 0) return rankDiff;
    return (firstAppearance.get(a.key) ?? 0) - (firstAppearance.get(b.key) ?? 0);
  });

  return { lanes, nodes: sorted, edges: anchoredEdges, rowCount: sorted.length };
}

/** 「只看异常」筛选（spec §3.4 清单）。 */
export function isAbnormalEvent(event: FlowBoardEvent): boolean {
  switch (event.kind) {
    case "contact_request":
      return event.status === "failed";
    case "pending_reply":
      return event.status === "pending";
    case "turn_span":
      return event.outcome === "error";
    case "interrupt":
      return event.status === "interrupted";
    case "agent_input":
      // 合成回复（接管/失败/重启解除）属异常态（spec §3.4 / §8 场景 3）。
      return event.synthesized === true;
    default:
      return false;
  }
}

/**
 * 用户接管合成通知（agent-contact.port 固定模板子串，2026-12-10 用户裁决「接管改为
 * 黄色，异常才是红色」——接管是用户动作不是异常；轮次失败/会话关闭/重启中断保持红）。
 * 模板唯一子串 "has been taken over by the user"，与轮次失败模板（同前缀不同正文）区分。
 */
export function isSynthesizedTakeover(event: FlowBoardEvent): boolean {
  return (
    event.kind === "agent_input" &&
    event.synthesized === true &&
    event.summary.includes("has been taken over by the user")
  );
}
