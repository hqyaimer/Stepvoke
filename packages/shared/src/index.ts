export { cloudContentPayloadSchema, contentBundleSchema } from "./cloudContent.js";
export * from "./artifact-uri.js";
export * from "./credential-fallback-secret.js";
export * from "./networkCapture.js";
export type {
  CloudContentPayload,
  CloudContentBundle,
  CloudContentHeroType,
} from "./cloudContent.js";
export type {
  FileBinaryPreview,
  FileEntry,
  FileMediaPreview,
  FileStat,
  FileTextSlice,
  FileWatchEvent,
  WorkspaceFileEntry,
  SystemInfo,
  AppSettings,
  ElectronReleaseChannel,
  IntegratedTerminalShellDialect,
  IntegratedTerminalShellOption,
  IntegratedTerminalShellSelection,
  Locale,
  LocalePreference,
  StepvokeInteractionBehavior,
  TabId,
  TabState,
  ResourceUsageCategory,
  ResourceUsageBaseGroupKey,
  ResourceUsageProcess,
  HostResourceUsageProcess,
  ResourceUsageSnapshot,
  RemoteTargetSnapshot,
  RemoteWorkspaceSessionEntry,
  PersistedWorkspaceSessionEntry,
  StepvokeProjectEntry,
  LanRemoteControlStatus,
  LanRemoteControlPerson,
  LanRemoteControlMemberVisibleAgents,
} from "./protocol.js";
export { LAN_MEMBER_VISIBLE_AGENT_MASTER } from "./protocol.js";
export type { WorkspacePurpose } from "./workspacePurpose.js";
export { DEFAULT_LOCALE } from "./protocol.js";
export {
  DEFAULT_TRIGGER_SCRIPT_RESIDENT_PER_WORKSPACE,
  DEFAULT_TRIGGER_SCRIPT_RESIDENT_GLOBAL_MAX,
} from "./protocol.js";
export { STEPVOKE_VERSION, STEPVOKE_COMMIT, STEPVOKE_BUILD_TIME } from "./version.js";
export type { HelloMessage, HelloAckMessage } from "./handshake.js";
export type { ArmsRumEnv, StepvokeEnv, StepvokeProductFlavor } from "./env.js";
export type { RemoteAssetInstallMode } from "./remoteAssetInstallMode.js";
export type {
  RemoteResourcePackageId,
  RemoteResourcePackageSelection,
} from "./remoteResourcePackages.js";
export type {
  DockerConnectOptions,
  RemoteTarget,
  ServerConnectOptions,
  SSHConnectOptions,
  WSLConnectOptions,
} from "./remoteTarget.js";
export { stripRemoteTargetSecrets } from "./remoteTarget.js";
export { buildSshRemoteHostKey } from "./remoteSshHostKey.js";
export { buildRemoteEnvironmentKey } from "./remoteEnvironmentKey.js";
export type {
  ShortcutChannel,
  ShortcutCommandEntry,
  ShortcutCommandId,
  ParsedShortcutBinding,
} from "./shortcutCommands.js";
export {
  SHORTCUT_COMMANDS,
  getDefaultShortcutBindings,
  isValidShortcutBinding,
  normalizeShortcutKey,
  parseShortcutBinding,
  serializeShortcutBinding,
} from "./shortcutCommands.js";
export {
  STEPVOKE_ENV,
  STEPVOKE_PRODUCT_FLAVOR,
  STEPVOKE_APP_VERSION_ENV,
  STEPVOKE_BUILD_COMMIT_ID_ENV,
  RUNTIME_STEPVOKE_DEBUG,
  STEPVOKE_ARMS_RUM_ENDPOINT,
  STEPVOKE_TELEMETRY_REPORT_ENDPOINT,
  STEPVOKE_AUTO_UPDATE_ENABLED,
  STEPVOKE_UPDATE_FEED_BASE,
  STEPVOKE_MAC_AUTO_UPDATE_READY,
  mapStepvokeEnvToArmsRumEnv,
  normalizeStepvokeEnv,
  normalizeStepvokeProductFlavor,
} from "./env.js";
export * from "./errors.js";
export {
  USER_INSTRUCTIONS_MAX_BYTES,
  USER_INSTRUCTIONS_TOO_LARGE_ERROR_CODE,
} from "./userInstructions.js";
export * from "./rendererActionTrace.js";
export * from "./validation.js";
export * from "./api.js";
export * from "./stepvoke-protocol/index.js";
export * from "./account-provider-state.js";
// re-home：旧协议承重面的幸存文件（消费者继续走 barrel，零感知）
export * from "./stepvoke-protocol-legacy-types.js";
export * from "./stepvoke-task-types-core.js";
export * from "./task-realtime-core.js";
export * from "./remote-workspace-identity.js";
export * from "./stepvoke-api-retry-status.js";
export * from "./stepvoke-network-debug-status.js";
export * from "./stepvoke-session-visible-content.js";
export * from "./official-mcp-auth.js";
export * from "./official-mcp-tool-error.js";
export * from "./conversation-message-projection-policy.js";
export * from "./conversation-share.js";
export * from "./conversation-share-content.js";
export * from "./conversation-preview-artifacts.js";
export * from "./stepvoke-session-task-status.js";
export * from "./stepvoke-session-content-profile.js";
export * from "./stepvoke-tool-projection-memory.js";
export * from "./stepvoke-slash-command-help.js";
export * from "./stepvokeEndpoint.js";
export * from "./stepvoke-source-headers.js";
export * from "./stepvoke-agent-policy.js";
export * from "./stepvoke-media-policy.js";
export * from "./media-preview.js";
export * from "./plugin-display-name.js";
export * from "./stepvoke-agent-runtime.js";
export * from "./runtimeEnv.js";
export * from "./dynamic-workflow-feature.js";
export * from "./markdown-artifact-images.js";
export * from "./serviceAuthority.js";
export * from "./server-remote.js";
export * from "./source-server/index.js";

export interface ICredentialStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export * from "./test-ids-workflow.js";
export * from "./channels.js";
export * from "./storage.js";
export * from "./oauth.js";
export * from "./desktopMenu.js";
export * from "./feedback.js";
export * from "./e2e-test-bridge.js";
export * from "./remoteAppConfig.js";
export * from "./helpAppConfig.js";
export * from "./remoteAssetInstallMode.js";
export * from "./onboardingRecord.js";
export * from "./remoteResourcePackages.js";
export * from "./plan-identity.js";
export {
  BROWSER_SCREENSHOT_SURFACE_PREPARE_TIMEOUT_MS,
  BROWSER_VIEW_RESTORE_BOOTSTRAP_URL,
  LOCAL_MEDIA_PREVIEW_SCHEME,
  BROWSER_LOCAL_PREVIEW_SCHEME,
  browserPreviewSourceUrl,
  DesktopCommandIds,
  buildLocalMediaPreviewUrl,
  createOpenInEditorRemoteTarget,
  unwrapRemoteWorkspaceBindResult,
} from "./platform.js";
export type {
  ArmsCustomEventPayload,
  ConfigureFinalArmsCustomEventE2ERequest,
  FinalArmsCustomEventE2EEntry,
  FinalArmsCustomEventPayload,
  MobilePluginDiscoveryTelemetry,
  RendererTelemetryEventPayload,
  TelemetryEventPayload,
  TelemetryRendererContext,
  TelemetryUiMode,
} from "./telemetry.js";
export {
  PLUGIN_TELEMETRY_EVENTS,
  mobilePluginDiscoveryTelemetrySchema,
  sanitizePluginTelemetryDetail,
  collectTelemetryRendererContext,
  normalizeTelemetryUiMode,
  telemetryUiModeSchema,
  resolveSafeTelemetryHostname,
  sanitizeTelemetryErrorMessage,
  sanitizeTelemetrySkillName,
  sanitizeTelemetryEventDetail,
} from "./telemetry.js";
export type {
  RedactTelemetryTextOptions,
  TelemetryProviderIdentity,
  TelemetryProviderScope,
} from "./telemetryRedaction.js";
export {
  TELEMETRY_SAFE_BUILTIN_MODEL_IDS,
  TELEMETRY_TEXT_MAX_LENGTH,
  redactTelemetryText,
  redactTelemetryUrl,
  resolveTelemetryModelId,
  resolveTelemetryProviderScope,
  sanitizeTelemetryModelValue,
} from "./telemetryRedaction.js";
export * from "./remoteUsageTelemetry.js";
export * from "./sessionCreateTelemetry.js";
export type { LaunchMarks } from "./launchMarks.js";
export { LAUNCH_MARKS_QUERY_KEY, parseLaunchMarks, serializeLaunchMarks } from "./launchMarks.js";
export type {
  BrowserViewSurfaceScaleMode,
  CancelPendingRemoteConnectionRequest,
  BindRemoteWorkspaceSessionContextRequest,
  BindRemoteWorkspaceSessionContextIpcResult,
  BindRemoteWorkspaceSessionContextResult,
  BrowserTabResidencyState,
  BrowserViewCloseTabNotification,
  BrowserViewCloseTabRequest,
  BrowserViewOperationPayload,
  BrowserViewResidencyReportPayload,
  BrowserViewResidencyTransitionPayload,
  BrowserViewRestoredTabShell,
  BrowserViewRestoreTabsRequest,
  BrowserViewScreenshotSurfacePreparePayload,
  BrowserViewScreenshotSurfaceReadyPayload,
  BrowserViewScreenshotSurfaceReleasePayload,
  BrowserViewViewportChangedPayload,
  ChromeBrowserDataImportError,
  ChromeBrowserDataImportOptions,
  ChromeBrowserDataImportResult,
  ConnectRemoteRequest,
  FileApplicationInfo,
  FileApplicationTarget,
  CreateTempTextAttachmentRequest,
  CreateTempTextAttachmentResult,
  MaterializeWorkflowArtifactFileRequest,
  MaterializeWorkflowArtifactFileResult,
  SaveFileRequest,
  SaveFileResult,
  PrintPageToPdfResult,
  DesktopCloseToTrayCapability,
  DesktopCommandId,
  CuaOsSupport,
  DesktopWindowChromeState,
  DesktopTitleBarTheme,
  DockerContainerInfo,
  EditorInfo,
  ApplicationIconInfo,
  ApplicationIconLocator,
  ApplicationIconRequest,
  BrowserGuestAttachRejectReason,
  BrowserGuestAttachResult,
  EmbeddedBrowserDataClearResult,
  EmbeddedBrowserOpenUrlRequest,
  EmbeddedBrowserPermissionDeviceOption,
  EmbeddedBrowserPermissionPromptEvent,
  EmbeddedBrowserPermissionResolution,
  EmbeddedBrowserPermissionResolveRequest,
  EmbeddedBrowserPermissionScreenOption,
  EmbeddedBrowserSitePermissionResetRequest,
  EmbeddedBrowserSitePermissionUpdateRequest,
  EmbeddedBrowserSitePermissionsSnapshot,
  IPlatformService,
  OpenInEditorRemoteTarget,
  OpenInEditorOptions,
  PostUpdateReleaseNotesPayload,
  RemoteConnectionRuntimeLog,
  RemoteSessionClosedEvent,
  RemoteSessionReconnectedEvent,
  RemoteServiceSession,
  SSHConfigAliasOption,
  TaskNotificationPayload,
  UpdateCheckResultPayload,
  UpdateStatePayload,
  WSLDistro,
  WindowControlsOverlayReadyPayload,
  StepvokeStdioTapDevState,
} from "./platform.js";
export type {
  CuaAccessibilitySettingsResult,
  CuaPermissionKind,
  OpenCuaPermissionOnboardingOptions,
  PrepareCuaHelperPermissionDragResult,
} from "./cuaAccessibilitySettings.js";
export type { StepvokeTaskCreateResult } from "./stepvoke-task-types.js";
export * from "./stepvoke-task-types.js";
export * from "./automation-types.js";
export * from "./off-peak-types.js";
export * from "./background-task-control-merge.js";
export * from "./background-task-controls.js";
export * from "./background-task-notifications.js";
export * from "./background-bash-jobs.js";
export * from "./stepvoke-agent-model-state.js";
export * from "./task-realtime.js";
export { formatTimestamp, formatLogPrefix } from "./log-format.js";
export * from "./model-provider-types.js";
export * from "./model-provider-family.js";
export * from "./provider-family-connection-selection.js";
export * from "./provider-provisioning.js";
export * from "./custom-model-value.js";
export * from "./model-selection-types.js";
export * from "./model-selection-key.js";
export * from "./model-selection.js";
export * from "./legacy-model-provider-identity.js";
export * from "./official-glm-model-id.js";
export * from "./skills-types.js";
export * from "./skill-sync.js";
export * from "./mcp-sync.js";
export * from "./plugin-sync.js";
export * from "./remote-sync.js";
export * from "./plugin-types.js";
export * from "./subagents-types.js";
export * from "./settings-source.js";
export * from "./settings-errors.js";
export * from "./app-runtime-preferences.js";
export * from "./command-types.js";
export * from "./plugin-marketplaces.js";
export * from "./lineChangeStat.js";
export * from "./process-names.js";
export * from "./mcp.js";
export * from "./runtime-tool-runtime.js";
export * from "./git.js";
export * from "./bots.js";
export * from "./assistant-message-parts.js";
export * from "./stepvokePersistedMessageMerge.js";
export * from "./assistant-presentation.js";
export * from "./tool-call-summary.js";
export * from "./tool-identity.js";
export * from "./streaming-tool-input-preview.js";
export * from "./tool-plan-adapter.js";
export * from "./permission-request-preview.js";
export * from "./web-remote-control.js";
export * from "#src/web-remote-relay/index.js";

export * from "./web-remote-control-rpc-transport.js";
export * from "./settings-sync.js";
export * from "./uuid.js";
export * from "./usage-stats.js";
export * from "./coding-plan-subscription.js";
export * from "./forceUpdate.js";
export * from "./intranetProbe.js";
export * from "./intranetDefaults.js";
export * from "./hooks.js";
export * from "./memory.js";
export * from "./output-style.js";
export * from "./openrouter-attribution.js";
export * from "./workspaceSessionRestore.js";
export * from "./skill-scan-policy.js";
export * from "./browser-use/index.js";

export * from "./coding-plan-reset.js";
export * from "./highspeed.js";
export {
  parseSubagentMarkdownSelection,
  formatSubagentMarkdownModel,
} from "./subagent-markdown-selection.js";
export * from "./memoryDiagnostics.js";
export * from "./database-startup.js";
export * from "./processResourceTelemetry.js";
export * from "./execution-state.js";

export { bashOutputDisplaySchema } from "./bash-output-display.js";

export * from "./subagent-runtime-config.js";

export * from "./subagent-profile.js";
export { parseAgentProfileFromMarkdown } from "./subagent-profile-parser.js";

export * from "./worker-roster/index.js";

// 触发器系统协议（2026-11-19 设计定稿，docs/trigger-system.md）：注册表 schema、
// 会话 key 路由协议、存储布局常量。引擎（host）与 ManageTriggers 工具面共用。
export * from "./trigger-system/index.js";

// 项目环境变量表协议（2026-12-03，specs/project-env-vars.md）：key 校验词表、条目
// schema、依赖解析形状。服务（读写/解析）与工具面（ManageProjectEnv/ManageTriggers）共用。
export * from "./project-env/index.js";

// 项目模板协议（0.0.8 批 3，specs/project-templates.md）：清单 schema、已安装模板形状。
// 模板服务、设置页管理与新建项目选模板共用。
export * from "./project-templates/index.js";

// 项目进度账本协议（2026-11-25；2026-12-26 运营面板退役后为本模块全部内容）：
// 条目/视图/调用者身份词表。服务与工具面共用；账本无事件面（specs/progress-ledger.md）。
export * from "./ops-panel/index.js";

// 消息来源区块协议（P2.6）：schema/渲染/解析单一收口，CLI 注入端与 UI 共享。
export * from "./message-origin/index.js";

// 人类主体（2026-12-11，specs/multi-user.md §3.1）：owner/member 角色、机主确定性
// personId、连接携带的 PersonPrincipal。host 注入 + systemStatus/看板/审计共用。
export * from "./principal/index.js";

// 共享面文件登记表协议（2026-12-13，specs/partner-agents.md §6）：rel_path 校验/类别
// 归类/条目与修改人 schema/可见性并集口径。登记服务（host）、ManageAgentFiles 工具面
// 与对账轮共用。
export * from "./agent-files/index.js";

// 消息流看板流事件（2026-12-09，specs/message-flow-board.md）：CLI 聚合查询与 UI 看板
// 共享的派生事件 schema（读视图，无独立持久化）。
export * from "./message-flow/index.js";

// 受管 worktree 环境（2026-12-15，specs/multi-user.md §8）：目录布局/resolver/服务词表。
// host worktree 服务与 CLI 状态归属解析点（批 4）共用；归属判定禁止绕过 resolver 自行猜路径。
// **刻意不进根入口**：layout.ts 顶层 import node:crypto（bucket hash），根入口被渲染进程
// 模块图大量消费——进根入口即在浏览器炸「node:crypto externalized」（vite 桩，2026-12-15
// 真机首验实测）。一律走子路径 "@stepvoke/shared/worktree-env"（node 侧专用，同
// partnerSessionDirectoryContract 的 renderer 可达纪律）。

// 模型方案（2026-12-03，正身 specs/model-presets.md）：角色槽位模板 schema 与纯解析，
// 设置页/composer（UI）与任务门面缺省解析（services）共用。
export * from "./model-presets.js";

export * from "./local-ttft/contract.js";
export * from "./pluginStoreOrder.js";
export * from "./clientConfig.js";
export * from "./pluginStoreOrdering.js";
export * from "./marketingTouch.js";
export * from "./rewardsEmbedded.js";
export * from "./rewardsBridge.js";
export * from "./session-debug.js";
export { redactFeedbackText } from "./feedbackPrivacy.js";
export { API_KEY_USAGE_SCENE, type ApiKeyCreationUsageScene } from "./api-key-usage-scene.js";
export {
  projectAccessTokenFingerprint,
  ProjectAccessTokenError,
  ProjectAccessTokenHttpStatusError,
  ProjectAccessTokenTransientError,
  type ProjectAccessTokenRequestFailure,
} from "./project-access-token.js";
export {
  ProjectAccessTokenClient,
  type ProjectAccessTokenInput,
  type ProjectAccessTokenMaterial,
} from "./project-access-token-client.js";

export * from "./conversationSelection.js";
export * from "./attachment-source.js";

export * from "./channel-mention.js";

export {
  requestSecuritySensitiveHeaders,
  isRequestSecurityFailure,
} from "./request-security-edition/policy.js";
export * from "./request-security-edition/verification-policy.js";

export * from "./conversation-share-tool-presentation.js";
