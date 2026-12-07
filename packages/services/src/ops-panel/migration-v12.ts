// 冻结 0012 的只增 SQL；后续结构调整必须追加迁移，不能跟随运行 Repo 修改 checksum。
// （同 migration-v8.ts 惯例：迁移 SQL 是历史事实，Repo 运行时 schema 不回写这里。）

/**
 * 0012（2026-11-30 面板 v2 重定位，specs/requirements-approval-feedback-panel.md §5）：
 * 面板工作项新表 ops_panel_work_items（kind 收紧为 feedback/review），取代 0008 的
 * ops_panel_entries（v1 三 kind：requirement/approval/feedback）。
 *
 * 不重建旧表而另起新表的原因（spec 备忘）：db:schema:check 的 assertAdditiveSchema
 * 拒绝 CHECK 约束变更——kind 词表收窄必须重建表改 CHECK，会卡只增契约；新表纯只增、
 * 旧表冻结零改写（requirement/approval 行原样归档可追溯，也不碰冻结迁移 SQL）。
 *
 * 数据搬迁：存量 feedback 行原样搬入新表（id/seq/时间戳保留——FBK 编号连续，会话里
 * 可能引用过）；in_flight 归位 pending（唤醒未完成，升级后挂载恢复重派发，同 0008
 * 时代的 resetInFlightToPending 语义）。requirement/approval 行留在旧表不再读取。
 *
 * 列沿 v1 工作项形态 + items（TEXT，JSON 数组：审核内容项与逐项判定；feedback 恒
 * NULL）。状态约束在应用层按 kind 校验（shared ops-panel schema），SQL 只锁
 * kind/wakeup_state 词表。
 */
export const OPS_PANEL_WORK_ITEMS_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS ops_panel_work_items (
  workspace_key TEXT NOT NULL,
  id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('feedback','review')),
  seq INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  author TEXT NOT NULL,
  recorded_by TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  note TEXT,
  items TEXT,
  wakeup_state TEXT NOT NULL DEFAULT 'none' CHECK (wakeup_state IN ('none','pending','in_flight','released')),
  links TEXT,
  acknowledged_at INTEGER,
  decided_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (workspace_key, id)
);
CREATE INDEX IF NOT EXISTS idx_ops_panel_work_items_listing
  ON ops_panel_work_items (workspace_key, kind, created_at ASC);
INSERT INTO ops_panel_work_items (
  workspace_key, id, kind, seq, title, body, author, recorded_by, status,
  note, items, wakeup_state, links, acknowledged_at, decided_at, created_at, updated_at
)
SELECT
  workspace_key, id, 'feedback', seq, title, body, author, recorded_by, status,
  note, NULL,
  CASE WHEN wakeup_state IN ('pending','in_flight') THEN 'pending' ELSE wakeup_state END,
  links, acknowledged_at, decided_at, created_at, updated_at
FROM ops_panel_entries WHERE kind = 'feedback';
`;
