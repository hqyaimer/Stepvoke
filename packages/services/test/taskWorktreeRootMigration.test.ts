// 0016_task_worktree_root 回归（2026-12-15 批 4 真机二连实测教训，specs/multi-user.md §8.1）。
// tasks.worktree_root 的加列只能走本链运行时迁移：project-storage 的 addProjectSchema
// 只在 0005_projects apply（migrateProjects）时执行，存量库不会重跑——首刀把 ensure 放在
// 那里对存量库永远不生效（成员侧 SELECT 报 no such column）；TASK_PROJECT_COLUMNS 又是
// 0005_projects checksum 输入冻结面，不得加列。本测试锁定：①链上含 0016 且新库即补齐
// 列与部分索引；②存量库（迁移后删列删账本行的旧形态）重跑能补列、行数据无损、幂等。
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runTasksDatabaseMigrations } from "#src/session/tasksDatabase/migrations.js";

const dirs: string[] = [];
function scratchDb(): DatabaseSync {
  const dir = mkdtempSync(join(tmpdir(), "task-worktree-root-migration-"));
  dirs.push(dir);
  return new DatabaseSync(join(dir, "tasks-index.sqlite"));
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function hasWorktreeRootColumn(db: DatabaseSync): boolean {
  return db
    .prepare("PRAGMA table_info(tasks)")
    .all()
    .some((column) => column.name === "worktree_root");
}

describe("0016_task_worktree_root", () => {
  it("新库迁移后补齐 worktree_root 列与部分索引", async () => {
    const db = scratchDb();
    try {
      const result = await runTasksDatabaseMigrations(db, "base");
      expect(result.applied).toContain("0016_task_worktree_root");
      expect(hasWorktreeRootColumn(db)).toBe(true);
      expect(
        db.prepare("SELECT name FROM sqlite_master WHERE name='idx_tasks_worktree'").get(),
      ).toBeTruthy();
    } finally {
      db.close();
    }
  });

  it("存量库（缺列旧形态）重跑补列、行数据无损且幂等", async () => {
    const db = scratchDb();
    try {
      await runTasksDatabaseMigrations(db, "base");
      db.prepare(
        "INSERT INTO tasks (workspace_key, workspace_path, task_id, title, mode, created_at, updated_at, meta_json) VALUES (?,?,?,?,?,?,?,?)",
      ).run("k", "C:/proj", "sess_legacy", "你好", "regular", 1, 1, "{}");
      // 模拟 0016 缺席的存量库：删部分索引、删列、删账本行，回到 0015 为止的旧形态。
      db.exec("DROP INDEX IF EXISTS idx_tasks_worktree");
      db.exec("ALTER TABLE tasks DROP COLUMN worktree_root");
      db.prepare("DELETE FROM tasks_schema_migration WHERE id='0016_task_worktree_root'").run();
      expect(hasWorktreeRootColumn(db)).toBe(false);

      const result = await runTasksDatabaseMigrations(db, "base");
      expect(result.applied).toEqual(["0016_task_worktree_root"]);
      expect(hasWorktreeRootColumn(db)).toBe(true);
      expect(
        db.prepare("SELECT task_id, title FROM tasks WHERE task_id='sess_legacy'").get(),
      ).toEqual({ task_id: "sess_legacy", title: "你好" });
      // 幂等：账本齐后二次调用零 apply。
      const second = await runTasksDatabaseMigrations(db, "base");
      expect(second.applied).toHaveLength(0);
    } finally {
      db.close();
    }
  });
});
