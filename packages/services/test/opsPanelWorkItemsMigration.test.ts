// 0012 面板 v2 迁移回归（2026-11-30 重定位，specs/requirements-approval-feedback-panel.md §5）：
// 工作项新表 ops_panel_work_items（feedback/review 两 kind）——存量 feedback 行原样搬入
// （id/seq/时间戳保留，FBK 编号连续）、in_flight 归位 pending（升级后挂载恢复重派发）；
// ops_panel_entries 旧表整表归档零改写（requirement/approval 行保留可追溯），迁移后
// Repo 读路径只见新表数据。
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { OPS_PANEL_SCHEMA_SQL } from "#src/ops-panel/migration-v8.js";
import { OPS_PANEL_RECORDED_BY_SQL } from "#src/ops-panel/migration-v9.js";
import { OPS_PANEL_WORK_ITEMS_SCHEMA_SQL } from "#src/ops-panel/migration-v12.js";

const WORKSPACE = "E:\\ws\\ops-migration";

/** v1 时代的旧表（0008+0009 冻结 SQL）+ 三 kind 存量行。 */
function newLegacyDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(OPS_PANEL_SCHEMA_SQL);
  db.exec(OPS_PANEL_RECORDED_BY_SQL);
  const insert = db.prepare(
    `INSERT INTO ops_panel_entries (
      workspace_key, id, kind, seq, title, body, author, recorded_by, status,
      outcome, note, wakeup_state, links, acknowledged_at, decided_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
  );
  // v1 需求（归档保留，不再读取）。
  insert.run(
    WORKSPACE, "REQ-0001", "requirement", 1, "面板加导出", "希望支持导出",
    "user", "master", "disposed", "accepted", "进入排期", "released",
    null, null, 1000, 2000,
  );
  // v1 审批（归档保留；判定后 master 未 ack——旧队列义务随归档终止）。
  insert.run(
    WORKSPACE, "APP-0001", "approval", 1, "尝试新方向", "优化建议",
    "master", "master", "approved", null, null, "in_flight",
    1700000000000, 1700000001000, 1700000000000, 1700000002000,
  );
  // v1 反馈 A（已处理，released）。
  insert.run(
    WORKSPACE, "FBK-0001", "feedback", 1, "文档滞后", "触发器文档与实现不一致",
    "worker:wkr-dev", "worker:wkr-dev", "processed", null, "已修复", "released",
    null, 1700000100000, 1700000000000, 1700000100000,
  );
  // v1 反馈 B（在途唤醒被升级打断 → 归位 pending，升级后重派发）。
  insert.run(
    WORKSPACE, "FBK-0002", "feedback", 2, "配额提示文案", "提示不够醒目",
    "worker:wkr-ops", "worker:wkr-ops", "submitted", null, null, "in_flight",
    null, null, 1700000200000, 1700000200000,
  );
  // v1 反馈 C（排队中 → 保持 pending）。
  insert.run(
    WORKSPACE, "FBK-0003", "feedback", 3, "另一个反馈", "b",
    "worker:wkr-dev", "worker:wkr-dev", "submitted", null, null, "pending",
    null, null, 1700000300000, 1700000300000,
  );
  return db;
}

describe("ops_panel_work_items migration (0012)", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = newLegacyDb();
    db.exec(OPS_PANEL_WORK_ITEMS_SCHEMA_SQL);
  });

  it("存量 feedback 行搬入新表：id/seq/时间戳原样，in_flight 归位 pending", () => {
    const rows = db
      .prepare("SELECT * FROM ops_panel_work_items WHERE workspace_key = ? ORDER BY seq")
      .all(WORKSPACE) as Array<Record<string, unknown>>;
    // 只搬 feedback：三条。
    expect(rows).toHaveLength(3);
    const [fbk1, fbk2, fbk3] = rows as Array<{
      id: string;
      kind: string;
      seq: number;
      status: string;
      wakeup_state: string;
      created_at: number;
      decided_at: number | null;
      items: string | null;
    }>;
    expect(fbk1).toMatchObject({ id: "FBK-0001", kind: "feedback", seq: 1, status: "processed", wakeup_state: "released" });
    expect(fbk2).toMatchObject({ id: "FBK-0002", kind: "feedback", seq: 2, status: "submitted", wakeup_state: "pending" });
    expect(fbk3).toMatchObject({ id: "FBK-0003", kind: "feedback", seq: 3, status: "submitted", wakeup_state: "pending" });
    // 时间戳原样（编号连续性与时间线不漂移）。
    expect(fbk1.created_at).toBe(1700000000000);
    expect(fbk1.decided_at).toBe(1700000100000);
    // feedback 行 items 恒 NULL。
    expect(fbk1.items).toBeNull();
  });

  it("旧表整表归档零改写：requirement/approval 行原样保留（含队列状态）", () => {
    const legacy = db
      .prepare("SELECT id, kind, status, outcome, wakeup_state, acknowledged_at FROM ops_panel_entries WHERE workspace_key = ? ORDER BY id")
      .all(WORKSPACE) as Array<Record<string, unknown>>;
    expect(legacy).toHaveLength(5);
    expect(legacy[0]).toMatchObject({ id: "APP-0001", kind: "approval", status: "approved", wakeup_state: "in_flight", acknowledged_at: 1700000000000 });
    expect(legacy[1]).toMatchObject({ id: "FBK-0001", kind: "feedback", status: "processed" });
    expect(legacy[4]).toMatchObject({ id: "REQ-0001", kind: "requirement", status: "disposed", outcome: "accepted" });
  });

  it("新表 kind CHECK 拒绝 v1 词表（requirement/approval 不再可写）", () => {
    const insert = db.prepare(
      "INSERT INTO ops_panel_work_items (workspace_key, id, kind, seq, title, body, author, recorded_by, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    );
    expect(() =>
      insert.run(WORKSPACE, "APP-0002", "approval", 1, "t", "b", "master", "master", "pending_review", 1, 1),
    ).toThrow();
    expect(() =>
      insert.run(WORKSPACE, "REV-0001", "review", 1, "t", "b", "master", "master", "pending_review", 1, 1),
    ).not.toThrow();
  });

  it("kind 词表收紧为 feedback/review（新表冻结 SQL 契约）", () => {
    const sql = (db.prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND name='ops_panel_work_items'").get() as { sql: string }).sql;
    expect(sql).toContain("kind IN ('feedback','review')");
    expect(sql).toContain("items TEXT");
  });
});
