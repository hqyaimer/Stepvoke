import { z } from "zod";

/**
 * 消息流看板流事件（2026-12-09，specs/message-flow-board.md）。
 *
 * 看板数据是**首开全量构建落库的派生记录**（2026-12-09 真机反馈改判，spec §4 取代
 * 同日"实时派生无独立存储"裁决）：CLI 侧聚合查询扫描会话库（message/part 表 + 待回复
 * 台账）派生流事件写入 flow_board 三表，后续读板 + 水位增量同步。事件是投影不是事实
 * ——事实源永远是会话记录，记录可随时整段重建；字段缺失一律 optional + 读宽容（旧行
 * 不伪造归属）。
 *
 * 泳道键 = 发送方类型 + 发送方 id（与 systemStatus.sender/senderId 同源）：
 * user 恒一列（多用户落地后按身份分列，键结构不变）；master 一列；每个 wkr-* 一列。
 */

export const flowLaneKindSchema = z.enum(["user", "master", "worker", "system", "unknown"]);
export type FlowLaneKind = z.infer<typeof flowLaneKindSchema>;

/** 泳道键：kind + 可选 id（worker = wkr-*）。unknown = 旧数据无 systemStatus 的输入。 */
export const flowLaneSchema = z
  .object({
    kind: flowLaneKindSchema,
    id: z.string().min(1).max(200).optional(),
    /** worker 泳道的显示名快照（注册表名，仅标识用途）。 */
    name: z.string().max(80).optional(),
  })
  .strict();
export type FlowLane = z.infer<typeof flowLaneSchema>;

/** 流事件基座：sessionId = 事件归属会话（连线端点/泳道内位置），at = 毫秒时间戳。 */
const flowEventBaseSchema = {
  sessionId: z.string().min(1),
  at: z.number().int().nonnegative(),
};

/** 跨会话/投递类输入行（ContactAgent 投递、回注回复、通知、触发器、系统注入）。 */
export const flowAgentInputEventSchema = z
  .object({
    kind: z.literal("agent_input"),
    ...flowEventBaseSchema,
    lane: flowLaneSchema,
    /** 发送方会话地址（systemStatus.fromSessionId）；user 泳道恒缺席。 */
    fromSessionId: z.string().min(1).optional(),
    /** 请求投递锚点（systemStatus.requestId）：接收方视角，这条输入携带的请求。 */
    requestId: z.string().min(1).optional(),
    /** 回复注入锚点（systemStatus.replyToRequestId）：发起方视角，这条输入是对该请求的回复。 */
    replyToRequestId: z.string().min(1).optional(),
    /** Contact 投递回复契约（systemStatus.replyExpected）：true=请求 / false=通知。 */
    replyExpected: z.boolean().optional(),
    /**
     * 合成回复（2026-12-10：接管/轮次失败/会话关闭/重启中断的解除通知，agent-contact.port
     * 固定模板前缀识别）——不是真回复，UI 画红色虚线 synthetic 边并标红节点（spec §3.3
     * 「合成回复」行与 §8 场景 3）。
     */
    synthesized: z.boolean().optional(),
    triggerId: z.string().min(1).optional(),
    /** 分发器路由途经会话（specs/trigger-dispatcher-routing.md）：看板画途经连线。 */
    viaDispatcherSessionId: z.string().min(1).optional(),
    /** 摘要文本（正文截断，看板节点显示用）。 */
    summary: z.string().max(1000),
  })
  .strict();
export type FlowAgentInputEvent = z.infer<typeof flowAgentInputEventSchema>;

/** 真实用户输入（旧数据 systemStatus 缺席的 real_user 行也归此类——不伪造为其他来源）。 */
export const flowUserMessageEventSchema = z
  .object({
    kind: z.literal("user_message"),
    ...flowEventBaseSchema,
    summary: z.string().max(1000),
    /**
     * 人类发送者身份（2026-12-11 多用户批 1，specs/multi-user.md §6.3）：systemStatus
     * .userId 同源。缺席（旧数据/未盖印输入）= 派生时按 owner 落（旧消息一律按 owner
     * 处理，见 specs/multi-user.md §5.4）；UI 据此把 user 泳道按人分裂为多列。
     */
    userId: z.string().min(1).max(200).optional(),
    /** 发送者显示名快照（仅标识用途，与 flowLane.name 同源语义）；缺席按 personId 回退。 */
    userName: z.string().max(80).optional(),
  })
  .strict();
export type FlowUserMessageEvent = z.infer<typeof flowUserMessageEventSchema>;

/** ContactAgent 请求（发起端工具行派生）：连线起点；投递结果回填目标会话。 */
export const flowContactRequestEventSchema = z
  .object({
    kind: z.literal("contact_request"),
    ...flowEventBaseSchema,
    /** 发起方泳道（master 或 worker）。 */
    lane: flowLaneSchema,
    requestId: z.string().min(1),
    targetLane: flowLaneSchema,
    /** 投递结果回填的目标会话 id（result.sessionId）；failed 缺席。 */
    targetSessionId: z.string().min(1).optional(),
    needReply: z.boolean(),
    /** 工具结果 status：delivered（含忙时排队）/ failed / replied / timeout / already_settled。 */
    status: z.enum(["delivered", "failed", "replied", "timeout", "already_settled"]),
    summary: z.string().max(1000),
  })
  .strict();
export type FlowContactRequestEvent = z.infer<typeof flowContactRequestEventSchema>;

/** InterruptAgent 打断（发起端工具行派生）：目标会话 = targetSessionId（显式寻址无回退）。 */
export const flowInterruptEventSchema = z
  .object({
    kind: z.literal("interrupt"),
    ...flowEventBaseSchema,
    lane: flowLaneSchema,
    targetSessionId: z.string().min(1),
    reason: z.string().max(500).optional(),
    status: z.enum(["interrupted", "idle", "not_found", "rejected", "failed"]),
    summary: z.string().max(1000),
  })
  .strict();
export type FlowInterruptEvent = z.infer<typeof flowInterruptEventSchema>;

/** 轮执行条（窗口内消息归并派生）：轮起点 = user 输入行，终点 = 其后最后一条 assistant 行。 */
export const flowTurnSpanEventSchema = z
  .object({
    kind: z.literal("turn_span"),
    ...flowEventBaseSchema,
    /** 轮结束时间（其后最后一条 assistant 行）；轮仍在跑/无输出缺席。 */
    endedAt: z.number().int().nonnegative().optional(),
    /**
     * 轮内最后一条有正文 assistant 行的开头文字（2026-12-10 真机反馈：执行条要显示
     * 「最后一条有内容消息的开头文字」而非裸时长——这是用户识别这一轮干了什么的锚）。
     */
    summary: z.string().max(1000).optional(),
    /**
     * 轮结果（读宽容推导）：assistant 终行 finish=error → error；其余 / 无法判定 → 缺席
     * （UI 中性色）。被中断轮的持久事实不足以可靠区分 interrupted，不伪造。
     */
    outcome: z.enum(["error"]).optional(),
  })
  .strict();
export type FlowTurnSpanEvent = z.infer<typeof flowTurnSpanEventSchema>;

/** 待回复台账记录投影（specs/pending-reply-queue.md）：欠回复/已销账的异常态锚点。 */
export const flowPendingReplyEventSchema = z
  .object({
    kind: z.literal("pending_reply"),
    ...flowEventBaseSchema,
    requestId: z.string().min(1),
    debtorSessionId: z.string().min(1),
    requesterSessionId: z.string().min(1).optional(),
    requesterLane: flowLaneSchema.optional(),
    /** pending=欠回复（异常）；resolved/declined=终态墓碑（有界）。 */
    status: z.enum(["pending", "resolved", "declined"]),
    origin: z.enum(["takeover", "turn_failed", "session_closed", "restart"]).optional(),
    settledVia: z
      .enum(["auto_reply", "contact_reply", "tool", "system_session_closed", "system_expired", "system_overflow"])
      .optional(),
    createdAt: z.number().int().nonnegative(),
    settledAt: z.number().int().nonnegative().optional(),
  })
  .strict();
export type FlowPendingReplyEvent = z.infer<typeof flowPendingReplyEventSchema>;

export const flowBoardEventSchema = z.discriminatedUnion("kind", [
  flowAgentInputEventSchema,
  flowUserMessageEventSchema,
  flowContactRequestEventSchema,
  flowInterruptEventSchema,
  flowTurnSpanEventSchema,
  flowPendingReplyEventSchema,
]);
export type FlowBoardEvent = z.infer<typeof flowBoardEventSchema>;

/** 会话标识快照（节点归属/标题显示用）。 */
export const flowBoardSessionSchema = z
  .object({
    sessionId: z.string().min(1),
    title: z.string().max(200),
    /** 会话归属泳道（worker_identity 解析；master/触发器会话按绑定归属）。 */
    lane: flowLaneSchema,
  })
  .strict();
export type FlowBoardSession = z.infer<typeof flowBoardSessionSchema>;

export const flowBoardQueryResultSchema = z
  .object({
    events: z.array(flowBoardEventSchema),
    sessions: z.array(flowBoardSessionSchema),
    /** keyset 游标（最后一条事件的时间:id）；hasMore=true 时 UI 续读。 */
    nextCursor: z.string().min(1).optional(),
    hasMore: z.boolean(),
    /** 实际命中的窗口（台账/全量模式的边界回显）。 */
    windowFromMs: z.number().int().nonnegative().optional(),
    windowToMs: z.number().int().nonnegative().optional(),
  })
  .strict();
export type FlowBoardQueryResult = z.infer<typeof flowBoardQueryResultSchema>;
