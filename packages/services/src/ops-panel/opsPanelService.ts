/* 运营面板服务主体（2026-12-26 运营面板退役后 = 项目进度账本服务，
   specs/requirements-approval-feedback-panel.md §0-A + specs/progress-ledger.md）：
   - 审核反馈工作项、串行唤醒队列、系统订阅播种（trg-ops-panel）已随面板退役删除；
   - 现存职责 = 进度账本：master 独占双层强制（工具面仅 master 变体暴露 + 服务层
     assert master）、用户只读（消息流看板的进度账本分段分隔是唯一展示宿主）、
     原位维护制（update/delete 直改，无修订史无角标，账本只呈现有效最终态）；
   - 系统锚条目「项目初始化」首触幂等播种（可编辑不可删——否则幂等播种会复活）；
   - 无状态机、无事件面（不唤醒不通知）——写动作只广播 panelChanged
     （state:ops-panel）供看板分段分隔即时刷新。 */
import {
  PROGRESS_ANCHOR_BODY,
  PROGRESS_ANCHOR_TITLE,
  type OpsPanelActor,
  type ProgressEntry,
  type ProgressView,
} from "@stepvoke/shared";
import type {
  IOpsPanelService,
  OpsPanelNotificationPort,
  OpsPanelProjectMetaPort,
} from "./contract.js";
import { OpsPanelRepo } from "./opsPanelRepo.js";

interface WorkspaceScope {
  workspacePath: string;
  workspaceIdentity?: string;
}

interface OpsPanelServiceOptions {
  repo: OpsPanelRepo;
  notify?: OpsPanelNotificationPort;
  /** 项目元数据端口（host 装配注入：锚条目 createdAt 取项目真实创建时间；缺席回退首触时间）。 */
  progressProjectMeta?: OpsPanelProjectMetaPort;
  log?(message: string): void;
}

function isWorkerActor(
  actor: OpsPanelActor,
): actor is Extract<OpsPanelActor, { role: "agent" }> & { agentId: `worker:${string}` } {
  return actor.role === "agent" && actor.agentId.startsWith("worker:");
}

export class OpsPanelService implements IOpsPanelService {
  private readonly log: (message: string) => void;
  /** 锚播种完成标记（锚不可删，播种成功即终态；失败不标记，下次触达重试）。 */
  private readonly progressAnchorSeeded = new Set<string>();

  constructor(private readonly options: OpsPanelServiceOptions) {
    this.log = options.log ?? (() => {});
  }

  // ---- 进度账本（2026-11-25，specs/progress-ledger.md）----
  // 无状态机、无事件面：进度是被动叙事，不产生事件、不订阅、不唤醒、不通知——
  // 写动作只广播 panelChanged 供看板进度分段分隔即时刷新。

  async getProgressView(params: WorkspaceScope & { actor: OpsPanelActor }): Promise<ProgressView> {
    // worker 先拒（进度是 master 的叙事，worker 不读不写；spec §5）——拒绝路径不做
    // 任何播种副作用。
    this.assertProgressReader(params.actor);
    await this.options.repo.ensureReady();
    await this.ensureProgressAnchor(params);
    const entries = await this.options.repo.listProgressEntries({
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity,
    });
    return { entries };
  }

  async appendProgress(
    params: WorkspaceScope & {
      title: string;
      body?: string;
      links?: string[];
      actor: OpsPanelActor;
    },
  ): Promise<ProgressEntry> {
    this.assertMasterActor(params.actor, "append progress");
    await this.options.repo.ensureReady();
    await this.ensureProgressAnchor(params);
    const entry = await this.options.repo.insertProgressEntry({
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity,
      title: params.title,
      ...(params.body !== undefined ? { body: params.body } : {}),
      ...(params.links !== undefined ? { links: params.links } : {}),
      createdBy: "master",
    });
    this.options.notify?.panelChanged({ workspacePath: params.workspacePath });
    return entry;
  }

  async updateProgress(
    params: WorkspaceScope & {
      entryId: string;
      title?: string;
      body?: string;
      links?: string[];
      actor: OpsPanelActor;
    },
  ): Promise<ProgressEntry> {
    this.assertMasterActor(params.actor, "update progress");
    await this.options.repo.ensureReady();
    const key = this.workspaceKey(params);
    // 原位维护制（spec §3）：直改不留痕；目标不存在/已软删由 repo 变更数 0 抛错。
    this.options.repo.updateProgressEntry(key, params.entryId, {
      ...(params.title !== undefined ? { title: params.title } : {}),
      ...(params.body !== undefined ? { body: params.body } : {}),
      ...(params.links !== undefined ? { links: params.links } : {}),
    });
    this.options.notify?.panelChanged({ workspacePath: params.workspacePath });
    const updated = await this.options.repo.getProgressEntry({
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity,
      entryId: params.entryId,
    });
    if (updated === null) {
      throw new Error(`Progress entry ${params.entryId} disappeared during update.`);
    }
    return updated;
  }

  async deleteProgress(
    params: WorkspaceScope & { entryId: string; actor: OpsPanelActor },
  ): Promise<{ id: string }> {
    this.assertMasterActor(params.actor, "delete progress");
    await this.options.repo.ensureReady();
    const key = this.workspaceKey(params);
    const entry = await this.options.repo.getProgressEntry({
      workspacePath: params.workspacePath,
      workspaceIdentity: params.workspaceIdentity,
      entryId: params.entryId,
    });
    if (entry === null) {
      throw new Error(`Progress entry ${params.entryId} not found (or already deleted).`);
    }
    // 系统锚不可删（spec §3）：锚是幂等播种的（没有 system 行就自动补种），允许删
    // 会出现"删了又复活"的破坏语义；master 可编辑锚。
    if (entry.createdBy === "system") {
      throw new Error(
        `Progress entry ${params.entryId} is the system anchor ("项目初始化") and cannot be deleted.`,
      );
    }
    this.options.repo.softDeleteProgressEntry(key, params.entryId);
    this.options.notify?.panelChanged({ workspacePath: params.workspacePath });
    return { id: params.entryId };
  }

  // ---- 内部 ----

  private workspaceKey(scope: WorkspaceScope): string {
    // 与 tasks/automations 同一派生规则（workspaceIdentity 优先）。
    return (scope.workspaceIdentity?.trim() || scope.workspacePath).trim();
  }

  private assertMasterActor(actor: OpsPanelActor, action: string): void {
    if (actor.role !== "agent" || actor.agentId !== "master") {
      throw new Error(`Only master can ${action} (workers and the UI cannot change entry states).`);
    }
  }

  /** 进度读取面：user（看板进度分段分隔）与 master 可读，worker 拒绝。 */
  private assertProgressReader(actor: OpsPanelActor): void {
    if (isWorkerActor(actor)) {
      throw new Error("Workers cannot read the progress ledger (master's project narrative only).");
    }
  }

  /**
   * 系统锚幂等播种（每个 workspace 首次触达进度时）：repo 事务内检查防并发重播种；
   * createdAt 尽量取项目真实创建时间（progressProjectMeta 端口），缺席/解析失败
   * 回退首触时间——锚保证存在，起点时间可能略漂移但不阻塞功能。
   */
  private async ensureProgressAnchor(scope: WorkspaceScope): Promise<void> {
    const key = this.workspaceKey(scope);
    if (this.progressAnchorSeeded.has(key)) return;
    const anchor = await this.options.repo.ensureProgressAnchor({
      workspacePath: scope.workspacePath,
      workspaceIdentity: scope.workspaceIdentity,
      title: PROGRESS_ANCHOR_TITLE,
      body: PROGRESS_ANCHOR_BODY,
      createdAtMs: await this.resolveProjectCreatedAtMs(scope),
    });
    this.progressAnchorSeeded.add(key);
    if (anchor !== null) {
      this.log(`progress anchor seeded for ${key}`);
    }
  }

  private async resolveProjectCreatedAtMs(scope: WorkspaceScope): Promise<number> {
    if (this.options.progressProjectMeta !== undefined) {
      try {
        const createdAtMs = await this.options.progressProjectMeta.resolveProjectCreatedAtMs({
          workspacePath: scope.workspacePath,
        });
        if (createdAtMs !== null) return createdAtMs;
      } catch (error) {
        this.log(
          `resolveProjectCreatedAtMs failed for ${scope.workspacePath}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    return Date.now();
  }
}
