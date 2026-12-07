import { z } from "zod";
import { toToolJsonSchema } from "./json-schema.js";

// ============================================================
// ManageProjectEnv Tool - 项目环境变量表的智能体工具面
// ============================================================
// 2026-12-03（specs/project-env-vars.md）：项目级环境变量（密钥/URL/开关等自定义配置）
// 的唯一工具面。触发器脚本经 ManageTriggers 的 envKeys 声明依赖（声明即契约——只有
// 声明的 key 注入脚本进程），本工具负责变量本体的读写删。智能体不直连 env 服务，经
// ProjectEnvRuntimePort 反向请求落到 host 的 IProjectEnvService（key 校验/限额/机密
// 加密在服务层强制，本文件只是形状）。2026-12-03 裁决 2：机密值前期不设读写限制——
// list 返回机密明文（用户在会话里贴 key → agent 转存进表是标准流）；UI 显示侧掩码。
// 条目形状与 @robindone/shared projectEnvVarSchema 同构（contracts 不组合另一份 zod
// 实例的 schema，manage-triggers 输出镜像同款约定），形状漂移由契约测试守。

export const MANAGE_PROJECT_ENV_TOOL_NAME = "ManageProjectEnv";

export const MANAGE_PROJECT_ENV_ACTIONS = ["list", "set", "delete"] as const;

/** 变量条目输出镜像（strict，形状对齐 @robindone/shared projectEnvVarSchema）。 */
const projectEnvVarOutputSchema = z
  .object({
    key: z.string().min(1).max(128),
    value: z.string().max(8_192),
    isSecret: z.boolean(),
    description: z.string(),
    enabled: z.boolean(),
    updatedBy: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const ManageProjectEnvOutputSchema = z
  .object({
    /** list 返回全部变量（key ASC；机密值为明文——裁决 2）。 */
    vars: z.array(projectEnvVarOutputSchema).optional(),
    /** set 返回受影响条目本体（merge 后状态）。 */
    envVar: projectEnvVarOutputSchema.optional(),
    /** delete 确认。 */
    ok: z.boolean().optional(),
    message: z.string().optional(),
    error: z.string().optional(),
  })
  .strict();
export type ManageProjectEnvOutput = z.infer<typeof ManageProjectEnvOutputSchema>;
export const ManageProjectEnvOutputJsonSchema = toToolJsonSchema(ManageProjectEnvOutputSchema);

export const ManageProjectEnvInputSchema = z
  .object({
    action: z
      .enum(MANAGE_PROJECT_ENV_ACTIONS)
      .describe(
        'list: all project env vars (values in plaintext, key ASC); set: create or merge a var (key is normalized to UPPER_SNAKE_CASE; absent optional fields keep their previous value; flip isSecret re-encrypts the same value); delete: remove a var (unknown keys are reported, not silently ignored). Use this to store API keys / endpoints / switches a trigger script consumes via its envKeys declaration - never hardcode secrets in script code. Declaring a dependency before the var exists is the standard flow: the trigger shows "unavailable" until the user fills the value.',
      ),
    key: z
      .string()
      .min(1)
      .max(128)
      .optional()
      .describe(
        "Variable name (required by set / delete; auto-normalized to UPPER_SNAKE_CASE). Names starting with ROBINDONE_ and system/reserved names (PATH, PYTHONPATH, ...) are rejected.",
      ),
    value: z
      .string()
      .max(8_192)
      .optional()
      .describe("Plaintext value (required by set, max 8KB). Encrypted at rest when isSecret."),
    isSecret: z
      .boolean()
      .optional()
      .describe(
        "set only: mark as secret (encrypted at rest - a storage detail invisible to you and to the user-facing UI, which shows values in plaintext). Absent keeps the previous flag.",
      ),
    description: z
      .string()
      .max(512)
      .optional()
      .describe(
        "set only: one-line human description (what the value is for). Absent keeps the previous description.",
      ),
    enabled: z
      .boolean()
      .optional()
      .describe(
        "set only: enable/disable the var without deleting it (disabled = dependent triggers become unavailable). Absent keeps the previous state.",
      ),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (input.action === "set") {
      if (input.key === undefined) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["key"], message: "set requires key." });
      }
      if (input.value === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["value"],
          message: "set requires value (plaintext; always carried in full - merge only applies to optional fields).",
        });
      }
      return;
    }
    // 非 set 动作禁带写侧字段（value/description/isSecret/enabled 是 set 专属）——防语义漂移
    // （manage-ops-panel 的 author/items 纪律同款）。
    if (
      input.value !== undefined ||
      input.description !== undefined ||
      input.isSecret !== undefined ||
      input.enabled !== undefined
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["action"],
        message: "value/description/isSecret/enabled are only valid for set.",
      });
    }
    if (input.action === "delete" && input.key === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["key"], message: "delete requires key." });
    }
    if (input.action === "list" && input.key !== undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["action"], message: "list takes no key." });
    }
  });

export type ManageProjectEnvInput = z.infer<typeof ManageProjectEnvInputSchema>;
export const ManageProjectEnvInputJsonSchema = toToolJsonSchema(ManageProjectEnvInputSchema);
