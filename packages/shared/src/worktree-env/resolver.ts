// 受管 worktree → 源仓库路径的唯一 resolver（specs/multi-user.md §8.3 状态归属三分表
// 「源仓库主目录」列的实现基座：CLI 权限/记忆派生、host 状态归属判定、worktree-env 服务
// resolve 共用这一个实现）。对抄上游 v4.2.0 trust-identity.ts 的严格四步校验，去掉 remote
// identity 分支——成员环境是本机 LAN 场景（远端/SSH 项目本就不进成员白名单，§5.6），
// 远程会话的 workspaceIdentity 语义与本 resolver 无交集。
//
// 只覆盖本地 Stepvoke 受管 worktree：严格校验通过才归一到源仓库路径，任何一步失败都返回
// null（调用方按安全方向退回自身路径——「不继承」，不会把状态写进错误目录）；校验过程中的
// IO 异常同样按失败处理，不向外抛。
import { dirname, isAbsolute, join, resolve } from "node:path";
import { isSamePath, parseManagedWorktreePath, resolveManagedWorktreeRoot } from "./layout.js";

/** 只读文件端口；services 侧用 node:fs/promises 适配，CLI 侧由 adapter 注入。 */
export interface WorktreeEnvFs {
  readFile(path: string): Promise<string>;
  realpath(path: string): Promise<string>;
  /** 返回 null 表示路径不存在。 */
  stat(path: string): Promise<{ isFile: boolean; isDirectory: boolean } | null>;
}

export interface ResolveManagedWorktreeSourceInput {
  /** 待判定路径（worktree 内任意层级；普通目录返回 null）。 */
  workspacePath: string;
  /** 数据根目录（dataBaseDir，非品牌根）；受管根 = <dataBaseDir>/.stepvoke/worktrees。 */
  dataBaseDir: string;
}

const GITDIR_PREFIX = "gitdir:";
const WORKTREES_DIRNAME = "worktrees";
const GIT_DIRNAME = ".git";

/**
 * 受管 worktree 内的路径 → 源仓库中对应路径；不是受管 worktree 或校验失败返回 null。
 * 四步校验（上游同款）：
 * 1. <worktree 根>/.git 必须是普通文件，内容为 gitdir: <common>/worktrees/<id>；
 * 2. 反向链接：<admin>/gitdir 必须指回这个 checkout 的 .git（防任意目录冒充源仓库）；
 * 3. <admin>/commondir 解析后等于 common；
 * 4. common 必须就是 <源仓库 toplevel>/.git 目录（非 bare，非嵌套）。
 */
export async function resolveManagedWorktreeSourcePath(
  input: ResolveManagedWorktreeSourceInput,
  fs: WorktreeEnvFs,
): Promise<string | null> {
  try {
    const managedRoot = await fs.realpath(resolveManagedWorktreeRoot(input.dataBaseDir));
    const realWorkspace = await fs.realpath(input.workspacePath);
    const parts = parseManagedWorktreePath(managedRoot, realWorkspace);
    if (!parts) return null;

    // 1. <worktree 根>/.git 必须是普通文件。
    const dotGit = join(parts.worktreeRoot, GIT_DIRNAME);
    const dotGitStat = await fs.stat(dotGit);
    if (!dotGitStat?.isFile) return null;
    const adminDir = await fs.realpath(
      resolveGitPointer(parts.worktreeRoot, await fs.readFile(dotGit), GITDIR_PREFIX),
    );
    const worktreesDir = dirname(adminDir);
    if (!isSamePath(join(dirname(worktreesDir), WORKTREES_DIRNAME), worktreesDir)) return null;
    const common = dirname(worktreesDir);

    // 2. 反向链接：<admin>/gitdir 必须指回这个 checkout 的 .git。
    const backlink = await fs.realpath(
      resolveGitPointer(adminDir, await fs.readFile(join(adminDir, "gitdir")), ""),
    );
    if (!isSamePath(backlink, await fs.realpath(dotGit))) return null;

    // 3. <admin>/commondir 解析后等于 common。
    const commondir = await fs.realpath(
      resolveGitPointer(adminDir, await fs.readFile(join(adminDir, "commondir")), ""),
    );
    if (!isSamePath(commondir, common)) return null;

    // 4. common 必须就是 <源仓库 toplevel>/.git 目录（非 bare，非嵌套）。
    const sourceRoot = dirname(common);
    const sourceDotGit = join(sourceRoot, GIT_DIRNAME);
    const sourceDotGitStat = await fs.stat(sourceDotGit);
    if (!sourceDotGitStat?.isDirectory) return null;
    if (!isSamePath(await fs.realpath(sourceDotGit), common)) return null;

    return parts.relativePath ? join(sourceRoot, parts.relativePath) : sourceRoot;
  } catch {
    // 校验过程中的任何 IO 异常都按"不继承"处理（fail closed to self，上游同款语义）。
    return null;
  }
}

/** 解析 `.git` 文件 / admin 指针文件里的路径；相对路径按指针所在目录解析（上游同款）。 */
function resolveGitPointer(baseDir: string, content: string, prefix: string): string {
  const line = content.split(/\r?\n/, 1)[0]?.trim() ?? "";
  const value = prefix ? (line.startsWith(prefix) ? line.slice(prefix.length).trim() : "") : line;
  if (!value) throw new Error("invalid git pointer file");
  return isAbsolute(value) ? value : resolve(baseDir, value);
}
