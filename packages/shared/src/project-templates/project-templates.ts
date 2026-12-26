import { z } from "zod";

/**
 * 项目模板协议（0.0.8 批 3，specs/project-templates.md）：模板 = 完整复制一个项目
 * （worker 编制/触发器与脚本/状态文件骨架/项目文件），只有会话不在（会话在数据根
 * tasks-index.sqlite，天然不随目录复制）且环境变量留待填写（清单只带声明，值全剥）。
 * 本模块是模板服务、设置页管理与新建项目选模板共用的词表与校验收口。
 */

/** 清单 schema 版本；破坏性变更须升版本并补迁移逻辑（当前消费方只认 1）。 */
export const PROJECT_TEMPLATE_SCHEMA_VERSION = 1;

/** 模板 id 规则：kebab-case（同时用作安装目录名，须文件系统安全）。 */
export const PROJECT_TEMPLATE_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/** 环境变量声明（specs/project-env-vars.md §169 的声明清单形态；值不在模板里）。 */
export const projectTemplateEnvDeclarationSchema = z
  .object({
    key: z.string().min(1).max(128),
    description: z.string().max(512).optional(),
    isSecret: z.boolean().optional(),
  })
  .strict();
export type ProjectTemplateEnvDeclaration = z.infer<typeof projectTemplateEnvDeclarationSchema>;

/**
 * 模板 worker 预览条目：host 在 listTemplates 时从模板目录 workers.json 派生（单一事实
 * 源，manifest 不重复声明，避免双源漂移）；只取 active 条目，解析失败 fail-soft 缺席。
 */
export const projectTemplateWorkerSchema = z
  .object({
    name: z.string().min(1).max(64),
    description: z.string().max(256).optional(),
  })
  .strict();
export type ProjectTemplateWorker = z.infer<typeof projectTemplateWorkerSchema>;

/** 模板清单（模板包根 `stepvoke.template.json`）。strict——未知键拒绝，坏包不静默。 */
export const projectTemplateManifestSchema = z
  .object({
    schemaVersion: z.literal(PROJECT_TEMPLATE_SCHEMA_VERSION),
    id: z
      .string()
      .max(64)
      .regex(PROJECT_TEMPLATE_ID_PATTERN, "模板 id 须为 kebab-case（小写字母/数字/连字符）"),
    name: z.string().min(1).max(128),
    description: z.string().max(1024).optional(),
    version: z.string().max(32).optional(),
    /** 内置模板由安装器覆写为 true；用户导入恒 false。 */
    builtIn: z.boolean().optional(),
    envVarDeclarations: z.array(projectTemplateEnvDeclarationSchema).max(100).optional(),
  })
  .strict();
export type ProjectTemplateManifest = z.infer<typeof projectTemplateManifestSchema>;

/** 已安装模板（服务 listTemplates 返回形状）。 */
export const installedProjectTemplateSchema = z
  .object({
    manifest: projectTemplateManifestSchema,
    /** 安装目录绝对路径（UI 只读展示用；内容修改不走此路径）。 */
    installPath: z.string().min(1),
    /**
     * worker 编制预览（host 从安装目录 workers.json 派生，additive optional——旧 host
     * wire 不带此字段时 UI 隐藏 workers 行，零回归）；无 workers.json / 全停用 = 空数组。
     */
    workers: z.array(projectTemplateWorkerSchema).max(32).optional(),
  })
  .strict();
export type InstalledProjectTemplate = z.infer<typeof installedProjectTemplateSchema>;

/**
 * 直接导出结果（specs/project-templates.md §9.1，服务 exportProjectToZip 返回形状）。
 * zipPath 供 UI 报路径/打开所在文件夹；fileCount 为 zip 实际打包条目数（含清单）。
 */
export const projectTemplateExportResultSchema = z
  .object({
    zipPath: z.string().min(1),
    templateId: z.string().min(1),
    fileCount: z.number().int().nonnegative(),
  })
  .strict();
export type ProjectTemplateExportResult = z.infer<typeof projectTemplateExportResultSchema>;
