// Descriptors & collection (browser-safe)
export { type ServiceDescriptor, createServiceDescriptor } from "./descriptors.js";
export { ServiceCollection, type ServiceExposurePolicy } from "./collection.js";
export {
  IModelSelectionService,
  IProviderSettingsService,
  type ModelSelectionView,
  type ModelSelectionViewInput,
  type ProviderSettingsProviderView,
  type ProviderSettingsView,
} from "./model-provider/providerFacadeServices.js";
export {
  createAccountRequestAuthService,
  type IAccountRequestAuthService,
  type AccountRequestAuthInput,
  type AccountRequestAuthMaterial,
  type AccountRequestAuthResolver,
} from "./model-provider/accountRequestAuthService.js";
export { IProviderProvisioningTargetService } from "./model-provider/providerProvisioning.js";
export {
  collectServiceMemoryDiagnostics,
  memoryDiagnosticsRegistry,
  registerMemoryDiagnosticsProvider,
} from "./memoryDiagnostics.js";

// Accessor
export type { IServiceAccessor } from "./accessor.js";
export {
  ConversationShareServiceError,
  createUnsupportedConversationShareService,
  IConversationShareService,
} from "./conversation-share/conversationShare.js";
export type {
  ConversationShareSelection,
  ConversationSharePublishProgress,
  ConversationShareImportProgress,
  ImportConversationShareInput,
  ImportConversationShareResult,
  ImportedConversationShare,
  ConversationShareServiceErrorKind,
  ConversationShareFailureIssue,
  ConversationShareFailureIssueCode,
  ConversationSharePreflightInput,
  ConversationSharePreflightResult,
  ConversationShareAllowedArtifact,
  ConversationShareTurnPreflightResult,
  PublishTextConversationInput,
} from "./conversation-share/conversationShare.js";
// Conversation share 的具体实现依赖 Node 文件系统，只能从 @stepvoke/services/node 引入；
// 根入口必须保持 browser-safe，避免 renderer 解析到 node:* 模块。
export {
  createConversationTelemetryService,
  type ConversationTelemetryWorkspaceTarget,
  type IConversationTelemetryService,
} from "./conversation-telemetry/conversationTelemetry.js";

// File service — IFileService is both a type (interface) and value (descriptor)
export { IFileService } from "./file/file.js";
export { IMediaPreviewService } from "./media-preview/mediaPreview.js";
export { ICloudContentService } from "#src/cloud-content/cloudContent.js";
export { IMarketingTouchService } from "#src/marketing-touch/marketingTouch.js";
export type { MediaPreviewPreparation } from "./media-preview/mediaPreview.js";

// Git service — IGitService is both a type (interface) and value (descriptor)
export { IGitService } from "./git/git.js";
export { IGitCheckpointService } from "./git/gitCheckpoint.js";

// System service — ISystemService is both a type (interface) and value (descriptor)
export { ISystemService } from "./system/system.js";

// Terminal service — ITerminalService is both a type (interface) and value (descriptor)
export { ITerminalService } from "./terminal/terminal.js";

// Setting service — ISettingService is both a type (interface) and value (descriptor)
export { ISettingService } from "./setting/setting.js";

// Credential service — ICredentialService is both a type (interface) and value (descriptor)
export { ICredentialService } from "./credential/credential.js";
export { ISourceServerWorkspaceService } from "./source-server-workspace/sourceServerWorkspace.js";
export {
  ISourceServerManagementService,
  type UpdateConnectionProfileInput,
} from "./source-server-management/sourceServerManagement.js";

// Broadcast service — IBroadcastService is both a type (interface) and value (descriptor)
export { IBroadcastService } from "./broadcast/broadcast.js";

// Onboarding 完成记录服务（本地持久化，后续上传服务器）
export { IOnboardingRecordService } from "./onboarding/onboardingRecord.js";
export type {
  CreateOnboardingRecordServiceOptions,
  OnboardingRecordServiceFactory,
} from "./onboarding/onboardingRecord.js";
// 这里只能导出 descriptor 和类型。根 index 会被 renderer 经 value import 拉进浏览器包，
// 若 value 导出 createOnboardingRecordService，会连带 fs/atomicFileUtils → @stepvoke/shared/node →
// node:timers/promises 整条 Node 链进浏览器，模块加载直接抛错导致整个应用黑屏。
// 工厂函数由 host 侧（node.ts）与测试从实现文件路径直接导入，与 createSettingService 同惯例。
export type {
  BroadcastClaimAcquireResult,
  BroadcastClaimLease,
  BroadcastMessage,
} from "./broadcast/broadcast.js";

// Stepvoke task wrapper service — task 列表/置顶/归档等 app 侧包装状态入口。
export { IStepvokeTaskService } from "./session/stepvokeTaskService.js";
export type {
  StepvokeArchivedTaskDeletionResult,
  StepvokeModelTrajectory,
  StepvokeModelTrajectoryCallSource,
  StepvokeModelTrajectoryCallSourceKind,
  StepvokeModelTrajectoryContentPart,
  StepvokeModelTrajectoryMessage,
  StepvokeModelTrajectoryRecord,
  StepvokeModelTrajectoryUsage,
  StepvokeTaskListKind,
  StepvokeTaskListQuery,
  StepvokeTaskListResult,
  StepvokeTaskListSortBy,
  StepvokeTaskListWorkspaceScope,
  StepvokeTaskReadyOutcome,
} from "./session/stepvokeTaskService.js";
export type { StepvokeTaskListItem } from "./session/stepvokeTaskListTypes.js";

export { IWindowControllerService } from "./window-controller/windowController.js";
export {
  IWindowProjectService,
  IWindowRemoteProjectService,
  IWindowProjectChangesService,
  type WindowProjectDirectoryServices,
} from "#src/window-project-directory/contract.js";
export {
  createWebRemoteProjectTreeActivityBridge,
  createWindowProjectChangesService,
  type WebRemoteProjectTask,
} from "#src/window-project-directory/index.js";
export type {
  WindowHostControllerFrame,
  WindowHostControllerMutation,
  WindowHostControllerTaskListItem,
  WindowHostControllerTaskListResult,
  WindowHostTaskUnreadSignal,
} from "./window-controller/windowController.js";

// Stepvoke agent service — IStepvokeAgentService is both a type (interface) and value (descriptor)
export {
  IStepvokeAgentService,
  type StepvokeAgentLocalRuntimeChildProcesses,
  STEPVOKE_AGENT_RUNTIME_UNAVAILABLE_CODE,
} from "./stepvoke-agent/stepvokeAgent.js";
export {
  isStepvokeAgentMcpStatusModeUnsupportedError,
  STEPVOKE_AGENT_MCP_STATUS_MODE_UNSUPPORTED_ERROR_CODE,
  StepvokeAgentMcpStatusModeUnsupportedError,
} from "./stepvoke-agent/stepvokeAgentErrors.js";
export {
  createStepvokeAgentConnectionScope,
  readTrustedStepvokeAgentV4Connection,
} from "./stepvoke-agent/stepvokeAgentConnectionScope.js";
export type {
  StepvokeAgentConnectionScope,
  StepvokeAgentV4ClientMode,
  StepvokeAgentV4ConnectionContext,
  MemberWorktreeResolution,
  PartnerIdentityResolution,
} from "./stepvoke-agent/stepvokeAgentConnectionScope.js";
// host 侧 v4 命令信封构造**刻意不在根入口导出**：stepvokeV4HostCommand.ts 顶层
// import node:crypto（randomBytes/uuidv7），根入口被渲染进程消费——进根即 vite
// externalize 崩（2026-12-15 真机首验实测，同 worktree-env 教训）。node 侧一律经
// "@stepvoke/services/node"（node.ts 再导出）。
export type {
  StepvokeAgentAttachmentBeginParams,
  StepvokeAgentAttachmentChunkParams,
  StepvokeAgentAttachmentTerminalParams,
  StepvokeAgentCreateSessionParams,
  StepvokeAgentCuaPermissionObservation,
  StepvokeAgentInitializeResult,
  StepvokeAgentStorageStartupSnapshot,
  StepvokeAgentRuntimeLifecycleEvent,
  StepvokeAgentRuntimePolicy,
  StepvokeAgentReadSessionParams,
  StepvokeAgentRespondProviderRuntimeHeadersParams,
  StepvokeAgentProviderRuntimeHeadersRequest,
  StepvokeAgentResumeSessionParams,
  StepvokeAgentRunAutomationNowResult,
  StepvokeAgentSavedWorkflowTarget,
  StepvokeAgentSendPromptParams,
  StepvokeAgentServiceEvent,
  StepvokeAgentSessionSubscribeParams,
  StepvokeAgentSessionTarget,
  StepvokeAgentSetModeParams,
  StepvokeAgentSetModelParams,
  StepvokeAgentSetThoughtLevelParams,
  StepvokeAgentWorkspaceTarget,
} from "./stepvoke-agent/stepvokeAgent.js";

// Stepvoke session service — app-facing session facade without Stepvoke Agent naming.
export { IStepvokeSessionService } from "./stepvoke-session/stepvokeSession.js";
export type {
  StepvokeSessionCreateParams,
  StepvokeSessionEventsParams,
  StepvokeSessionInitializeResult,
  StepvokeSessionListParams,
  StepvokeSessionMessagesParams,
  StepvokeSessionReadParams,
  StepvokeSessionResumeParams,
  StepvokeSessionServiceEvent,
  StepvokeSessionSetModeParams,
  StepvokeSessionSetModelParams,
  StepvokeSessionSetThoughtLevelParams,
  StepvokeSessionSubscribeParams,
  StepvokeTaskTarget,
  StepvokeSessionWorkspaceTarget,
} from "./stepvoke-session/stepvokeSession.js";

// Bots service — IBotsService is both a type (interface) and value (descriptor).
export { IBotsService } from "./bots/bots.js";
export type {
  BotRemoteWorkspaceResolver,
  BotRemoteWorkspaceResolution,
  BotBindCodeResult,
  BotCreateBindCodeParams,
  BotListWorkspaceRefsParams,
  BotSaveBotParams,
  BotTestResult,
} from "./bots/bots.js";

// Hooks service — IHooksService is both a type (interface) and value (descriptor).
export { IHooksService } from "./hooks/hooks.js";

// Memory service — IMemoryService is both a type (interface) and value (descriptor).
export {
  IMemoryService,
  PROJECT_MEMORY_FILE_CHANGED_ERROR_CODE,
  PROJECT_MEMORY_PREVIEW_LIMIT_EXCEEDED_ERROR_CODE,
} from "./memory/memory.js";
export type { ProjectMemoryFileSummary, ProjectMemoryWorkspaceSummary } from "./memory/memory.js";

// OutputStyle service — IOutputStyleService is both a type (interface) and value (descriptor).
export { IOutputStyleService } from "./output-style/outputStyle.js";
export type { SessionRealtimePort } from "./session/sessionRealtimePort.js";

// FileWatcher service — IFileWatcherService is both a type (interface) and value (descriptor)
export { IFileWatcherService } from "./fileWatcher/fileWatcher.js";

// OAuth service — IOAuthService is both a type (interface) and value (descriptor)
export { IOAuthService } from "./oauth/oauth.js";

// UsageStats service — IUsageStatsService is both a type (interface) and value (descriptor)
export { IUsageStatsService } from "./usage-stats/usageStats.js";

// Storage（资源管理器「存储」tab）：数据类型在 @stepvoke/shared；这里只导出服务接口与卷分组纯函数
// StorageRootSpec 随契约再导出：desktop 的 Worker 协议按 contract.ts 的口径只从 services 入口取类型。
export type { IStorageService, StorageRootSpec } from "./storage/contract.js";

// CodingPlanSubscription service — ICodingPlanSubscriptionService is both a type (interface) and value (descriptor)
export {
  ICodingPlanSubscriptionService,
  type OffPeakClientConfig,
} from "./coding-plan-subscription/codingPlanSubscription.js";
export {
  IClientScenesService,
  type ClientSceneConfig,
  type ClientSceneItem,
  type ClientSceneOption,
  type ClientSceneResponseBody,
  type ClientScenesResponse,
} from "./client-scenes/clientScenes.js";
export { isValidCronExpr } from "./session/automationCronValidation.js";
// 闲时任务管理服务（与 automation 服务面独立）；接口/描述符 browser-safe。
export { IOffPeakTaskService } from "./session/offPeakTask.js";
export type { OffPeakUpdateTaskParams } from "./session/offPeakTask.js";

// Skills service — ISkillsService is both a type (interface) and value (descriptor)
export { ISkillsService } from "./skills/skills.js";
export { ISkillSyncService } from "./skill-sync/skillSync.js";
export { IDeviceSyncStateService, IUserConfigSyncService } from "./data-sync/index.js";
export type { IDataSyncCategoryService } from "./data-sync/index.js";
export { IProviderProvisioningStatusService } from "./provider-provisioning-status/index.js";
export { IMcpSyncService } from "./mcp-sync/mcpSync.js";
export { IPluginSyncService } from "./plugin-sync/pluginSync.js";
export {
  ICuaPermissionService,
  type CuaPermissionState,
  type CuaPermissionRestartOptions,
  type CuaPermissionStatus,
  type CuaPermissionStatusQueryOptions,
  type CuaPermissionStatusResult,
  type CuaPermissionStatusUnavailable,
  isCuaPermissionStatusAvailable,
} from "./cua-permission-broker/cuaPermissionService.js";
export {
  ICuaPipSessionService,
  type CuaPipSessionService,
} from "./cua-permission-broker/cuaPipSession.js";

// Plugins service — IPluginsService is both a type (interface) and value (descriptor)
export { IPluginsService } from "./plugins/plugins.js";
// 设置页插件管理薄服务（UI 平台能力面不再直触 stepvokeAgentService）
export { IPluginManagementService, withPluginTelemetry } from "./plugins/pluginManagement.js";

// Subagents service — ISubagentsService is both a type (interface) and value (descriptor)
export { ISubagentsService } from "./subagents/subagents.js";

// Commands service — ICommandsService is both a type (interface) and value (descriptor)
export { ICommandsService } from "./commands/commands.js";

export { ISettingsSyncService } from "./settings-sync/settingsSync.js";

export { IFeedbackService } from "./feedback/feedback.js";
export type { FeedbackUploadProgress } from "./feedback/feedback.js";
export { IPromptAttachmentTransferService } from "./prompt-attachment-transfer/promptAttachmentTransfer.js";
export type {
  PromptAttachmentStageParams,
  PromptAttachmentStageResult,
  PromptAttachmentTransferPhase,
  PromptAttachmentTransferProgress,
} from "./prompt-attachment-transfer/promptAttachmentTransfer.js";
export type {
  CreateFeedbackTicketInput,
  FeedbackAttachment,
  FeedbackAttachmentKind,
  FeedbackComment,
  FeedbackDeviceInfo,
  FeedbackListQuery,
  FeedbackListResult,
  FeedbackReporter,
  FeedbackTicketDetail,
  FeedbackTicketFramework,
  FeedbackTicketModule,
  FeedbackTicketSeverity,
  FeedbackTicketStatus,
  FeedbackTicketSummary,
  FeedbackTicketType,
} from "@stepvoke/shared";

export { IProjectService, LEGACY_SINGLE_ROOT_PROJECT_PREFIX } from "#src/project/contract.js";
export type {
  ProjectTree,
  ProjectTask,
  ProjectTaskRef,
  VirtualProject,
  ProjectRoot,
  SaveProjectInput,
  ProjectDirectories,
} from "#src/project/contract.js";

export { IRemoteProjectService } from "#src/remote-projects/contract.js";
export type {
  RemoteProjectHost,
  RemoteProjectEntry,
  RemoteProjectCache,
  RemoteProjectDirectory,
} from "#src/remote-projects/contract.js";

export { readProjectCatalog, projectSelectionId } from "#src/project-catalog/index.js";
export type { ProjectCatalogPort, ProjectCatalogSnapshot } from "#src/project-catalog/contract.js";

// 插件 UI 桥：描述符、参数类型与工厂；App-Provided Tools 另有独立描述符。
export {
  createPluginUiBridgeService,
  createPluginUiAppToolsService,
  createPluginUiSamplingService,
  IPluginUiSamplingService,
  type PluginUiSamplingParams,
  type PluginUiCancelSamplingParams,
  PluginUiBridgeError,
  IPluginUiAppToolsService,
  type PluginUiAppToolInstanceParams,
  type PluginUiAppToolCallParams,
  type PluginUiAppToolAcceptedResult,
  type PluginUiRegisterAppToolsParams,
  type PluginUiRegisterAppToolsResult,
  type PluginUiResolveAppToolCallParams,
} from "./plugin-ui-bridge/index.js";
export {
  IPluginUiBridgeService,
  type PluginUiCallToolParams,
  type PluginUiCallToolResult,
  type PluginUiPrepareSandboxParams,
  type PluginUiReadResourceParams,
  type PluginUiReadResourceResult,
  type PluginUiPluginScope,
  type PluginUiListResourcesParams,
  type PluginUiListResourcesResult,
  type PluginUiListResourceTemplatesResult,
  type PluginUiResourceSubscriptionParams,
  type PluginUiSurfaceEntry,
  type PluginUiWorkspaceTarget,
} from "./plugin-ui-bridge/contract.js";
export { IClientConfigService } from "./client-config/clientConfig.js";

export { IHighspeedCardService } from "./highspeed/highspeedCard.js";
export {
  HighspeedCardService,
  createHighspeedHttpTransport,
  buildHighspeedTurnExecution,
} from "./highspeed/highspeedCardService.js";
export { createHighspeedMockTransport } from "./highspeed/highspeedMockTransport.js";

export { IGenUiService } from "./gen-ui/contract.js";
export type { GenUiPrepareParams } from "./gen-ui/contract.js";

export { ITaskGroupService } from "#src/task-groups/contract.js";
export type {
  TaskGroup,
  TaskGroupColor,
  TaskGroupStructure,
  GroupTaskRef,
  GroupNode,
  MoveGroupNode,
} from "#src/task-groups/contract.js";

// Stepvoke 触发器引擎（2026-11-19 设计定稿，docs/trigger-system.md）：
// host 常驻服务 + 事件投递端口类型，desktop host 装配 dispatchTriggerEvent 用。
// 边界（2026-11-19 白屏回归的根因修复）：这里只允许出口 contract.ts（接口 +
// createServiceDescriptor 常量，无 node 依赖）。engine.ts / script-runner.ts /
// local-webhook-server.ts 依赖 node:child_process / node:http，经本出口进入
// renderer 可达的 import 图会让 vite 的 node:path externalize proxy 在模块求值
// 时抛错，整页白屏。运行时消费者（desktop host node.ts）一律走深路径
// `#src/trigger-engine/index.js`。
export { ITriggerEngineService } from "#src/trigger-engine/contract.js";
export type {
  RoutedEventBatch,
  TriggerDispatchPort,
  TriggerEvent,
  TriggerEventBatch,
  TriggerNotificationPort,
  TriggerRuntimeView,
} from "#src/trigger-engine/contract.js";
// 绑定身份校验是纯函数（无 node 依赖），renderer 可达安全；运行时消费者也可走深路径。
export { isStaleWorkerTriggerBinding } from "#src/trigger-engine/binding-validation.js";
// 需求/审批/反馈面板（2026-11-24 MVP）：服务描述符（contract.ts 只依赖 shared +
// descriptors，renderer 可达安全；repo/service/migration 是 node 侧，经深路径消费）。
export { IOpsPanelService } from "#src/ops-panel/contract.js";
// 项目环境变量表（2026-12-03，specs/project-env-vars.md）：服务描述符（同款 renderer
// 可达纪律；repo/service/migration 是 node 侧，经深路径消费）。
export { IProjectEnvService } from "#src/project-env/contract.js";
// 项目模板（0.0.8 批 3，specs/project-templates.md）：服务描述符（同款纪律）。
// Bugfix（真机 dev 实测 util.inherits is not a function）：工厂实现顶层 import yauzl
// （zip 解包），曾从本桶导出导致 renderer 经 @stepvoke/services 桶把 yauzl 拉进浏览器
// bundle（浏览器 util polyfill 无 inherits）。工厂是 node 侧（host node.ts 深路径消费），
// 与 ops-panel/project-env 同款：桶只出描述符，不出实现。
export { IProjectTemplatesService } from "#src/project-templates/contract.js";
// 共享面文件登记表（2026-12-13，specs/partner-agents.md §6）：服务描述符（同款纪律）。
export { IAgentFilesService } from "#src/agent-files/contract.js";
export type {
  BuildReconcileReportParams,
  ReconcileDiffItem,
  ReconcileReport,
  RegisterWriteParams,
  SelfHealReport,
  SetAllowedUsersParams,
  SetStatusParams,
} from "#src/agent-files/contract.js";
// 成员用户代理目录（2026-12-13 二轮修订，specs/partner-agents.md §5）：服务描述符（同款
// renderer 可达纪律；工厂/仓储在实现文件里是 node 侧，经深路径消费——白屏回归教训：
// 实现文件 import task-groups 仓储，进公开导出会把 node:crypto 吸进渲染进程模块图）。
export { IPartnerSessionDirectoryService } from "./session/partnerSessionDirectoryContract.js";
export type {
  EnsurePartnerSessionParams,
  PartnerSessionEntry,
} from "./session/partnerSessionDirectoryContract.js";
// 受管 worktree 环境服务（2026-12-15 批 4，specs/multi-user.md §8）：同款 renderer 可达
// 纪律——只出契约描述符，实现（git/fs 链）经深路径消费。
export { IWorktreeEnvService } from "./worktree-env/serviceContract.js";
export type {
  EnsureWorktreeEnvironmentParams,
  EnsuredWorktreeEnvironment,
  RemoveWorktreeEnvironmentParams,
} from "./worktree-env/serviceContract.js";
