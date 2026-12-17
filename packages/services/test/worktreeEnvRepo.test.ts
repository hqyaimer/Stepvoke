import { execFileSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  deriveManagedWorktreeBucket,
  managedWorktreeBranchName,
  managedWorktreeDirectoryName,
  resolveManagedWorktreeRoot,
} from "@stepvoke/shared/worktree-env";
import { createWorktreeEnvService } from "#src/worktree-env/worktreeEnvService.js";
import { createWorktreeRepo } from "#src/worktree-env/worktreeRepo.js";

// 清理登记必须存 thunk（push 当刻即执行的 rm 会与测试体赛跑，见 modelPresetResolution 同注）。
const cleanup: Array<() => Promise<void>> = [];
afterAll(async () => {
  for (const dispose of cleanup) await dispose().catch(() => {});
});

function git(cwd: string, args: string[]): string {
  return execFileSync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args],
    { cwd, stdio: "pipe", encoding: "utf8" },
  );
}

interface Fixture {
  home: string;
  repo: string;
  dataBaseDir: string;
  worktreeRoot: string;
}

async function makeFixture(name: string): Promise<Fixture> {
  const { mkdtemp } = await import("node:fs/promises");
  const home = await mkdtemp(join(tmpdir(), `worktree-env-${name}-`));
  cleanup.push(() => rm(home, { recursive: true, force: true }));
  const dataBaseDir = join(home, "data");
  const repo = join(home, "ws", "repo");
  await mkdir(repo, { recursive: true });
  git(repo, ["init", "-q"]);
  await writeFile(join(repo, "tracked.txt"), "v1\n");
  git(repo, ["add", "tracked.txt"]);
  git(repo, ["commit", "-q", "-m", "init"]);
  const bucket = deriveManagedWorktreeBucket("m-87ef6ab0", repo);
  const worktreeRoot = join(
    resolveManagedWorktreeRoot(dataBaseDir),
    bucket,
    managedWorktreeDirectoryName(repo),
  );
  return { home, repo, dataBaseDir, worktreeRoot };
}

const PERSON_ID = "m-87ef6ab0";

describe("worktree-env repo（真实 git 全链）", () => {
  it("create：检出 + 建分支 + cwd 正确；.worktreeinclude 最小拷贝生效", async () => {
    const f = await makeFixture("create");
    // 拷贝规则 = 被忽略 ∧ 被清单列出（交集，§3.4/§8.1）：.gitignore 令其被忽略、清单列出它。
    // 两个清单文件本身进提交——worktree 检出 .gitignore 后，拷贝来的 secret.env 才是被忽略态。
    await writeFile(join(f.repo, ".gitignore"), "secret.env\n");
    await writeFile(join(f.repo, ".worktreeinclude"), "secret.env\n");
    await writeFile(join(f.repo, "secret.env"), "TOKEN=1\n");
    git(f.repo, ["add", ".gitignore", ".worktreeinclude"]);
    git(f.repo, ["commit", "-q", "-m", "include lists"]);
    const repo = createWorktreeRepo({ dataBaseDir: f.dataBaseDir });

    const created = await repo.create({ sourceRoot: f.repo, personId: PERSON_ID });
    expect(created.worktreeRoot.replace(/\\/g, "/").toLowerCase()).toBe(
      f.worktreeRoot.replace(/\\/g, "/").toLowerCase(),
    );
    expect(created.branchName).toBe(managedWorktreeBranchName(PERSON_ID));
    expect(created.copiedFiles).toBe(1);
    const { readFile } = await import("node:fs/promises");
    expect(await readFile(join(created.worktreeRoot, "secret.env"), "utf8")).toBe("TOKEN=1\n");

    const branchList = git(f.repo, ["branch", "--list", created.branchName]).trim();
    expect(branchList).toContain(managedWorktreeBranchName(PERSON_ID));
    expect(await repo.isDirty(created.worktreeRoot)).toBe(false);
  });

  it("remove：目录清空 + 分支保留；再 create 从分支恢复成员历史", async () => {
    const f = await makeFixture("remove");
    const repo = createWorktreeRepo({ dataBaseDir: f.dataBaseDir });
    const created = await repo.create({ sourceRoot: f.repo, personId: PERSON_ID });

    // 成员在环境里做一次提交（未推送）。
    await writeFile(join(created.worktreeRoot, "member.txt"), "member work\n");
    git(created.worktreeRoot, ["add", "member.txt"]);
    git(created.worktreeRoot, ["commit", "-q", "-m", "member work"]);

    await repo.remove(f.repo, created.worktreeRoot);
    const { stat } = await import("node:fs/promises");
    expect(await stat(created.worktreeRoot).catch(() => null)).toBeNull();
    // 成员分支保留（§8.2 第 3 条裁决：成员分支不删除）。
    expect(await repo.branchExists(f.repo, created.branchName)).toBe(true);

    // 重建环境从成员分支检出——成员提交历史延续（可追溯）。
    const restored = await repo.create({ sourceRoot: f.repo, personId: PERSON_ID });
    const log = git(restored.worktreeRoot, ["log", "--oneline"]).trim();
    expect(log).toContain("member work");
  });

  it("listWorktrees：成员环境在册；主 checkout 不混入", async () => {
    const f = await makeFixture("list");
    const repo = createWorktreeRepo({ dataBaseDir: f.dataBaseDir });
    const created = await repo.create({ sourceRoot: f.repo, personId: PERSON_ID });
    const list = await repo.listWorktrees(f.repo);
    expect(list).toHaveLength(1);
    expect(list[0]?.path.replace(/\\/g, "/").toLowerCase()).toBe(
      created.worktreeRoot.replace(/\\/g, "/").toLowerCase(),
    );
    expect(list[0]?.branchName).toBe(managedWorktreeBranchName(PERSON_ID));
  });
});

describe("worktree-env service（编排与守卫）", () => {
  it("ensureEnvironment：首建 reused=false，二调 reused=true（确定性复用）", async () => {
    const f = await makeFixture("ensure");
    const service = createWorktreeEnvService({
      repo: createWorktreeRepo({ dataBaseDir: f.dataBaseDir }),
      dataBaseDir: f.dataBaseDir,
    });
    const first = await service.ensureEnvironment({ personId: PERSON_ID, projectPath: f.repo });
    expect(first.reused).toBe(false);
    const second = await service.ensureEnvironment({ personId: PERSON_ID, projectPath: f.repo });
    expect(second.reused).toBe(true);
    expect(second.worktreeRoot.replace(/\\/g, "/").toLowerCase()).toBe(
      first.worktreeRoot.replace(/\\/g, "/").toLowerCase(),
    );
  });

  it("removeEnvironment：忙会话守卫拒绝；未提交改动拒绝（force 例外）", async () => {
    const f = await makeFixture("guard");
    const service = createWorktreeEnvService({
      repo: createWorktreeRepo({ dataBaseDir: f.dataBaseDir }),
      dataBaseDir: f.dataBaseDir,
      checkBusySessions: async (directory) =>
        directory.toLowerCase() === f.worktreeRoot.toLowerCase() ? ["sess_busy01"] : [],
    });
    const ensured = await service.ensureEnvironment({ personId: PERSON_ID, projectPath: f.repo });

    await expect(
      service.removeEnvironment({ personId: PERSON_ID, projectPath: f.repo }),
    ).rejects.toMatchObject({ code: "worktree-in-use" });

    // 忙守卫放行后：干净环境可直接删；有未提交改动需 force。
    const lenient = createWorktreeEnvService({
      repo: createWorktreeRepo({ dataBaseDir: f.dataBaseDir }),
      dataBaseDir: f.dataBaseDir,
    });
    await lenient.removeEnvironment({ personId: PERSON_ID, projectPath: f.repo });
    const again = await lenient.ensureEnvironment({ personId: PERSON_ID, projectPath: f.repo });
    await writeFile(join(again.worktreeRoot, "tracked.txt"), "dirty\n");
    await expect(
      lenient.removeEnvironment({ personId: PERSON_ID, projectPath: f.repo }),
    ).rejects.toMatchObject({ code: "worktree-dirty" });
    await lenient.removeEnvironment({ personId: PERSON_ID, projectPath: f.repo, force: true });
    expect(ensured.worktreeRoot.length).toBeGreaterThan(0);
  });

  it("resolveSourcePath：worktree 内路径映射回源仓库；环境外路径 null", async () => {
    const f = await makeFixture("resolve");
    const service = createWorktreeEnvService({
      repo: createWorktreeRepo({ dataBaseDir: f.dataBaseDir }),
      dataBaseDir: f.dataBaseDir,
    });
    const ensured = await service.ensureEnvironment({ personId: PERSON_ID, projectPath: f.repo });
    const mapped = await service.resolveSourcePath(join(ensured.worktreeRoot, "tracked.txt"));
    expect(mapped?.replace(/\\/g, "/").toLowerCase()).toBe(
      join(f.repo, "tracked.txt").replace(/\\/g, "/").toLowerCase(),
    );
    expect(await service.resolveSourcePath(f.repo)).toBeNull();
  });

  // 2026-12-15 用户裁决「系统自动初始化 git」：非 git 目录首连自动 init + 预置
  // .gitignore（.stepvoke/）+ 全量首提（内联身份），成员环境零手工准备落地。
  it("非 git 项目 ensureEnvironment 自动初始化后建环境；幂等可重入", async () => {
    const { mkdtemp } = await import("node:fs/promises");
    const home = await mkdtemp(join(tmpdir(), "worktree-env-autoinit-"));
    cleanup.push(() => rm(home, { recursive: true, force: true }));
    const plain = join(home, "plain");
    await mkdir(plain, { recursive: true });
    await writeFile(join(plain, "ops-notes.md"), "运营素材");
    const service = createWorktreeEnvService({
      repo: createWorktreeRepo({ dataBaseDir: home }),
      dataBaseDir: home,
    });
    const ensured = await service.ensureEnvironment({
      personId: PERSON_ID,
      projectPath: plain,
    });
    expect(ensured.reused).toBe(false);
    // 源仓库已被初始化：gitignore 预置 .stepvoke/、文件入库、HEAD 存在。
    const gitignore = await readFile(join(plain, ".gitignore"), "utf8");
    expect(gitignore.split(/\r?\n/).some((line) => line.trim() === ".stepvoke/")).toBe(true);
    git(plain, ["rev-parse", "--quiet", "--verify", "HEAD"]);
    const status = git(plain, ["status", "--porcelain"]).trim();
    expect(status).toBe(""); // 全量首提后工作区干净。
    // 幂等：二次 ensure 走复用，仓库不重复初始化（首提交仍只有一个）。
    const second = await service.ensureEnvironment({
      personId: PERSON_ID,
      projectPath: plain,
    });
    expect(second.reused).toBe(true);
    const logCount = git(plain, ["rev-list", "--count", "HEAD"]).trim();
    expect(logCount).toBe("1");
  });

  it("git 缺失 → git-missing 明确指引（打包内置 Git 前的用户面兜底）", async () => {
    const { mkdtemp } = await import("node:fs/promises");
    const home = await mkdtemp(join(tmpdir(), "worktree-env-nogitbin-"));
    cleanup.push(() => rm(home, { recursive: true, force: true }));
    const plain = join(home, "plain");
    await mkdir(plain, { recursive: true });
    const repo = createWorktreeRepo({
      dataBaseDir: home,
      commandProvider: {
        resolveGitBinary: async () => null,
        run: () => {
          throw new Error("Git binary is not available");
        },
      } as never,
    });
    const service = createWorktreeEnvService({ repo, dataBaseDir: home });
    await expect(
      service.ensureEnvironment({ personId: PERSON_ID, projectPath: plain }),
    ).rejects.toThrow(/安装 Git/);
  });
});
