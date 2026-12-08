import type { CustomCommandRoot } from "../commands/index.js";
import type { HookEventName, HookMatcherConfig } from "../hooks/index.js";
import type { McpServerConfig } from "../interfaces/mcp.port.js";
import type { SkillRoot } from "../skills/index.js";
import type { ExecutionContext, TraceContext } from "../tracing/tracer.js";

export const STEPVOKE_OFFICIAL_PLUGIN_MARKETPLACE = "stepvoke-plugins-official";
/**
 * 历史代官方市场的规范 id（由近及远）。**冻结区**：这些是「被迁移的历史值」，不随改名 sweep 改动
 * （specs/rename-stepvoke-migration.md §2.1）——
 * - `robindone-plugins-official`：RobinDone 代（v0.0.4 / v0.0.5）；
 * - `robinrun-plugins-official`：RobinRun 代（≤v0.0.3），RobinDone(2026-11-27) 改名时即已双认
 *   （specs/rename-robindone-migration.md §3.3）。
 * 存量已装插件的启用状态 / 选项 / 抑制列表、`known_marketplaces.json` 记录、按 id 命名的缓存与
 * 数据目录都带着旧 id；读路径按下方的归一化函数处理，再改名时把上一代插到队首。
 */
export const LEGACY_OFFICIAL_PLUGIN_MARKETPLACE_IDS = [
  "robindone-plugins-official",
  "robinrun-plugins-official",
] as const;
export const CLAUDE_OFFICIAL_PLUGIN_MARKETPLACE = "claude-plugins-official";
/**
 * 上游 ZCode CDN 官方市场 manifest 的旧名。Stepvoke 已把官方市场规范 id 改名为
 * {@link STEPVOKE_OFFICIAL_PLUGIN_MARKETPLACE}，但官方 source URL 有意保留上游 CDN
 * （见 shared/plugin-marketplaces.ts），远端 manifest 顶层 name 仍是本值。仅在受信任的
 * 官方刷新（trustedId=规范 id）时归一化为规范 id；用户侧新增市场不受影响。
 */
export const UPSTREAM_ZCODE_OFFICIAL_PLUGIN_MARKETPLACE = "zcode-plugins-official";
/**
 * 随品牌改名的内置插件：历史代插件名 → 规范名。**冻结区**（同上，历史值不随 sweep 改动）。
 * - `robinrun-cua`：RobinRun（≤v0.0.3）时代的 CUA 插件名；
 * - `robindone-cua`：RobinDone v0.0.4 发布时的过渡名（v0.0.5 起正名 computer-use，但存量
 *   config 键仍在）；config.test.ts 的 CUA 迁移用例锁定它必须迁到规范 id；
 * - `robinrun-guide` / `robindone-guide`：引导插件的历史代名。
 */
export const LEGACY_OFFICIAL_PLUGIN_NAME_ALIASES: Readonly<Record<string, string>> = {
  "robinrun-cua": "computer-use",
  "robindone-cua": "computer-use",
  "robinrun-guide": "stepvoke-guide",
  "robindone-guide": "stepvoke-guide",
};
export const STEPVOKE_INLINE_PLUGIN_MARKETPLACE = "inline";
export const STEPVOKE_PLUGIN_HOST_COMMAND = "__stepvoke-plugin-host";
/**
 * 隐藏子命令：dynamic workflow 的沙箱子进程入口（`__stepvoke-dwf-child <entry path>`；argv 末位是
 * harness 写好的入口文件路径，payload 不过命令行）。
 *
 * 与 {@link STEPVOKE_PLUGIN_HOST_COMMAND} 同族、同机制：SEA 单文件二进制不解释 Node CLI 旗标，
 * 于是 harness 默认的 `node --max-old-space-size=… <entry>` spawn 在 SEA 下会把旗标交给严格
 * parseArgs 而必然失败。SEA 下改为自 re-exec 本二进制并由 `run.ts` 在 parseArgs **之前**分派。
 * 常量放在 contracts 而非 dynamic-workflow-runtime：后者刻意不依赖 contracts（app-free 证明），
 * 由 bootstrap 在 SEA 判定后把它作为 argsPrefix 递给 harness。
 */
export const STEPVOKE_DWF_CHILD_COMMAND = "__stepvoke-dwf-child";

export function isOfficialMarketplaceId(id: string): boolean {
  return (
    id === STEPVOKE_OFFICIAL_PLUGIN_MARKETPLACE ||
    // 改名读兼容：历史代官方市场 id 也算官方身份（存量 config / 已装记录 / known 记录）。
    isLegacyOfficialMarketplaceId(id) ||
    id === CLAUDE_OFFICIAL_PLUGIN_MARKETPLACE
  );
}

/** 是否 Stepvoke 官方市场的历史代 id（不含当前规范 id，也不含 Claude 官方市场）。 */
export function isLegacyOfficialMarketplaceId(id: string): boolean {
  return (LEGACY_OFFICIAL_PLUGIN_MARKETPLACE_IDS as readonly string[]).includes(id);
}

/** 历史代官方市场 id → 规范 id；其余原样返回。 */
export function canonicalizeOfficialMarketplaceId(id: string): string {
  return isLegacyOfficialMarketplaceId(id) ? STEPVOKE_OFFICIAL_PLUGIN_MARKETPLACE : id;
}

/**
 * 官方市场（含历史代）里的插件 id 归一化：`<name>@<marketplace>` →
 * `<规范名>@stepvoke-plugins-official`。非官方市场的 id 原样返回（Claude 官方市场的插件不动）。
 * 这是存量启用状态 / 选项 / 抑制列表读回时的唯一归一化实现——adapters 的 config 解析、
 * 文件迁移与各 patch 路径都必须走它，不得再手写单个插件的特例。
 */
export function canonicalizeOfficialPluginId(pluginId: string): string {
  const separator = pluginId.lastIndexOf("@");
  if (separator <= 0) return pluginId;
  const name = pluginId.slice(0, separator);
  const marketplace = pluginId.slice(separator + 1);
  if (
    marketplace !== STEPVOKE_OFFICIAL_PLUGIN_MARKETPLACE &&
    !isLegacyOfficialMarketplaceId(marketplace)
  ) {
    return pluginId;
  }
  return `${LEGACY_OFFICIAL_PLUGIN_NAME_ALIASES[name] ?? name}@${STEPVOKE_OFFICIAL_PLUGIN_MARKETPLACE}`;
}

/** 给定规范插件 id，列出会归一化到它的全部历史代写法（不含规范 id 本身，顺序稳定）。 */
export function legacyOfficialPluginIds(canonicalPluginId: string): string[] {
  const separator = canonicalPluginId.lastIndexOf("@");
  if (separator <= 0 || canonicalPluginId.slice(separator + 1) !== STEPVOKE_OFFICIAL_PLUGIN_MARKETPLACE) {
    return [];
  }
  const name = canonicalPluginId.slice(0, separator);
  const legacyNames = Object.entries(LEGACY_OFFICIAL_PLUGIN_NAME_ALIASES)
    .filter(([, canonicalName]) => canonicalName === name)
    .map(([legacyName]) => legacyName);
  const names = [...new Set([name, ...legacyNames])];
  return LEGACY_OFFICIAL_PLUGIN_MARKETPLACE_IDS.flatMap((marketplace) =>
    names.map((candidate) => `${candidate}@${marketplace}`),
  );
}

export type PluginSource = "official" | "inline" | "cache";
export type PluginDiagnosticSeverity = "warning" | "error";

export type PluginDiagnosticCode =
  | "plugin_root_not_found"
  | "plugin_manifest_not_found"
  | "plugin_manifest_invalid"
  | "plugin_component_path_invalid"
  | "plugin_unsupported_component"
  | "plugin_skill_root_empty"
  | "plugin_mcp_read_failed"
  | "plugin_mcp_invalid"
  | "plugin_mcp_server_disabled"
  | "plugin_hook_read_failed"
  | "plugin_hook_invalid"
  | "plugin_hook_unsupported_event"
  | "plugin_dependency_invalid"
  | "plugin_dependency_missing"
  | "plugin_dependency_cycle"
  | "plugin_dependency_cross_marketplace"
  | "plugin_marketplace_invalid"
  | "plugin_marketplace_declaration_reserved"
  | "plugin_git_unavailable"
  | "plugin_archive_fetch_failed"
  | "plugin_marketplace_source_unsupported"
  | "plugin_validation_deferred"
  | "plugin_variable_missing"
  | "plugin_duplicate_id"
  | "plugin_not_found"
  | "plugin_ambiguous_name";

export interface PluginUserConfigOption {
  default?: string | number | boolean;
  description?: string;
  title?: string;
  required?: boolean;
  sensitive?: boolean;
  type?: "string" | "number" | "boolean" | "directory" | "file";
}

export type PluginOptionValue = string | number | boolean;
export type PluginOptionValues = Record<string, PluginOptionValue>;

export type PluginMarketplaceSourceConfig =
  | { source: "url"; headers?: Record<string, string>; url: string }
  | { path?: string; ref?: string; repo: string; source: "github"; sparsePaths?: string[] }
  | { path?: string; ref?: string; source: "git"; sparsePaths?: string[]; url: string }
  | { package: string; source: "npm" }
  | { source: "file"; path: string }
  | { source: "directory"; path: string };

export interface PluginMarketplaceConfig {
  source: PluginMarketplaceSourceConfig;
}

export interface PluginHookDetail {
  args?: string[];
  async?: boolean;
  command: string;
  event: HookEventName;
  matcher?: string;
  runnable: boolean;
  shell?: true | string;
  sourcePath: string;
  statusMessage?: string;
  timeout?: number;
  timeoutMs?: number;
  type: "command" | "process";
}

/** 详情 UI 的组件分组类型，顺序与展示一致：agent / command / skill / hook / mcp。 */
export type PluginComponentKind = "agent" | "command" | "skill" | "hook" | "mcp";

export interface PluginComponentItem {
  name: string;
  /** 发现的 agent 源文件路径；仅供 CLI 加载，不投影到组件详情协议。 */
  path?: string;
  /** 来自组件 frontmatter / manifest 的描述；缺失时省略，绝不伪造。 */
  description?: string;
}

export interface PluginComponentGroup {
  kind: PluginComponentKind;
  items: PluginComponentItem[];
}

/**
 * 商店信息（Store Listing）：市场目录条目携带的展示性元数据，描述"如何在商店里呈现"，
 * 不影响插件功能。字段全部可选，缺失时 UI 按降级矩阵处理（字母头像 / 隐藏区块 / 省略信息行）。
 */
export interface PluginStoreListing {
  /** 卡片/详情显示名，缺失回退插件 name slug。 */
  displayName?: string;
  displayNameI18n?: Record<string, string>;
  /** 目录条目描述的多语言版本（description 本体已有独立字段）。 */
  descriptionI18n?: Record<string, string>;
  /** icon 图片：https URL 或内置插件的本地资源路径。 */
  icon?: string;
  category?: string;
  /** 官方市场内的维护归属；不参与执行权限和安装来源判定。 */
  publisherType?: "official" | "community";
  author?: string;
  authorUrl?: string;
  homepage?: string;
  privacyPolicy?: string;
  termsOfService?: string;
  /** 详情页 hero 横幅图。 */
  heroImage?: string;
  /** 详情页示例提示词胶囊；点击后新建会话预填。 */
  examplePrompts?: string[];
  examplePromptsI18n?: Record<string, string[]>;
  /**
   * 需要付费套餐才好用：目录条目声明 `requiresPaidPlan: true`，商店卡片与详情页
   * 标题右侧展示提示图标。表达「使用条件」，不代表插件本身是收费商品，
   * 因此不参与安装门禁与计费；命名不绑定具体套餐商品名，套餐改名不会让字段过期。
   */
  requiresPaidPlan?: boolean;
}

export interface PluginManifest {
  agents?: unknown;
  author?: unknown;
  channels?: unknown;
  commands?: unknown;
  dependencies?: unknown;
  description?: string;
  homepage?: string;
  hooks?: unknown;
  keywords?: unknown;
  license?: string;
  lspServers?: unknown;
  mcpServers?: unknown;
  name: string;
  outputStyles?: unknown;
  repository?: string;
  settings?: unknown;
  skills?: unknown;
  /** 插件 UI：`ui.surfaces[]` 面板入口声明，adapters 解析。 */
  ui?: unknown;
  userConfig?: Record<string, PluginUserConfigOption>;
  version?: string;
}

/** 面板生命周期：第一版只接受会话级；`draft` 留待需要时放开。 */
export type PluginUiSurfaceAvailability = "session";
/** 标题：单一字符串或按 locale 键的映射（`{ "zh-CN": "...", "en-US": "..." }`）。 */
export type PluginUiSurfaceTitle = string | Record<string, string>;
export interface PluginUiSurfaceDefinition {
  id: string;
  title: PluginUiSurfaceTitle;
  icon?: string;
  /** 运行时 namespaced MCP server 名（`plugin:${name}:${server}`），UI 直接用它调 mcp/uiReadResource。 */
  server: string;
  /** 清单里声明的原始 server 键，仅供诊断与展示。 */
  declaredServer: string;
  /** 必须以 `ui://` 开头。 */
  resourceUri: string;
  availability: PluginUiSurfaceAvailability;
}

export interface PluginConfig {
  dirs: string[];
  enabled: boolean;
  enabledPlugins: Record<string, boolean>;
  extraKnownMarketplaces: Record<string, PluginMarketplaceConfig>;
  options: Record<string, PluginOptionValues>;
  suppressedBuiltins: string[];
}

export interface PluginMetadata {
  /** manifest（plugin.json）里的作者名，规范化为字符串；商店信息缺失时作为详情页回退。 */
  author?: string;
  authorUrl?: string;
  commandRootCount: number;
  /**
   * 权威的组件清单（名称 + 可选描述），由 loader 在解析阶段对插件根目录枚举得出，
   * 与启用态无关。详情 UI 直接展示，无需再在 UI 侧 join Skills/Commands/Agents。
   */
  components: PluginComponentGroup[];
  configuredOptions?: PluginOptionValues;
  dataPath: string;
  declaredMcpServerNames: string[];
  description?: string;
  enabled: boolean;
  /** manifest（plugin.json）homepage；商店信息缺失时作为详情页回退。 */
  homepage?: string;
  id: string;
  manifestPath: string;
  marketplace: string;
  mcpServerNames: string[];
  name: string;
  hookDetails: PluginHookDetail[];
  rootPath: string;
  skillCount: number;
  skillRootCount: number;
  source: PluginSource;
  /** 清单 `ui.surfaces[]` 解析结果（已校验）；未声明或全部非法时缺省。 */
  uiSurfaces?: PluginUiSurfaceDefinition[];
  userConfig?: Record<string, PluginUserConfigOption>;
  version?: string;
}

export interface PluginDiagnostic {
  code: PluginDiagnosticCode;
  message: string;
  path?: string;
  pluginId?: string;
  severity: PluginDiagnosticSeverity;
}

// ============================================================
// Plugin 对话引用（@ Plugin capability hint）的身份 catalog 契约。
// 语义：catalog 在 Session（App）创建时冻结，
// 只承载身份与能力"声明"；实际注入能力每轮与 live inventory 取交集。
// ============================================================

export interface PluginReferenceCatalogEntry {
  /** 稳定 Plugin ID：`${manifest.name}@${marketplace}`，canonical plugin:// 链接的唯一身份。 */
  pluginId: string;
  /** manifest name（Skill/MCP/Subagent runtime 名字空间的基），仅用于展示与 provenance 匹配，不具权威性。 */
  name: string;
  marketplace: string;
  /** catalog 冻结时刻的启用态；disabled 条目保留用于 `disabled_in_session` 诊断，不可被引用。 */
  enabled: boolean;
  /**
   * 与本条目共享 manifest.name 的其他 enabled Plugin stable IDs。
   * 非空即 V1 fail closed 冲突：Picker 禁选、runtime 按 ambiguous 跳过，
   * 禁止 last-write-wins 或 display name 猜测。
   */
  conflictingPluginIds: string[];
  /** 身份声明的 Skill qualified names（`${name}:${skill}`）；来自组件枚举，与 live 发现解耦。 */
  skillQualifiedNames: string[];
  /** 身份声明的 namespaced MCP server names（`plugin:${name}:${server}`）。 */
  mcpServerNames: string[];
  /** 身份声明的 canonical Subagent names（`${name}:${agent}`）；来自组件枚举。 */
  subagentNames: string[];
  /**
   * Plugin 根目录，仅供 runtime 对 live Skill/Subagent 做 provenance 回溯（rootPath 前缀判定）。
   * 禁止进入 provider reminder 或协议投影——路径不属于 identifiers-only 契约。
   */
  rootPath: string;
  /** 面板入口声明（A5）；供 host 在 session 冻结 catalog 里查面板定义。 */
  uiSurfaces?: PluginUiSurfaceDefinition[];
}

export interface PluginReferenceCatalog {
  plugins: PluginReferenceCatalogEntry[];
}

export interface PluginLoadOutcome {
  commandRoots: CustomCommandRoot[];
  diagnostics: PluginDiagnostic[];
  hooks: Partial<Record<HookEventName, HookMatcherConfig[]>>;
  mcpServers: Record<string, McpServerConfig>;
  /** 商店 listing 按完整 Plugin ID 关联，供 CLI/TUI 展示；不参与运行时身份判断。 */
  pluginListingsById?: Record<string, PluginStoreListing>;
  plugins: PluginMetadata[];
  skillRoots: SkillRoot[];
}

export interface PluginDiscoverRequest {
  config: PluginConfig;
  env?: Record<string, string | undefined>;
  // bootstrap 可以把"安全到默认就开"的 official plugin id 列表传进来,
  // 让用户不必先 `stepvoke plugins enable` 就能用 (例如纯内容型的 skill-creator)。
  // 默认空集合, 现有 plugin (含 ios-simulator/android-emulator 这种重负载) 行为不变。
  officialPluginsEnabledByDefault?: ReadonlySet<string>;
  officialPluginRoots?: string[];
  storageRoot: string;
  trace?: TraceContext;
  workingDirectory: string;
}

export interface PluginOperationOptions {
  context?: ExecutionContext;
  signal?: AbortSignal;
}

export interface PluginPort {
  discoverPlugins(
    request: PluginDiscoverRequest,
    options?: PluginOperationOptions,
  ): Promise<PluginLoadOutcome>;
}
