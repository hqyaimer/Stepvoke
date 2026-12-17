/**
 * 0015 迁移 SQL（2026-12-13，specs/partner-agents.md §6）：中央库 `agent_files` 登记表
 * + `agent_file_modifiers` 修改人子表——共享面文件的**目录（manifest）**，只存相对路径
 * 与元数据，永不存文件内容（用户裁决「不是文件存表里，只存文件相对路径就行」）。
 * 对账轮 diff 查询面（updated_at 水位）与未来用户隔离环境的分发投影都以本表为计算面；
 * 与 project_env_vars（0013）同构：中央库、项目分桶、内容在别处。
 *
 * - file_id 为主键：改名/移动只更新 rel_path，条目 id 与修改历史不断（用户裁决
 *   「文件名或路径发生变化也应更新条目」）。
 * - (project_id, rel_path) 部分唯一索引仅约束 active 行：墓碑行让位给同路径新条目，
 *   删除→重建路径不撞唯一约束。
 * - modifiers 子表 PK = (file_id, person_id, writer)：同人经不同写入者各留一行
 *   （追加语义，不 UPDATE）；可见性按 personId 并集消费。
 * - allowed_users 落 JSON 文本列（手动设置的可访问人列表）。
 */
export const AGENT_FILES_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS agent_files (
    file_id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    rel_path TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'other',
    domain TEXT,
    creator TEXT NOT NULL,
    creator_writer TEXT NOT NULL DEFAULT 'user',
    allowed_users TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    content_hash TEXT,
    size INTEGER,
    mtime INTEGER,
    status TEXT NOT NULL DEFAULT 'active',
    PRIMARY KEY (file_id)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_files_active_path
    ON agent_files(project_id, rel_path) WHERE status = 'active';
  CREATE INDEX IF NOT EXISTS idx_agent_files_diff
    ON agent_files(project_id, updated_at);
  CREATE TABLE IF NOT EXISTS agent_file_modifiers (
    file_id TEXT NOT NULL,
    person_id TEXT NOT NULL,
    writer TEXT NOT NULL DEFAULT 'user',
    written_at INTEGER NOT NULL,
    PRIMARY KEY (file_id, person_id, writer)
  );
  CREATE INDEX IF NOT EXISTS idx_agent_file_modifiers_person
    ON agent_file_modifiers(person_id);
`;
