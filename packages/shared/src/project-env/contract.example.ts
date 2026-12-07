import {
  normalizeProjectEnvKey,
  projectEnvVarSchema,
  validateProjectEnvKey,
  type ProjectEnvVar,
} from "./project-env.js";

/** project-env 模块边界示例：key 归一化校验（写入侧唯一收口）+ 条目 schema 解析
 * （服务面/工具面/UI 共用形状）。 */
export const exampleKeyValidation = validateProjectEnvKey(" my_api_key ");

export const exampleNormalizedKey = normalizeProjectEnvKey("  base_url ");

export const exampleVar: ProjectEnvVar = projectEnvVarSchema.parse({
  key: "MY_API_KEY",
  value: "sk-example",
  isSecret: true,
  description: "样例平台密钥（存储层 enc:v1: 加密，UI 掩码显示）",
  updatedAt: "2026-12-03T00:00:00.000Z",
});
