import { z } from "zod";

/**
 * 项目环境变量表协议（2026-12-03，specs/project-env-vars.md）：每个项目一张 key-value
 * 配置表（中央库 `project_env_vars`，0013 迁移；机密值由服务层以 `enc:v1:` cipher 在
 * 值列字段级加密）。触发器脚本经注册表条目的 `envKeys` 依赖声明消费——「声明即契约」：
 * 只有声明的 key 注入脚本进程 env；依赖无效（缺行/空值/停用）时触发器进入「不可用」
 * 派生态。本模块是服务（读写/解析）、工具面（ManageProjectEnv / ManageTriggers）与
 * UI 共用的词表与校验收口。
 */

/** 变量名规则：写入前 trim + 大写归一，须匹配本 pattern（不合直接报错，不静默容错）。 */
export const PROJECT_ENV_KEY_PATTERN = /^[A-Z_][A-Z0-9_]*$/;

/** 单项目变量行数上限（防滥用 + Windows env 块总量预算）。 */
export const PROJECT_ENV_MAX_VARS_PER_PROJECT = 100;

/** 单值字节上限（UTF-8）。 */
export const PROJECT_ENV_MAX_VALUE_BYTES = 8_192;

/**
 * 禁用名清单（specs §9）：引擎托管 env 名与系统关键名——写入侧拒绝，保证注入叠加
 * 不与引擎/系统变量冲突。`ROBINDONE_` 前缀在 validateProjectEnvKey 单独拦截
 * （前缀规则无法穷举进本清单）。
 */
export const PROJECT_ENV_RESERVED_KEYS = [
  "PATH",
  "HOME",
  "TEMP",
  "TMP",
  "USER",
  "USERNAME",
  "SYSTEMROOT",
  "LD_PRELOAD",
  "PYTHONPATH",
  "VIRTUAL_ENV",
  "PYTHONUNBUFFERED",
  "PYTHONUTF8",
  "ELECTRON_RUN_AS_NODE",
] as const;

/** 写入前归一化：trim + 大写（唯一收口，调用方不得自行处理）。 */
export function normalizeProjectEnvKey(rawKey: string): string {
  return rawKey.trim().toUpperCase();
}

export type ProjectEnvKeyValidation =
  | { ok: true; key: string }
  | { ok: false; error: string };

/**
 * 变量名唯一校验收口：归一化 + pattern + 禁用名（`ROBINDONE_` 前缀 + 保留名）。
 * 服务写入与工具面输入共用（错误文案直出给模型/用户）。
 */
export function validateProjectEnvKey(rawKey: string): ProjectEnvKeyValidation {
  const key = normalizeProjectEnvKey(rawKey);
  if (key.length === 0) return { ok: false, error: "环境变量名不能为空" };
  if (key.length > 128) return { ok: false, error: "环境变量名过长（上限 128 字符）" };
  if (!PROJECT_ENV_KEY_PATTERN.test(key)) {
    return {
      ok: false,
      error: `环境变量名不合法：${key}（须以大写字母或下划线开头，仅含大写字母、数字与下划线）`,
    };
  }
  if (key.startsWith("ROBINDONE_")) {
    return { ok: false, error: `环境变量名不能使用引擎保留前缀 ROBINDONE_：${key}` };
  }
  if ((PROJECT_ENV_RESERVED_KEYS as readonly string[]).includes(key)) {
    return { ok: false, error: `环境变量名为系统/引擎保留名，不允许使用：${key}` };
  }
  return { ok: true, key };
}

/**
 * 变量条目（服务面/工具面/UI 共用形状）。value 一律是明文——加密只在存储层发生
 * （2026-12-03 裁决 2：机密值 agent 可读可写；UI 掩码是显示层行为）。
 */
export const projectEnvVarSchema = z
  .object({
    key: z.string().min(1).max(128),
    value: z.string().max(PROJECT_ENV_MAX_VALUE_BYTES),
    isSecret: z.boolean().default(false),
    description: z.string().max(512).default(""),
    enabled: z.boolean().default(true),
    /** 'user' 或 'agent:<agentId>'（端口 actor 落库）。 */
    updatedBy: z.string().min(1).max(128).default("user"),
    /** ISO 时间戳。 */
    updatedAt: z.string().min(1),
  })
  .strict();
export type ProjectEnvVar = z.infer<typeof projectEnvVarSchema>;

/**
 * 依赖解析结果（引擎 spawn/门控消费）：vars = 命中且有效的键值（机密已解密，可直接
 * 叠加进子进程 env）；missingKeys = 声明中无效的 key（缺行 / 空值 / 停用 / 解密失败）。
 */
export interface ProjectEnvResolution {
  vars: Record<string, string>;
  missingKeys: string[];
}
