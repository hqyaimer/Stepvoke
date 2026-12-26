import { TASK_GROUP_ADMISSIONS_SQL } from "#src/task-groups/migration-v6.js";
import { TASK_GROUP_PROJECT_BINDING_SQL } from "#src/task-groups/migration-v7.js";
import { OPS_PANEL_SCHEMA_SQL } from "#src/ops-panel/migration-v8.js";
import { OPS_PANEL_RECORDED_BY_SQL } from "#src/ops-panel/migration-v9.js";
import { PROGRESS_SCHEMA_SQL } from "#src/ops-panel/migration-v10.js";
import { OPS_PANEL_WORK_ITEMS_SCHEMA_SQL } from "#src/ops-panel/migration-v12.js";
import { PROJECT_ENV_SCHEMA_SQL } from "#src/project-env/migration-v13.js";
import { AGENT_FILES_SCHEMA_SQL } from "#src/agent-files/migration-v15.js";
import {
  BRAND_GROUP_PREFIX_RENAME_V2_CHECKSUM_INPUT,
  renameBrandGroupPrefixesV2,
} from "#src/task-groups/migration-v14.js";
import {
  scopeWorkerGroupIdsByProject,
  WORKER_GROUP_PROJECT_SCOPE_CHECKSUM_INPUT,
} from "#src/task-groups/migration-v17.js";
import {
  BRAND_GROUP_PREFIX_RENAME_CHECKSUM_INPUT,
  renameBrandGroupPrefixes,
} from "#src/task-groups/migration-v11.js";
import { basename, dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { databaseMigrationIdSchema, type DatabaseMigrationFacts } from "@stepvoke/shared";
import type { DatabaseSync } from "node:sqlite";
import {
  brandMigrationChecksumVariants,
  sqliteMigrations,
  type SqliteMigration,
} from "@stepvoke/shared/sqlite-migrations";
import {
  AUTOMATION_SCHEMA,
  OFF_PEAK_SCHEMA,
  TASK_INDEX_SCHEMA,
} from "#src/session/tasksDatabase/schema-v1.js";
import { importLegacyAutomationSelections } from "#src/session/tasksDatabase/provider-selection-v2.js";
import { OFFICIAL_GLM_SELECTION_MIGRATION_SQL } from "#src/session/tasksDatabase/official-glm-selection-v3.js";
import { CONTROLLER_REMOTE_SCHEMA_SQL } from "#src/session/tasksDatabase/controller-remote-schema-v4.js";
import {
  adoptSourceServerWorkspaceSchema,
  SOURCE_SERVER_SCHEMA_CHECKSUM_INPUT,
} from "#src/session/tasksDatabase/source-server-schema-v5.js";

// 冻结历史列声明，不能以实时 Repo/schema 代替，否则新版构建会改变已应用 checksum。
const columns = [
  ["tasks", "title_overridden", "INTEGER NOT NULL DEFAULT 0"],
  ["tasks", "last_unread_at", "INTEGER NOT NULL DEFAULT 0"],
  ["tasks", "searchable_text", "TEXT NOT NULL DEFAULT ''"],
  ["tasks", "cron_automation_id", "TEXT"],
  ["tasks", "off_peak_task_id", "TEXT"],
  ["automations", "target_task_id", "TEXT"],
  ["automations", "bot_delivery_target", "TEXT"],
  ["automations", "mode", "TEXT"],
  ["automations", "end_at", "INTEGER"],
  ["automations", "schedule_rule", "TEXT"],
  ["automations", "schedule_edited_by_user", "INTEGER NOT NULL DEFAULT 0"],
  ["automations", "thought_level", "TEXT"],
  ["automations", "model_selection", "TEXT"],
  ["automations", "scheduled_run_count", "INTEGER NOT NULL DEFAULT 0"],
  ["automation_runs", "model_selection", "TEXT"],
  ["off_peak_tasks", "thought_level", "TEXT"],
  ["off_peak_tasks", "model_selection", "TEXT"],
  ["off_peak_tasks", "history_deleted_at", "INTEGER"],
] as const;
const indexes = `
  CREATE INDEX IF NOT EXISTS idx_tasks_cron_automation ON tasks(cron_automation_id, updated_at DESC)
    WHERE cron_automation_id IS NOT NULL AND deleted=0;
  CREATE INDEX IF NOT EXISTS idx_tasks_off_peak_task ON tasks(off_peak_task_id, updated_at DESC)
    WHERE off_peak_task_id IS NOT NULL AND deleted=0;
  CREATE INDEX IF NOT EXISTS idx_automations_target_task ON automations(target_task_id) WHERE target_task_id IS NOT NULL;
`;
const terminalStatuses = "'completed','failed','cancelled'";
const activePredicate = `session_id IS NOT NULL AND status NOT IN (${terminalStatuses})`;
const boundIndex = `CREATE UNIQUE INDEX IF NOT EXISTS idx_off_peak_bound_active ON off_peak_tasks(workspace_key,session_id) WHERE ${activePredicate}`;
const executionColumns = [
  ["automations", "project_id"],
  ["automations", "host_id"],
  ["automations", "additional_directories"],
  ["off_peak_tasks", "project_id"],
  ["off_peak_tasks", "host_id"],
  ["off_peak_tasks", "additional_directories"],
] as const;

// 与 Agent 同样是库级串行事务，但不跨域依赖其具体 adapter。TS 转换使用冻结语义版本，
// 禁用 function.toString 哈希：Electron/SEA 打包会改变函数文本而非迁移语义。
const definitions = [
  {
    id: "0001_adopt_task_schema",
    touchedTables: [
      "tasks",
      "task_groups",
      "task_group_members",
      "task_group_view_node_orders",
      "task_group_workspace_bootstraps",
      "automations",
      "automation_runs",
      "off_peak_tasks",
    ],
    apply: adoptSchema,
    checksumInput: [
      TASK_INDEX_SCHEMA,
      AUTOMATION_SCHEMA,
      OFF_PEAK_SCHEMA,
      columns,
      indexes,
      boundIndex,
      "scheduled-count-backfill-v1",
    ],
  },
  {
    id: "0002_provider_selection",
    touchedTables: ["automations"],
    apply: importLegacyAutomationSelections,
    checksumInput: ["legacy-automation-selection-v1", "no-provider-for-legacy-off-peak-v1"],
  },
  {
    id: "0003_official_glm_selection",
    touchedTables: ["automations"],
    apply: (db: DatabaseSync) => db.exec(OFFICIAL_GLM_SELECTION_MIGRATION_SQL),
    checksumInput: [OFFICIAL_GLM_SELECTION_MIGRATION_SQL],
  },
  {
    id: "0004_project_execution_scopes",
    touchedTables: ["automations", "off_peak_tasks"],
    checksumInput: [executionColumns, "nullable-text-v1"],
    apply: (db: DatabaseSync) => {
      // 原因：调度器可独立打开 Repo，不能等待项目归属转换，也不能把新列写进上游冻结 schema。
      for (const [table, column] of executionColumns) {
        if (
          !db
            .prepare(`PRAGMA table_info(${table})`)
            .all()
            .some((entry) => entry.name === column)
        )
          db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT`);
      }
    },
  },
  {
    id: "0006_task_group_admissions",
    touchedTables: ["task_group_admissions"],
    checksumInput: [TASK_GROUP_ADMISSIONS_SQL],
    apply: (db: DatabaseSync) => db.exec(TASK_GROUP_ADMISSIONS_SQL),
  },
  {
    // 智能体绑定项目（Stepvoke 产品模型：项目 → 智能体 → 会话 三级组织）。
    // 列只增可空；数据回填走 TaskIndexRepo.initialize 的启动对账（项目表此时已就绪）。
    id: "0007_task_group_project_binding",
    touchedTables: ["task_groups"],
    checksumInput: [TASK_GROUP_PROJECT_BINDING_SQL],
    apply: (db: DatabaseSync) => db.exec(TASK_GROUP_PROJECT_BINDING_SQL),
  },
  {
    // 需求/审批/反馈面板条目表（2026-11-24 MVP，ops-panel 模块）：三 kind 同表 +
    // 判别列，串行唤醒队列状态（wakeup_state）与条目状态同落库（重启不丢）。
    id: "0008_ops_panel_entries",
    touchedTables: ["ops_panel_entries"],
    checksumInput: [OPS_PANEL_SCHEMA_SQL],
    apply: (db: DatabaseSync) => db.exec(OPS_PANEL_SCHEMA_SQL),
  },
  {
    // 录入与来源拆分（2026-11-24 用户裁决）：recorded_by 列 + 存量回填（author 即录入者）。
    id: "0009_ops_panel_recorded_by",
    touchedTables: ["ops_panel_entries"],
    checksumInput: [OPS_PANEL_RECORDED_BY_SQL],
    apply: (db: DatabaseSync) => db.exec(OPS_PANEL_RECORDED_BY_SQL),
  },
  {
    // 项目进度账本条目表（2026-11-25，specs/progress-ledger.md）：无状态机无唤醒，
    // master 原位维护（update/delete）；删除为软删（读路径过滤，UI 无痕）。
    id: "0010_progress_entries",
    touchedTables: ["progress_entries"],
    checksumInput: [PROGRESS_SCHEMA_SQL],
    apply: (db: DatabaseSync) => db.exec(PROGRESS_SCHEMA_SQL),
  },
  {
    // RobinRun→RobinDone 改名（2026-11-27，specs/rename-robindone-migration.md）：确定性分组 id
    // 前缀与系统组常量 id 改写。启动加载屏按本迁移 id 展示迁移进度；主智能体/worker 组自举
    // （INSERT OR IGNORE）在其后的启动对账里命中已改写行，不会重复建组。
    id: "0011_brand_group_prefix_rename",
    touchedTables: ["task_groups", "task_group_members", "task_group_view_node_orders"],
    checksumInput: [BRAND_GROUP_PREFIX_RENAME_CHECKSUM_INPUT],
    apply: renameBrandGroupPrefixes,
  },
  {
    // 面板 v2 重定位（2026-11-30，specs/requirements-approval-feedback-panel.md §5）：
    // 工作项新表 ops_panel_work_items（feedback/review 两 kind），存量 feedback 行搬入
    // （in_flight 归位 pending）；ops_panel_entries 旧表整表归档（requirement/approval
    // 行零改写保留，读路径不再触碰——新建表而非重建旧表的原因见 migration-v12.ts 注释）。
    id: "0012_ops_panel_work_items",
    touchedTables: ["ops_panel_work_items", "ops_panel_entries"],
    checksumInput: [OPS_PANEL_WORK_ITEMS_SCHEMA_SQL],
    apply: (db: DatabaseSync) => db.exec(OPS_PANEL_WORK_ITEMS_SCHEMA_SQL),
  },
  {
    // 项目环境变量表（2026-12-03，specs/project-env-vars.md §3.1）：按 project_id 分桶的
    // key-value 配置，机密值由服务层以 enc:v1: cipher 加密后落 value 列。触发器脚本经
    // envKeys 依赖声明消费（声明即契约）；表不落项目目录、不进模板包（不以文件存储裁决）。
    id: "0013_project_env_vars",
    touchedTables: ["project_env_vars"],
    checksumInput: [PROJECT_ENV_SCHEMA_SQL],
    apply: (db: DatabaseSync) => db.exec(PROJECT_ENV_SCHEMA_SQL),
  },
  {
    // RobinDone→Stepvoke 改名（2026-12-07，specs/rename-stepvoke-migration.md §3.4）：确定性
    // 分组 id 前缀第二次改写（0011 的 robinrun- → robindone- 之后，robindone- → stepvoke-）。
    // 0011 原样不动；范围在其三表之外补上被它遗漏的 task_group_workspace_bootstraps。
    id: "0014_brand_group_prefix_rename_2",
    touchedTables: [
      "task_groups",
      "task_group_members",
      "task_group_view_node_orders",
      "task_group_workspace_bootstraps",
    ],
    checksumInput: [BRAND_GROUP_PREFIX_RENAME_V2_CHECKSUM_INPUT],
    apply: renameBrandGroupPrefixesV2,
  },
  {
    // 共享面文件登记表（2026-12-13，specs/partner-agents.md §6）：agent_files 目录 +
    // modifiers 修改人子表。只存相对路径与元数据不存内容；对账轮 diff（§7）与未来
    // 隔离环境分发投影的计算面。启用面随合伙制项目（首个分管配置时回填扫描），
    // 单 master 项目零写入零变化。
    id: "0015_agent_files",
    touchedTables: ["agent_files", "agent_file_modifiers"],
    checksumInput: [AGENT_FILES_SCHEMA_SQL],
    apply: (db: DatabaseSync) => db.exec(AGENT_FILES_SCHEMA_SQL),
  },
  {
    // 成员环境根列（2026-12-15 批 4，specs/multi-user.md §8.1）：tasks.worktree_root 记录
    // 会话 cwd 指向的受管 worktree 环境根（写入面 = reserveCreatedTask 建会话时一次性落库；
    // NULL = 批 4 前主目录会话），删除守卫与用户环境列表按本列精确匹配。
    // 加列必须走本链运行时迁移且 PRAGMA 守卫幂等（同 0004 先例）：project-storage 的
    // addProjectSchema 只在 0005_projects apply（migrateProjects）时执行，存量库不会重跑，
    // 首刀把 ensure 放在那里对存量库永远不生效（真机实测成员侧 SELECT 报 no such column）；
    // TASK_PROJECT_COLUMNS 则是 0005_projects checksum 输入冻结面，同样不得加列。
    id: "0016_task_worktree_root",
    touchedTables: ["tasks"],
    checksumInput: ["task-worktree-root-v1"],
    apply: (db: DatabaseSync) => {
      if (
        !db
          .prepare("PRAGMA table_info(tasks)")
          .all()
          .some((entry) => entry.name === "worktree_root")
      )
        db.exec("ALTER TABLE tasks ADD COLUMN worktree_root TEXT");
      db.exec(
        "CREATE INDEX IF NOT EXISTS idx_tasks_worktree ON tasks(worktree_root) WHERE worktree_root IS NOT NULL",
      );
    },
  },
  {
    // worker 会话组织组 id 补项目维度（2026-12-23，specs/project-templates.md §9 导出目验）：
    // 旧形状 stepvoke-worker-<workerId> 无项目维度，模板「完整复制项目」原样带过 worker id，
    // 新项目物化时撞源项目同 id 组被守卫静默跳过。改写 stepvoke-worker-<projectId>-<workerId>
    // （mainAgent/partner 组既有模式）；worker 本体 id 不变，模板脚本 wkr-id 寻址不受影响。
    id: "0017_worker_group_project_scope",
    touchedTables: ["task_groups", "task_group_members", "task_group_view_node_orders"],
    checksumInput: [WORKER_GROUP_PROJECT_SCOPE_CHECKSUM_INPUT],
    apply: scopeWorkerGroupIdsByProject,
  },
] as const;

export type TasksDatabaseMigrationScope = "base" | "controller-remote" | "source-server";

interface TasksDatabaseMigrationOptions {
  scope?: TasksDatabaseMigrationScope;
  dbPath?: string;
  transactionOpen?: boolean;
  migration?: DatabaseMigrationFacts;
  onProgress?: (phase: "migrating" | "committing", migration: DatabaseMigrationFacts) => void;
}

function prepareMigrations(scope: TasksDatabaseMigrationScope) {
  // 两端专属表仍归同库账本协调，不会为另一端创建无关表。
  const migrations =
    scope === "base"
      ? definitions
      : scope === "controller-remote"
        ? [
            {
              id: "0004_controller_remote_identity",
              checksumInput: [CONTROLLER_REMOTE_SCHEMA_SQL],
              touchedTables: ["controller_remote_identity_migrations"],
              apply: (db: DatabaseSync) => db.exec(CONTROLLER_REMOTE_SCHEMA_SQL),
            },
          ]
        : [
            {
              id: "0005_source_server_workspace_schema",
              checksumInput: SOURCE_SERVER_SCHEMA_CHECKSUM_INPUT,
              touchedTables: [
                "workspace_alias",
                "workspace_migration_schema_version",
                "workspace_migration_ledger",
                "workspace_migration_conflicts",
                "workspace_migration_ledger_v2",
                "workspace_migration_conflicts_v2",
              ],
              apply: adoptSourceServerWorkspaceSchema,
            },
          ];
  return migrations.map((migration) => ({
    id: migration.id,
    appVersion: "3.12.0",
    sql: JSON.stringify(migration.checksumInput),
    touchedTables: migration.touchedTables,
    apply: migration.apply,
    checksum: createHash("sha256").update(JSON.stringify(migration.checksumInput)).digest("hex"),
  }));
}

export async function runTasksDatabaseMigrations(
  db: DatabaseSync,
  scopeOrOptions: string | TasksDatabaseMigrationOptions = "base",
) {
  const options: TasksDatabaseMigrationOptions =
    typeof scopeOrOptions === "string"
      ? ["base", "controller-remote", "source-server"].includes(scopeOrOptions)
        ? { scope: scopeOrOptions as TasksDatabaseMigrationScope }
        : { dbPath: scopeOrOptions }
      : scopeOrOptions;
  const scope = options.scope ?? "base";
  const migrations = prepareMigrations(scope);
  if (!options.transactionOpen && areTasksDatabaseMigrationsApplied(db, scope)) {
    // 全部已应用。只有账本与当前 checksum **逐项相等**才直接返回：存在品牌代际变体的行要继续走
    // runner，由它在事务内把账本 heal 到当前 checksum（调和只发生一次，见 isMigrationApplied）。
    const exact = migrations.every(({ id, checksum }) => readLedgerChecksum(db, id) === checksum);
    if (exact) return { applied: [], backupSkipped: false };
  }
  const facts = options.migration ?? {
    kind: inspectTasksMigrationKind(db, scope),
    executedCount: 0,
    committedCount: 0,
  };
  const path =
    options.dbPath ??
    String(
      db
        .prepare("pragma database_list")
        .all()
        .find((row) => row.name === "main")?.file ?? ":memory:",
    );
  const directory = dirname(path);
  const dataRoot = basename(directory) === "v2" ? dirname(directory) : directory;
  let currentMigrationId: string | undefined;
  try {
    const result = await sqliteMigrations.migrate(db, migrations, {
      database: "tasks_schema",
      journalTable: "tasks_schema_migration",
      backupDirectories: [join(dataRoot, "backup")],
      transactionOpen: options.transactionOpen,
      onBeforeApply: (id) => {
        currentMigrationId = id;
        if (facts.kind === "none") facts.kind = "upgrade";
        if (facts.lastAppliedMigrationId === undefined) {
          const baseline = db
            .prepare("SELECT id FROM tasks_schema_migration ORDER BY id DESC LIMIT 1")
            .get();
          facts.lastAppliedMigrationId = baseline
            ? databaseMigrationIdSchema.safeParse(baseline.id).data
            : null;
        }
        options.onProgress?.("migrating", { ...facts });
      },
      onApplied: () => {
        facts.executedCount++;
      },
      onCommitting: () => {
        if (facts.lastAppliedMigrationId === undefined) {
          const baseline = db
            .prepare("SELECT id FROM tasks_schema_migration ORDER BY id DESC LIMIT 1")
            .get();
          facts.lastAppliedMigrationId = baseline
            ? databaseMigrationIdSchema.safeParse(baseline.id).data
            : null;
        }
        options.onProgress?.("committing", { ...facts });
      },
    });
    facts.committedCount = facts.executedCount;
    return result;
  } catch (error) {
    if (error && typeof error === "object" && currentMigrationId)
      Object.assign(error, { migrationId: currentMigrationId });
    throw error;
  }
}

function isMigrationApplied(
  db: DatabaseSync,
  id: string,
  checksum: string,
  sql?: string,
): boolean {
  const applied = db.prepare("SELECT checksum FROM tasks_schema_migration WHERE id=?").get(id);
  if (!applied) return false;
  if (applied.checksum !== checksum) {
    // 改名读兼容（specs/rename-stepvoke-migration.md §4.1）：账本记的是迁移文本在**其他品牌代际**下
    // 的 checksum（2026-11-28 事故：sweep 误伤冻结迁移 SQL）时视为已应用，与共享 runner 的调和同规。
    // 上次只在 runner 与 CLI 预检接了调和，这里的逐字相等仍会把这类账本判成 checksum_mismatch，
    // 启动在进入 runner 之前就被预检拦死。本函数只读不 heal：heal 由 runTasksDatabaseMigrations
    // 在事务内交给 runner 完成。
    const reconciled =
      sql !== undefined &&
      brandMigrationChecksumVariants(sql).includes(String(applied.checksum));
    if (!reconciled)
      throw Object.assign(new Error(`Task database migration checksum mismatch: ${id}`), {
        kind: "checksum_mismatch",
        migrationId: id,
      });
  }
  return true;
}

function readLedgerChecksum(db: DatabaseSync, id: string): string | undefined {
  const row = db.prepare("SELECT checksum FROM tasks_schema_migration WHERE id=?").get(id);
  return row ? String(row.checksum) : undefined;
}

/** 交接只复用已完成初始化；每个新连接按冻结账本确认，替换/清空文件不能假 ready。 */
export function areTasksDatabaseMigrationsApplied(
  db: DatabaseSync,
  scope: TasksDatabaseMigrationScope = "base",
): boolean {
  if (
    !db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='tasks_schema_migration'")
      .get()
  )
    return false;
  return prepareMigrations(scope).every(({ id, checksum, sql }) =>
    isMigrationApplied(db, id, checksum, sql),
  );
}

/** 只读账本的展示预检，不授权执行；runner 拿锁后仍复查每一项。 */
export function inspectTasksMigrationKind(
  db: DatabaseSync,
  scope: TasksDatabaseMigrationScope = "base",
): DatabaseMigrationFacts["kind"] {
  const hasLedger = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='tasks_schema_migration'")
    .get();
  let pending = false;
  for (const { id, checksum, sql } of prepareMigrations(scope)) {
    if (!hasLedger || !isMigrationApplied(db, id, checksum, sql)) pending = true;
  }
  if (!pending) return "none";
  return db
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name NOT IN ('tasks_schema_migration', 'sqlite_sequence') LIMIT 1",
    )
    .get()
    ? "upgrade"
    : "initialize";
}

function adoptSchema(db: DatabaseSync): void {
  db.exec(TASK_INDEX_SCHEMA + AUTOMATION_SCHEMA + OFF_PEAK_SCHEMA);
  for (const [table, column, definition] of columns) {
    const existing = db.prepare(`PRAGMA table_info(${table})`).all();
    if (existing.some((entry) => entry.name === column)) continue;
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    if (table === "automations" && column === "scheduled_run_count") {
      db.exec("UPDATE automations SET scheduled_run_count=run_count");
    }
  }
  db.exec(indexes);
  // 沿用已裁决的旧重复绑定保留策略，但不再吞掉权限/语法/磁盘等真实 SQL 错误。
  const duplicate = db
    .prepare(`SELECT 1 FROM off_peak_tasks WHERE ${activePredicate}
    GROUP BY workspace_key, session_id HAVING count(*)>1 LIMIT 1`)
    .get();
  if (!duplicate) db.exec(boundIndex);
}
