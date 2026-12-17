/* 受管 worktree 环境服务契约（2026-12-15 批 4，specs/multi-user.md §8）。**契约与实现分文件**
   ——本文件进 services 公开导出（UI/renderer 可达，片 4 用户管理环境列表消费），实现文件
   依赖 node:fs / git 链，一旦被渲染进程模块图吸入会在 vite 外部化桩上启动即崩（同
   partnerSessionDirectoryContract 纪律）。 */
import { ServiceChannels } from "@stepvoke/shared";
import type { ManagedWorktreeEntry } from "@stepvoke/shared/worktree-env";
import { createServiceDescriptor } from "#src/descriptors.js";

export interface EnsureWorktreeEnvironmentParams {
  personId: string;
  /** 项目主目录（workspace key；成员环境的源仓库定位起点，monorepo 子目录主目录合法）。 */
  projectPath: string;
}

export interface EnsuredWorktreeEnvironment {
  /** 环境根（<数据根>/.stepvoke/worktrees/<bucket>/<仓库名>）。 */
  worktreeRoot: string;
  /** 会话执行 cwd：环境根内与 projectPath 同构的相对位置。 */
  cwd: string;
  /** per-person 分支名（stepvoke-u-<personId>）。 */
  branchName: string;
  /** true = 复用既有环境；false = 本次新建。 */
  reused: boolean;
}

export interface RemoveWorktreeEnvironmentParams {
  personId: string;
  projectPath: string;
  /** 有未提交改动仍删除（删除守卫的显式例外；忙会话守卫不可越过）。 */
  force?: boolean;
}

/**
 * 受管 worktree 环境服务（specs/multi-user.md §8.2）：成员环境生命周期的唯一执行者。
 * 消费方：desktop host 连接门面 resolveMemberWorktreeCwd（成员会话进环境）、设置页
 * 用户管理环境列表/删除（片 4）、master 规程的环境枚举辅助。
 */
export interface IWorktreeEnvService {
  /**
   * git 可执行文件绝对路径（2026-12-16 预检面，specs/multi-user.md §8.1）；缺失 = null。
   * 消费方：设置页「添加成员」按钮预检硬拦——无 git 弹平台化指引并拒开表单（用户裁决
   * 「点添加成员按钮时就拒绝，不做无意义劳动」）。
   */
  resolveGitBinary(): Promise<string | null>;
  /** 取成员在某项目的环境（幂等）：已有即复用，无则建（失败抛 WorktreeEnvError，可重试）。 */
  ensureEnvironment(params: EnsureWorktreeEnvironmentParams): Promise<EnsuredWorktreeEnvironment>;
  /** 枚举环境：给定项目清单内的成员环境 + 受管布局孤儿扫描（state=source-missing）。 */
  listEnvironments(projectPaths: string[]): Promise<ManagedWorktreeEntry[]>;
  /** 删除成员环境（守卫：忙会话 → 未提交改动〔force 例外〕→ git remove + prune）。 */
  removeEnvironment(params: RemoveWorktreeEnvironmentParams): Promise<void>;
  /** 受管路径 → 源仓库主目录映射（resolver 严格校验；非受管/校验失败 = null）。 */
  resolveSourcePath(path: string): Promise<string | null>;
}

export const IWorktreeEnvService = createServiceDescriptor<IWorktreeEnvService>(
  ServiceChannels.WorktreeEnv,
);
