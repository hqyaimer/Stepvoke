import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import {
  type SessionFlowScanInput,
  type SessionFlowScanResult,
  type SessionFlowSessionRow,
  type SessionFlowToolPartRow,
  type SessionTaskType,
  type SessionFlowUserRow,
  type SessionFlowAssistantRow,
} from "@stepvoke/contracts";

/**
 * 消息流看板的源行聚合扫描（2026-12-09，specs/message-flow-board.md §4.2；记录式改判后
 * 本仓储仍保持纯读——首开全量构建与增量同步都经由这里取源行）。
 *
 * 三段 SQL 直扫会话库（读视图，零写入，不经会话投影/不冷恢复）：
 * 1. user 行（`metadata.systemStatus` 在场或 real_user）——跨会话投递/回复/触发器/用户输入；
 * 2. assistant 行精简投影（time_created + json_extract finish）——轮边界归并用；
 * 3. 三个跨会话工具的 part 行（ContactAgent/WaitReply/InterruptAgent）——连线起点。
 *
 * 事件派生在 bootstrap handler 完成（本仓储只做行扫描 + JSON 解析，保持纯数据职责）。
 * `metadata.systemStatus` 在 data JSON blob 内无索引——用 LIKE/json 预筛 + JS 解析命中行，
 * 时间窗先经 time_created 收窄扫描面（spec §4.2 的手段约定）。
 */

const SESSION_FILTER_SQL =
  "s.time_deleted is null and s.directory in (%DIR_VARIANTS%) and s.task_type in (%TASK_TYPES%)";

/**
 * directory 形态变体（2026-12-09 真机首验修复）：会话表 directory 落库的是 host 写入时
 * 的路径原样（Windows 实测为反斜杠 `E:\Project\...`），而 UI/host 侧 workspacePath 可能
 * 在任一环节被归一化成正斜杠——裸精确匹配会静默落空（看板首验空窗根因）。这里对查询
 * 值做「原样 + 斜杠互换」双变体 IN 匹配，两种形态都命中；不做更多猜测性归一化
 * （盘符大小写等）——出现真实证据再扩。
 */
function directoryVariants(directory: string): string[] {
  const swapped = directory.includes("\\")
    ? directory.replaceAll("\\", "/")
    : directory.replaceAll("/", "\\");
  return swapped === directory ? [directory] : [directory, swapped];
}

function sessionFilter(
  directory: string,
  taskTypes: readonly SessionTaskType[],
  sessionIds?: readonly string[],
): {
  clause: string;
  firstValues: SQLInputValue[];
} {
  const dirPlaceholders = directoryVariants(directory).map(() => "?").join(", ");
  const taskPlaceholders = taskTypes.map(() => "?").join(", ");
  const parts = [
    SESSION_FILTER_SQL.replace("%DIR_VARIANTS%", dirPlaceholders).replace(
      "%TASK_TYPES%",
      taskPlaceholders,
    ),
  ];
  const firstValues: SQLInputValue[] = [...directoryVariants(directory), ...taskTypes];
  if (sessionIds && sessionIds.length > 0) {
    // 触及会话精扫（2026-12-09 记录式改判 §4.2 步骤 3）：增量同步对触及会话做全历史
    // 重扫重算轮执行条；会话 id 全局唯一，与目录过滤 AND 双保险。
    const idPlaceholders = sessionIds.map(() => "?").join(", ");
    parts.push(`s.id in (${idPlaceholders})`);
    firstValues.push(...sessionIds);
  }
  return { clause: parts.join(" and "), firstValues };
}

function windowClauses(
  clauses: string[],
  values: SQLInputValue[],
  input: SessionFlowScanInput,
): void {
  if (input.fromMs !== undefined) {
    clauses.push("m.time_created >= ?");
    values.push(input.fromMs);
  }
  if (input.toMs !== undefined) {
    clauses.push("m.time_created < ?");
    values.push(input.toMs);
  }
}

function scanUserRows(db: DatabaseSync, input: SessionFlowScanInput): SessionFlowUserRow[] {
  const { clause, firstValues } = sessionFilter(input.directory, input.taskTypes, input.sessionIds);
  const clauses = [clause];
  const values: SQLInputValue[] = [...firstValues];
  // message 窗口列名固定为 m（part 扫描用独立别名，不共用本 helper）。
  windowClauses(clauses, values, input);
  // LIKE 预筛（spec §4.1 手段约定）：JSON.stringify 产物无空格，"role":"user" 是连续
  // 字串——先 like 收窄行集，json_extract 只对命中行跑（否则窗口内全部消息行都要
  // 逐行解析 JSON，全量模式下这是扫描慢的主因）。
  clauses.push(`m.data like '%\"role\":\"user\"%'`);
  clauses.push(`json_extract(m.data, '$.role') = 'user'`);
  const rows = db
    .prepare(
      `select m.id, m.session_id, m.time_created, m.data,
         (select json_extract(p.data, '$.text') from part p
          where p.message_id = m.id and json_extract(p.data, '$.type') = 'text'
          order by p.sequence asc limit 1) as first_text
       from message m
       join session s on s.id = m.session_id
       where ${clauses.join(" and ")}
       order by m.time_created asc, m.id asc`,
    )
    .all(...values) as Array<{
    id: string;
    session_id: string;
    time_created: number;
    data: string;
    first_text: string | null;
  }>;
  const parsed: SessionFlowUserRow[] = [];
  for (const row of rows) {
    try {
      parsed.push({
        messageId: row.id,
        sessionId: row.session_id,
        atMs: row.time_created,
        data: JSON.parse(row.data) as Record<string, unknown>,
        firstText: row.first_text ?? null,
      });
    } catch {
      // 病态行跳过（读宽容，不伪造）。
    }
  }
  return parsed;
}

function scanAssistantRows(db: DatabaseSync, input: SessionFlowScanInput): SessionFlowAssistantRow[] {
  const { clause, firstValues } = sessionFilter(input.directory, input.taskTypes, input.sessionIds);
  const clauses = [clause];
  const values: SQLInputValue[] = [...firstValues];
  windowClauses(clauses, values, input);
  // 精简投影：轮边界归并只需要时间与 finish，不解析整条 data（长会话行数可能很大）。
  // like 预筛同 scanUserRows：先收窄行集再 json_extract。last_text 供轮执行条摘要
  // （2026-12-10 真机反馈：执行条显示「最后一条有内容消息的开头文字」）——相关子查询
  // 走 part_message_sequence_idx 索引，assistant 行数量级可控。
  clauses.push(`m.data like '%\"role\":\"assistant\"%'`);
  const rows = db
    .prepare(
      `select m.session_id, m.time_created, json_extract(m.data, '$.finish') as finish,
         (select json_extract(p.data, '$.text') from part p
          where p.message_id = m.id and json_extract(p.data, '$.type') = 'text'
          order by p.sequence desc limit 1) as last_text
       from message m
       join session s on s.id = m.session_id
       where ${clauses.join(" and ")} and json_extract(m.data, '$.role') = 'assistant'
       order by m.time_created asc`,
    )
    .all(...values) as Array<{
    session_id: string;
    time_created: number;
    finish: string | null;
    last_text: string | null;
  }>;
  return rows.map((row) => ({
    sessionId: row.session_id,
    atMs: row.time_created,
    finish: row.finish ?? null,
    lastText: row.last_text ?? null,
  }));
}

const FLOW_TOOL_NAMES = ["ContactAgent", "WaitReply", "InterruptAgent"] as const;

function scanToolPartRows(db: DatabaseSync, input: SessionFlowScanInput): SessionFlowToolPartRow[] {
  const { clause, firstValues } = sessionFilter(input.directory, input.taskTypes, input.sessionIds);
  const clauses = [clause];
  const values: SQLInputValue[] = [...firstValues];
  if (input.fromMs !== undefined) {
    clauses.push("p.time_created >= ?");
    values.push(input.fromMs);
  }
  if (input.toMs !== undefined) {
    clauses.push("p.time_created < ?");
    values.push(input.toMs);
  }
  const toolMatch = FLOW_TOOL_NAMES.map(() => "?").join(", ");
  // like 预筛：三个工具名的连续字串（JSON.stringify 无空格）先收窄 part 行集。
  const toolLike = FLOW_TOOL_NAMES.map((t) => `p.data like '%\"tool\":\"${t}\"%'`).join(" or ");
  clauses.push(`(${toolLike})`);
  values.push(...FLOW_TOOL_NAMES);
  const rows = db
    .prepare(
      `select p.id as part_id, p.message_id, p.session_id, p.time_created, p.data from part p
       join session s on s.id = p.session_id
       where ${clauses.join(" and ")}
         and json_extract(p.data, '$.type') = 'tool'
         and json_extract(p.data, '$.tool') in (${toolMatch})
       order by p.time_created asc, p.message_id asc`,
    )
    .all(...values) as Array<{
    part_id: string;
    message_id: string;
    session_id: string;
    time_created: number;
    data: string;
  }>;
  const parsed: SessionFlowToolPartRow[] = [];
  for (const row of rows) {
    try {
      const data = JSON.parse(row.data) as Record<string, unknown>;
      const tool = data.tool;
      if (typeof tool !== "string") continue;
      parsed.push({
        partId: row.part_id,
        messageId: row.message_id,
        sessionId: row.session_id,
        atMs: row.time_created,
        tool,
        data,
      });
    } catch {
      // 病态行跳过（读宽容）。
    }
  }
  return parsed;
}

function scanSessionRows(db: DatabaseSync, input: SessionFlowScanInput): SessionFlowSessionRow[] {
  const { clause, firstValues } = sessionFilter(input.directory, input.taskTypes, input.sessionIds);
  const rows = db
    .prepare(
      `select s.id, s.title, s.task_type, s.worker_identity from session s
       where ${clause}
       order by s.time_created asc`,
    )
    .all(...firstValues) as Array<{
    id: string;
    title: string;
    task_type: string;
    worker_identity: string | null;
  }>;
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    taskType: row.task_type,
    workerIdentity: row.worker_identity,
  }));
}

/** 单入口：一次窗口的三段扫描（时间窗/会话过滤在每段 SQL 内收窄）。 */
export function scanFlowEvents(
  db: DatabaseSync,
  input: SessionFlowScanInput,
): SessionFlowScanResult {
  return {
    userRows: scanUserRows(db, input),
    assistantRows: scanAssistantRows(db, input),
    toolPartRows: scanToolPartRows(db, input),
    sessionRows: scanSessionRows(db, input),
  };
}
