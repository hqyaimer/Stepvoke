import { recordArmsCustomEventForE2E } from "@stepvoke/ui";
import {
  DesktopCommandIds,
  buildLocalMediaPreviewUrl,
  unwrapRemoteWorkspaceBindResult,
  type IPlatformService,
} from "@stepvoke/shared";

import { desktopBrowserPlatformBridge } from "./desktopBrowserPlatformBridge.js";
import { createDesktopPluginSandboxPlatform } from "./plugin-sandbox/desktopPluginSandboxPlatform.js";

export function createDesktopPlatform(options: {
  isLocalDevelopmentRuntime: boolean;
}): IPlatformService {
  return {
    canSelectFilePath: true,
    canOpenLocalFiles: true,
    pluginSandbox: createDesktopPluginSandboxPlatform(),
    createLocalMediaPreviewUrl: buildLocalMediaPreviewUrl,
    isLocalDevelopmentRuntime: options.isLocalDevelopmentRuntime,
    selectDirectory: () => window.stepvoke.selectDirectory(),
    selectDirectories: () => window.stepvoke.selectDirectories(),
    selectFile: () => window.stepvoke.selectFile(),
    selectFiles: () => window.stepvoke.selectFiles?.() ?? Promise.resolve([]),
    createTempTextAttachment: (payload) => window.stepvoke.createTempTextAttachment(payload),
    materializeWorkflowArtifactFile: (payload) =>
      window.stepvoke.materializeWorkflowArtifactFile(payload),
    onRemoteConnectionLog: (handler) => window.stepvoke.onRemoteConnectionLog(handler),
    onRemoteSessionClosed: (handler) => window.stepvoke.onRemoteSessionClosed(handler),
    // Source 自动重连会替换 logical session；统一由 preload bridge 转发换代事件。
    onRemoteSessionReconnected: (handler) =>
      window.stepvoke.onRemoteSessionReconnected?.(handler) ?? (() => {}),
    activateOrSetWorkspace: (path) =>
      window.stepvoke.activateOrSetWorkspace?.(path) ?? Promise.resolve({ activated: false }),
    connectRemote: (remoteOptions, requestId, context) =>
      window.stepvoke.connectRemote(remoteOptions, requestId, context),
    requestSourceSettingsAttachment: (sourceServerId) =>
      window.stepvoke.requestSourceSettingsAttachment?.(sourceServerId) ??
      Promise.reject(new Error("Source settings attachment bridge unavailable")),
    cancelPendingRemoteConnection: (requestId) =>
      window.stepvoke.cancelPendingRemoteConnection?.(requestId) ?? Promise.resolve(),
    bindRemoteWorkspaceSessionContext: async (context) => {
      if (!window.stepvoke.bindRemoteWorkspaceSessionContext) {
        throw new Error("Desktop bindRemoteWorkspaceSessionContext bridge unavailable");
      }
      // preload 返回结构化结果，在页面一侧还原错误才能保留 code/retryable。
      return unwrapRemoteWorkspaceBindResult(
        await window.stepvoke.bindRemoteWorkspaceSessionContext(context),
      );
    },
    startWebRemoteControl: (context) => window.stepvoke.startWebRemoteControl(context),
    stopWebRemoteControl: () => window.stepvoke.stopWebRemoteControl(),
    getWebRemoteControlStatus: () => window.stepvoke.getWebRemoteControlStatus(),
    onWebRemoteControlStatusChanged: (handler) =>
      window.stepvoke.onWebRemoteControlStatusChanged?.(handler) ?? (() => {}),
    disposeRemoteSession: (sessionId) => window.stepvoke.disposeRemoteSession(sessionId),
    isDockerAvailable: () => window.stepvoke.isDockerAvailable(),
    listWSLDistros: () => window.stepvoke.listWSLDistros(),
    listDockerContainers: () => window.stepvoke.listDockerContainers(),
    listSSHConfigAliases: () => window.stepvoke.listSSHConfigAliases(),
    loadMcpFromUserDirectory: (payload) => window.stepvoke.loadMcpFromUserDirectory(payload),
    saveMcpToUserDirectory: (payload) => window.stepvoke.saveMcpToUserDirectory(payload),
    migrateLegacyCommonMcp: (payload) => window.stepvoke.migrateLegacyCommonMcp(payload),
    openExternal: (url) => window.stepvoke.openExternal(url),
    openFeedback: () => window.stepvoke.executeDesktopCommand(DesktopCommandIds.OpenFeedback),
    openCommunity: () => window.stepvoke.executeDesktopCommand(DesktopCommandIds.OpenCommunity),
    canOpenCommunity: (locale) => window.stepvoke.canOpenCommunity(locale),
    openInFileManager: (path) => window.stepvoke.openInFileManager(path),
    openExternalFile: (path) => window.stepvoke.openExternalFile(path),
    openCuaPermissionOnboarding: window.stepvoke.openCuaPermissionOnboarding
      ? (permissionOptions) =>
          window.stepvoke.openCuaPermissionOnboarding?.(permissionOptions) ??
          Promise.resolve({ success: false, error: "not_supported" })
      : undefined,
    prepareCuaHelperPermissionDrag: window.stepvoke.prepareCuaHelperPermissionDrag
      ? () =>
          window.stepvoke.prepareCuaHelperPermissionDrag?.() ??
          Promise.resolve({ success: false, error: "not_supported" })
      : undefined,
    startCuaHelperPermissionDrag: window.stepvoke.startCuaHelperPermissionDrag
      ? () => window.stepvoke.startCuaHelperPermissionDrag?.()
      : undefined,
    notifyWebRemoteControlAuthStateChanged: (change) =>
      window.stepvoke.notifyWebRemoteControlAuthStateChanged(change),
    registerOAuthState: (payload) => window.stepvoke.registerOAuthState(payload),
    onOAuthCallback: (callback) => window.stepvoke.onOAuthCallback(callback),
    onPaymentCallback: (callback) => window.stepvoke.onPaymentCallback(callback),
    onShareImport: (callback) => window.stepvoke.onShareImport?.(callback) ?? (() => {}),
    notifyRendererReady: () => window.stepvoke.notifyRendererReady(),
    syncTelemetryContext: (context) => window.stepvoke.syncTelemetryContext(context),
    reportTelemetryEvent: (payload) => window.stepvoke.reportTelemetryEvent(payload),
    reportArmsCustomEvent: (payload) => {
      recordArmsCustomEventForE2E(payload);
      return window.stepvoke.reportArmsCustomEvent(payload);
    },
    getRendererActionTraceConfig: window.stepvoke.getRendererActionTraceConfig
      ? () => window.stepvoke.getRendererActionTraceConfig!()
      : undefined,
    onRendererActionTraceConfigChanged: window.stepvoke.onRendererActionTraceConfigChanged
      ? (callback) => window.stepvoke.onRendererActionTraceConfigChanged!(callback)
      : undefined,
    reportLocalTtftBatch: (batch) => window.stepvoke.reportLocalTtftBatch(batch),
    reportRendererActionTraceBatch: window.stepvoke.reportRendererActionTraceBatch
      ? (batch) => window.stepvoke.reportRendererActionTraceBatch!(batch)
      : undefined,
    reportRendererHeapSample: window.stepvoke.reportRendererHeapSample
      ? (sample) => window.stepvoke.reportRendererHeapSample!(sample)
      : undefined,
    showTaskNotification: (payload) => window.stepvoke.showTaskNotification(payload),
    syncWindowTabs: (paths) => window.stepvoke.syncWindowTabs(paths),
    syncWebRemoteControlWorkspaces: (workspaces) =>
      window.stepvoke.syncWebRemoteControlWorkspaces?.(workspaces),
    // LAN 局域网远控（正身 docs/web-remote-control/lan-remote-control.md）：旧 preload 缺桥时按缺省处理。
    getLanRemoteControlStatus: window.stepvoke.getLanRemoteControlStatus
      ? () => window.stepvoke.getLanRemoteControlStatus!()
      : undefined,
    rotateLanRemoteControlPairingCode: window.stepvoke.rotateLanRemoteControlPairingCode
      ? () => window.stepvoke.rotateLanRemoteControlPairingCode!()
      : undefined,
    // LAN 多用户成员 CRUD（specs/multi-user.md §4）：旧 preload 缺桥时按缺省处理。
    listLanRemoteControlPersons: window.stepvoke.listLanRemoteControlPersons
      ? () => window.stepvoke.listLanRemoteControlPersons!()
      : undefined,
    createLanRemoteControlPerson: window.stepvoke.createLanRemoteControlPerson
      ? (displayName: string) => window.stepvoke.createLanRemoteControlPerson!(displayName)
      : undefined,
    setLanRemoteControlPersonDisabled: window.stepvoke.setLanRemoteControlPersonDisabled
      ? (personId: string, disabled: boolean) =>
          window.stepvoke.setLanRemoteControlPersonDisabled!(personId, disabled)
      : undefined,
    // 成员项目访问白名单写面（specs/multi-user.md §5.6）：旧 preload 缺桥时按缺省处理。
    setLanRemoteControlPersonProjectAccess: window.stepvoke.setLanRemoteControlPersonProjectAccess
      ? (personId: string, projectPaths: string[]) =>
          window.stepvoke.setLanRemoteControlPersonProjectAccess!(personId, projectPaths)
      : undefined,
    // 编辑成员改名写面（specs/multi-user.md §5.6）：旧 preload 缺桥时按缺省处理。
    setLanRemoteControlPersonDisplayName: window.stepvoke.setLanRemoteControlPersonDisplayName
      ? (personId: string, displayName: string) =>
          window.stepvoke.setLanRemoteControlPersonDisplayName!(personId, displayName)
      : undefined,
    onWebRemoteControlReconnectWorkspace: (handler) =>
      window.stepvoke.onWebRemoteControlReconnectWorkspace?.(handler) ?? (() => {}),
    onWebRemoteControlRendererAction: (handler) =>
      window.stepvoke.onWebRemoteControlRendererAction?.(handler) ?? (() => {}),
    syncWindowUnreadCount: (count) => window.stepvoke.syncWindowUnreadCount(count),
    syncActiveTaskSession: (sessionId) => window.stepvoke.syncActiveTaskSession(sessionId),
    syncAppSettings: (patch) => window.stepvoke.syncAppSettings?.(patch),
    // 桥缺失（旧 preload 升级窗口）时按 supported 兜底，与 Windows 现状一致，设置开关可用。
    getCloseToTrayCapability: () =>
      window.stepvoke.getCloseToTrayCapability?.() ??
      Promise.resolve({ supported: true, gnomeLikeWithoutTray: false }),
    setShortcutRecordingActive: (active) => window.stepvoke.setShortcutRecordingActive?.(active),
    onFocusTab: (handler) => window.stepvoke.onFocusTab(handler),
    onNewTab: (handler) => window.stepvoke.onNewTab(handler),
    onCloseActiveContextRequest: (handler) =>
      window.stepvoke.onCloseActiveContextRequest?.(handler) ?? (() => {}),
    onOpenBrowserUrl: (handler) => window.stepvoke.onOpenBrowserUrl?.(handler) ?? (() => {}),
    onEmbeddedBrowserPermissionPrompt: (handler) =>
      window.stepvoke.onEmbeddedBrowserPermissionPrompt?.(handler) ?? (() => {}),
    resolveEmbeddedBrowserPermissionPrompt: (request) =>
      window.stepvoke.resolveEmbeddedBrowserPermissionPrompt?.(request),
    getEmbeddedBrowserSitePermissions: () =>
      window.stepvoke.getEmbeddedBrowserSitePermissions?.() ?? Promise.resolve({}),
    setEmbeddedBrowserSitePermission: (request) =>
      window.stepvoke.setEmbeddedBrowserSitePermission?.(request) ?? Promise.resolve({}),
    clearEmbeddedBrowserSitePermissions: () =>
      window.stepvoke.clearEmbeddedBrowserSitePermissions?.() ?? Promise.resolve({}),
    resetEmbeddedBrowserSitePermission: (request) =>
      window.stepvoke.resetEmbeddedBrowserSitePermission?.(request) ?? Promise.resolve({}),
    onBrowserViewScreenshotSurfacePrepare: (handler) =>
      window.stepvoke.onBrowserViewScreenshotSurfacePrepare?.(handler) ?? (() => {}),
    onBrowserViewScreenshotSurfaceRelease: (handler) =>
      window.stepvoke.onBrowserViewScreenshotSurfaceRelease?.(handler) ?? (() => {}),
    browserViewScreenshotSurfaceReady: (payload) =>
      window.stepvoke.browserViewScreenshotSurfaceReady?.(payload),
    ...desktopBrowserPlatformBridge,
    onNewTask: (handler) => window.stepvoke.onNewTask(handler),
    onOpenWorkspace: (handler) => {
      // 开发态或升级后的旧窗口可能仍运行未暴露 onOpenWorkspace 的 preload，
      // renderer 直接调用会在启动时崩溃。这里和 activateOrSetWorkspace 一样做兼容兜底，
      // 缺少该 bridge 时只禁用原生菜单回调，不影响应用继续打开。
      return window.stepvoke.onOpenWorkspace?.(handler) ?? (() => {});
    },
    onOpenWorkspacePath: (handler) => window.stepvoke.onOpenWorkspacePath?.(handler) ?? (() => {}),
    onOpenFeedbackDialog: (handler) =>
      window.stepvoke.onOpenFeedbackDialog?.(handler) ?? (() => {}),
    onOpenTicketsPanel: (handler) => window.stepvoke.onOpenTicketsPanel?.(handler) ?? (() => {}),
    onWindowFullscreenChanged: (handler) => window.stepvoke.onWindowFullscreenChanged(handler),
    getDesktopWindowChromeState: window.stepvoke.getDesktopWindowChromeState
      ? () => window.stepvoke.getDesktopWindowChromeState!()
      : undefined,
    onDesktopWindowChromeStateChanged: window.stepvoke.onDesktopWindowChromeStateChanged
      ? (handler) => window.stepvoke.onDesktopWindowChromeStateChanged!(handler)
      : undefined,
    getWindowControlsOverlayMetrics: () =>
      window.stepvoke.getWindowControlsOverlayMetrics?.() ?? null,
    onWindowControlsOverlayChanged: (handler) =>
      window.stepvoke.onWindowControlsOverlayChanged?.(handler) ?? (() => {}),
    getDesktopZoomLevel: () =>
      window.stepvoke.getDesktopZoomLevel?.() ?? Promise.resolve({ zoomLevel: 0 }),
    onDesktopZoomLevelChanged: (handler) =>
      window.stepvoke.onDesktopZoomLevelChanged?.(handler) ?? (() => {}),
    onTaskNotificationClick: (handler) => window.stepvoke.onTaskNotificationClick(handler),
    exportLogs: () => window.stepvoke.exportLogs(),
    captureWindowScreenshot: () =>
      window.stepvoke.captureWindowScreenshot?.() ?? Promise.resolve(null),
    onUpdateReady: (callback) => window.stepvoke.onUpdateReady(callback),
    onUpdateCheckResult: (callback) => window.stepvoke.onUpdateCheckResult(callback),
    onUpdateStateChanged: (callback) =>
      window.stepvoke.onUpdateStateChanged?.(callback) ?? (() => {}),
    getUpdateState: () =>
      window.stepvoke.getUpdateState?.() ?? Promise.resolve({ kind: "idle", enabled: true }),
    downloadUpdate: () => window.stepvoke.downloadUpdate?.() ?? Promise.resolve(),
    cancelUpdateDownload: () => window.stepvoke.cancelUpdateDownload?.() ?? Promise.resolve(),
    openUpdateStatusWindow: () => window.stepvoke.openUpdateStatusWindow?.() ?? Promise.resolve(),
    getAutoUpdatePreferences: () =>
      window.stepvoke.getAutoUpdatePreferences?.() ??
      Promise.resolve({ autoDownloadAndInstallUpdates: false }),
    setAutoDownloadAndInstallUpdates: (enabled) =>
      window.stepvoke.setAutoDownloadAndInstallUpdates?.(enabled) ?? Promise.resolve(),
    getDesktopSessionActivity: () =>
      window.stepvoke.getDesktopSessionActivity?.() ??
      Promise.resolve({ runningAgentSessionCount: 0 }),
    getStepvokeStdioTapDevState: () =>
      window.stepvoke.getStepvokeStdioTapDevState?.() ??
      Promise.resolve({ enabled: false, visible: false, logDir: "", statePath: "" }),
    onSettingsChanged: (callback) => window.stepvoke.onSettingsChanged?.(callback) ?? (() => {}),
    onApplicationLocaleChanged: (callback) =>
      window.stepvoke.onApplicationLocaleChanged?.(callback) ?? (() => {}),
    onPostUpdateReleaseNotes: (callback) => window.stepvoke.onPostUpdateReleaseNotes(callback),
    acknowledgePostUpdateReleaseNotes: (version) =>
      window.stepvoke.acknowledgePostUpdateReleaseNotes(version),
    skipUpdateVersion: (version) =>
      window.stepvoke.skipUpdateVersion?.(version) ?? Promise.resolve(),
    quitAndInstallUpdate: () => window.stepvoke.quitAndInstallUpdate(),
    getInstalledEditors: (filePath) => window.stepvoke.getInstalledEditors(filePath),
    getFileApplications: (target) => window.stepvoke.getFileApplications(target),
    openFileWithApplication: (applicationId, target) =>
      window.stepvoke.openFileWithApplication(applicationId, target),
    getApplicationIcon: (bundleId) =>
      window.stepvoke.getApplicationIcon?.(bundleId) ?? Promise.resolve(null),
    openInEditor: (editorId, path, editorOptions) =>
      window.stepvoke.openInEditor(editorId, path, editorOptions),
    executeDesktopCommand: (command) => window.stepvoke.executeDesktopCommand(command),
    setApplicationLocale: (locale) => window.stepvoke.setApplicationLocale(locale),
    getSystemLocale: () =>
      window.stepvoke.getSystemLocale?.() ??
      Promise.resolve(navigator.language.toLowerCase().startsWith("zh") ? "zh-CN" : "en-US"),
    setTitleBarTheme: (theme) => window.stepvoke.setTitleBarTheme(theme),
    getDeviceId: () =>
      (window as Window & { __STEPVOKE_DEVICE_ID__?: string }).__STEPVOKE_DEVICE_ID__ ?? "",
  };
}
