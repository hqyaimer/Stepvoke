import type { TuiReadClipboardImage, TuiWriteClipboardText } from "@stepvoke/tui";
import type { UiLocale } from "@stepvoke/i18n";
import type { Logger } from "@stepvoke/contracts";
import type {
  createManagedCdpBrowserRuntime,
  ManagedCdpBrowserRuntimeOptions,
} from "@stepvoke/adapters/browser";
import type {
  createDefaultProviderEndpointRoutingPort,
  createModelAdapter,
  createStepvokeApp,
  CreateDefaultProviderEndpointRoutingPortOptions,
  CreateModelAdapterOptions,
  configureCodingPlanApiKey,
  ConfigureCodingPlanApiKeyOptions,
  inspectStepvokeSkill,
  inspectWorkspaceHookTrust,
  grantWorkspaceHookTrust,
  revokeWorkspaceHookTrustCli,
  inspectStepvokeCustomCommand,
  InspectStepvokeCustomCommandOptions,
  InspectStepvokeSkillOptions,
  loginStepvokeCli,
  loginBigmodelCodingPlan,
  LoginBigmodelCodingPlanOptions,
  LoginStepvokeCliOptions,
  listStepvokeCustomCommands,
  ListStepvokeCustomCommandsOptions,
  loadStepvokeCustomCommand,
  listStepvokeSessions,
  listStepvokeSkills,
  ListStepvokeSessionsOptions,
  ListStepvokeSkillsOptions,
  logoutStepvokeCli,
  LogoutStepvokeCliOptions,
  resolveLatestSession,
  ResolveLatestSessionOptions,
  RunStepvokeProtocolAgentOptions,
  prepareStepvokeTelemetryEnv,
  startProcessProviderRegistryRuntime,
  shutdownStepvokeTelemetry,
  StepvokeAppOptions,
} from "@stepvoke/bootstrap";
import type { CliEnv, DotenvLoadResult, LoadCliDotenvOptions } from "./env.js";
import type { PluginsCommandOverrides } from "./plugins-command.js";
import type { CliShutdownProcess } from "./shutdown.js";
import type { resolveWorkspaceGitBranch } from "./tui-workspace-git.js";

export type BootstrapModule = typeof import("@stepvoke/bootstrap");

export interface RunDependencies extends PluginsCommandOverrides {
  migrateStorage?: () => Promise<import("@stepvoke/shared/sqlite-migrations").MigrationResult>;
  protocolLifecycle?: RunStepvokeProtocolAgentOptions["lifecycle"];
  protocolInput?: NodeJS.ReadableStream;
  createManagedCdpBrowserRuntime?: (
    options?: ManagedCdpBrowserRuntimeOptions,
  ) => ReturnType<typeof createManagedCdpBrowserRuntime>;
  createModelAdapter?: (
    options?: CreateModelAdapterOptions,
  ) => ReturnType<typeof createModelAdapter>;
  createProviderEndpointRoutingPort?: (
    options: CreateDefaultProviderEndpointRoutingPortOptions,
  ) => ReturnType<typeof createDefaultProviderEndpointRoutingPort>;
  createStepvokeApp?: (
    options?: StepvokeAppOptions,
  ) => Awaited<ReturnType<typeof createStepvokeApp>> | ReturnType<typeof createStepvokeApp>;
  /**
   * Session-event shaper for --output-format stream-json. Defaults to the
   * bootstrap module's, which is also what the protocol server uses; injectable
   * so a caller that supplies its own `createStepvokeApp` (tests, embedders) can
   * still stream, since the bootstrap module is not loaded on that path.
   */
  mapSessionEvent?: BootstrapModule["mapSessionEvent"];
  cwd?: () => string;
  env?: CliEnv;
  inspectSkill?: (options: InspectStepvokeSkillOptions) => ReturnType<typeof inspectStepvokeSkill>;
  inspectWorkspaceHookTrust?: typeof inspectWorkspaceHookTrust;
  grantWorkspaceHookTrust?: typeof grantWorkspaceHookTrust;
  revokeWorkspaceHookTrustCli?: typeof revokeWorkspaceHookTrustCli;
  inspectCustomCommand?: (
    options: InspectStepvokeCustomCommandOptions,
  ) => ReturnType<typeof inspectStepvokeCustomCommand>;
  loginStepvokeCli?: (options?: LoginStepvokeCliOptions) => ReturnType<typeof loginStepvokeCli>;
  loginBigmodelCodingPlan?: (
    options?: LoginBigmodelCodingPlanOptions,
  ) => ReturnType<typeof loginBigmodelCodingPlan>;
  configureCodingPlanApiKey?: (
    options: ConfigureCodingPlanApiKeyOptions,
  ) => ReturnType<typeof configureCodingPlanApiKey>;
  loadDotenv?: (options?: LoadCliDotenvOptions) => DotenvLoadResult;
  prepareStepvokeTelemetryEnv?: typeof prepareStepvokeTelemetryEnv;
  projectConfigPath?: string;
  listSessions?: (options: ListStepvokeSessionsOptions) => ReturnType<typeof listStepvokeSessions>;
  listCustomCommands?: (
    options: ListStepvokeCustomCommandsOptions,
  ) => ReturnType<typeof listStepvokeCustomCommands>;
  loadCustomCommand?: (
    options: InspectStepvokeCustomCommandOptions,
  ) => ReturnType<typeof loadStepvokeCustomCommand>;
  // headless slash 路由要和 app facade 的保留名 gate 用同一个判据；默认取 bootstrap 的，
  // 注入点只为让单测不必拉起整个 bootstrap 模块。见 prompt-command.ts。
  isReservedSlashCommandName?: BootstrapModule["isReservedStepvokeSlashCommandName"];
  listSkills?: (options: ListStepvokeSkillsOptions) => ReturnType<typeof listStepvokeSkills>;
  logger?: Logger;
  readClipboardImage?: TuiReadClipboardImage;
  writeClipboardText?: TuiWriteClipboardText;
  resolveLatestSession?: (
    options: ResolveLatestSessionOptions,
  ) => ReturnType<typeof resolveLatestSession>;
  resolveWorkspaceGitBranch?: typeof resolveWorkspaceGitBranch;
  logoutStepvokeCli?: (options?: LogoutStepvokeCliOptions) => ReturnType<typeof logoutStepvokeCli>;
  runStepvokeProtocolAgent?: (options?: RunStepvokeProtocolAgentOptions) => Promise<void>;
  runTui?: typeof import("@stepvoke/tui").runTui;
  skipUserConfig?: boolean;
  userConfigPath?: string;
  exitProcess?: (code: number) => void;
  shutdownCleanupTimeoutMs?: number;
  shutdownProcess?: CliShutdownProcess;
  startProcessProviderRegistryRuntime?: typeof startProcessProviderRegistryRuntime;
  shutdownStepvokeTelemetry?: typeof shutdownStepvokeTelemetry;
}

export type CliPermissionMode = "build" | "plan" | "edit" | "yolo" | "guarded";
export type CliRuntimeMode = CliPermissionMode | "auto";

export interface CliModeState {
  current?: CliRuntimeMode;
  override?: CliPermissionMode;
}

export interface CliTargetRequest {
  objective: string;
  replaceExisting: boolean;
}

export type ModeCapableApp = Awaited<ReturnType<typeof createStepvokeApp>> & {
  getMode?: () => CliRuntimeMode;
  setLocale?: (locale: UiLocale) => Promise<{ locale: "en-US" | "zh-CN" }>;
  setMode?: (mode: CliRuntimeMode) => Promise<{ mode: CliRuntimeMode }>;
};

export interface CliResumeRequest {
  continueSession: boolean;
  resumeSessionId?: string;
}
