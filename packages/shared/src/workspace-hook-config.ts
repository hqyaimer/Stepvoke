import { existsSync, statSync } from "node:fs";
import { access, readFile, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { z } from "zod";

export const WORKSPACE_HOOK_DIGEST_SCHEMA_VERSION = 1 as const;
export const DEFAULT_WORKSPACE_HOOK_TIMEOUT_MS = 60_000;
export const DEFAULT_WORKSPACE_HOOK_MAX_OUTPUT_BYTES = 32_768;
export const WORKSPACE_HOOK_EVENT_NAMES = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PermissionRequest",
  "PostToolUse",
  "PostToolUseFailure",
  "Stop",
] as const;

export type WorkspaceHookEventName = (typeof WORKSPACE_HOOK_EVENT_NAMES)[number];

/**
 * 项目配置文件「种类」= 文件名本身：根目录平铺的 `<brand>.json`，或 `<brand>` 目录内的
 * `config.json`（记作 `.<brand>/config.json`）。
 *
 * 改名读兼容（specs/rename-stepvoke-migration.md §4.4）：历史代文件名是**被迁移的历史值**
 * （冻结区，不随改名 sweep 改动）。上一代版本在用户项目里写下的 `robindone.json` /
 * `.robindone/config.json`（更早是 robinrun）必须继续被发现——否则项目级 MCP / hooks /
 * 插件声明被静默忽略；种类字符串还是 Hook 信任摘要的输入，改动即用户被重新提示信任全部 Hook。
 * 再改名时把上一代插到「历史代」队首。
 */
const CURRENT_PROJECT_CONFIG_FILE_KINDS = ["stepvoke.json", ".stepvoke/config.json"] as const;
const LEGACY_PROJECT_CONFIG_FILE_KINDS = [
  "robindone.json",
  ".robindone/config.json",
  "robinrun.json",
  ".robinrun/config.json",
] as const;
export type WorkspaceHookConfigFileKind =
  | (typeof CURRENT_PROJECT_CONFIG_FILE_KINDS)[number]
  | (typeof LEGACY_PROJECT_CONFIG_FILE_KINDS)[number]
  | "explicit";
/** 全部合法种类（供 zod 枚举与 UI 遍历；顺序：当前代 → 历史代由近及远 → explicit）。 */
export const WORKSPACE_HOOK_CONFIG_FILE_KINDS: readonly WorkspaceHookConfigFileKind[] = [
  ...CURRENT_PROJECT_CONFIG_FILE_KINDS,
  ...LEGACY_PROJECT_CONFIG_FILE_KINDS,
  "explicit",
];

const positiveNumberSchema = z.number().finite().positive();

export const workspaceHookProcessConfigSchema = z
  .object({
    type: z.literal("process"),
    command: z.string().min(1),
    enabled: z.boolean().optional(),
    args: z.array(z.string()).optional(),
    timeoutMs: positiveNumberSchema.optional(),
    statusMessage: z.string().min(1).optional(),
    // hook 自身出错时放行还是拦截（contracts 的 HookOnError）；只对 PreToolUse 生效。
    onError: z.enum(["allow", "deny"]).optional(),
  })
  .passthrough();

export const workspaceHookCommandConfigSchema = z
  .object({
    type: z.literal("command"),
    command: z.string().min(1),
    enabled: z.boolean().optional(),
    async: z.boolean().optional(),
    shell: z.union([z.literal(true), z.string().min(1)]).optional(),
    timeout: positiveNumberSchema.optional(),
    timeoutMs: positiveNumberSchema.optional(),
    statusMessage: z.string().min(1).optional(),
    // hook 自身出错时放行还是拦截（contracts 的 HookOnError）；只对 PreToolUse 生效。
    onError: z.enum(["allow", "deny"]).optional(),
  })
  .passthrough();

export const workspaceHookMatcherConfigSchema = z
  .object({
    matcher: z.string().min(1).optional(),
    hooks: z
      .array(
        z.discriminatedUnion("type", [
          workspaceHookProcessConfigSchema,
          workspaceHookCommandConfigSchema,
        ]),
      )
      .min(1),
  })
  .strict();

export const workspaceHooksConfigSchema = z
  .object({
    enabled: z.boolean().optional(),
    timeoutMs: positiveNumberSchema.optional(),
    maxOutputBytes: positiveNumberSchema.optional(),
    events: z
      .object({
        SessionStart: z.array(workspaceHookMatcherConfigSchema).optional(),
        UserPromptSubmit: z.array(workspaceHookMatcherConfigSchema).optional(),
        PreToolUse: z.array(workspaceHookMatcherConfigSchema).optional(),
        PermissionRequest: z.array(workspaceHookMatcherConfigSchema).optional(),
        PostToolUse: z.array(workspaceHookMatcherConfigSchema).optional(),
        PostToolUseFailure: z.array(workspaceHookMatcherConfigSchema).optional(),
        Stop: z.array(workspaceHookMatcherConfigSchema).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type WorkspaceHookDefinition =
  | z.infer<typeof workspaceHookCommandConfigSchema>
  | z.infer<typeof workspaceHookProcessConfigSchema>;
export type WorkspaceHooksConfig = z.infer<typeof workspaceHooksConfigSchema>;

export interface WorkspaceHookSourceInput {
  canonicalPath: string;
  baseDir: string;
  discoveryOrder: number;
  configFileKind: WorkspaceHookConfigFileKind;
  explicitProjectConfig: boolean;
  editable: boolean;
  hooks: WorkspaceHooksConfig;
}

export interface WorkspaceHookRuntimeRoot {
  enabled: boolean;
  timeoutMs: number;
  maxOutputBytes: number;
}

export interface WorkspaceHookConfigPathRef {
  path: string;
  explicitProjectConfig: boolean;
}

export interface WorkspaceHookSourceReadError {
  path: string;
  error: unknown;
}

export function resolveWorkspaceHookTimeoutMs(
  hook: Pick<WorkspaceHookDefinition, "type" | "timeoutMs"> & { timeout?: number },
  defaultTimeoutMs: number,
): number {
  const timeoutMs =
    hook.timeoutMs ??
    (hook.type === "command" && hook.timeout !== undefined
      ? hook.timeout * 1000
      : defaultTimeoutMs);
  return Math.max(1, Math.round(timeoutMs));
}

export function resolveWorkspaceHookMaxOutputBytes(maxOutputBytes: number): number {
  return Math.max(1, Math.round(maxOutputBytes));
}

/** Mirrors config-merger's hooks root semantics without materializing any callback. */
export function resolveWorkspaceHookRuntimeRoot(
  roots: readonly (
    | Partial<Pick<WorkspaceHooksConfig, "enabled" | "timeoutMs" | "maxOutputBytes">>
    | undefined
  )[],
): WorkspaceHookRuntimeRoot {
  let enabled = false;
  let timeoutMs = DEFAULT_WORKSPACE_HOOK_TIMEOUT_MS;
  let maxOutputBytes = DEFAULT_WORKSPACE_HOOK_MAX_OUTPUT_BYTES;

  for (const root of roots) {
    if (!root) continue;
    if (root.enabled === true) enabled = true;
    if (root.timeoutMs !== undefined) timeoutMs = root.timeoutMs;
    if (root.maxOutputBytes !== undefined) maxOutputBytes = root.maxOutputBytes;
  }

  return {
    enabled,
    timeoutMs: Math.max(1, Math.round(timeoutMs)),
    maxOutputBytes: resolveWorkspaceHookMaxOutputBytes(maxOutputBytes),
  };
}

export function resolveWorkspaceHookConfiguredGates(input: {
  sourceEnabled?: boolean;
  declarationEnabled?: boolean;
  runtimeHooksEnabled: boolean;
}) {
  const sourceRootEnabled = input.sourceEnabled !== false;
  const declarationEnabled = input.declarationEnabled !== false;
  return {
    sourceRootEnabled,
    declarationEnabled,
    runtimeHooksEnabled: input.runtimeHooksEnabled,
    configuredEnabled: sourceRootEnabled && declarationEnabled && input.runtimeHooksEnabled,
  };
}

/**
 * 从已发现的配置目录列表生成 workspace hook 候选文件路径。
 * 纯函数，sync/async discovery 共享，确保候选文件名与顺序规则只在此处维护一次
 * （sync/async 共享同一份 flatMap，避免候选路径的生成规则出现分歧）。
 *
 * 每个目录内的顺序：历史代（由远及近）在前、当前代在后。项目配置按「列表靠后者覆盖靠前者」
 * 合并，所以同一目录里新旧文件并存时当前代优先。目录里没有历史代文件时候选被存在性过滤掉，
 * 列表与 discoveryOrder 和改名前逐项一致（不影响既有 Hook 信任摘要）。
 */
const PROJECT_CONFIG_FILE_NAME = "config.json";

interface ProjectConfigFileSpec {
  kind: WorkspaceHookConfigFileKind;
  /** 目录内形态的品牌目录名（如 `.stepvoke`）；平铺形态为 undefined。 */
  brandDirectory?: string;
  fileName: string;
}

function projectConfigFileSpec(kind: string): ProjectConfigFileSpec {
  if (!kind.startsWith(".")) {
    return { kind: kind as WorkspaceHookConfigFileKind, fileName: kind };
  }
  return {
    kind: kind as WorkspaceHookConfigFileKind,
    brandDirectory: kind.slice(0, kind.lastIndexOf("/")),
    fileName: PROJECT_CONFIG_FILE_NAME,
  };
}

/**
 * 每个目录内的候选顺序：代际由远及近；**每代内平铺在前、目录形态在后**（与旧实现的形态顺序
 * 一致，不扰动既有 Hook 信任摘要的相对次序）。显式排列并与上方常量保持一一对应；
 * 再改名时按同样规则插入新的一代。
 */
const PROJECT_CONFIG_FILE_SPECS: readonly ProjectConfigFileSpec[] = [
  "robinrun.json",
  ".robinrun/config.json",
  "robindone.json",
  ".robindone/config.json",
  ...CURRENT_PROJECT_CONFIG_FILE_KINDS,
].map(projectConfigFileSpec);

function matchesProjectConfigFileSpec(configPath: string, spec: ProjectConfigFileSpec): boolean {
  if (basename(configPath) !== spec.fileName) return false;
  return spec.brandDirectory === undefined || basename(dirname(configPath)) === spec.brandDirectory;
}

function buildWorkspaceHookCandidatePaths(directories: readonly string[]): string[] {
  return directories.flatMap((directory) =>
    PROJECT_CONFIG_FILE_SPECS.map((spec) =>
      spec.brandDirectory
        ? join(directory, spec.brandDirectory, spec.fileName)
        : join(directory, spec.fileName),
    ),
  );
}

/**
 * 配置文件所在的「配置基目录」：目录内形态（`<dir>/.<brand>/config.json`）取 `.<brand>` 的父目录，
 * 平铺形态（`<dir>/<brand>.json`）即文件所在目录。两种形态、全部代际同一规则。
 */
export function resolveProjectConfigBaseDir(configPath: string): string {
  const dirForm = PROJECT_CONFIG_FILE_SPECS.some((spec) => spec.brandDirectory !== undefined && matchesProjectConfigFileSpec(configPath, spec));
  return dirForm ? dirname(dirname(configPath)) : dirname(configPath);
}

/** 由候选文件路径推出种类（仅用于自动发现的候选；explicit 由调用方先行判定）。 */
function resolveProjectConfigFileKind(configPath: string): WorkspaceHookConfigFileKind {
  const spec = PROJECT_CONFIG_FILE_SPECS.find((candidate) =>
    matchesProjectConfigFileSpec(configPath, candidate),
  );
  return spec?.kind ?? (basename(configPath) as WorkspaceHookConfigFileKind);
}

/**
 * 对已发现的 config refs 按规范化路径去重，保留首次出现的条目。
 *
 * 当 explicit projectConfigPath 恰好指向 auto-discovery 已发现的文件时，
 * 同一文件会以不同 explicitProjectConfig 标记出现两次，进入 snapshot 后产生重复
 * sourceFile 与重复 declaration，导致 bundleDigest 分叉。
 *
 * 去重策略：保留首次出现者（auto-discovered 条目在前、explicit 在后），丢弃后续重复。
 * 不得改变剩余条目的相对顺序——discoveryOrder 和 explicitProjectConfig 均为 digest 输入，
 * 任何重排都会使既有 trust 记录失效（用户被重新提示全部 Hook）。对于无 explicit path
 * 的 workspace，auto-discovery 本身不会产生重复，此函数为 no-op，bundleDigest 不变。
 */
function deduplicateWorkspaceHookConfigRefs(
  refs: readonly WorkspaceHookConfigPathRef[],
): WorkspaceHookConfigPathRef[] {
  const seen = new Set<string>();
  const result: WorkspaceHookConfigPathRef[] = [];
  for (const ref of refs) {
    const resolved = resolve(ref.path);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    result.push(ref);
  }
  return result;
}

export function discoverWorkspaceHookConfigPaths(input: {
  workingDirectory: string;
  explicitProjectConfigPath?: string;
}): WorkspaceHookConfigPathRef[] {
  const start = resolve(input.workingDirectory);
  const refs = buildWorkspaceHookCandidatePaths(getProjectConfigDirectories(start))
    .filter((path) => existsSync(path))
    .map((path) => ({ path, explicitProjectConfig: false }));

  if (input.explicitProjectConfigPath) {
    const explicitPath = resolve(input.explicitProjectConfigPath);
    if (existsSync(explicitPath)) refs.push({ path: explicitPath, explicitProjectConfig: true });
  }
  return deduplicateWorkspaceHookConfigRefs(refs);
}

export function createWorkspaceHookSourceInput(input: {
  path: string;
  workingDirectory: string;
  hooks: WorkspaceHooksConfig;
  discoveryOrder: number;
  explicitProjectConfig?: boolean;
}): WorkspaceHookSourceInput {
  const canonicalPath = resolve(input.path);
  const explicitProjectConfig = input.explicitProjectConfig === true;
  return {
    canonicalPath,
    baseDir: resolveProjectConfigBaseDir(canonicalPath),
    discoveryOrder: input.discoveryOrder,
    configFileKind: explicitProjectConfig
      ? "explicit"
      : resolveProjectConfigFileKind(canonicalPath),
    explicitProjectConfig,
    // 可编辑目标永远是当前工作区、当前代名字的 `<workspace>/.stepvoke/config.json`；
    // 历史代文件只读（UI 里的写入会落到当前代文件，历史代文件原地保留）。
    editable:
      !explicitProjectConfig &&
      canonicalPath === resolve(input.workingDirectory, ".stepvoke", "config.json"),
    hooks: input.hooks,
  };
}

export async function readWorkspaceHookProjectSources(input: {
  workingDirectory: string;
  explicitProjectConfigPath?: string;
}): Promise<{ sources: WorkspaceHookSourceInput[]; errors: WorkspaceHookSourceReadError[] }> {
  const refs = await discoverWorkspaceHookConfigPathsAsync(input);
  const sources: WorkspaceHookSourceInput[] = [];
  const errors: WorkspaceHookSourceReadError[] = [];

  for (const [discoveryOrder, ref] of refs.entries()) {
    try {
      const value = JSON.parse(await readFile(ref.path, "utf8")) as unknown;
      if (!isRecord(value) || value.hooks === undefined) continue;
      sources.push(
        createWorkspaceHookSourceInput({
          path: ref.path,
          workingDirectory: input.workingDirectory,
          hooks: workspaceHooksConfigSchema.parse(value.hooks),
          discoveryOrder,
          explicitProjectConfig: ref.explicitProjectConfig,
        }),
      );
    } catch (error) {
      errors.push({ path: ref.path, error });
    }
  }
  return { sources, errors };
}

async function discoverWorkspaceHookConfigPathsAsync(input: {
  workingDirectory: string;
  explicitProjectConfigPath?: string;
}): Promise<WorkspaceHookConfigPathRef[]> {
  const start = resolve(input.workingDirectory);
  const candidates = buildWorkspaceHookCandidatePaths(
    await getProjectConfigDirectoriesAsync(start),
  );
  const refs: WorkspaceHookConfigPathRef[] = [];
  for (const path of candidates) {
    if (await pathExists(path)) refs.push({ path, explicitProjectConfig: false });
  }
  if (input.explicitProjectConfigPath) {
    const explicitPath = resolve(input.explicitProjectConfigPath);
    if (await pathExists(explicitPath)) {
      refs.push({ path: explicitPath, explicitProjectConfig: true });
    }
  }
  return deduplicateWorkspaceHookConfigRefs(refs);
}

async function getProjectConfigDirectoriesAsync(start: string): Promise<string[]> {
  const directories: string[] = [];
  let current = start;
  while (true) {
    directories.push(current);
    if (await hasWorktreeMarkerAsync(current)) return directories.reverse();
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return [start];
}

async function hasWorktreeMarkerAsync(directory: string): Promise<boolean> {
  try {
    const stats = await stat(join(directory, ".git"));
    return stats.isDirectory() || stats.isFile();
  } catch (error) {
    if (isNodeError(error, "ENOENT")) return false;
    return false;
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function isNodeError(error: unknown, code: string): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === code;
}

function getProjectConfigDirectories(start: string): string[] {
  const directories: string[] = [];
  let current = start;
  while (true) {
    directories.push(current);
    if (hasWorktreeMarker(current)) return directories.reverse();
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return [start];
}

function hasWorktreeMarker(directory: string): boolean {
  const marker = join(directory, ".git");
  try {
    if (!existsSync(marker)) return false;
    const stats = statSync(marker);
    return stats.isDirectory() || stats.isFile();
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
