import {
  ServiceChannels,
  type OpsPanelActor,
  type ProgressEntry,
  type ProgressView,
} from "@stepvoke/shared";
import { createServiceDescriptor } from "#src/descriptors.js";

/**
 * 运营面板服务（2026-12-26 运营面板退役后 = 项目进度账本服务，
 * specs/requirements-approval-feedback-panel.md §0-A + specs/progress-ledger.md）。
 *
 * 审核反馈工作项与串行唤醒队列已随面板退役删除；现存职责 = 进度账本：master 独占
 * （服务层 assert master，worker 不读不写），用户只读（消息流看板的进度账本分段分隔
 * 是唯一展示宿主），原位维护制（update/delete 直改，无修订史），系统锚条目幂等播种。
 * 无状态机、无事件面——写动作只广播 panelChanged（state:ops-panel）供看板即时刷新。
 */

/** 面板变更广播端口（host 装配注入：看板订阅 state:ops-panel 即时刷新；缺席可省）。 */
export interface OpsPanelNotificationPort {
  panelChanged(params: { workspacePath: string }): void;
}

/**
 * 项目元数据端口（host 装配注入）：进度锚条目的 createdAt 取项目真实创建时间——
 * 账本时间线的诚实起点，不随首触时间漂移（specs/progress-ledger.md §3）。解析不了
 * （workspacePath 不是已注册项目根/项目服务缺席）返回 null，服务层回退首触时间。
 */
export interface OpsPanelProjectMetaPort {
  resolveProjectCreatedAtMs(params: { workspacePath: string }): Promise<number | null>;
}

export interface IOpsPanelService {
  /**
   * 进度视图（现存条目时间正序）：user（看板进度分段分隔）与 master（list_progress）
   * 可读，worker 拒绝（进度是 master 的叙事，worker 不读不写）。首触幂等播种系统锚
   * 条目「项目初始化」。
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
  /** master 删除（软删：读路径过滤；系统锚不可删——幂等播种会复活）。 */
  deleteProgress(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    entryId: string;
    actor: OpsPanelActor;
  }): Promise<{ id: string }>;
}

export const IOpsPanelService = createServiceDescriptor<IOpsPanelService>(ServiceChannels.OpsPanel);
