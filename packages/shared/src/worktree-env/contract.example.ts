import {
  deriveManagedWorktreeBucket,
  managedWorktreeBranchName,
  parseManagedWorktreePath,
  personIdFromManagedWorktreeBranch,
  resolveManagedWorktreeRoot,
  resolveManagedWorktreeSourcePath,
  type WorktreeEnvFs,
} from "./contract.js";

/** worktree-env 模块边界示例：bucket 派生 → 布局解析 → resolver 映射 → 分支反解。 */

// 成员环境路径三元组（确定性：同 personId + 同项目主目录必得同 bucket，跨进程稳定）。
export function exampleMemberWorktreePaths(dataBaseDir: string, projectPath: string) {
  const personId = "m-87ef6ab0";
  const bucket = deriveManagedWorktreeBucket(personId, projectPath);
  const managedRoot = resolveManagedWorktreeRoot(dataBaseDir);
  return {
    managedRoot,
    bucket,
    // <managedRoot>/<bucket>/<仓库名>；仓库名由服务层取源仓库 basename。
    branch: managedWorktreeBranchName(personId),
  };
}

// 两级布局判定（调用方先对 managedRoot 与 candidate 做 realpath，防 symlink 绕过）。
export function exampleLayoutParse(managedRoot: string, cwd: string) {
  return parseManagedWorktreePath(managedRoot, cwd);
}

// resolver：worktree 内路径 → 源仓库路径；不是受管 worktree / 校验失败 → null。
// services 侧用 node:fs/promises 适配 WorktreeEnvFs；此处示意最小适配。
export const exampleFs: WorktreeEnvFs = {
  readFile: async (path) => {
    const { readFile } = await import("node:fs/promises");
    return readFile(path, "utf8");
  },
  realpath: async (path) => {
    const { realpath } = await import("node:fs/promises");
    return realpath(path);
  },
  stat: async (path) => {
    const { stat } = await import("node:fs/promises");
    try {
      const result = await stat(path);
      return { isFile: result.isFile(), isDirectory: result.isDirectory() };
    } catch {
      return null;
    }
  },
};

export function exampleResolve(dataBaseDir: string, cwd: string) {
  return resolveManagedWorktreeSourcePath({ workspacePath: cwd, dataBaseDir }, exampleFs);
}

// 分支命名唯一收口：建分支与 list 反解共用同一对函数。
export const exampleBranchRoundTrip = personIdFromManagedWorktreeBranch(
  managedWorktreeBranchName("m-87ef6ab0"),
);
