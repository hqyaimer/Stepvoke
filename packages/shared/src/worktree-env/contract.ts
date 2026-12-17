// worktree-env 共享形状（specs/multi-user.md §8.2；上游 §9.1 ManagedWorktreeInfo 的
// 最小子集——我们不做设置页占用统计/创建记录，条目形状按「用户管理内环境列表」裁剪）。
// 分支命名在此唯一收口：host 服务建环境、list 反解归属、master 规程文档引用同一份词表。
// 本文件是模块的公开契约聚合面（layout/resolver 经此 re-export，示例与消费方统一从
// contract.js 取符号）。
export * from "./layout.js";
export * from "./resolver.js";

/** 成员环境分支前缀 + personId（§8.2 第 1 条：per-person 分支 stepvoke-u-<personId>）。 */
export const MANAGED_WORKTREE_BRANCH_PREFIX = "stepvoke-u-";

export function managedWorktreeBranchName(personId: string): string {
  return `${MANAGED_WORKTREE_BRANCH_PREFIX}${personId}`;
}

/** 分支名反解 personId；非成员分支（游离 HEAD / 其他命名）返回 null。 */
export function personIdFromManagedWorktreeBranch(branch: string): string | null {
  if (!branch.startsWith(MANAGED_WORKTREE_BRANCH_PREFIX)) return null;
  const personId = branch.slice(MANAGED_WORKTREE_BRANCH_PREFIX.length);
  return personId.length > 0 ? personId : null;
}

/**
 * 受管 worktree 条目（list 的行形状）。
 * - state：ok = 正常受管；missing = 目录缺失（被手动删除，可清理登记）；source-missing =
 *   源仓库登记已不存在。dirty = null 表示无法判定（目录缺失/源仓库缺失）。
 * - createdAtMs 取 <worktree 根>/.git 文件的 mtime（git worktree add 写入后不再改变，上游同款）。
 */
export interface ManagedWorktreeEntry {
  path: string;
  bucket: string;
  name: string;
  sourceRoot: string | null;
  branchName: string | null;
  head: string | null;
  /** 分支前缀反解出的成员 personId；游离 HEAD 时为 null。 */
  personId: string | null;
  state: "ok" | "missing" | "source-missing";
  dirty: boolean | null;
  createdAtMs: number | null;
}

/**
 * 结构化错误码（只按 code 判断，不解析错误文本——上游 §9.1 同款纪律）。最小集：
 * - not-repository：源目录不是 git 仓库 / 无可解析 HEAD（非 git 项目不可共享，§3.3）；
 * - worktree-in-use：环境内有忙/驻留会话（删除守卫，§12.14）；
 * - worktree-dirty：有未提交改动且未获显式丢弃确认（删除守卫）；
 * - not-managed：目标路径不是受管布局内的环境；
 * - git-failed / copy-failed：git 命令失败 / .worktreeinclude 拷贝失败（detail 带路径）。
 */
export type WorktreeEnvErrorCode =
  | "not-repository"
  | "start-ref-missing-subdir"
  | "worktree-in-use"
  | "worktree-dirty"
  | "not-managed"
  | "git-missing"
  | "git-failed"
  | "copy-failed";

export class WorktreeEnvError extends Error {
  readonly code: WorktreeEnvErrorCode;
  readonly detail?: string;

  constructor(code: WorktreeEnvErrorCode, message: string, detail?: string) {
    super(detail ? `${message}: ${detail}` : message);
    this.name = "WorktreeEnvError";
    this.code = code;
    this.detail = detail;
  }
}

/** create 入参（服务编排层用；bucket/name/branch 由派生函数得出，调用方不自由指定）。 */
export interface CreateManagedWorktreeParams {
  /** 项目主目录（源仓库 toplevel 或其内主 checkout）。 */
  sourceRoot: string;
  personId: string;
  /** 主目录可能是仓库子目录（monorepo）：worktree 检出整个仓库，cwd 取对应子路径
   * （上游 §6.3 同款）；缺省 = 整仓检出后主目录相对仓库 toplevel 的路径。 */
  primaryRootPath?: string;
  /** .worktreeinclude 拷贝进度输出（无创建记录机制，仅日志用）。 */
  onOutput?: (line: string) => void;
}

export interface CreatedManagedWorktree {
  /** worktree 根目录（<managedRoot>/<bucket>/<name>）。 */
  worktreeRoot: string;
  /** 会话 cwd（主目录在仓库子目录时为 worktree 内对应子路径，否则 = worktreeRoot）。 */
  cwd: string;
  branchName: string;
  /** 起点提交 SHA（主目录当前 HEAD）。 */
  baseSha: string;
  /** .worktreeinclude 拷贝的文件数（无清单文件时为 0）。 */
  copiedFiles: number;
}
