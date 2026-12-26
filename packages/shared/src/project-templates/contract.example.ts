import {
  projectTemplateManifestSchema,
  type InstalledProjectTemplate,
  type ProjectTemplateExportResult,
  type ProjectTemplateManifest,
} from "./project-templates.js";

/** project-templates 模块边界示例：清单 schema 解析（服务导入/列表/UI 展示共用形状）。 */
export const exampleManifest: ProjectTemplateManifest = projectTemplateManifestSchema.parse({
  schemaVersion: 1,
  id: "ops-starter",
  name: "通用运营模板",
  description: "master + 开发 + 运营 三编制与示例定时触发器",
  version: "1.0.0",
  builtIn: true,
  envVarDeclarations: [{ key: "EXAMPLE_API_KEY", description: "示例密钥", isSecret: true }],
});

export const exampleInstalled: InstalledProjectTemplate = {
  manifest: exampleManifest,
  installPath: "/data-root/templates/ops-starter",
  workers: [{ name: "运营专员", description: "信息采集与内容创作辅助" }],
};

/** 直接导出结果（specs/project-templates.md §9.1：产物落 <数据根>/exports/，可回流导入）。 */
export const exampleExportResult: ProjectTemplateExportResult = {
  zipPath: "/data-root/exports/ops-starter-20261222-153000.zip",
  templateId: "ops-starter",
  fileCount: 42,
};
