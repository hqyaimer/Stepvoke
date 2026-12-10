/**
 * message-flow 模块清单（architecture-governance managed 模块）。
 * 层：app（跨包单模块：shared 流事件 schema + adapters 只读聚合扫描 + bootstrap 派生
 * handler + ui 整页看板）。修改 requires 时同步更新 architecture-policy.yaml
 * （检查器会校验两者一致）。
 */
export const messageFlowModule = {
  id: "message-flow",
  requires: ["shared", "stepvoke-cli", "ui", "project-sidebar"],
  provides: ["message-flow"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
