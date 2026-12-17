import type {
  ModelSelection,
  StepvokeAgentMcpServer,
  StepvokeAutomationScheduleRule,
  StepvokeMcpListMode,
} from "@stepvoke/shared";
import type {
  McpAppsAppToolCallResult,
  McpAppsAppToolDescriptor,
} from "@stepvoke/shared/mcp-apps";

export interface StepvokeAgentWorkspaceTarget {
  workspacePath: string;
  workspaceIdentity?: string;
  /** 远程 workspace 的运行时会话身份；只用于隔离/路由，不能替代 workspacePath。 */
  remoteSessionId?: string;
  /**
   * 受管 worktree 环境根（2026-12-15 批 4，specs/multi-user.md §8.2）：在库（非空）=
   * workspacePath 是成员环境 cwd、workspace key 恒为项目主目录；host 预留行落
   * tasks.worktree_root、删除守卫按本列精确匹配。undefined = 普通工作区（零变化）。
   */
  worktreeRoot?: string;
  /**
   * 受管 worktree 会话执行 cwd（2026-12-15 批 4）：host 服务侧 createSession（路径 B
   * 成员私有 worker 会话 / 用户代理重建）经 legacy session/create 的 cwd 覆盖下发；
   * workspace key 恒项目主目录。仅 createSession 消费（v4 通道走 payload.cwd）。
   */
  cwd?: string;
}

export interface StepvokeAgentPluginMutationTarget extends StepvokeAgentWorkspaceTarget {
  /** 仅 Host 观测使用；不会传给 CLI。 */
  telemetry?: {
    entry?:
      | "store_list"
      | "store_detail"
      | "side_pane_market"
      | "recommended_prompt"
      | "recommended_ui"
      | "component_settings";
    client_kind?: "desktop" | "mobile";
    trigger?: "user" | "automatic" | "dependency" | "restore" | "sync";
  };
}

export interface StepvokeAgentPluginViewParams extends StepvokeAgentWorkspaceTarget {
  configScope?: "user" | "workspace";
}

export interface StepvokeAgentListMcpServerStatusesParams extends StepvokeAgentWorkspaceTarget {
  mcpServers?: StepvokeAgentMcpServer[];
  mode?: StepvokeMcpListMode;
}

export interface StepvokeAgentAddPluginMarketplaceParams extends StepvokeAgentPluginMutationTarget {
  dryRun?: boolean;
  operationId?: string;
  source: string;
}

export interface StepvokeAgentRemovePluginMarketplaceParams extends StepvokeAgentPluginMutationTarget {
  marketplace: string;
}

export interface StepvokeAgentUpdatePluginMarketplaceParams extends StepvokeAgentPluginMutationTarget {
  marketplace?: string;
  operationId?: string;
}

export interface StepvokeAgentInstallPluginParams extends StepvokeAgentPluginMutationTarget {
  dryRun?: boolean;
  marketplace: string;
  operationId?: string;
  pluginName: string;
  scope?: "user" | "workspace";
}

export interface StepvokeAgentCancelPluginOperationParams {
  operationId: string;
}

export interface StepvokeAgentUninstallPluginParams extends StepvokeAgentPluginMutationTarget {
  marketplace?: string;
  pluginId?: string;
  pluginName?: string;
  removeCache?: boolean;
}

export interface StepvokeAgentUpdatePluginParams extends StepvokeAgentPluginMutationTarget {
  pluginId?: string;
  marketplace?: string;
}

export interface StepvokeAgentRestoreBuiltinPluginParams extends StepvokeAgentPluginMutationTarget {
  pluginId: string;
}

export interface StepvokeAgentConfigurePluginParams extends StepvokeAgentPluginMutationTarget {
  clearOptionKeys?: string[];
  dryRun?: boolean;
  options: Record<string, unknown>;
  pluginId: string;
  scope?: "user" | "workspace";
}

export interface StepvokeAgentResetPluginConfigParams extends StepvokeAgentPluginMutationTarget {
  pluginId: string;
  scope?: "user" | "workspace";
}

export interface StepvokeAgentValidatePluginParams extends StepvokeAgentWorkspaceTarget {
  marketplace?: string;
  pluginName?: string;
  source?: string;
}

export interface StepvokeAgentDescribePluginParams extends StepvokeAgentWorkspaceTarget {
  marketplace: string;
  pluginName: string;
}

export interface StepvokeAgentSetPluginEnabledParams extends StepvokeAgentPluginMutationTarget {
  enabled: boolean;
  operationId?: string;
  pluginId: string;
  scope?: "user" | "workspace";
}

// Plugin 对话引用 catalog：
// 带 sessionId → session-owned 冻结 catalog（必须路由到持有该 session 的 workspace client）；
// 不带 → workspace 当前 catalog（新建草稿 Picker）。
export interface StepvokeAgentPluginReferenceCatalogParams extends StepvokeAgentWorkspaceTarget {
  sessionId?: string;
}

// Composer Skill catalog：与 Plugin 引用相同，以 sessionId 区分 workspace 当前目录和
// resident Session runtime 快照；不参与 Settings 管理目录。
export interface StepvokeAgentSkillReferenceCatalogParams extends StepvokeAgentWorkspaceTarget {
  sessionId?: string;
}

/** 插件 UI：UI 发起的 `ui://` 资源读取。 */
export interface StepvokeAgentReadMcpResourceParams extends StepvokeAgentWorkspaceTarget {
  instance: import("@stepvoke/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  uri: string;
}

/** 插件 UI 页面发起的 `resources/read`；参数与 readMcpResource 同形，结果受 8 MiB 与 mimeType 白名单约束。 */
export type StepvokeAgentReadMcpResourceForUiParams = StepvokeAgentReadMcpResourceParams;

/** 插件 UI：UI 回调本插件工具；不进审批流，归属由 agent 侧 catalog fail closed。 */
export interface StepvokeAgentCallMcpToolForUiParams extends StepvokeAgentWorkspaceTarget {
  instance: import("@stepvoke/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  toolName: string;
  arguments?: Record<string, unknown>;
  /** 宿主生成的调用 id，配合 cancelMcpToolCallForUi。 */
  callId: string;
}
/** 插件 UI 页面发起的 resources/list、resources/templates/list、subscribe、unsubscribe。 */
export interface StepvokeAgentListMcpResourcesForUiParams extends StepvokeAgentWorkspaceTarget {
  instance: import("@stepvoke/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  cursor?: string;
}
/** App-Provided Tools：实例身份 = 会话 + 沙箱作用域 + 代际。 */
export interface StepvokeAgentAppToolInstanceForUiParams extends StepvokeAgentWorkspaceTarget {
  instance: import("@stepvoke/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  scopeId: string;
  generation: number;
}
export interface StepvokeAgentRegisterAppToolsForUiParams extends StepvokeAgentAppToolInstanceForUiParams {
  tools: McpAppsAppToolDescriptor[];
}
export interface StepvokeAgentAppToolCallForUiParams extends StepvokeAgentAppToolInstanceForUiParams {
  callId: string;
}
export interface StepvokeAgentResolveAppToolCallForUiParams extends StepvokeAgentAppToolCallForUiParams {
  result?: McpAppsAppToolCallResult;
  error?: { message: string };
}
export interface StepvokeAgentMcpResourceSubscriptionForUiParams extends StepvokeAgentWorkspaceTarget {
  instance: import("@stepvoke/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  scopeId: string;
  generation: number;
  uri: string;
}
export interface StepvokeAgentCancelMcpToolCallForUiParams extends StepvokeAgentWorkspaceTarget {
  instance: import("@stepvoke/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  callId: string;
}
export interface StepvokeAgentResolveSuggestedPluginReferenceParams extends StepvokeAgentWorkspaceTarget {
  stableId: string;
  operationId: string;
  clientMode: "desktop-continuous" | "web-remote-replayable";
  deliveryKind: "desktop-continuous" | "web-remote-replayable";
}

// ---- 定时任务(automation)管理参数 ----

export interface StepvokeAgentCreateAutomationParams extends StepvokeAgentWorkspaceTarget {
  projectId?: string | null;
  title: string;
  cronExpr: string;
  relativeDelayMinutes?: number;
  prompt: string;
  modelSelection?: ModelSelection;
  mode?: string;
  recurring?: boolean;
  maxRuns?: number;
  endAt?: number;
  scheduleRule?: StepvokeAutomationScheduleRule;
}

export interface StepvokeAgentUpdateAutomationParams extends StepvokeAgentWorkspaceTarget {
  automationId: string;
  title?: string;
  cronExpr?: string;
  prompt?: string;
  modelSelection?: ModelSelection | null;
  mode?: string | null;
  recurring?: boolean;
  maxRuns?: number | null;
  endAt?: number | null;
  scheduleRule?: StepvokeAutomationScheduleRule | null;
  scheduleEditedByUser?: boolean;
}

export interface StepvokeAgentAutomationIdParams extends StepvokeAgentWorkspaceTarget {
  automationId: string;
}

export interface StepvokeAgentSetAutomationEnabledParams extends StepvokeAgentWorkspaceTarget {
  automationId: string;
  enabled: boolean;
}

export interface StepvokeAgentDeleteAutomationRunParams extends StepvokeAgentWorkspaceTarget {
  runId: string;
}
