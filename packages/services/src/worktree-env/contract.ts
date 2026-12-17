// worktree-env 服务面（host 侧唯一执行者，specs/multi-user.md §8.2；装配在 node.ts，
// 随批 4 编排切片接线）。守卫钩子由装配方注入：忙会话判定依赖 CLI 的
// `session/releaseUnderDirectory`（后续切片落地）。
import type { ManagedWorktreeEntry } from "@stepvoke/shared/worktree-env";

export interface EnsureEnvironmentParams {
  personId: string;
  /** 项目主目录（源仓库内；非 git 目录抛 not-repository——非 git 项目不可共享，§3.3）。 */
  projectPath: string;
}

export interface EnsuredEnvironment {
  worktreeRoot: string;
  /** 会话 cwd（monorepo 子目录主目录时为 worktree 内对应子路径）。 */
  cwd: string;
  branchName: string;
  /** true = 复用既有环境（确定性 ensure 命中）；false = 本次新建。 */
  reused: boolean;
}

export interface RemoveEnvironmentParams {
  personId: string;
  projectPath: string;
  /** true = 连未提交改动一起丢弃（用户管理删除的显式确认后，§12.14）。 */
  force?: boolean;
}

export interface WorktreeEnvServiceDeps {
  repo: import("./worktreeRepo.js").WorktreeRepo;
  /**
   * 数据根目录（受管根 = <dataBaseDir>/.stepvoke/worktrees）。repo 与 service 必须同根：
   * ensure 的复用判定按本根定位候选目录，repo 用别的根会在同一次 ensure 里创建出
   * locator 看不到的环境。缺省走服务数据根（getDataBaseDir）。
   */
  dataBaseDir?: string;
  /**
   * 忙会话守卫（删除前置）：返回 directory 下忙会话 id 列表；非空则删除被拒
   * （worktree-in-use）。缺省（未注入）跳过忙判定——仅测试与降级装配使用。
   */
  checkBusySessions?: (directory: string) => Promise<string[]>;
}

export interface WorktreeEnvService {
  /** git 可执行文件绝对路径（2026-12-16 预检面，specs/multi-user.md §8.1）；缺失 = null。 */
  resolveGitBinary(): Promise<string | null>;
  /** 成员环境幂等确保：存在即复用，缺失即创建（bucket 确定性派生，§8.2 第 1 条）。 */
  ensureEnvironment(params: EnsureEnvironmentParams): Promise<EnsuredEnvironment>;
  /** 给定项目集合上的全部成员环境（用户管理环境列表数据源；含孤儿/源仓库缺失条目）。 */
  listEnvironments(projectPaths: string[]): Promise<ManagedWorktreeEntry[]>;
  /** 删除成员环境：同步守卫（忙会话拒绝 → 未提交改动拒绝〔force 例外〕）→ git remove。 */
  removeEnvironment(params: RemoveEnvironmentParams): Promise<void>;
  /** worktree 内路径 → 源仓库路径（状态归属判定共用；非受管/校验失败返回 null）。 */
  resolveSourcePath(path: string): Promise<string | null>;
}
