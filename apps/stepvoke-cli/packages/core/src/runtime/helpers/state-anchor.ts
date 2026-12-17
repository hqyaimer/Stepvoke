// 产品状态锚唯一收口（2026-12-15 批 4，specs/multi-user.md §8.3 状态归属三分表）：
// 受管 worktree 会话的 workingDirectory 在成员环境内，而 master agents.md、workers.json、
// 触发器注册表、agent memory、计划文件等产品状态锚定源仓库主目录（config.stateDirectory
// 经 bootstrap shared resolver 严格映射后注入 → runtime.stateRoot）。
// stateDirectory 缺席（owner / 非 worktree 会话）→ 原样返回 fallback——「打开嵌套子目录」
// 等既有锚定语义（快照 projectRoot 优先）逐字节保留，单人回归底线零变化。
export interface ProductStateAnchorRuntime {
  stateRoot?: string;
  workingDirectory: string;
}

export function resolveProductStateAnchor(
  runtime: ProductStateAnchorRuntime,
  fallback: string,
): string {
  return runtime.stateRoot && runtime.stateRoot !== runtime.workingDirectory
    ? runtime.stateRoot
    : fallback;
}
