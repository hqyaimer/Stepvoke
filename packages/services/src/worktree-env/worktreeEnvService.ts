// worktree-env 服务编排（specs/multi-user.md §8.2）：环境生命周期的唯一执行者。
// repo（GitWorktreeRepo 简版）只做 git；守卫与状态组装在这里。日志用服务 logger，
// 生命周期事件 info、git 细节 debug（上游 §10 同款分级）。
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import {
  WorktreeEnvError,
  type ManagedWorktreeEntry,
  deriveManagedWorktreeBucket,
  managedWorktreeDirectoryName,
  managedWorktreeBranchName,
  parseManagedWorktreePath,
  personIdFromManagedWorktreeBranch,
  resolveManagedWorktreeRoot,
  resolveManagedWorktreeSourcePath,
  type WorktreeEnvFs,
} from "@stepvoke/shared/worktree-env";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import { getDataBaseDir } from "#src/paths.js";
import type { WorktreeEnvServiceDeps } from "./contract.js";
import type { WorktreeRepo } from "./worktreeRepo.js";

const logger = createServiceLogger("worktree-env");

/** resolver 用的只读 fs 端口（node 侧固定适配，与 repo 同形）。 */
const nodeWorktreeFs: WorktreeEnvFs = {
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

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Windows 路径统一 / 分隔（与 repo 同款；cwd 映射用）。 */
function posixRelative(from: string, to: string): string {
  return relative(from, to).split("\\").join("/");
}

export function createWorktreeEnvService(deps: WorktreeEnvServiceDeps) {
  const repo: WorktreeRepo = deps.repo;
  // repo 与 service 必须同根（deps 契约）：locator 用同一根定位候选目录。
  const dataBaseDirFor = () => deps.dataBaseDir ?? getDataBaseDir();
  const managedRootFor = () => resolveManagedWorktreeRoot(dataBaseDirFor());

  /** 定位成员环境：返回 worktreeRoot 与源仓库 toplevel；环境不在时返回 null（不再猜路径）。 */
  async function locateWorktreeRoot(
    personId: string,
    projectPath: string,
  ): Promise<{ worktreeRoot: string; toplevel: string } | null> {
    const { toplevel } = await repo.resolveToplevel(projectPath);
    const bucket = deriveManagedWorktreeBucket(personId, projectPath);
    const candidate = join(managedRootFor(), bucket, managedWorktreeDirectoryName(toplevel));
    if (!(await pathExists(candidate))) return null;
    // 只认 resolver 严格映射回本仓库的目录（防同名残留/碰撞目录冒充）。
    const mapped = await resolveManagedWorktreeSourcePath(
      { workspacePath: candidate, dataBaseDir: dataBaseDirFor() },
      nodeWorktreeFs,
    );
    return mapped ? { worktreeRoot: candidate, toplevel } : null;
  }

  async function ensureEnvironment(params: {
    personId: string;
    projectPath: string;
  }) {
    // 复用探测容错（2026-12-15 自动初始化裁决）：非 git 目录 / git 缺失时 resolveToplevel
    // 会抛——这里只是探测复用面，null 落到 create 由自动初始化接管（其内部给 git-missing
    // 明确指引），不能让 provider 的英文异常抢在 git-missing 之前冒出。
    const existing = await locateWorktreeRoot(params.personId, params.projectPath).catch(
      () => null,
    );
    if (existing) {
      logger.debug("worktree ensure reuse", { worktreeRoot: existing.worktreeRoot });
      return {
        worktreeRoot: existing.worktreeRoot,
        // 复用路径同样尊重 monorepo 子目录主目录（cwd 映射与新建路径同规）。
        cwd: join(existing.worktreeRoot, posixRelative(existing.toplevel, params.projectPath)),
        branchName: managedWorktreeBranchName(params.personId),
        reused: true,
      };
    }
    const created = await repo.create({
      sourceRoot: params.projectPath,
      personId: params.personId,
    });
    logger.info("worktree created", {
      worktreeRoot: created.worktreeRoot,
      branch: created.branchName,
      baseSha: created.baseSha.slice(0, 12),
      copiedFiles: created.copiedFiles,
    });
    return {
      worktreeRoot: created.worktreeRoot,
      cwd: created.cwd,
      branchName: created.branchName,
      reused: false,
    };
  }

  async function listEnvironments(projectPaths: string[]): Promise<ManagedWorktreeEntry[]> {
    const managedRoot = managedRootFor();
    const entries = new Map<string, ManagedWorktreeEntry>();

    for (const projectPath of projectPaths) {
      const toplevel = await repo
        .resolveToplevel(projectPath)
        .then((r) => r.toplevel)
        .catch(() => null);
      if (!toplevel) continue; // 非 git 项目没有成员环境（§3.3）。
      for (const listed of await repo.listWorktrees(toplevel)) {
        // 成员环境判定：路径符合受管两级布局 ∧ 分支带成员前缀（主 checkout / 外部 worktree 不算）。
        const parts = parseManagedWorktreePath(managedRoot, listed.path);
        const personId = listed.branchName
          ? personIdFromManagedWorktreeBranch(listed.branchName)
          : null;
        if (!parts || !personId) continue;
        const dirExists = await pathExists(listed.path);
        const dirty = dirExists ? await repo.isDirty(listed.path) : null;
        const dotGitStat = dirExists
          ? await stat(join(listed.path, ".git")).catch(() => null)
          : null;
        entries.set(listed.path, {
          path: listed.path,
          bucket: parts.bucket,
          name: parts.name,
          sourceRoot: toplevel,
          branchName: listed.branchName,
          head: listed.head,
          personId,
          state: dirExists ? "ok" : "missing",
          dirty,
          createdAtMs: dotGitStat?.mtimeMs ?? null,
        });
      }
    }

    // 孤儿扫描：受管布局内的目录不在任何已知项目清单里（源仓库被删 / 项目已移除）。
    // state = source-missing（resolver 映射失败）或 ok（源仓库还活着但项目不在传入集合）。
    const rootListing = await readdir(managedRoot, { withFileTypes: true }).catch(() => []);
    for (const bucketDir of rootListing) {
      if (!bucketDir.isDirectory()) continue;
      const bucketPath = join(managedRoot, bucketDir.name);
      for (const child of await readdir(bucketPath, { withFileTypes: true }).catch(() => [])) {
        if (!child.isDirectory()) continue;
        const candidate = join(bucketPath, child.name);
        if (entries.has(candidate)) continue;
        const mapped = await resolveManagedWorktreeSourcePath(
          { workspacePath: candidate, dataBaseDir: dataBaseDirFor() },
          nodeWorktreeFs,
        );
        const dotGitStat = await stat(join(candidate, ".git")).catch(() => null);
        entries.set(candidate, {
          path: candidate,
          bucket: bucketDir.name,
          name: child.name,
          sourceRoot: mapped,
          branchName: null,
          head: null,
          personId: null,
          state: mapped ? "ok" : "source-missing",
          dirty: null, // 孤儿条目不主动算 dirty（源仓库缺失时无法判定）。
          createdAtMs: dotGitStat?.mtimeMs ?? null,
        });
      }
    }

    return [...entries.values()];
  }

  async function removeEnvironment(params: {
    personId: string;
    projectPath: string;
    force?: boolean;
  }): Promise<void> {
    const existing = await locateWorktreeRoot(params.personId, params.projectPath);
    if (!existing) {
      throw new WorktreeEnvError("not-managed", "未找到该成员在该项目的受管环境");
    }
    const worktreeRoot = existing.worktreeRoot;
    // 同步守卫顺序（§12.14）：忙会话 → 未提交改动（force 例外）→ git remove。
    if (deps.checkBusySessions) {
      const busy = await deps.checkBusySessions(worktreeRoot);
      if (busy.length > 0) {
        throw new WorktreeEnvError(
          "worktree-in-use",
          "环境内有会话正在使用，先关闭或等待空闲后再删除",
          busy.join(", "),
        );
      }
    }
    if (!params.force && (await repo.isDirty(worktreeRoot))) {
      throw new WorktreeEnvError(
        "worktree-dirty",
        "环境有未提交改动；确认丢弃后使用 force 删除",
      );
    }
    await repo.remove(existing.toplevel, worktreeRoot, { force: params.force === true });
    logger.info("worktree removed", { worktreeRoot, personId: params.personId });
  }

  async function resolveSourcePath(path: string): Promise<string | null> {
    return resolveManagedWorktreeSourcePath(
      { workspacePath: path, dataBaseDir: dataBaseDirFor() },
      nodeWorktreeFs,
    );
  }

  return {
    // 预检面（2026-12-16，specs/multi-user.md §8.1）：设置页「添加成员」按钮的 git 硬拦
    // （无 git 弹平台化指引拒开表单）；repo 内部同源 commandProvider，口径恒一致。
    resolveGitBinary: () => repo.resolveGitBinary(),
    ensureEnvironment,
    listEnvironments,
    removeEnvironment,
    resolveSourcePath,
  };
}
