import {
  flowAgentInputEventSchema,
  flowBoardEventSchema,
  flowBoardQueryResultSchema,
  flowContactRequestEventSchema,
  flowLaneSchema,
  flowPendingReplyEventSchema,
  flowTurnSpanEventSchema,
  type FlowBoardEvent,
} from "./contract.js";

/** message-flow 模块边界示例：泳道 → 六类事件 → 判别联合 → 查询结果的投影闭环。 */
export const exampleWorkerLane = flowLaneSchema.parse({
  kind: "worker",
  id: "wkr-1a2b3c4d",
  name: "运营专员",
});

// ContactAgent 投递行（接收方视角；replyToRequestId = 回注回复锚，synthesized = 合成回复）。
export const exampleAgentInput = flowAgentInputEventSchema.parse({
  kind: "agent_input",
  sessionId: "sess_example01",
  at: 1765350000000,
  lane: exampleWorkerLane,
  fromSessionId: "sess_master01",
  requestId: "req_example01",
  replyExpected: true,
  summary: "请整理本周运营数据周报。",
});

// Contact 请求连线起点（发起端工具行派生；targetSessionId 由投递结果回填）。
export const exampleContactRequest = flowContactRequestEventSchema.parse({
  kind: "contact_request",
  sessionId: "sess_master01",
  at: 1765349999000,
  lane: { kind: "master" },
  requestId: "req_example01",
  targetLane: exampleWorkerLane,
  needReply: true,
  status: "delivered",
  summary: "发起数据周报请求。",
});

// 轮执行条（summary = 轮内最后一条有正文 assistant 行的开头文字；error 才落 outcome）。
export const exampleTurnSpan = flowTurnSpanEventSchema.parse({
  kind: "turn_span",
  sessionId: "sess_example01",
  at: 1765350001000,
  endedAt: 1765350600000,
  summary: "周报已生成，正在写入状态文件。",
});

// 待回复台账投影（pending = 异常态锚点；resolved/declined 为有界终态墓碑）。
export const examplePendingReply = flowPendingReplyEventSchema.parse({
  kind: "pending_reply",
  sessionId: "sess_master01",
  at: 1765350601000,
  requestId: "req_example01",
  debtorSessionId: "sess_example01",
  status: "pending",
  origin: "turn_failed",
  createdAt: 1765350000000,
});

export const exampleEvents: FlowBoardEvent[] = [
  flowBoardEventSchema.parse(exampleContactRequest),
  flowBoardEventSchema.parse(exampleAgentInput),
  flowBoardEventSchema.parse(exampleTurnSpan),
  flowBoardEventSchema.parse(examplePendingReply),
];

// 读板结果（keyset 分页；hasMore=true 时 UI 以 nextCursor 续读）。
export const exampleQueryResult = flowBoardQueryResultSchema.parse({
  events: exampleEvents,
  sessions: [
    {
      sessionId: "sess_example01",
      title: "数据周报",
      lane: exampleWorkerLane,
    },
  ],
  nextCursor: "1765350601000:evt_example03",
  hasMore: true,
});
