// Bootstrap public API surface.

export * from "./app/create-app.js";
export type {
  ListStepvokeSessionsOptions,
  PromptInput,
  ResolveLatestSessionOptions,
  ResumeOptions,
  RunStepvokeProtocolAgentOptions,
  SendInputOptions,
  SendInputResult,
  SetLocaleResult,
  SteerTurnOptions,
  SubmitPromptOptions,
  UserPromptInput,
  StepvokeApp,
  StepvokeAppOptions,
  StepvokeModelOption,
} from "./app/types.js";
export * from "./auth-login.js";
export {
  inspectStepvokeCustomCommand,
  listStepvokeCustomCommands,
  loadStepvokeCustomCommand,
} from "./custom-commands.js";
export type {
  InspectStepvokeCustomCommandOptions,
  ListStepvokeCustomCommandsOptions,
  StepvokeCustomCommandInspection,
} from "./custom-commands.js";
export { createModelAdapter } from "./model-factory.js";
export type { CreateModelAdapterOptions } from "./model-factory.js";
export {
  createDefaultProviderEndpointRoutingPort,
  resolveProcessProviderEndpointRoutingPort,
} from "./provider-endpoint-routing.js";
export type {
  CreateDefaultProviderEndpointRoutingPortOptions,
  ResolveProcessProviderEndpointRoutingPortOptions,
} from "./provider-endpoint-routing.js";
export { startProcessProviderRegistryRuntime } from "./app/process-provider-registry-runtime.js";
export type { ProcessProviderRegistryRuntimeOptions } from "./app/process-provider-registry-runtime.js";
export {
  addStepvokePluginMarketplace,
  getStepvokePluginsOverview,
  installStepvokeMarketplacePlugin,
  listStepvokePlugins,
  removeStepvokePluginMarketplace,
  resolveStepvokePlugins,
  setStepvokePluginEnabled,
  uninstallStepvokeMarketplacePlugin,
  updateStepvokeMarketplacePlugin,
  updateStepvokePluginMarketplace,
  validateStepvokePluginPath,
} from "./plugins.js";
export type {
  AddStepvokeMarketplaceOptions,
  InstallStepvokeMarketplacePluginOptions,
  ListStepvokePluginsOptions,
  RemoveStepvokeMarketplaceOptions,
  ResolveStepvokePluginsOptions,
  SetStepvokePluginEnabledOptions,
  SetStepvokePluginEnabledResult,
  UninstallStepvokeMarketplacePluginOptions,
  UpdateStepvokeMarketplaceOptions,
  UpdateStepvokeMarketplacePluginOptions,
  ValidateStepvokePluginPathOptions,
  StepvokeAvailablePluginData,
  StepvokeInstalledPluginData,
  StepvokeMarketplaceSummaryData,
  StepvokeMarketplaceUpdateData,
  StepvokePluginInstallData,
  StepvokePluginUpdateData,
  StepvokePluginsOverviewData,
} from "./plugins.js";
export { runStepvokeProtocolAgent } from "./stepvoke-protocol-entrypoint.js";
// Exposed for the CLI's --output-format stream-json: it needs the same event
// shape the protocol server emits, rather than inventing a second one.
export { mapSessionEvent } from "./stepvoke-protocol/session-mapper.js";
export { prepareStepvokeTelemetryEnv, shutdownStepvokeTelemetry } from "./telemetry-bootstrap.js";
export type { SessionTranscriptMessage, SessionTranscriptPart } from "./session-transcript.js";
export { listStepvokeSessions, resolveLatestSession } from "./sessions.js";
export { inspectStepvokeSkill, listStepvokeSkills } from "./skills.js";
export type {
  InspectStepvokeSkillOptions,
  ListStepvokeSkillsOptions,
  StepvokeSkillInspection,
} from "./skills.js";
// Exposed for the CLI's headless slash routing: it must decide "is this a real
// custom command?" with the *same* reserved-name gate the app facade's
// customCommandPromptResolver applies, or the two disagree and a reserved name
// reaches the model as literal prompt text. See prompt-command.ts.
export { isReservedStepvokeSlashCommandName } from "./slash-command-surface.js";
export {
  grantWorkspaceHookTrust,
  inspectWorkspaceHookTrust,
  revokeWorkspaceHookTrustCli,
} from "./workspace-hook-trust-cli.js";
export type {
  WorkspaceHookTrustCliItem,
  WorkspaceHookTrustCliStatus,
  WorkspaceHookTrustCliTarget,
} from "./workspace-hook-trust-cli.js";

// 嵌入式调用复用产品请求装配，避免来源头与网络配置漂移。
export { createRuntimeAiSdkModelExecutionConfig } from "./model-config.js";
