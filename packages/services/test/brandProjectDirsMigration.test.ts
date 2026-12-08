// A2 项目工作区品牌目录迁移回归（specs/rename-stepvoke-migration.md §3.3）。
// 上一代实现里本模块保留了「双目录并存→删旧」分支（勘误只改了 A1/A0，A2 漏了）——无关进程
// 抢建 .stepvoke 占位后，项目真实的触发器注册表与 worker 编制会被删掉。锁定：
// ①就近迁移 + 更早代原地保留；②并存时目标让路、历史代恢复权威（永不删除）；
// ③单项目失败软失败继续；④只读打开 host 库取项目清单。
import { DatabaseSync } from "node:sqlite";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PROJECT_SCHEMA_SQL } from "#src/project-storage/schema.js";
import { migrateBrandProjectDirs } from "#src/project-storage/brand-project-dirs.js";

const dirs: string[] = [];
const HOST = "local";
function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), "brand-project-dirs-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function hostIndexWithRoots(roots: string[]): string {
  const base = scratch();
  const dbPath = join(base, "tasks-index.sqlite");
  const db = new DatabaseSync(dbPath);
  db.exec(PROJECT_SCHEMA_SQL);
  db.prepare("INSERT INTO hosts (host_id, kind) VALUES (?, 'local')").run(HOST);
  const insertProject = db.prepare(
    "INSERT INTO projects (project_id, host_id, name, name_overridden, position, created_at, updated_at, deleted) VALUES (?, ?, ?, 0, 0, ?, ?, 0)",
  );
  const insertRoot = db.prepare(
    "INSERT INTO project_roots (project_id, root_path, position, is_primary) VALUES (?, ?, 0, 1)",
  );
  roots.forEach((root, index) => {
    const projectId = `p-${index}`;
    insertProject.run(projectId, HOST, `project ${index}`, index + 1, index + 1);
    insertRoot.run(projectId, root);
  });
  db.close();
  return dbPath;
}

function seedBrandDir(root: string, name: string, marker: string): void {
  const triggers = join(root, name, "triggers");
  mkdirSync(triggers, { recursive: true });
  writeFileSync(join(triggers, "triggers.json"), marker);
}

describe("migrateBrandProjectDirs", () => {
  it("上一代 .robindone 迁移为 .stepvoke，触发器注册表随迁", () => {
    const root = scratch();
    seedBrandDir(root, ".robindone", "registry-v5");
    const result = migrateBrandProjectDirs(hostIndexWithRoots([root]));
    expect(result).toEqual({ migrated: 1, conflicts: 0, failed: 0 });
    expect(readFileSyncText(join(root, ".stepvoke", "triggers", "triggers.json"))).toBe(
      "registry-v5",
    );
    expect(existsSync(join(root, ".robindone"))).toBe(false);
  });

  it("≤v0.0.3 直升（只有 .robinrun）：一步到位；多代并存时更早代原地保留", () => {
    const a = scratch();
    seedBrandDir(a, ".robinrun", "oldest");
    const single = migrateBrandProjectDirs(hostIndexWithRoots([a]));
    expect(single.migrated).toBe(1);
    expect(readFileSyncText(join(a, ".stepvoke", "triggers", "triggers.json"))).toBe("oldest");

    const b = scratch();
    seedBrandDir(b, ".robinrun", "oldest");
    seedBrandDir(b, ".robindone", "newest");
    const multi = migrateBrandProjectDirs(hostIndexWithRoots([b]));
    expect(multi.migrated).toBe(1);
    expect(readFileSyncText(join(b, ".stepvoke", "triggers", "triggers.json"))).toBe("newest");
    expect(existsSync(join(b, ".robinrun", "triggers", "triggers.json"))).toBe(true);
  });

  it("并存：绝不删除——.stepvoke 让路保留，.robindone 恢复为权威", () => {
    const root = scratch();
    seedBrandDir(root, ".robindone", "real-user-data");
    seedBrandDir(root, ".stepvoke", "placeholder");
    const result = migrateBrandProjectDirs(hostIndexWithRoots([root]));
    expect(result.conflicts).toBe(1);
    // 权威 = 历史代数据
    expect(readFileSyncText(join(root, ".stepvoke", "triggers", "triggers.json"))).toBe(
      "real-user-data",
    );
    // 让路目录保留原内容（.stepvoke.conflict-*），不删除
    const aside = readdirSync(root).find((name) => name.startsWith(".stepvoke.conflict-"));
    expect(aside).toBeDefined();
    expect(readFileSyncText(join(root, aside!, "triggers", "triggers.json"))).toBe("placeholder");
    expect(existsSync(join(root, ".robindone"))).toBe(false);
  });

  it("清单中已消失的 root 不阻断循环：其余项目继续迁移", () => {
    // Windows 上无法确定性构造 rename 失败（只读属性/junction 都拦不住 rename），
    // 软失败分支由实现保证；这里锁定可确定性验证的部分——失效 root 被 existsSync
    // 过滤跳过，循环继续处理下一个项目（软失败语义的「不阻断」面）。
    const vanishedRoot = scratch();
    seedBrandDir(vanishedRoot, ".robindone", "data");
    rmSync(vanishedRoot, { recursive: true, force: true });
    const normalRoot = scratch();
    seedBrandDir(normalRoot, ".robindone", "data-2");
    const result = migrateBrandProjectDirs(hostIndexWithRoots([vanishedRoot, normalRoot]));
    expect(result).toEqual({ migrated: 1, conflicts: 0, failed: 0 });
    expect(readFileSyncText(join(normalRoot, ".stepvoke", "triggers", "triggers.json"))).toBe(
      "data-2",
    );
  });

  it("无品牌目录的项目跳过；库打不开时返回零结果", () => {
    const plain = scratch();
    mkdirSync(join(plain, "src"), { recursive: true });
    expect(migrateBrandProjectDirs(hostIndexWithRoots([plain]))).toEqual({
      migrated: 0,
      conflicts: 0,
      failed: 0,
    });
    expect(existsSync(join(plain, ".stepvoke"))).toBe(false);
    expect(migrateBrandProjectDirs(join(scratch(), "missing.sqlite"))).toEqual({
      migrated: 0,
      conflicts: 0,
      failed: 0,
    });
  });
});

function readFileSyncText(path: string): string {
  return readFileSync(path, "utf8");
}
