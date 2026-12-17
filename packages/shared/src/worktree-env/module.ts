/**
 * worktree-env 模块清单（architecture-governance managed 模块）。
 * 层：app（跨包单模块：shared 布局/resolver/词表 + services 受管 worktree 服务 +
 * CLI 侧消费三件：bootstrap worktree-state、core state-anchor、v4 worktree 命令组）。
 * 修改 requires 时同步更新 architecture-policy.yaml（检查器会校验两者一致）。
 */
export const worktreeEnvModule = {
  id: "worktree-env",
  requires: ["shared", "services", "stepvoke-cli"],
  provides: ["worktree-env"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
