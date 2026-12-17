// 受管 worktree 会话的产品状态目录解析（2026-12-15 批 4，specs/multi-user.md §8.3）：
// 执行 cwd 在成员环境内，产品状态（权限 / 记忆 / master agents.md / workers.json /
// 触发器注册表）锚定源仓库主目录——shared resolver 严格映射（四步反链校验），映射失败
// 按安全方向退回 cwd 本身（非受管目录 / owner 会话 / 反链破坏一律回落，零变化）。
// CLI 与 host 使用同一份 shared resolver（"@stepvoke/shared/worktree-env"），数据根解析
// 与 adapters 同款（STEPVOKE_DATA_BASE_DIR 优先否则 homedir）。
import { homedir } from "node:os";
import { readFile, realpath, stat } from "node:fs/promises";
import {
  parseManagedWorktreePath,
  resolveManagedWorktreeRoot,
  resolveManagedWorktreeSourcePath,
  type WorktreeEnvFs,
} from "@stepvoke/shared/worktree-env";

const worktreeFs: WorktreeEnvFs = {
  readFile: (path) => readFile(path, "utf8"),
  realpath: (path) => realpath(path),
  stat: async (path) => {
    try {
      const result = await stat(path);
      return { isFile: result.isFile(), isDirectory: result.isDirectory() };
    } catch {
      return null;
    }
  },
};

function dataBaseDirFromEnv(env: NodeJS.ProcessEnv): string {
  return env.STEPVOKE_DATA_BASE_DIR?.trim() || env.HOME?.trim() || homedir();
}

/** 受管 worktree 内路径 → 源仓库主目录；非受管 / 校验失败返回 null（协议归属判定用）。 */
export async function resolveManagedWorktreeSourceFromEnv(
  path: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  return resolveManagedWorktreeSourcePath(
    { workspacePath: path, dataBaseDir: dataBaseDirFromEnv(env) },
    worktreeFs,
  );
}

/**
 * 路径是否处于受管 worktree 两级布局（纯形状判定，不碰盘）。已删除环境的归属兜底
 * （projectID 证明）只对形状仍符合布局的记录生效，防任意目录借 projectID 蹭归属。
 */
export function isManagedWorktreeLayoutPath(
  path: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const managedRoot = resolveManagedWorktreeRoot(dataBaseDirFromEnv(env));
  return parseManagedWorktreePath(managedRoot, path) !== null;
}

/** 受管 worktree 内路径 → 源仓库主目录；非受管 / 校验失败返回输入原样（安全方向退路）。 */
export async function resolveWorktreeStateDirectory(
  workingDirectory: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string> {
  const mapped = await resolveManagedWorktreeSourceFromEnv(workingDirectory, env);
  return mapped ?? workingDirectory;
}
