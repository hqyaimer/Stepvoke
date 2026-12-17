// 受管 worktree 的 Git adapter（specs/multi-user.md §8.2；上游 v4.2.0
// managed-worktree/gitWorktreeRepo.ts 的最小自研版）。只由 worktree-env 服务调用：
// git 全部经 GitCommandProvider 参数数组派生（仓库 git 调用安全纪律），超时对齐上游
// （add 10 分钟 / remove 5 分钟）。布局与分支命名唯一事实源在 shared worktree-env。
import { dirname, isAbsolute, join, relative } from "node:path";
import {
  copyFile,
  lstat,
  mkdir,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import {
  WorktreeEnvError,
  type CreatedManagedWorktree,
  type CreateManagedWorktreeParams,
  type WorktreeEnvFs,
  deriveManagedWorktreeBucket,
  isSamePath,
  managedWorktreeBranchName,
  managedWorktreeDirectoryName,
  resolveManagedWorktreeRoot,
  resolveManagedWorktreeSourcePath,
} from "@stepvoke/shared/worktree-env";
import {
  createGitCommandProvider,
  type GitCommandProvider,
} from "#src/git/providers/gitCommandProvider.js";
import { getDataBaseDir } from "#src/paths.js";

const WORKTREE_ADD_TIMEOUT_MS = 600_000;
const WORKTREE_REMOVE_TIMEOUT_MS = 300_000;
/** 确定性 bucket 碰撞重试上限：同 4 位 hash 命中他人环境时加序号盐重派（1/65536 概率兜底）。 */
const BUCKET_SALT_LIMIT = 8;
/** 自动初始化（2026-12-15 用户裁决）超时：全量首提对大目录可能较慢（一次性成本）。 */
const SOURCE_INIT_TIMEOUT_MS = 300_000;
/** 初始化首提的内联身份：机器可能没有全局 git config，无身份则 commit 直接失败。 */
const SOURCE_INIT_IDENTITY_ARGS = [
  "-c",
  "user.name=Stepvoke",
  "-c",
  "user.email=stepvoke@localhost",
] as const;

export interface WorktreeRepoDeps {
  commandProvider?: GitCommandProvider;
  /** 数据根目录（受管根 = <dataBaseDir>/.stepvoke/worktrees）；缺省走服务数据根。 */
  dataBaseDir?: string;
}

export interface WorktreeRepo {
  /** git 可执行文件绝对路径（2026-12-16 预检面，specs/multi-user.md §8.1）；缺失 = null。 */
  resolveGitBinary(): Promise<string | null>;
  /** 解析仓库 toplevel 与当前 HEAD；非 git 目录 / unborn HEAD（零提交）抛 not-repository。 */
  resolveToplevel(path: string): Promise<{ toplevel: string; head: string }>;
  /** 在源仓库创建成员环境：`git worktree add` + per-person 分支 + .worktreeinclude 最小拷贝。 */
  create(params: CreateManagedWorktreeParams): Promise<CreatedManagedWorktree>;
  /**
   * 自动初始化源仓库（2026-12-15 用户裁决）：非 git 目录 `git init` + 预置 .gitignore
   * （.stepvoke/，追加不覆盖）+ 全量首提（内联身份 --allow-empty 兜底空目录）。幂等
   * （git init 已初始化为 no-op；已有提交则整体跳过）；per-repo 互斥防并发双提交。
   * 返回 true = 本次执行了初始化；false = 已是可用仓库。
   */
  initializeSourceRepository(sourceRoot: string): Promise<boolean>;
  /** `git worktree remove [--force]`；Windows 目录占用残留 best-effort 清理 + prune（幂等可重试）。 */
  remove(sourceRoot: string, worktreeRoot: string, options?: { force?: boolean }): Promise<void>;
  /** 源仓库的 `git worktree list --porcelain -z` 条目（主 checkout 已滤除）。 */
  listWorktrees(sourceRoot: string): Promise<
    { path: string; head: string | null; branchName: string | null }[]
  >;
  isDirty(worktreeRoot: string): Promise<boolean>;
  /** 分支是否存在（成员环境删除后分支保留——重建环境恢复成员历史，§8.2 第 3 条）。 */
  branchExists(sourceRoot: string, branch: string): Promise<boolean>;
}

/** per-repo 自动初始化互斥（同一源仓库并发首连只初始化一次；进程内粒度）。 */
const sourceInitLocks = new Map<string, Promise<boolean>>();

/** resolver 用的只读 fs 端口（node 侧固定适配；shared 端口让 CLI 侧后续注入同款）。 */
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

function tail(text: string, max = 400): string {
  const trimmed = text.trim();
  return trimmed.length > max ? trimmed.slice(-max) : trimmed;
}

/** Windows 路径统一 / 分隔参与 git 参数（cat-file 校验与 .worktreeinclude 清单都用 posix 形态）。 */
function posixRelative(from: string, to: string): string {
  return relative(from, to).split("\\").join("/");
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** 删除 worktree 目录 + 尽力清空 bucket（remove/失败回滚的收尾，幂等）。 */
async function removeDirectoryTree(worktreeRoot: string): Promise<void> {
  try {
    await rm(worktreeRoot, { recursive: true, force: true });
  } catch {
    return; // 目录被占用：下次 remove 再清（§12.14 删除可重试）。
  }
  try {
    await rm(dirname(worktreeRoot), { recursive: false }); // 仅空 bucket 可删，非空静默保留。
  } catch {
    /* 非空 bucket 保留 */
  }
}

export function createWorktreeRepo(deps?: WorktreeRepoDeps): WorktreeRepo {
  const commandProvider = deps?.commandProvider ?? createGitCommandProvider();
  // 受管根随数据根解析（setDataBaseDir/环境变量/默认 homedir 链在 paths.ts 收口）。
  const managedRootFor = () => resolveManagedWorktreeRoot(deps?.dataBaseDir ?? getDataBaseDir());

  async function run(cwd: string, args: string[], timeoutMs?: number) {
    return commandProvider.run({ cwd, args, ...(timeoutMs ? { timeoutMs } : {}) });
  }

  function raiseGitFailure(
    code: "git-failed" | "not-repository",
    result: { args: string[]; stderr: string },
    message: string,
  ): never {
    throw new WorktreeEnvError(code, message, tail(result.stderr) || result.args.join(" "));
  }

  async function expectOk(
    result: Awaited<ReturnType<GitCommandProvider["run"]>>,
    code: "git-failed" | "not-repository",
    message: string,
  ): Promise<string> {
    if (result.exitCode !== 0) raiseGitFailure(code, result, message);
    return result.stdout;
  }

  async function resolveToplevel(path: string): Promise<{ toplevel: string; head: string }> {
    const toplevelOut = await expectOk(
      await run(path, ["rev-parse", "--show-toplevel"]),
      "not-repository",
      "源目录不是 git 仓库",
    );
    const headResult = await run(path, ["rev-parse", "HEAD"]);
    // unborn HEAD（零提交仓库）没有起点：成员环境无从检出，按 not-repository 报错（可重试）。
    if (headResult.exitCode !== 0) {
      throw new WorktreeEnvError(
        "not-repository",
        "仓库没有任何提交（unborn HEAD），无法检出成员环境",
      );
    }
    return { toplevel: toplevelOut.trim(), head: headResult.stdout.trim() };
  }

  async function initializeSourceRepository(sourceRoot: string): Promise<boolean> {
    // git 可用性前置探测：缺失时给明确指引而不是 spawn 层的英文异常（打包内置 Git
    // 前的用户面兜底，2026-12-15 用户裁决方向）。
    const gitBinary = await commandProvider.resolveGitBinary();
    if (!gitBinary) {
      throw new WorktreeEnvError(
        "git-missing",
        "未找到 git 可执行文件，无法自动初始化仓库；请安装 Git（https://git-scm.com/downloads）后重试",
      );
    }
    const existing = await resolveToplevel(sourceRoot).catch(() => null);
    if (existing) return false; // 已是可用仓库（含 unborn HEAD 由调用方处理）。

    await expectOk(
      await run(sourceRoot, ["init"], SOURCE_INIT_TIMEOUT_MS),
      "git-failed",
      "git init 失败",
    );
    // 预置 .gitignore：系统运行时目录不进版本库；已有文件追加不覆盖。
    const ignorePath = join(sourceRoot, ".gitignore");
    const ignoreContent = await readFile(ignorePath, "utf8").catch(() => null);
    const hasStepvokeIgnore =
      ignoreContent !== null &&
      ignoreContent.split(/\r?\n/).some((line) => line.trim() === ".stepvoke/");
    if (!hasStepvokeIgnore) {
      const prefix =
        ignoreContent === null
          ? ""
          : ignoreContent.endsWith("\n") || ignoreContent.length === 0
            ? ""
            : "\n";
      await writeFile(
        ignorePath,
        `${prefix}.stepvoke/\n`,
        { flag: ignoreContent === null ? "w" : "a" },
      );
    }
    // 全量首提：内联身份（机器可能没有全局 git config）；--allow-empty 兜底空目录。
    await expectOk(
      await run(sourceRoot, ["add", "-A"], SOURCE_INIT_TIMEOUT_MS),
      "git-failed",
      "git add 失败",
    );
    await expectOk(
      await run(
        sourceRoot,
        [
          ...SOURCE_INIT_IDENTITY_ARGS,
          "commit",
          "--allow-empty",
          "-m",
          "Stepvoke initial snapshot",
        ],
        SOURCE_INIT_TIMEOUT_MS,
      ),
      "git-failed",
      "git 首次提交失败",
    );
    return true;
  }

  async function branchExists(sourceRoot: string, branch: string): Promise<boolean> {
    const result = await run(sourceRoot, [
      "rev-parse",
      "--verify",
      "--quiet",
      `refs/heads/${branch}`,
    ]);
    return result.exitCode === 0;
  }

  /** 候选目录已存在时判定它是否就是本源仓库的环境（resolver 严格映射回 toplevel）。 */
  async function belongsToSource(candidateRoot: string, toplevel: string): Promise<boolean> {
    const mapped = await resolveManagedWorktreeSourcePath(
      { workspacePath: candidateRoot, dataBaseDir: deps?.dataBaseDir ?? getDataBaseDir() },
      nodeWorktreeFs,
    );
    return mapped !== null && isSamePath(mapped, toplevel);
  }

  /** .worktreeinclude 最小版（§8.1 裁决；上游 §3.4 裁剪：无写时复制、无并发池）。 */
  async function copyWorktreeInclude(
    toplevel: string,
    worktreeRoot: string,
    onOutput?: (line: string) => void,
  ): Promise<number> {
    const includeStat = await stat(join(toplevel, ".worktreeinclude")).catch(() => null);
    if (!includeStat?.isFile()) return 0; // 无清单文件不拷贝任何东西（上游同款）。

    const listIgnored = async (extra: string[]) => {
      const result = await run(toplevel, [
        "ls-files",
        "--others",
        "--ignored",
        "--exclude-standard",
        "-z",
        ...extra,
      ]);
      return (
        await expectOk(result, "git-failed", "worktreeinclude 清单计算失败")
      )
        .split("\0")
        .filter((entry) => entry.length > 0);
    };
    // 交集：被 git 忽略 ∧ 匹配 .worktreeinclude（已跟踪文件由检出提供，不在拷贝范围）。
    const ignoredAll = new Set(await listIgnored([]));
    const targets = (await listIgnored(["--exclude-from=.worktreeinclude"])).filter((entry) =>
      ignoredAll.has(entry),
    );

    let copied = 0;
    for (const rel of targets) {
      const source = join(toplevel, rel);
      const linkStat = await lstat(source).catch(() => null);
      if (linkStat?.isSymbolicLink()) continue; // 符号链接跳过（上游同款）。
      await mkdir(dirname(join(worktreeRoot, rel)), { recursive: true });
      await copyFile(source, join(worktreeRoot, rel)); // 缺省不覆盖已存在文件：撞名即整次失败。
      copied++;
    }
    if (copied > 0) onOutput?.(`Copied ${copied} files from .worktreeinclude`);
    return copied;
  }

  async function create(params: CreateManagedWorktreeParams): Promise<CreatedManagedWorktree> {
    // 自动初始化（2026-12-15 用户裁决）：非 git 目录 / 零提交 unborn HEAD → 自动
    // init + 全量首提后重试（成员首连零手工准备）。per-repo 互斥防并发双提交；
    // 失败原样抛出（含 git-missing 明确指引），ensure 上层幂等可重试。
    // catch 放宽：not-repository 之外还有 git 二进制缺失（provider 抛
    // "Git binary is not available" 的普通 Error，非 WorktreeEnvError）——两者都先走
    // 初始化尝试，由 initializeSourceRepository 内的可用性探测给出 git-missing 明确指引。
    let resolved = await resolveToplevel(params.sourceRoot).catch(async (error) => {
      if (error instanceof WorktreeEnvError && error.code !== "not-repository") throw error;
      const inFlight = sourceInitLocks.get(params.sourceRoot);
      if (inFlight) {
        await inFlight;
      } else {
        const initPromise = initializeSourceRepository(params.sourceRoot).finally(() => {
          sourceInitLocks.delete(params.sourceRoot);
        });
        sourceInitLocks.set(params.sourceRoot, initPromise);
        await initPromise;
      }
      return resolveToplevel(params.sourceRoot);
    });
    // unborn HEAD（init 后仍可能：并发窗口内他进程刚 init 未提交）→ 等互斥后再检。
    if (!resolved) resolved = await resolveToplevel(params.sourceRoot);
    const { toplevel, head } = resolved;
    // 主目录可能是仓库子目录（monorepo）：worktree 检出整个仓库，cwd 取对应子路径（上游 §6.3）。
    const primaryRelative = posixRelative(toplevel, params.sourceRoot);
    const inSubdirectory = primaryRelative.length > 0 && !primaryRelative.startsWith("..");
    if (inSubdirectory) {
      const exists = await run(toplevel, ["cat-file", "-e", `${head}:${primaryRelative}`]);
      if (exists.exitCode !== 0) {
        throw new WorktreeEnvError(
          "start-ref-missing-subdir",
          "起点提交中不存在项目主目录相对路径",
          primaryRelative,
        );
      }
    }
    const cwdInWorktree = (worktreeRoot: string) =>
      inSubdirectory ? join(worktreeRoot, primaryRelative) : worktreeRoot;

    // 确定性 bucket（§8.2 第 1 条）：同键复用既有环境；命中他人环境（hash 碰撞）加盐重派。
    const managedRoot = managedRootFor();
    let bucket = deriveManagedWorktreeBucket(params.personId, params.sourceRoot);
    for (let attempt = 1; attempt <= BUCKET_SALT_LIMIT; attempt++) {
      const candidateRoot = join(managedRoot, bucket, managedWorktreeDirectoryName(toplevel));
      if (!(await pathExists(candidateRoot))) break;
      if (await belongsToSource(candidateRoot, toplevel)) {
        // 复用（ensure 语义）：环境已在，不重放 git add；分支/cwd 按约定推导。
        return {
          worktreeRoot: candidateRoot,
          cwd: cwdInWorktree(candidateRoot),
          branchName: managedWorktreeBranchName(params.personId),
          baseSha: head,
          copiedFiles: 0,
        };
      }
      bucket = deriveManagedWorktreeBucket(`${params.personId}#${attempt}`, params.sourceRoot);
      if (attempt === BUCKET_SALT_LIMIT) {
        throw new WorktreeEnvError("git-failed", "受管 bucket 分配失败（确定性 hash 连续碰撞）");
      }
    }

    const worktreeRoot = join(managedRoot, bucket, managedWorktreeDirectoryName(toplevel));
    const branch = managedWorktreeBranchName(params.personId);
    // 分支已存在（环境曾删、成员分支保留裁决）→ 从分支重建延续成员历史；否则 detach 检出后建分支。
    const hasBranch = await branchExists(toplevel, branch);
    const addResult = await run(
      toplevel,
      hasBranch
        ? ["worktree", "add", worktreeRoot, branch]
        : ["worktree", "add", "--detach", worktreeRoot, head],
      WORKTREE_ADD_TIMEOUT_MS,
    );
    if (addResult.exitCode !== 0) {
      await removeDirectoryTree(worktreeRoot);
      raiseGitFailure("git-failed", addResult, "git worktree add 失败");
    }
    if (!hasBranch) {
      const switchResult = await run(worktreeRoot, ["switch", "-c", branch]);
      if (switchResult.exitCode !== 0) {
        await removeDirectoryTree(worktreeRoot);
        raiseGitFailure("git-failed", switchResult, "成员分支创建失败");
      }
    }

    const copiedFiles = await copyWorktreeInclude(toplevel, worktreeRoot, params.onOutput);
    return {
      worktreeRoot,
      cwd: cwdInWorktree(worktreeRoot),
      branchName: branch,
      baseSha: head,
      copiedFiles,
    };
  }

  async function remove(
    sourceRoot: string,
    worktreeRoot: string,
    options?: { force?: boolean },
  ): Promise<void> {
    const args = ["worktree", "remove"];
    if (options?.force) args.push("--force");
    args.push(worktreeRoot);
    const result = await run(sourceRoot, args, WORKTREE_REMOVE_TIMEOUT_MS);
    if (result.exitCode !== 0) {
      // Windows 目录被占用时 git 不回滚：内容与登记已删、目录残留（上游 §3.11 已知形态）。
      // best-effort 清残留 + prune，失败向上抛给调用方重试（remove 幂等）。
      await removeDirectoryTree(worktreeRoot);
      await run(sourceRoot, ["worktree", "prune"]);
      raiseGitFailure("git-failed", result, "git worktree remove 失败");
    }
    await removeDirectoryTree(worktreeRoot);
    await run(sourceRoot, ["worktree", "prune"]);
  }

  async function listWorktrees(sourceRoot: string) {
    const out = await expectOk(
      await run(sourceRoot, ["worktree", "list", "--porcelain", "-z"]),
      "git-failed",
      "git worktree list 失败",
    );
    // 主 checkout = git-common-dir 的宿主目录（git worktree list 首条恒为主 checkout，
    // 但按路径判定不依赖顺序）；它不是成员环境。
    const commonDirOut = await run(sourceRoot, ["rev-parse", "--git-common-dir"]);
    const commonDirRaw = commonDirOut.exitCode === 0 ? commonDirOut.stdout.trim() : "";
    const mainRoot =
      commonDirRaw.length > 0
        ? dirname(isAbsolute(commonDirRaw) ? commonDirRaw : join(sourceRoot, commonDirRaw))
        : null;
    // -z 格式实测：字段一律 NUL 结尾（worktree/HEAD/branch 各一项），记录以空字段（\0\0）分隔
    // ——首版按「字段 LF 分隔」解析只认到每条记录的 worktree 行，branch/HEAD 全部丢失。
    const entries: { path: string; head: string | null; branchName: string | null }[] = [];
    let current: { path: string; head: string | null; branchName: string | null } | null = null;
    const flush = () => {
      if (current && !(mainRoot && isSamePath(current.path, mainRoot))) entries.push(current);
      current = null;
    };
    for (const field of out.split("\0")) {
      if (field === "") {
        flush();
        continue;
      }
      if (field.startsWith("worktree ")) {
        flush();
        current = { path: field.slice("worktree ".length), head: null, branchName: null };
      } else if (current) {
        if (field.startsWith("HEAD ")) current.head = field.slice("HEAD ".length);
        else if (field.startsWith("branch refs/heads/"))
          current.branchName = field.slice("branch refs/heads/".length);
        // bare / detached / locked 字段忽略。
      }
    }
    flush();
    return entries;
  }

  async function isDirty(worktreeRoot: string): Promise<boolean> {
    const result = await run(worktreeRoot, ["status", "--porcelain"]);
    return result.exitCode === 0 ? result.stdout.trim().length > 0 : false;
  }

  return {
    resolveGitBinary: () => commandProvider.resolveGitBinary(),
    resolveToplevel,
    initializeSourceRepository,
    create,
    remove,
    listWorktrees,
    isDirty,
    branchExists,
  };
}
