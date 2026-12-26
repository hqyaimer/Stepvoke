/* oxlint-disable eslint(max-lines) -- Stepvoke task 投影类型当前集中在单文件维护，新增 workspace 事件先保持就近声明。 */
// ── 旧协议兼容面（过渡期）──────────────────────────────
// 剩余 29 个导出：workspace 预热/workspace 事件、turn steer 结果、session binding/import、
// trace/input/query id 工厂函数、StepvokeError、StepvokeTaskCreateResult 等。
// 消费者：services 旧栈（stepvokeAgentService/stepvokeTaskServiceAdapter/stepvokeTaskService）、
// UI 旧 store/投影。明星承重类型（StepvokeTaskMeta/StepvokeStreamEvent/StepvokeTaskSnapshot 等）
// 已迁 stepvoke-task-types-core.ts（幸存面）。本文件与旧 task service 组同生命周期。
import { createUuid } from "./uuid.js";
import type {
  TaskRealtimeReason,
  TraceId,
  InputId,
  QueryId,
  StepvokeTaskGoal,
  StepvokeProvider,
  StepvokeConfigOption,
  StepvokeSlashCommand,
  StepvokeTaskMeta,
  StepvokeTaskRuntimeCommand,
  StepvokeTaskRuntimeCommandStatus,
  StepvokeTaskSnapshotBodyField,
  StepvokeTaskSnapshotToolField,
  StepvokeTaskSnapshotFileContentField,
  StepvokePersistedToolCall,
} from "./stepvoke-task-types-core.js";

/** 生成 traceId；保留旧函数名兼容已有调用，格式对齐 agent 的 UUID trace。 */
export function generateTraceId(_taskId: string): TraceId {
  return createUuid();
}

/** 创建 Stepvoke session 级观测 traceId；后续 prompt 只继承，不重新生成。 */
export function createSessionTraceId(): TraceId {
  return createUuid();
}

export function createInputId(): InputId {
  return createUuid();
}

export function createQueryId(): QueryId {
  return createUuid();
}

/** cron 定时任务生成的 session 默认归入的系统分组固定 id。 */
export const CRON_DEFAULT_GROUP_ID = "stepvoke-default-group-cron";

/** 闲时任务已派发会话默认归入的系统分组固定 id（与 cron 分组同构）。 */
export const OFF_PEAK_DEFAULT_GROUP_ID = "stepvoke-default-group-off-peak";

/**
 * 主智能体分组的 id 前缀：每个项目一个主智能体（项目标配、禁止删除）。
 * id 确定性派生为 `${MAIN_AGENT_GROUP_PREFIX}${projectId}`，自举用 INSERT OR IGNORE 即可幂等；
 * UI 与仓储都按前缀识别主智能体组并施保护，title 存规范值 "main-agent"，渲染走 i18n 本地化。
 */
export const MAIN_AGENT_GROUP_PREFIX = "stepvoke-main-agent-";

/** 主智能体组的规范 title（落库值；展示文案走 taskGroup.mainAgent 本地化）。 */
export const MAIN_AGENT_GROUP_TITLE = "main-agent";

/** 主智能体组的自举初始颜色（UI 仍允许用户改色，此值只是落库初值）。 */
export const MAIN_AGENT_GROUP_COLOR = "purple" as const;

/** 由项目 id 派生该项目主智能体分组的确定性 id。 */
export function mainAgentGroupId(projectId: string): string {
  return `${MAIN_AGENT_GROUP_PREFIX}${projectId}`;
}

/** 判断一个分组 id 是否是某个项目的主智能体组。 */
export function isMainAgentGroupId(groupId: string): boolean {
  return groupId.startsWith(MAIN_AGENT_GROUP_PREFIX);
}

/**
 * worker 分组的 id 前缀：每个 active worker 一个会话组织组（2026-11-16 物化裁决）。
 * id 确定性派生为 `${WORKER_GROUP_PREFIX}${projectId}-${workerId}`；workers.json 仍是
 * worker 身份唯一事实源（改名/停用语义不变），组行只是会话组织投影——标题随注册表
 * 同步（注册表赢），颜色存组行（用户可改），禁止重命名/解散（名单归 ManageWorkers）。
 */
export const WORKER_GROUP_PREFIX = "stepvoke-worker-";

/**
 * worker id 的 slug 形状，与 worker-roster `workerIdSchema` 保持一致（小写字母/数字/
 * 连字符，1-64）。这里复制而非 import：worker-roster 是受管模块（依赖 services 等），
 * 基础 task 类型与本服务（task-groups）不得反向依赖它。
 */
export const WORKER_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/**
 * 由项目 id + worker id 派生其会话组织分组的确定性 id（组是项目内的组织投影）。
 * Bugfix（2026-12-23 模板导出真机，specs/project-templates.md §9 目验）：旧形状
 * `stepvoke-worker-<workerId>` 无项目维度，建立在「wkr-id 全局唯一」假设上——模板
 * 「完整复制项目」按设计原样带过 worker id，新项目物化时撞上源项目同 id 组被静默
 * 跳过（同 mainAgentGroupId/partnerGroupId 嵌 projectId 的既有模式对齐）。存量行由
 * 0017 迁移改写。
 */
export function workerGroupId(projectId: string, workerId: string): string {
  return `${WORKER_GROUP_PREFIX}${projectId}-${workerId}`;
}

/** 判断一个分组 id 是否是某个 worker 的会话组织组（新旧形状都命中）。 */
export function isWorkerGroupId(groupId: string): boolean {
  return groupId.startsWith(WORKER_GROUP_PREFIX);
}

/**
 * 从 worker 分组 id 反解 worker id（`isWorkerGroupId` 为真时才有意义）。
 * 形状 `<projectId>-<workerId>`：projectId 是 uuid（十六进制+连字符，不含 wkr 字符），
 * worker id 按管理面生成约定以 `wkr-` 开头——取最后一个 `wkr-` 锚点即 worker id；
 * 旧形状（无项目维度）rest 即 worker id，锚点在 0 处命中，天然兼容。
 */
export function workerIdFromWorkerGroupId(groupId: string): string {
  const rest = groupId.slice(WORKER_GROUP_PREFIX.length);
  const marker = rest.lastIndexOf("wkr-");
  return marker > 0 ? rest.slice(marker) : rest;
}

/**
 * 仅项目维度不可得的着色/查找面用的别名键（`${WORKER_GROUP_PREFIX}${workerId}`，旧形状）。
 * 色表构建方对 worker 组同时按组 id 与本别名键各投一份，让「只有 workerId 手上没有
 * projectId」的消费方（会话行发送者头像染色等）无需感知项目维度。不是任何真实组的 id。
 */
export function workerGroupColorKey(workerId: string): string {
  return `${WORKER_GROUP_PREFIX}${workerId}`;
}

/**
 * 成员用户代理（分管）分组 id 前缀（2026-12-13，specs/partner-agents.md §5）：每个非机主
 * 成员在每个其可访问项目一个用户代理会话，确定性 id = `stepvoke-partner-<projectId>-
 * <personId>`（worker 组同款镜像：确定性 id + 幂等物化 + 身份锚定 personId）。
 */
export const PARTNER_GROUP_PREFIX = "stepvoke-partner-";

/** 由项目 id + personId 派生其用户代理分组的确定性 id。 */
export function partnerGroupId(projectId: string, personId: string): string {
  return `${PARTNER_GROUP_PREFIX}${projectId}-${personId}`;
}

/** 判断一个分组 id 是否是某个成员的用户代理组。 */
export function isPartnerGroupId(groupId: string): boolean {
  return groupId.startsWith(PARTNER_GROUP_PREFIX);
}

type CronTaskIdentity = Pick<StepvokeTaskMeta, "cronAutomationId"> & {
  automationId?: string;
};

/** 判断一个 task/session 是否由定时任务触发产生。 */
export function isCronTask(task: CronTaskIdentity): boolean {
  // 持久化 task meta 使用 cronAutomationId；但运行态派发/旧链路里字段名是 automationId。
  // UI 只看前者会让新创建或刚恢复的定时任务暂时没有 icon。
  return Boolean(task.cronAutomationId || task.automationId);
}

/** 判断一个 task/幻影行是否属于闲时任务（只看持久 meta 标记，UI 不反查 off-peak store）。 */
export function isOffPeakTask(task: Pick<StepvokeTaskMeta, "offPeakTaskId">): boolean {
  return Boolean(task.offPeakTaskId);
}

// ---- Stepvoke Provider ----
export type StepvokeTaskTarget = StepvokeTaskGoal;
// ---- Stepvoke task 模式 ----
// ---- Stepvoke 运行时状态 ----

/** workspace 级 Stepvoke 初始化状态 */
export type StepvokeWorkspaceInitStatus = "idle" | "initializing" | "ready" | "failed";

/** 预热 workspace 时返回的结果 */
export interface StepvokeWorkspacePrepareResult {
  workspacePath: string;
  preparedSessionId: string;
  version?: string;
  provider: StepvokeProvider;
  /** session/new 返回的初始 configOptions，预热阶段就推到 UI 让用户提前选择模型 */
  configOptions?: StepvokeConfigOption[];
  /** 预热 session 已经广播出来的 slash commands，草稿态也可以直接拿来展示 */
  slashCommands?: StepvokeSlashCommand[];
}

/** Codex 预热前的网络连通性检查结果 */
export interface StepvokeCodexConnectivityCheckResult {
  /** 当前检查的目标域名 */
  target: string;
  /** host 侧是否成功连通目标站点 */
  reachable: boolean;
  /** 失败时保留原始错误，供 UI 日志和 toast 诊断 */
  error?: string;
}

// ---- Task 元数据 ----

/** createTask 的返回结果；在持久化元信息之外，补充首屏渲染需要的临时初始化数据。 */
export interface StepvokeTaskCreateResult extends StepvokeTaskMeta {
  /** createTask 时就能拿到的首批 slash commands，避免 UI 订阅建立前丢掉初始化命令。 */
  initialSlashCommands?: StepvokeSlashCommand[];
}

/** “补齐已有 session”能力的结果，不负责切换当前 active provider。 */
export interface StepvokeSyncTaskSessionBindingResult {
  provider: StepvokeProvider;
  sessionId: string;
  lastSyncedTurnIndex: number;
  updated: boolean;
}

/** `switchAgent` 切换成功后的统一结果。 */
export interface StepvokeSwitchAgentResult {
  meta: StepvokeTaskMeta;
  provider: StepvokeProvider;
  sessionId: string;
  reusedBinding: boolean;
}

/** 外部原生 session 导入的来源 provider；与 agent runtime 的 StepvokeProvider 解耦，当前仅 Claude Code。 */
export type StepvokeImportSessionSourceProvider = "claude";

/** 外部原生 session 的导入候选。 */
export interface StepvokeImportableSessionCandidate {
  provider: StepvokeImportSessionSourceProvider;
  sessionId: string;
  workspacePath: string;
  sourcePath: string;
  updatedAt: number;
  createdAt?: number;
  previewTitle?: string;
}

export interface StepvokeImportedSessionResultItem {
  provider: StepvokeImportSessionSourceProvider;
  sessionId: string;
  taskId: string;
  workspacePath: string;
}

export interface StepvokeImportedSessionSkippedItem {
  provider: StepvokeImportSessionSourceProvider;
  sessionId: string;
  reason: string;
  workspacePath?: string;
}

export interface StepvokeImportSessionsResult {
  imported: StepvokeImportedSessionResultItem[];
  skipped: StepvokeImportedSessionSkippedItem[];
  failed: StepvokeImportedSessionSkippedItem[];
}

// ---- Stepvoke 配置与命令类型 ----
// ---- Stepvoke 流式事件（Host → Renderer） ----
// ---- 新增流式事件类型 ----

export interface StepvokeEnqueueTaskCommandResult {
  accepted: true;
  command: StepvokeTaskRuntimeCommand;
}

export interface StepvokeCancelTaskCommandResult {
  canceled: boolean;
  commandId: string;
  status?: StepvokeTaskRuntimeCommandStatus;
  reason?: "not_found" | "already_running";
}

// ---- Workspace 级别事件（预热阶段、task 创建前的异步通知） ----

/**
 * Workspace 级别事件，用于在 task 创建前把 Stepvoke Agent 异步推送的
 * 通知（如 slash commands、configOptions）实时传递到 UI。
 *
 * 与 StepvokeStreamEvent 的区别：StepvokeStreamEvent 绑定到具体 taskId，
 * StepvokeWorkspaceEvent 绑定到 workspacePath，覆盖 task 创建前的空档期。
 */
export type StepvokeWorkspaceEvent =
  | StepvokeWorkspaceSlashCommandsUpdate
  | StepvokeWorkspaceConfigOptionsUpdate
  | StepvokeWorkspaceTaskListChanged
  | StepvokeWorkspaceSessionMessageSendRequested;

export interface StepvokeWorkspaceSlashCommandsUpdate {
  type: "workspace_slash_commands_update";
  workspacePath: string;
  /**
   * 远程 workspace 的 / 命令属于身份隔离状态，不能只靠 workspacePath 分发。
   * 同一路径可能来自不同 SSH/WSL/Docker session，带上 workspaceIdentity 后 service/UI 才能按 workspaceKey 收敛。
   */
  workspaceIdentity?: string;
  commands: StepvokeSlashCommand[];
}

export interface StepvokeWorkspaceConfigOptionsUpdate {
  type: "workspace_config_options_update";
  workspacePath: string;
  /**
   * 预热配置同样是 workspace 级身份状态，远程场景必须随事件传递 workspaceIdentity。
   */
  workspaceIdentity?: string;
  configOptions: StepvokeConfigOption[];
}

export interface StepvokeWorkspaceTaskListChanged {
  type: "workspace_task_list_changed";
  workspacePath: string;
  workspaceIdentity?: string;
  taskId?: string;
  reason: TaskRealtimeReason;
  taskMeta?: StepvokeTaskMeta;
  /** Host 已确认该终态应制造后台未读；普通 status/resume/snapshot 收敛不得携带。 */
  unreadSignal?: "background_terminal";
}

export interface StepvokeWorkspaceSessionMessageSendRequested {
  type: "workspace_session_message_send_requested";
  workspacePath: string;
  workspaceIdentity?: string;
  request: {
    content: string;
    createdAt: string;
    fromSessionId: string;
    messageId: string;
    requestId: string;
    toSessionId: string;
  };
}

// ---- 错误 ----

export interface StepvokeError {
  code: string;
  message: string;
  traceId?: TraceId;
  taskId?: string;
}

// ---- 持久化格式 ----

export interface StepvokeTaskSnapshotBody {
  refId: string;
  field: StepvokeTaskSnapshotBodyField;
  content: string;
  hash: string;
  fullBytes: number;
}

export type StepvokeTaskSnapshotRefKind = "tool_field" | "file_change_field";

export interface StepvokeTaskSnapshotRefContent {
  kind: StepvokeTaskSnapshotRefKind;
  refId: string;
  field: StepvokeTaskSnapshotToolField | StepvokeTaskSnapshotFileContentField;
  content: unknown;
  hash: string;
  fullBytes: number;
}

export interface StepvokeTaskSnapshotToolCallsSlice {
  taskId: string;
  messageIndex: number;
  totalTools: number;
  startToolIndex: number;
  endToolIndexExclusive: number;
  tools: StepvokePersistedToolCall[];
}
