export const STEPVOKE_RUNTIME_ENV_KEY = "STEPVOKE_RUNTIME_ENV";
export const STEPVOKE_HTTP_PROXY_ENV_KEY = "STEPVOKE_HTTP_PROXY";
export const STEPVOKE_NO_PROXY_ENV_KEY = "STEPVOKE_NO_PROXY";
/** Desktop Host 只向 desktop-attached remote server 传递一次的网络配置。 */
export const STEPVOKE_REMOTE_RUNTIME_NETWORK_AUTHORITY_ENV_KEY =
  "STEPVOKE_REMOTE_RUNTIME_NETWORK_AUTHORITY";
export const STEPVOKE_REMOTE_HTTP_PROXY_ENV_KEY = "STEPVOKE_REMOTE_HTTP_PROXY";
export const STEPVOKE_REMOTE_NO_PROXY_ENV_KEY = "STEPVOKE_REMOTE_NO_PROXY";
export const STEPVOKE_AGENT_CA_CERT_ENV_KEY = "STEPVOKE_AGENT_CA_CERT";
export const STEPVOKE_TOOL_ENV_PASSTHROUGH_ENV_KEY = "STEPVOKE_TOOL_ENV_PASSTHROUGH_JSON";
/** 精简版提示词注入模式（specs/concise-prompt-mode.md）：host 按 spawn 注入；缺省/standard 不注入。 */
export const STEPVOKE_PROMPT_INJECTION_MODE_ENV_KEY = "STEPVOKE_PROMPT_INJECTION_MODE";
/** 模型无输出空闲超时毫秒（同 spec §3）；host 按 spawn 注入，缺省 CLI 侧 600000。 */
export const STEPVOKE_MODEL_STREAM_IDLE_TIMEOUT_MS_ENV_KEY = "STEPVOKE_MODEL_STREAM_IDLE_TIMEOUT_MS";
/** Desktop Main 将服务端裁决的单功能灰度结果传给 Local/Remote Host。 */
export const STEPVOKE_DESKTOP_CONTEXT_PROMPT_ENABLED_ENV =
  "STEPVOKE_DESKTOP_CONTEXT_PROMPT_ENABLED";
export const STEPVOKE_CUA_PRODUCT_HELPER_ENV_KEY = "STEPVOKE_CUA_PRODUCT_HELPER";
export const STEPVOKE_CUA_BROKER_SOCKET_ENV_KEY = "STEPVOKE_CUA_PERMISSION_BROKER_SOCKET";
// 官方命令端点（agent 侧代理，技术方案 5.8）：地址与 session token 只由 agent 按 session 注入
// Bash/tool 子进程，不随 agent 全局 env 继承。
export const STEPVOKE_OFFICIAL_ENDPOINT_ENV_KEY = "STEPVOKE_OFFICIAL_ENDPOINT";
export const STEPVOKE_OFFICIAL_ENDPOINT_TOKEN_ENV_KEY = "STEPVOKE_OFFICIAL_ENDPOINT_TOKEN";
/** Shared node_repl host marker; unlike the broker bearer values it is not a secret. */
export const STEPVOKE_CUA_NODE_REPL_HOST_ENV_KEY = "STEPVOKE_CUA_NODE_REPL_HOST";
// One-knob local-development bundle. Setting STEPVOKE_CUA_DEV_MODE implies the internal feature
// flag (below) plus the local-helper relaxations wired in packages/services (unsigned/
// unauthenticated local helper, dev install variant, "Dev.app" naming). It exists so a developer
// can launch the full local CUA loop with a single env var instead of the historical four-var
// incantation. 这些开关只在未打包本地构建生效；正式 desktop/Helper bundle 会在编译期关闭并在
// main→host 边界删除，不能用于 signed release 的 runtime override。
export const STEPVOKE_CUA_DEV_MODE_ENV_KEY = "STEPVOKE_CUA_DEV_MODE";

export type StepvokeRuntimeEnv = "development" | "production" | "test";

type EnvRecord = Record<string, string | undefined>;

export function isCuaDevModeRequested(env: EnvRecord = process.env): boolean {
  const explicit = env[STEPVOKE_CUA_DEV_MODE_ENV_KEY]?.trim().toLowerCase();
  return explicit === "1" || explicit === "true" || explicit === "on";
}

export function isStepvokeCuaInternalFeatureEnabled(env: EnvRecord = process.env): boolean {
  // CUA 现已默认打包进正式版（plugin staged + Helper enabled），不再需要显式 env flag。
  // DEV_MODE 仍然 implied（开发一键），PRODUCT_HELPER=0/off/false 可显式关闭。
  if (isCuaDevModeRequested(env)) return true;
  const explicit = env[STEPVOKE_CUA_PRODUCT_HELPER_ENV_KEY]?.trim().toLowerCase();
  if (explicit === "0" || explicit === "false" || explicit === "off") return false;
  return true;
}

const SANITIZED_RUNTIME_ENV_KEYS = [
  "NODE_ENV",
  "ELECTRON_RUN_AS_NODE",
  "NODE_NO_WARNINGS",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "NO_PROXY",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "REQUESTS_CA_BUNDLE",
  "CURL_CA_BUNDLE",
  "GIT_SSL_CAINFO",
  STEPVOKE_REMOTE_RUNTIME_NETWORK_AUTHORITY_ENV_KEY,
  STEPVOKE_REMOTE_HTTP_PROXY_ENV_KEY,
  STEPVOKE_REMOTE_NO_PROXY_ENV_KEY,
  // CUA broker socket 是只该给目标 stepvoke-cua MCP server 的连接材料（由 desktop/CLI 在
  // 解析该 server 时定向注入其 env）。绝不能随 agent 全局 env 泄漏给其它 MCP server / Bash / tool
  // 子进程 —— 否则同 agent 内的恶意 MCP 或被 prompt-injection 触发的命令能直接驱动
  // 已授权 Helper（confused-deputy）。这里统一从所有子进程 env 剔除；stepvoke-cua server 的定向
  // env 注入在 buildMcpStdioEnv 之后 spread，因此仍能拿到（见 adapters/mcp StdioClientTransport）。
  STEPVOKE_CUA_BROKER_SOCKET_ENV_KEY,
  // 遗留 bearer token：当前 broker 是 identity 模式（socket + authority，无口令，见
  // captureStepvokeCuaBrokerCredentials），本进程不再产生也不再消费它。仍然剔除，因为用户机上
  // 可能装着旧版 Helper —— 那些版本认 bearer token，一旦这个变量随 agent 全局 env 漏给别的
  // MCP server / Bash 子进程，同一个 confused-deputy 又成立。剔除一个已不用的键是零成本的。
  "STEPVOKE_CUA_PERMISSION_BROKER_TOKEN",
  "STEPVOKE_CUA_PERMISSION_BROKER_REFRESH_MARKER",
  "STEPVOKE_CUA_PLUGIN_AUTHORITY",
  // 官方命令端点的地址与 token 属于某一个 session，由 agent 定向注入；从父进程继承来的
  // 值（例如嵌套运行的 agent）一律剔除，避免一个 session 拿着另一个 session 的 token。
  STEPVOKE_OFFICIAL_ENDPOINT_ENV_KEY,
  STEPVOKE_OFFICIAL_ENDPOINT_TOKEN_ENV_KEY,
  // Agent OTLP Endpoint/Auth/Identity 只属于 CLI telemetry bootstrap，不能继续泄漏给
  // Bash、MCP 或模型工具子进程。sanitize 前会捕获到本进程私有 Map，供 Agent 启动边界读取。
  "OTEL_EXPORTER_OTLP_ENDPOINT",
  "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT",
  "OTEL_EXPORTER_OTLP_HEADERS",
  "OTEL_EXPORTER_OTLP_TRACES_HEADERS",
  "OTEL_EXPORTER_OTLP_METRICS_ENDPOINT",
  "OTEL_EXPORTER_OTLP_METRICS_HEADERS",
  "OTEL_SERVICE_NAME",
  "OTEL_RESOURCE_ATTRIBUTES",
  "OTEL_EXPORTER_OTLP_COMPRESSION",
  "STEPVOKE_MODEL_TELEMETRY_ENABLED",
  "STEPVOKE_TELEMETRY_DEVICE_MID",
  // 历史身份变量不再受支持，但仍须从所有子进程环境剔除，避免旧配置把原始账号
  // 或可伪造 hash 泄漏给 Host、Bash 与 MCP。
  "STEPVOKE_TELEMETRY_USER_ID",
  "STEPVOKE_TELEMETRY_USER_ID_HASH",
  "STEPVOKE_TELEMETRY_USER_SUBJECT_ID",
  "STEPVOKE_TELEMETRY_IDENTITY_STATE",
  "STEPVOKE_TELEMETRY_RUNTIME_SURFACE",
  "STEPVOKE_TELEMETRY_RUNTIME_DISTRIBUTION",
] as const;

const NON_TOOL_PASSTHROUGH_RUNTIME_ENV_KEYS = [
  "NODE_ENV",
  "ELECTRON_RUN_AS_NODE",
  "NODE_NO_WARNINGS",
  // CUA broker 凭据不得经 tool-env-passthrough 恢复到 Bash/tool 子进程（否则等于绕过上面的剔除）。
  STEPVOKE_CUA_BROKER_SOCKET_ENV_KEY,
  "STEPVOKE_CUA_PERMISSION_BROKER_REFRESH_MARKER",
  "STEPVOKE_CUA_PLUGIN_AUTHORITY",
  STEPVOKE_OFFICIAL_ENDPOINT_ENV_KEY,
  STEPVOKE_OFFICIAL_ENDPOINT_TOKEN_ENV_KEY,
  STEPVOKE_REMOTE_RUNTIME_NETWORK_AUTHORITY_ENV_KEY,
  STEPVOKE_REMOTE_HTTP_PROXY_ENV_KEY,
  STEPVOKE_REMOTE_NO_PROXY_ENV_KEY,
] as const;

const SANITIZED_PACKAGE_MANAGER_ENV_PATTERN =
  /^(npm_config|yarn|pnpm)_(http_proxy|https_proxy|proxy|all_proxy|no_proxy|cafile|ca)$/i;

export function normalizeStepvokeRuntimeEnv(
  value: string | undefined,
): StepvokeRuntimeEnv | undefined {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "development" || normalized === "production" || normalized === "test") {
    return normalized;
  }
  return undefined;
}

export function resolveStepvokeRuntimeEnv(
  env: Record<string, string | undefined>,
  fallback: StepvokeRuntimeEnv = "production",
): StepvokeRuntimeEnv {
  return normalizeStepvokeRuntimeEnv(env[STEPVOKE_RUNTIME_ENV_KEY]) ?? fallback;
}

// Exported so services/node.ts can inject the Helper's plugin authority into the agent spawn env
// (mirrors feat; the agent-side plugin host verifies the broker authority via this env var).
export const STEPVOKE_CUA_PLUGIN_AUTHORITY_ENV_KEY = "STEPVOKE_CUA_PLUGIN_AUTHORITY";

interface CapturedCuaBrokerCredentials {
  socket: string;
  pluginAuthority: string;
  refreshMarker?: string;
}

let capturedCuaBrokerCredentials: Readonly<CapturedCuaBrokerCredentials> | undefined;
const capturedStepvokeAgentTelemetryEnv: Record<string, string> = {};

// CUA broker socket 会被上面的 sanitize 从子进程 env 中剔除（confused-deputy 防护 —— 不能让
// 其它 MCP server / Bash / tool 子进程直接驱动已授权 Helper）。但 CLI 入口在 bootstrap
// 解析全局 ~/.stepvoke/cli/config.json 里的 `stepvoke-cua` server 之前就会先 sanitize process.env，导致
// 定向注入时已经读不到凭据 → 全局 stepvoke-cua 回退 `--backend auto`，让 Python/uvx 成为 TCC 主体
// （fail-open，违反 "Python/uvx must never become the implicit permission owner"）。因此在剔除前把
// 凭据捕获进本进程私有存储，只经 getCapturedStepvokeCuaBrokerCredentials() 暴露给 bootstrap 的定向
// 注入路径，绝不写回任何子进程 env。
function captureStepvokeCuaBrokerCredentials(env: Record<string, string | undefined>): void {
  const socket = env[STEPVOKE_CUA_BROKER_SOCKET_ENV_KEY]?.trim();
  const pluginAuthority = env[STEPVOKE_CUA_PLUGIN_AUTHORITY_ENV_KEY]?.trim();
  const refreshMarker = env["STEPVOKE_CUA_PERMISSION_BROKER_REFRESH_MARKER"]?.trim();
  // 连接没有口令：socket + authority（config-provenance 随机数）同批出现才构成有效凭据组；
  // 半组说明上游注入不完整或正在轮换。
  if (socket && pluginAuthority) {
    capturedCuaBrokerCredentials = Object.freeze({
      socket,
      pluginAuthority,
      ...(refreshMarker ? { refreshMarker } : {}),
    });
    return;
  }
  if (socket || pluginAuthority) {
    // 发现半组凭据说明上游注入不完整或正在轮换；清掉旧快照并 fail-closed，不能复用另一半。
    capturedCuaBrokerCredentials = undefined;
  }
}

function captureStepvokeAgentTelemetryEnv(env: Record<string, string | undefined>): void {
  Object.assign(capturedStepvokeAgentTelemetryEnv, readStepvokeAgentTelemetryEnv(env));
}

/**
 * 只提取供 Agent telemetry bootstrap 使用的配置。宿主可在经过通用 env 清洗后，
 * 将这组值定向传给 host/Agent；不得把它并入 Bash/MCP 的 tool env。
 */
export function readStepvokeAgentTelemetryEnv(
  env: Record<string, string | undefined>,
): Record<string, string> {
  const telemetryEnv: Record<string, string> = {};
  for (const key of SANITIZED_RUNTIME_ENV_KEYS) {
    if (!isStepvokeAgentTelemetryEnvKey(key)) continue;
    const value = env[key]?.trim();
    if (value) telemetryEnv[key] = value;
  }
  return telemetryEnv;
}

export function getCapturedStepvokeAgentTelemetryEnv(): Record<string, string> {
  return { ...capturedStepvokeAgentTelemetryEnv };
}

export function getCapturedStepvokeCuaBrokerCredentials(): {
  socket: string | undefined;
  pluginAuthority: string | undefined;
  refreshMarker?: string;
} {
  return capturedCuaBrokerCredentials
    ? { ...capturedCuaBrokerCredentials }
    : { socket: undefined, pluginAuthority: undefined };
}

// 仅供测试重置进程内捕获状态。
export function resetCapturedStepvokeCuaBrokerCredentialsForTest(): void {
  capturedCuaBrokerCredentials = undefined;
}

export function resetCapturedStepvokeAgentTelemetryEnvForTest(): void {
  for (const key of Object.keys(capturedStepvokeAgentTelemetryEnv)) {
    delete capturedStepvokeAgentTelemetryEnv[key];
  }
}

export function sanitizeStepvokeRuntimeEnv<T extends Record<string, string | undefined>>(
  env: T,
): Record<string, string> {
  captureStepvokeCuaBrokerCredentials(env);
  captureStepvokeAgentTelemetryEnv(env);
  const sanitized: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined || shouldSanitizeStepvokeRuntimeEnvKey(key)) {
      continue;
    }
    sanitized[key] = value;
  }
  return sanitized;
}

export function buildStepvokeToolEnvPassthroughEnv(env: EnvRecord): Record<string, string> {
  const captured = readStepvokeToolEnvPassthroughEnv(env);

  for (const [key, value] of Object.entries(env)) {
    if (value === undefined || !shouldCaptureStepvokeToolEnvPassthroughKey(key)) {
      continue;
    }
    captured[key] = value;
  }

  return stringifyStepvokeToolEnvPassthroughEnv(captured);
}

export function readStepvokeToolEnvPassthroughEnv(env: EnvRecord): Record<string, string> {
  const raw = env[STEPVOKE_TOOL_ENV_PASSTHROUGH_ENV_KEY];
  if (!raw) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    const captured: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (
        typeof value === "string" &&
        /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) &&
        shouldCaptureStepvokeToolEnvPassthroughKey(key)
      ) {
        captured[key] = value;
      }
    }
    return captured;
  } catch {
    return {};
  }
}

export function sanitizeStepvokeRuntimeEnvInPlace(env: Record<string, string | undefined>): void {
  captureStepvokeCuaBrokerCredentials(env);
  captureStepvokeAgentTelemetryEnv(env);
  for (const key of Object.keys(env)) {
    if (shouldSanitizeStepvokeRuntimeEnvKey(key)) {
      delete env[key];
    }
  }
}

function isStepvokeAgentTelemetryEnvKey(key: string): boolean {
  return (
    key.startsWith("OTEL_") ||
    key.startsWith("STEPVOKE_TELEMETRY_") ||
    key === "STEPVOKE_MODEL_TELEMETRY_ENABLED"
  );
}

export function shouldSanitizeStepvokeRuntimeEnvKey(key: string): boolean {
  const upperKey = key.toUpperCase();
  return (
    SANITIZED_RUNTIME_ENV_KEYS.some((candidate) => candidate === upperKey) ||
    SANITIZED_PACKAGE_MANAGER_ENV_PATTERN.test(key)
  );
}

export function shouldCaptureStepvokeToolEnvPassthroughKey(key: string): boolean {
  const upperKey = key.toUpperCase();
  if (isStepvokeAgentTelemetryEnvKey(upperKey)) {
    return false;
  }
  if (NON_TOOL_PASSTHROUGH_RUNTIME_ENV_KEYS.some((candidate) => candidate === upperKey)) {
    return false;
  }
  return shouldSanitizeStepvokeRuntimeEnvKey(key);
}

function stringifyStepvokeToolEnvPassthroughEnv(
  captured: Record<string, string>,
): Record<string, string> {
  const entries = Object.entries(captured).sort(([left], [right]) => left.localeCompare(right));
  if (entries.length === 0) {
    return {};
  }
  return {
    [STEPVOKE_TOOL_ENV_PASSTHROUGH_ENV_KEY]: JSON.stringify(Object.fromEntries(entries)),
  };
}
