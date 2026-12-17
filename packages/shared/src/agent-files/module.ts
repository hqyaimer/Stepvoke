/**
 * agent-files 模块清单（architecture-governance managed 模块）。
 * 层：app（跨包单模块：shared 登记协议词表 + services 登记服务/对账播种 +
 * contracts/core 工具面与反向端口 + ui 设置页分管配置）。对账轮触发器引擎侧
 * （system+scheduled 条目调度与到点投递）归 trigger-system 模块；分管身份与路由
 * （connection scope / v4 createSession）归 multi-user principal 链。修改 requires
 * 时同步更新 architecture-policy.yaml（检查器会校验两者一致）。
 */
export const agentFilesModule = {
  id: "agent-files",
  requires: ["shared", "services", "session", "task-groups", "stepvoke-cli", "ui", "worktree-env"],
  provides: ["agent-files"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
