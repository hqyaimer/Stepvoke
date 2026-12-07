/**
 * 0013 迁移 SQL（2026-12-03，specs/project-env-vars.md §3.1）：中央库 `project_env_vars`
 * 表——按 project_id 分桶的项目级环境变量。机密值由服务层以 `enc:v1:` cipher 加密后落
 * value 列（表内不感知加密格式）；表不落项目目录、不进模板包（不以文件形式存储裁决）。
 */
export const PROJECT_ENV_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS project_env_vars (
    project_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL DEFAULT '',
    is_secret INTEGER NOT NULL DEFAULT 0,
    description TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    updated_by TEXT NOT NULL DEFAULT 'user',
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (project_id, key)
  );
`;
