// Env Config Adapter - Parse the intentionally small STEPVOKE_* environment surface.

import type { RuntimeConfigPatch } from "@stepvoke/contracts";

interface EnvConfigOptions {
  prefix?: string;
}

const DEFAULT_PREFIX = "STEPVOKE_";

/**
 * Parse STEPVOKE_* environment variables into config
 */
export function parseEnvConfig(
  env: Record<string, string | undefined> = process.env,
  options: EnvConfigOptions = {},
): RuntimeConfigPatch {
  const prefix = options.prefix ?? DEFAULT_PREFIX;
  const config: RuntimeConfigPatch = {};

  for (const [key, value] of Object.entries(env)) {
    if (!key.startsWith(prefix) || value === undefined) continue;

    const configKey = key.slice(prefix.length);
    // Storage config
    if (configKey === "STORAGE_DIR") {
      if (!config.storage) config.storage = {};
      config.storage.dir = value;
    } else if (configKey === "SESSION_DB_PATH" || configKey === "SESSION_DB") {
      if (!config.storage) config.storage = {};
      config.storage.sessionDbPath = value;
    }

    // Network config
    else if (configKey === "HTTP_PROXY") {
      if (!config.network) config.network = {};
      config.network.httpProxy = value;
    } else if (configKey === "NO_PROXY") {
      if (!config.network) config.network = {};
      config.network.noProxy = value;
    } else if (configKey === "AGENT_CA_CERT") {
      if (!config.network) config.network = {};
      config.network.caCertFile = value;
    } else if (configKey === "HTTP_TIMEOUT" || configKey === "TIMEOUT") {
      if (!config.network) config.network = {};
      config.network.timeout = normalizeNumber(value);
    }

    // Model stream config（specs/concise-prompt-mode.md §3）：host 设置页注入的无输出
    // 空闲超时（毫秒）；非法/非正值忽略，落缺省 600000。
    else if (configKey === "MODEL_STREAM_IDLE_TIMEOUT_MS") {
      const parsed = normalizeNumber(value);
      if (Number.isFinite(parsed) && parsed > 0) {
        if (!config.modelStream) config.modelStream = {};
        config.modelStream.idleTimeoutMs = parsed;
      }
    }

    // Prompt injection mode（specs/concise-prompt-mode.md §2）：standard 缺省不注入；
    // 仅 concise 生效（其他值忽略落缺省）。
    else if (configKey === "PROMPT_INJECTION_MODE") {
      if (value.trim().toLowerCase() === "concise") {
        config.promptInjection = { mode: "concise" };
      }
    }

    // Logging config
    else if (configKey === "LOG_FORMAT") {
      if (!config.logging) config.logging = {};
      config.logging.format = normalizeLogFormat(value);
    }

    // Tool Concurrency config
    else if (configKey === "MAX_TOOL_CONCURRENCY") {
      if (!config.toolConcurrency) config.toolConcurrency = {};
      config.toolConcurrency.maxConcurrency = normalizeNumber(value);
    }
  }

  return config;
}

/**
 * Get tool concurrency config from environment
 */
export function getToolConcurrencyConfig(): { maxConcurrency: number } {
  return {
    maxConcurrency: normalizeNumber(process.env.STEPVOKE_MAX_TOOL_CONCURRENCY ?? "10"),
  };
}

// ============================================================
// Helpers
// ============================================================

function normalizeNumber(value: string): number {
  const num = Number(value);
  return isNaN(num) ? 0 : num;
}

function normalizeLogFormat(value: string): "text" | "json" {
  const format = value.toLowerCase();
  if (format === "text" || format === "json") {
    return format;
  }
  return "text";
}
