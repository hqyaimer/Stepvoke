/**
 * project-templates 模块清单（architecture-governance managed 模块，0.0.8 批 3）。
 * 层：domain（跨包单模块的 shared 协议层；services/服务与 UI 各包本体由
 * project-templates 总模块统一登记，见 architecture-policy.yaml）。
 * 修改 requires 时同步更新 architecture-policy.yaml（检查器会校验两者一致）。
 */
export const projectTemplatesModule = {
  id: "project-templates",
  requires: ["shared", "services", "ui", "project-sidebar"],
  provides: ["project-templates"],
  publicEntrypoints: ["index.ts"],
} as const;
