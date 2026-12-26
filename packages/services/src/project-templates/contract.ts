import { ServiceChannels } from "@stepvoke/shared";
import { createServiceDescriptor } from "#src/descriptors.js";
import type {
  InstalledProjectTemplate,
  ProjectTemplateEnvDeclaration,
  ProjectTemplateExportResult,
  ProjectTemplateManifest,
} from "@stepvoke/shared";

/**
 * 项目模板服务（0.0.8 批 3，specs/project-templates.md）：模板的安装/列表/删除与
 * 「复制进目标目录」实例化。职责分界——模板服务只管模板域；项目注册（saveProject）
 * 与环境变量声明写入（projectEnvService.setVar）由 UI 实例化链后续步骤完成。
 */
export interface IProjectTemplatesService {
  /** 内置 + 用户已安装模板（坏清单目录跳过并记日志，不让一个坏包毁掉列表）。 */
  listTemplates(): Promise<InstalledProjectTemplate[]>;
  /** 从 zip 包导入（包根须含 stepvoke.template.json；缺清单/坏 schema 报错不静默）。 */
  importFromZip(params: { zipPath: string }): Promise<InstalledProjectTemplate>;
  /**
   * 从 git 仓库导入（`git clone --depth 1`；依赖系统 git）。清单缺省 id 取仓库名
   * kebab-case；clone 失败原样抛错（网络/认证问题如实呈现，不做静默回落）。
   */
  importFromGit(params: { url: string; ref?: string }): Promise<InstalledProjectTemplate>;
  /** 删除用户模板；内置 id 拒绝。 */
  removeTemplate(params: { id: string }): Promise<void>;
  /**
   * 实例化：把模板内容复制进目标目录（清单文件跳过；目标目录已存在的同名文件跳过
   * 不覆盖——非空目录由 UI 前置确认），返回清单供 UI 做 env 声明写入。
   */
  instantiateToDirectory(params: {
    templateId: string;
    targetDir: string;
  }): Promise<ProjectTemplateManifest>;
  /**
   * 直接导出（specs §9.1，2026-12-22）：把现有项目目录复制为模板 zip——复制复用导入
   * 排除规则（运行时状态/.git 剔除，同一份代码）并额外跳过 node_modules；清单由参数
   * 生成（envVarDeclarations 由 UI 从 project-env 表派生只含声明形态传入，值不出库，
   * 职责分界同实例化链）。**不做敏感信息检查**——智能导出（master 会话
   * `/project-export` 裁剪）不经过本方法，见 specs §9.2。
   */
  exportProjectToZip(params: {
    sourceDir: string;
    projectName: string;
    envVarDeclarations?: ProjectTemplateEnvDeclaration[];
  }): Promise<ProjectTemplateExportResult>;
}

export const IProjectTemplatesService = createServiceDescriptor<IProjectTemplatesService>(
  ServiceChannels.ProjectTemplates,
);
