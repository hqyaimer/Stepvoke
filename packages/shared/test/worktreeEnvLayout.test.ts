import { execFileSync } from "node:child_process";
import { mkdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  deriveManagedWorktreeBucket,
  managedWorktreeBranchName,
  managedWorktreeDirectoryName,
  parseManagedWorktreePath,
  personIdFromManagedWorktreeBranch,
  resolveManagedWorktreeRoot,
  resolveManagedWorktreeSourcePath,
  type WorktreeEnvFs,
} from "../src/worktree-env/contract.js";

const cleanup: Array<() => Promise<void>> = [];
afterAll(async () => {
  for (const dispose of cleanup) await dispose().catch(() => {});
});

function git(cwd: string, args: string[]): void {
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd,
    stdio: "pipe",
  });
}

async function makeSourceRepo(): Promise<string> {
  const home = await mkdtempShared("worktree-env-src-");
  const repo = join(home, "repo");
  await mkdir(repo, { recursive: true });
  git(repo, ["init", "-q"]);
  git(repo, ["commit", "--allow-empty", "-q", "-m", "init"]);
  return repo;
}

async function mkdtempShared(prefix: string): Promise<string> {
  const { mkdtemp } = await import("node:fs/promises");
  const home = await mkdtemp(join(tmpdir(), prefix));
  cleanup.push(() => rm(home, { recursive: true, force: true }));
  return home;
}

const fsAdapter: WorktreeEnvFs = {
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

describe("worktree-env layout", () => {
  it("受管根 = <dataBaseDir>/.stepvoke/worktrees", () => {
    expect(resolveManagedWorktreeRoot("C:\\data")).toBe(
      join("C:\\data", ".stepvoke", "worktrees"),
    );
  });

  it("确定性 bucket：同键同值，分隔符/大小写/尾分隔符不敏感，异键异值", () => {
    const a = deriveManagedWorktreeBucket("m-87ef6ab0", "E:\\Proj\\Repo");
    expect(a).toMatch(/^[0-9a-f]{4}$/);
    expect(a).toBe(deriveManagedWorktreeBucket("m-87ef6ab0", "e:/proj/repo/"));
    expect(a).toBe(deriveManagedWorktreeBucket("m-87ef6ab0", "E:\\Proj\\Repo\\"));
    expect(a).not.toBe(deriveManagedWorktreeBucket("m-03caef98", "E:\\Proj\\Repo"));
    expect(a).not.toBe(deriveManagedWorktreeBucket("m-87ef6ab0", "E:\\Proj\\Other"));
  });

  it("parseManagedWorktreePath：两级布局判定与 relativePath 拆分", () => {
    const managedRoot = resolveManagedWorktreeRoot("C:\\data");
    const parts = parseManagedWorktreePath(
      managedRoot,
      join(managedRoot, "a1b2", "repo", "packages", "ui"),
    );
    expect(parts).not.toBeNull();
    expect(parts?.bucket).toBe("a1b2");
    expect(parts?.name).toBe("repo");
    expect(parts?.worktreeRoot).toBe(join(managedRoot, "a1b2", "repo"));
    expect(parts?.relativePath.replace(/\\/g, "/")).toBe("packages/ui");
    // 受管根本身、非 hex bucket、越界路径都判否。
    expect(parseManagedWorktreePath(managedRoot, managedRoot)).toBeNull();
    expect(parseManagedWorktreePath(managedRoot, join(managedRoot, "zzzz", "repo"))).toBeNull();
    expect(parseManagedWorktreePath(managedRoot, join("C:\\elsewhere", "a1b2", "repo"))).toBeNull();
  });

  it("分支命名唯一收口往返；非成员分支反解为 null", () => {
    const branch = managedWorktreeBranchName("m-87ef6ab0");
    expect(branch).toBe("stepvoke-u-m-87ef6ab0");
    expect(personIdFromManagedWorktreeBranch(branch)).toBe("m-87ef6ab0");
    expect(personIdFromManagedWorktreeBranch("main")).toBeNull();
    expect(personIdFromManagedWorktreeBranch("stepvoke-u-")).toBeNull();
  });
});

describe("worktree-env resolver（真实 git worktree 四步校验）", () => {
  it("worktree 内路径严格映射回源仓库；子路径映射到对应位置", async () => {
    const repo = await makeSourceRepo();
    const dataBaseDir = await mkdtempShared("worktree-env-wt-");
    const managedRoot = resolveManagedWorktreeRoot(dataBaseDir);
    const worktreeRoot = join(managedRoot, "a1b2", managedWorktreeDirectoryName(repo));
    await mkdir(join(managedRoot, "a1b2"), { recursive: true });
    git(repo, ["worktree", "add", "--detach", worktreeRoot]);

    const mapped = await resolveManagedWorktreeSourcePath(
      { workspacePath: worktreeRoot, dataBaseDir },
      fsAdapter,
    );
    expect(mapped?.replace(/\\/g, "/").toLowerCase()).toBe(repo.replace(/\\/g, "/").toLowerCase());

    // worktree 内子目录 → 源仓库中对应路径。
    await mkdir(join(worktreeRoot, "sub"), { recursive: true });
    const mappedSub = await resolveManagedWorktreeSourcePath(
      { workspacePath: join(worktreeRoot, "sub"), dataBaseDir },
      fsAdapter,
    );
    expect(mappedSub?.replace(/\\/g, "/").toLowerCase()).toBe(
      join(repo, "sub").replace(/\\/g, "/").toLowerCase(),
    );
  });

  it("任意目录判否；反链被破坏的 worktree 判否（fail closed to self）", async () => {
    const repo = await makeSourceRepo();
    const dataBaseDir = await mkdtempShared("worktree-env-bad-");
    const managedRoot = resolveManagedWorktreeRoot(dataBaseDir);

    // 受管布局外的普通目录判否。
    expect(
      await resolveManagedWorktreeSourcePath({ workspacePath: repo, dataBaseDir }, fsAdapter),
    ).toBeNull();

    // 反向链接被破坏（.git 指针指向不存在处）判否——不继承、不冒充。
    // 用合成目录构造（git 创建的 .git 指针文件在本机 tmp 卷上重写会撞 EPERM 锁，
    // 且反链破坏的判定只依赖指针内容本身，无需真实 worktree）。
    const brokenRoot = join(managedRoot, "a1b2", "broken");
    await mkdir(brokenRoot, { recursive: true });
    await writeFile(join(brokenRoot, ".git"), "gitdir: nowhere");
    expect(
      await resolveManagedWorktreeSourcePath({ workspacePath: brokenRoot, dataBaseDir }, fsAdapter),
    ).toBeNull();
  });
});
