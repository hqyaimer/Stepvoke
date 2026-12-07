import { z } from "zod";

/**
 * 运营面板（ops-panel）工作项的协议层定义。
 *
 * 需求正身：specs/requirements-approval-feedback-panel.md（**v2 2026-11-30 重定位**）。
 * v1 的需求/审批/反馈三原语收敛为 v2 的两 kind（REQ 随"只做记录无意义"裁决退役；
 * APP 重定位为安全与审核专用——审核面板只收对外发布内容包的人工签核，其余一切事项
 * 走会话）。两 kind 仍共用串行唤醒队列：
 * - REV（review）：master → 用户的对外内容签核门（一次提审 = 内容包多项清单，逐项判定）；
 * - FBK（feedback）：任何人 → 系统的观察记录，经 master 分诊。
 *
 * v1 存量数据：ops_panel_entries 旧表整表归档（requirement/approval 行零改写保留），
 * 存量 feedback 行由 0012 迁移搬入 ops_panel_work_items 新表——本模块词表不再认识
 * requirement/approval，读路径只查新表（specs §5）。
 *
 * 边界：本模块只是数据词汇表（条目/状态/事件/编号/作者），不依赖 trigger-system；
 * 系统特权订阅的播种与保护在 trigger-system（引擎）与装配层完成（见引擎
 * ensureSystemSubscription 与 docs/trigger-system.md）。
 */

/** 系统特权订阅（master 对面板事件的强制订阅）的触发器 id，固定值便于幂等播种与保护判定。 */
export const OPS_PANEL_SYSTEM_TRIGGER_ID = "trg-ops-panel" as const;
// 2026-11-25 用户裁决：侧栏显示名去掉"订阅"后缀（"运营面板"），订阅语义由条目类型
// （system 标记）与 README 说明承载；存量工作区靠 ensureSystemSubscriptionEntry 的
// 幂等比对自动重播种（见 system-subscription.ts）。
export const OPS_PANEL_SYSTEM_TRIGGER_NAME = "运营面板" as const;

// ---------------------------------------------------------------------------
// 编号：类型前缀 + 序号（REV-0001 / FBK-0001），前缀由 kind 决定。
// ---------------------------------------------------------------------------

export const OPS_PANEL_ENTRY_ID_PATTERN = /^(REV|FBK)-(\d{3,})$/;

const OPS_ENTRY_ID_PREFIX: Record<OpsEntryKind, "REV" | "FBK"> = {
  review: "REV",
  feedback: "FBK",
};

/** kind → id 前缀（编号格式裁决：类型前缀 + 4 位零填充序号，超 9999 自然进位）。 */
export function opsEntryIdPrefix(kind: OpsEntryKind): "REV" | "FBK" {
  return OPS_ENTRY_ID_PREFIX[kind];
}

/** kind + 序号 → 条目编号（如 `REV-0001`）。 */
export function formatOpsEntryId(kind: OpsEntryKind, seq: number): string {
  return `${opsEntryIdPrefix(kind)}-${String(seq).padStart(4, "0")}`;
}

/** 条目编号 → 所属 kind；非面板编号返回 null。 */
export function parseOpsEntryKind(id: string): OpsEntryKind | null {
  const match = OPS_PANEL_ENTRY_ID_PATTERN.exec(id);
  if (match === null) return null;
  const prefix = match[1];
  const kind = (Object.keys(OPS_ENTRY_ID_PREFIX) as OpsEntryKind[]).find(
    (candidate) => OPS_ENTRY_ID_PREFIX[candidate] === prefix,
  );
  return kind ?? null;
}

// ---------------------------------------------------------------------------
// kind / 作者
// ---------------------------------------------------------------------------

/** 两 kind 工作项（v2 重定位；v1 的 requirement/approval 已随旧表归档退役）。 */
export const opsEntryKindSchema = z.enum(["review", "feedback"]);
export type OpsEntryKind = z.infer<typeof opsEntryKindSchema>;

/**
 * 作者（specs §4）：`user` / `master` / `worker:<workerId>`。
 * 智能体侧作者由调用会话身份机制层派生（不采信模型传值），UI 侧恒为 user。
 */
export const opsAuthorSchema = z
  .string()
  .regex(
    /^(user|master|worker:[A-Za-z0-9][A-Za-z0-9._-]*)$/,
    "Author must be user|master|worker:<id>",
  );
export type OpsAuthor = z.infer<typeof opsAuthorSchema>;

/** 调用会话身份 → 作者标记：worker 会话带 wkr-id，master/用户侧无。 */
export function opsAuthorForAgent(workerId?: string): OpsAuthor {
  return workerId === undefined || workerId.length === 0 ? "master" : `worker:${workerId}`;
}

/** 作者 → 智能体标识：user 返回 null，master 返回 "master"，worker 返回 wkr-id。 */
export function opsAgentIdOfAuthor(author: OpsAuthor): string | null {
  if (author === "user") return null;
  if (author === "master") return "master";
  return author.slice("worker:".length);
}

/** 面板事件名（specs §3：唤醒事件；review 创建无事件——打包方在场）。 */
export const opsPanelEventNameSchema = z.enum(["review.decided", "feedback.created"]);
export type OpsPanelEventName = z.infer<typeof opsPanelEventNameSchema>;

/** kind → 事件名（事件与唤醒语义一一对应；review 创建不是唤醒事件，无映射）。 */
export const OPS_PANEL_EVENT_BY_KIND: Record<OpsEntryKind, OpsPanelEventName> = {
  review: "review.decided",
  feedback: "feedback.created",
};

/**
 * kind → 创建事件名（创建事件的唤醒与否由订阅配置 wakeRules 决定；review 创建无
 * 事件——master 打包时即在场，其唤醒走 review.decided）。缺席 = 创建永不唤醒。
 * （v1 的 requirement.created 已随需求退役从词表移除。）
 */
export const OPS_PANEL_CREATION_EVENT_BY_KIND: Record<OpsEntryKind, OpsPanelEventName | undefined> =
  {
    review: undefined,
    feedback: "feedback.created",
  };

// ---------------------------------------------------------------------------
// 审核内容项（v2：一次提审 = 内容包多项清单，逐项判定）
// ---------------------------------------------------------------------------

/** 内容项类型：text 内联文本；媒体/文件项引用工作区路径（不把媒体塞进库）。 */
export const reviewItemKindSchema = z.enum(["text", "image", "video", "audio", "file"]);
export type ReviewItemKind = z.infer<typeof reviewItemKindSchema>;

/** 逐项判定词表（用户在 UI 弹窗给出；服务端写入，agent 不可判）。 */
export const reviewItemDecisionSchema = z.enum(["approved", "rejected"]);
export type ReviewItemDecision = z.infer<typeof reviewItemDecisionSchema>;

const reviewItemBaseShape = {
  /**
   * 包内序号（1 起）。创建时由服务端按数组顺序分配（输入不传）；逐项判定的稳定
   * 地址——decisions 数组按 index 寻址，创建后不变。
   */
  index: z.number().int().min(1).max(99).optional(),
  kind: reviewItemKindSchema,
  /** kind=text 必填：待审文本本体（对外发声文案）。 */
  text: z.string().max(20_000).optional(),
  /** 媒体/文件项必填：工作区内路径（相对或绝对）。 */
  path: z.string().max(1_024).optional(),
  /** 可选说明（媒体的上下文，如"配图 1/3：主图"）。 */
  caption: z.string().max(2_000).optional(),
  /** 逐项判定（用户决定后写入；未判定 = 缺席）。 */
  decision: reviewItemDecisionSchema.optional(),
  /** 逐项备注/驳回理由（可选，判定时随 decision 一并写入）。 */
  note: z.string().max(2_000).optional(),
} as const;

/**
 * 审核内容项：text 项必须有 text；媒体/文件项必须有 path（schema 锁定，双层守的
 * shared 侧——工具/协议层输入镜像由契约测试守一致）。
 */
export const reviewItemSchema = z
  .object(reviewItemBaseShape)
  .strict()
  .superRefine((item, ctx) => {
    if (item.kind === "text" && (item.text === undefined || item.text.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["text"],
        message: "text review item requires non-empty text",
      });
    }
    if (item.kind !== "text" && (item.path === undefined || item.path.trim().length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["path"],
        message: "media/file review item requires path",
      });
    }
  });
export type ReviewItem = z.infer<typeof reviewItemSchema>;

// ---------------------------------------------------------------------------
// 状态机（specs §2，MVP 最小集）
// ---------------------------------------------------------------------------

/**
 * REV：待审 → 已通过 / 部分驳回 / 已驳回。聚合状态由逐项判定派生（服务层写入判定
 * 时计算），不是用户手选；执行确认走 acknowledgedAt（队列释放点，非用户可见状态）。
 */
export const reviewStatusSchema = z.enum(["pending_review", "approved", "partially_rejected", "rejected"]);
export type ReviewStatus = z.infer<typeof reviewStatusSchema>;

/** FBK：已提交 → 已处理（MVP 的"处理"= master 改状态 + 可选备注）。 */
export const feedbackStatusSchema = z.enum(["submitted", "processed"]);
export type FeedbackStatus = z.infer<typeof feedbackStatusSchema>;

/** 串行唤醒队列状态：none=不入队；pending=待唤醒；in_flight=已唤醒待处置；released=处置完成。 */
export const opsWakeupStateSchema = z.enum(["none", "pending", "in_flight", "released"]);
export type OpsWakeupState = z.infer<typeof opsWakeupStateSchema>;

// ---------------------------------------------------------------------------
// 条目（per-kind discriminated union）
// ---------------------------------------------------------------------------

const isoTimestampSchema = z.string().min(1);

/** 关联追溯预留字段（v2 起承载新旧审核包的返工关联；MVP 不做链接 UI）。 */
const opsLinksSchema = z.record(z.string().min(1).max(64), z.string().min(1).max(128));

const opsEntryBaseShape = {
  /** 条目编号（如 `REV-0001`），workspace 内唯一（与 kind 前缀联动）。 */
  id: z.string().regex(OPS_PANEL_ENTRY_ID_PATTERN, "Entry id must look like REV-0001"),
  title: z.string().min(1).max(200),
  /**
   * REV=送审说明（背景/发布位置/批准与驳回分别意味着什么——用户据此文本独立决策）；
   * FBK=观察内容。
   */
  body: z.string().min(1).max(20_000),
  /**
   * 作者（specs §4）：`user` / `master` / `worker:<workerId>`。
   * 智能体侧作者由调用会话身份机制层派生（不采信模型传值），UI 侧恒为 user。
   */
  author: opsAuthorSchema,
  /**
   * 录入者（2026-11-24 录入与来源拆分）——谁把这条记录写进台账：
   * user=用户亲手（UI）；master=master 代录（author=user 的反馈由用户对话转述，
   * master 落账）；worker:<id>=worker 自录。作者=来源，录入者=经手人，代录条目
   * （author=user && recordedBy=master）面板显示代录角标。
   */
  recordedBy: opsAuthorSchema,
  /** 处理/判定备注（FBK 分诊备注、REV 总体备注共用）。 */
  note: z.string().max(4_000).optional(),
  links: opsLinksSchema.optional(),
  /** 处置/决定时间（REV 逐项判定提交、FBK 分诊）。 */
  decidedAt: isoTimestampSchema.optional(),
  /** REV 执行确认时间（master ack 后置位；队列释放点，非用户可见状态）。 */
  acknowledgedAt: isoTimestampSchema.optional(),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
} as const;

/** 面板工作项（v2 两 kind 同表存储，传输层按 kind 判别）。 */
export const opsPanelEntrySchema = z.discriminatedUnion("kind", [
  z
    .object({
      ...opsEntryBaseShape,
      kind: z.literal("review"),
      status: reviewStatusSchema,
      /** 内容包清单（1..N）；创建时服务端按数组顺序分配 index、清空判定字段。 */
      items: z.array(reviewItemSchema).min(1).max(99),
    })
    .strict()
    .superRefine((entry, ctx) => {
      if (entry.status !== "pending_review") {
        const undecided = entry.items.filter((item) => item.decision === undefined);
        if (undecided.length > 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["items"],
            message: "decided review requires a decision on every item",
          });
        }
      }
    }),
  z
    .object({
      ...opsEntryBaseShape,
      kind: z.literal("feedback"),
      status: feedbackStatusSchema,
    })
    .strict(),
]);
export type OpsPanelEntry = z.infer<typeof opsPanelEntrySchema>;

/** 聚合状态派生（specs §2：状态由逐项判定计算，不是用户手选；仅对已判定集调用）。 */
export function deriveReviewStatus(items: ReviewItem[]): ReviewStatus {
  const decisions = items.map((item) => item.decision);
  if (decisions.some((decision) => decision !== "approved")) {
    return decisions.every((decision) => decision === "rejected") ? "rejected" : "partially_rejected";
  }
  return "approved";
}

// ---------------------------------------------------------------------------
// 视图投影（面板/工具读取的返回形状）
// ---------------------------------------------------------------------------

/** 待处理队列投影：in_flight 至多一条（串行），pending 按入队先后排序。 */
export const opsPanelQueueViewSchema = z
  .object({
    inFlightId: z.string().nullable(),
    pendingIds: z.array(z.string()),
  })
  .strict();
export type OpsPanelQueueView = z.infer<typeof opsPanelQueueViewSchema>;

/** 面板整体视图（UI getPanelView / 工具 list 的返回本体）。 */
export const opsPanelViewSchema = z
  .object({
    entries: z.array(opsPanelEntrySchema),
    queue: opsPanelQueueViewSchema,
  })
  .strict();
export type OpsPanelView = z.infer<typeof opsPanelViewSchema>;

/** 一次串行唤醒投递的载荷（面板服务 → host 投递端口；host 据此寻址 master 主会话）。 */
export interface OpsPanelWakeupRequest {
  workspacePath: string;
  workspaceIdentity?: string;
  projectId?: string;
  /** 系统订阅触发器 id（systemStatus 来源区块 + 审计溯源用）。 */
  triggerId: string;
  triggerName: string;
  eventName: string;
  /** 本次唤醒的唯一在途条目（串行：一次一条）。 */
  entry: OpsPanelEntry;
}

/**
 * 调用者身份（权限矩阵的载体）：user=UI 侧用户；agent=智能体（master 或 worker:<id>）。
 * 智能体身份由 CLI 机制层从会话派生后随反向端口请求携带；服务层据此做权限矩阵与
 * worker 可见性过滤（specs §4：数据/接口层过滤，不是 UI 隐藏）。
 */
export const opsPanelActorSchema = z.union([
  z.object({ role: z.literal("user") }).strict(),
  z.object({ role: z.literal("agent"), agentId: opsAuthorSchema }).strict(),
]);
export type OpsPanelActor = z.infer<typeof opsPanelActorSchema>;

/** agent actor 的 agentId → 作者标记（两者共用词表：master / worker:<id>）。 */
export function opsAuthorOfActor(actor: OpsPanelActor): OpsAuthor {
  return actor.role === "user" ? "user" : actor.agentId;
}
