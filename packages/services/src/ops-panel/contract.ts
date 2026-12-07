import {
  ServiceChannels,
  type OpsEntryKind,
  type OpsPanelActor,
  type OpsPanelEntry,
  type OpsPanelView,
  type OpsPanelWakeupRequest,
  type ProgressEntry,
  type ProgressView,
  type ReviewItem,
  type ReviewItemDecision,
} from "@robindone/shared";
import { createServiceDescriptor } from "#src/descriptors.js";

/**
 * 运营面板服务（2026-11-24 MVP；v2 2026-11-30 重定位，specs/requirements-approval-feedback-panel.md）。
 *
 * 面板 = 数据面：审核（对外内容人工签核，安全与审核专用）/ 反馈（下情上达）/ 进度账本
 * （specs/progress-ledger.md）。一切决策与问询走会话（v2 裁决）——面板的智能体写入面只剩
 * 打包送审与记录反馈。状态机 + 串行唤醒队列的 host 常驻服务：条目与队列状态落
 * tasks-index.sqlite（ops_panel_work_items，0012 迁移；重启不丢）；唤醒经
 * OpsPanelDispatchPort 投到系统订阅绑定会话。权限矩阵（specs §4）在服务层强制：
 * user=UI 面（逐项判定审核/读全部），master=工具面（打包送审/提反馈/分诊/确认执行），
 * worker=工具面（仅提反馈 + 只读自己提交的条目——数据/接口层过滤）。
 */

/** 一次逐项判定（用户在审核弹窗给出；decisions 必须覆盖内容包全部项，specs §2）。 */
export interface OpsReviewItemDecisionInput {
  /** 内容项序号（1 起，创建时分配）。 */
  index: number;
  decision: ReviewItemDecision;
  /** 逐项备注/驳回理由（可选）。 */
  note?: string;
}

/** 一次串行唤醒投递的载荷（协议类型在 shared ops-panel 定义；此处 re-export 供装配面使用）。 */
export type { OpsPanelWakeupRequest } from "@robindone/shared";

/** 服务 → host 的唤醒投递端口（host 装配注入：解析系统订阅绑定会话 + sendPrompt）。 */
export interface OpsPanelDispatchPort {
  dispatchOpsPanelWakeup(request: OpsPanelWakeupRequest): Promise<{ taskId: string }>;
}

/** 面板变更广播端口（host 装配注入：UI 订阅 state:ops-panel 即时刷新；缺席可省）。 */
export interface OpsPanelNotificationPort {
  panelChanged(params: { workspacePath: string }): void;
}

/** 系统订阅播种端口（host 装配注入：触发器引擎 ensureSystemSubscription 的窄投影）。 */
export interface OpsPanelSystemSubscriptionPort {
  ensureSystemSubscription(params: {
    workspacePath: string;
    subscription: {
      id: string;
      name: string;
      events: string[];
      /** 每事件唤醒豁免规则（2026-11-24 通用机制：随订阅配置播种，逻辑读配置不写死）。 */
      wakeRules?: Record<string, { exemptRecordedBy: string[] }>;
      readme: string;
    };
  }): Promise<unknown>;
}

/**
 * 项目元数据端口（host 装配注入）：进度锚条目的 createdAt 取项目真实创建时间——
 * 账本时间线的诚实起点，不随首触时间漂移（specs/progress-ledger.md §3）。解析不了
 * （workspacePath 不是已注册项目根/项目服务缺席）返回 null，服务层回退首触时间。
 */
export interface OpsPanelProjectMetaPort {
  resolveProjectCreatedAtMs(params: { workspacePath: string }): Promise<number | null>;
}

/** master 代录反馈时的来源标记（2026-11-24 录入与来源拆分）：author=来源、recordedBy=master。 */
export type OpsEntryAuthorOverride = "user" | "master";

export interface IOpsPanelService {
  /** 面板整体视图（审核/反馈条目 + 待处理队列）；worker actor 只见自己提交的条目。 */
  getPanelView(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    actor: OpsPanelActor;
  }): Promise<OpsPanelView>;
  /**
   * 创建工作项（权限矩阵收口）：review 仅 agent master（author=master 派生，items
   * 必填——内容包多项清单，index 服务端分配）；feedback：master 可代录（author=user|
   * master 显式传入）或 worker 自录（author=worker:<id>，机制层派生）；user actor 不
   * 直接创建（UI 表单退役，用户经对话转述）。recordedBy 机制层派生；master 录入的
   * 条目不产生唤醒（录入方在场——豁免由订阅配置 wakeRules 声明，见服务实现）；
   * review 创建不入队（唤醒走 review.decided）。
   */
  createEntry(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    kind: OpsEntryKind;
    title: string;
    body: string;
    /** 审核内容包清单（kind=review 必填 1..N 项；index/decision/note 由服务端收口）。 */
    items?: Array<Omit<ReviewItem, "index" | "decision" | "note"> & { index?: number }>;
    /** 来源标记：master 代录反馈时必传（"user"=用户转述 | "master"=master 自见）；review 忽略。 */
    author?: OpsEntryAuthorOverride;
    links?: Record<string, string>;
    actor: OpsPanelActor;
  }): Promise<OpsPanelEntry>;
  /**
   * 用户逐项判定审核包（UI 弹窗专属动作，master/worker actor 服务层拒绝）：decisions
   * 必须恰好覆盖内容包全部项（不完整/越界即拒绝）；聚合状态由判定派生（approved /
   * partially_rejected / rejected）。判定完成后经串行队列唤醒 master 执行。
   */
  decideReview(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    entryId: string;
    decisions: OpsReviewItemDecisionInput[];
    /** 总体备注（可选，存条目级 note；逐项备注在 item.note）。 */
    note?: string;
    actor: OpsPanelActor;
  }): Promise<OpsPanelEntry>;
  /** master 分诊反馈（改状态为已处理 + 可选备注；处置即释放队列）。 */
  resolveFeedback(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    entryId: string;
    note?: string;
    actor: OpsPanelActor;
  }): Promise<OpsPanelEntry>;
  /** master 确认审核判定已执行（队列释放点；不改用户可见状态，置 acknowledgedAt）。 */
  acknowledgeReview(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    entryId: string;
    note?: string;
    actor: OpsPanelActor;
  }): Promise<OpsPanelEntry>;

  // ---- 进度账本（2026-11-25，specs/progress-ledger.md）：无状态机、无事件面 ----

  /**
   * 进度视图（现存条目时间正序）：user（UI 进度 tab）与 master（list_progress）可读，
   * worker 拒绝（进度是 master 的叙事，worker 不读不写）。首触幂等播种系统锚条目
   * "项目初始化"。
   */
  getProgressView(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    actor: OpsPanelActor;
  }): Promise<ProgressView>;
  /** master 追加进度里程碑（锚条目 ensure 在此链路内幂等播种；user/worker 拒绝）。 */
  appendProgress(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    title: string;
    body?: string;
    /** 关联文件路径（≤8 条）：进度与知识/状态文件的融合点，UI 可点击打开。 */
    links?: string[];
    actor: OpsPanelActor;
  }): Promise<ProgressEntry>;
  /**
   * master 原位修改（只更显式传入字段；body 传空串清空详情、links 传空数组清空链接）。
   * 账本只呈现最终态——无角标、无修订史（specs/progress-ledger.md §3 原位维护制）。
   */
  updateProgress(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    entryId: string;
    title?: string;
    body?: string;
    links?: string[];
    actor: OpsPanelActor;
  }): Promise<ProgressEntry>;
  /** master 删除（软删：读路径过滤，UI 无痕；系统锚不可删——幂等播种会复活）。 */
  deleteProgress(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    entryId: string;
    actor: OpsPanelActor;
  }): Promise<{ id: string }>;
}

export const IOpsPanelService = createServiceDescriptor<IOpsPanelService>(ServiceChannels.OpsPanel);
