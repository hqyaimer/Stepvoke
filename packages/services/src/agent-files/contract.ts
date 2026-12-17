import { ServiceChannels } from "@stepvoke/shared";
import { createServiceDescriptor } from "#src/descriptors.js";
import type {
  AgentFileActor,
  AgentFileEntry,
  AgentFileModifier,
  AgentFileStatus,
} from "@stepvoke/shared";

// ── 服务面形状（specs/partner-agents.md §6/§7；实现与消费方共用） ──

export interface RegisterWriteParams extends AgentFileActor {
  workspacePath: string;
  relPath: string;
  contentHash?: string | null;
  size?: number | null;
  mtimeMs?: number | null;
}

export interface SetStatusParams extends AgentFileActor {
  workspacePath: string;
  status: AgentFileStatus;
  /** fileId / relPath 二选一（工具面按可见条目操作，优先 fileId）。 */
  fileId?: string;
  relPath?: string;
}

export interface SetAllowedUsersParams extends AgentFileActor {
  workspacePath: string;
  fileId?: string;
  relPath?: string;
  personIds: string[];
}

export interface ListEntriesParams {
  workspacePath: string;
  viewer: AgentFileActor;
  includeDeleted?: boolean;
  /** 对账 diff 视图：只看 updated_at > 该水位的条目。 */
  changedSinceMs?: number;
}

export interface ReconcileDiffItem {
  entry: AgentFileEntry;
  /** 自上次对账以来本条目的新修改人（diff 清单自带「谁改的」，§7 步骤 1）。 */
  changedBy: AgentFileModifier[];
}

export interface SelfHealReport {
  /** 实际存在但未登记 → 已补登（creator 记为触发扫描的管理节点）。 */
  registered: string[];
  /** 已登记但盘上消失 → 已置墓碑。 */
  tombstoned: string[];
  /** 盘上消失但 hash 与新出现路径配对 → 原条目改 rel_path，历史不断（§6 用户裁决）。 */
  renamed: Array<{ from: string; to: string }>;
}

export interface ReconcileReport {
  watermarkMs: number;
  diff: ReconcileDiffItem[];
  selfHeal: SelfHealReport;
}

export interface BuildReconcileReportParams {
  workspacePath: string;
  actor: AgentFileActor;
}

export interface BackfillWorkspaceParams {
  workspacePath: string;
  actor: AgentFileActor;
}

/**
 * 共享面文件登记表服务（2026-12-13，specs/partner-agents.md §6/§7）：项目内共享面文件的
 * 登记、可见性读面与对账机械步骤。统一以 workspacePath 寻址（workspace→projectId 映射是
 * 装配注入的实现细节，调用方零感知）。消费方：CLI 文件写工具 post-hook（登记主路径）、
 * ManageAgentFiles 工具面（手动旁路 + 对账动作）、对账 scheduled 订阅（buildReconcileReport）、
 * 合伙制启用回填（backfillWorkspace）。身份（personId + writer）由 handler 按会话身份
 * 机制层派生，不采信模型传值（project-env actor 同款纪律）。
 */
export interface IAgentFilesService {
  /** 登记一次写入（新路径建条目 / 已有条目刷指纹追加修改人 / 墓碑复活）。 */
  registerWrite(params: RegisterWriteParams): Promise<AgentFileEntry>;
  /** 删除（墓碑）/恢复（active）；行保留可追溯。 */
  setStatus(params: SetStatusParams): Promise<void>;
  /** 可访问人手动设置（服务层执法：仅 master/owner）。 */
  setAllowedUsers(params: SetAllowedUsersParams): Promise<AgentFileEntry>;
  /** 列表（读面过滤：master/owner 全量；分管/worker 读自己域+共享面+并集命中）。 */
  listEntries(params: ListEntriesParams): Promise<AgentFileEntry[]>;
  /** 对账报告（水位差清单 + 自愈扫描已应用；服务层执法仅 master；水位推进归 markReconciled）。 */
  buildReconcileReport(params: BuildReconcileReportParams): Promise<ReconcileReport>;
  /** 水位推进（§7 步骤 4；写 reconcile-state.json；仅 master）。 */
  markReconciled(workspacePath: string, actor?: { writer: string }): Promise<number>;
  /** 合伙制启用回填（首个分管配置时一次扫描登记存量；幂等）。 */
  backfillWorkspace(params: BackfillWorkspaceParams): Promise<SelfHealReport>;
  /** 项目彻底删除的清桶入口（purge 流程挂钩；显式 projectId）。 */
  deleteAllForProject(projectId: string): Promise<number>;
}

export const IAgentFilesService = createServiceDescriptor<IAgentFilesService>(
  ServiceChannels.AgentFiles,
);
