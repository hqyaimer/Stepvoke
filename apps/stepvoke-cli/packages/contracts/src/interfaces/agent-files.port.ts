import type { TraceContext } from "../tracing/tracer.js";

// ============================================================
// Agent Files Runtime Port - 共享面文件登记表的 CLI→Host 反向通道
// ============================================================
// 2026-12-13（specs/partner-agents.md §6/§7）：登记表服务（IAgentFilesService）在桌面宿主
// utility 进程，CLI 进程无法直接调用——bootstrap 以 agentFiles/* 反向请求实现本端口
// （ProjectEnvRuntimePort / OpsPanelRuntimePort 同款机制）。请求在宿主侧落到登记服务
// （可见性并集读面过滤、登记/墓碑/改名配对语义在服务层强制，本文件只是形状）。
// actor（personId + writer）由 handler 按会话身份机制层派生（requesterUserId 链 +
// workerIdentity），不采信模型传值。独立 CLI（无 Host）缺席：ManageAgentFiles 报错引导，
// 不静默失败。

/** 调用者身份：personId 来自轮级 requesterUserId（缺省 owner）；writer 来自会话身份。 */
export interface AgentFilesPortActor {
  personId: string;
  writer: string;
}

export interface AgentFilesPortRequestBase {
  /** 发起方会话 id（协议反向请求的会话锚点，宿主据此解析工作区信封）。 */
  sessionId: string;
  actor: AgentFilesPortActor;
  trace?: TraceContext;
}

export interface AgentFilesListRequest extends AgentFilesPortRequestBase {
  includeDeleted?: boolean;
  changedSinceMs?: number;
}

export interface AgentFilesRegisterRequest extends AgentFilesPortRequestBase {
  relPath: string;
  contentHash?: string | null;
  size?: number | null;
  mtimeMs?: number | null;
}

export interface AgentFilesSetStatusRequest extends AgentFilesPortRequestBase {
  status: "active" | "deleted";
  fileId?: string;
  relPath?: string;
}

export interface AgentFilesSetAllowedUsersRequest extends AgentFilesPortRequestBase {
  fileId?: string;
  relPath?: string;
  personIds: string[];
}

export interface AgentFilesReconcileReportRequest extends AgentFilesPortRequestBase {}

export interface AgentFilesMarkReconciledRequest extends AgentFilesPortRequestBase {}

/** 协议形状（承载 agentFileEntry / reconcile report；形状漂移由契约测试与协议 schema 守）。 */
export interface AgentFilesPortListResult {
  entries: unknown[];
}

export interface AgentFilesPortEntryResult {
  entry: unknown;
}

export interface AgentFilesPortOkResult {
  ok: true;
  reconciledAtMs?: number;
}

export interface AgentFilesPortReconcileReportResult {
  watermarkMs: number;
  /** 自水位以来变更的登记条目（每条带 changedBy = 水位后的新修改人）。 */
  diff: Array<{
    entry: unknown;
    changedBy: Array<{ personId: string; writer: string; at: string }>;
  }>;
  selfHeal: {
    registered: string[];
    tombstoned: string[];
    renamed: Array<{ from: string; to: string }>;
  };
}

export interface AgentFilesRuntimePort {
  list(request: AgentFilesListRequest): Promise<AgentFilesPortListResult>;
  register(request: AgentFilesRegisterRequest): Promise<AgentFilesPortEntryResult>;
  setStatus(request: AgentFilesSetStatusRequest): Promise<AgentFilesPortOkResult>;
  setAllowedUsers(request: AgentFilesSetAllowedUsersRequest): Promise<AgentFilesPortEntryResult>;
  reconcileReport(request: AgentFilesReconcileReportRequest): Promise<AgentFilesPortReconcileReportResult>;
  markReconciled(request: AgentFilesMarkReconciledRequest): Promise<AgentFilesPortOkResult>;
}
