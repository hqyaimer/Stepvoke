import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type {
  SessionFlowBoardEventRow,
  SessionFlowBoardMetaRow,
  SessionFlowBoardSnapshot,
  SessionFlowBoardSessionRow,
  SessionFlowBoardWriteInput,
  SessionId,
} from "@stepvoke/contracts";

/**
 * 消息流看板派生记录仓储（2026-12-09 记录式改判，specs/message-flow-board.md §4）。
 *
 * 首开全量构建落库、后续读板 + 水位增量同步。三张 flow_board_* 表都是纯派生物（0027
 * 迁移建表），事实源永远是会话库本身——本仓储只做账目/快照/清理三个数据面原语，事件
 * 内容的派生与版本裁决在 bootstrap（保持与 flow-events.ts 同样的纯数据职责切分）。
 */

/** 目录键归一化：反斜杠形态归一为正斜杠（读写同键，斜杠互换形态不产生重复构建）。
 * 不做大小写折叠——与扫描侧 directoryVariants 同口径，出现真实证据再扩。 */
function directoryKey(directory: string): string {
  return directory.includes("\\") ? directory.replaceAll("\\", "/") : directory;
}

interface WorkspaceMetaDbRow {
  directory: string;
  derivation_version: number;
  watermark_ms: number;
  built_at_ms: number;
}

interface EventDbRow {
  event_id: string;
  kind: string;
  session_id: string;
  at_ms: number;
  payload_json: string;
}

interface SessionDbRow {
  session_id: string;
  title: string | null;
  lane_json: string;
}

function metaFromDbRow(row: WorkspaceMetaDbRow): SessionFlowBoardMetaRow {
  return {
    directory: row.directory,
    derivationVersion: row.derivation_version,
    watermarkMs: row.watermark_ms,
    builtAtMs: row.built_at_ms,
  };
}

function eventFromDbRow(row: EventDbRow): SessionFlowBoardEventRow {
  return {
    id: row.event_id,
    kind: row.kind,
    sessionId: row.session_id,
    atMs: row.at_ms,
    payloadJson: row.payload_json,
  };
}

function sessionFromDbRow(row: SessionDbRow): SessionFlowBoardSessionRow {
  return {
    sessionId: row.session_id,
    title: row.title,
    laneJson: row.lane_json,
  };
}

export function readFlowBoardMeta(
  db: DatabaseSync,
  directory: string,
): SessionFlowBoardMetaRow | null {
  const row = db
    .prepare(
      "select directory, derivation_version, watermark_ms, built_at_ms from flow_board_workspace where directory_key = ?",
    )
    .get(directoryKey(directory)) as WorkspaceMetaDbRow | undefined;
  return row ? metaFromDbRow(row) : null;
}

export function readFlowBoardSnapshot(
  db: DatabaseSync,
  input: { directory: string; fromMs?: number; toMs?: number },
): SessionFlowBoardSnapshot {
  const key = directoryKey(input.directory);
  const metaRow = db
    .prepare(
      "select directory, derivation_version, watermark_ms, built_at_ms from flow_board_workspace where directory_key = ?",
    )
    .get(key) as WorkspaceMetaDbRow | undefined;
  // 软删除会话（softDeleteSession 挂钩标记 deleted=1）的事件与快照行都不返回——
  // 与源扫描的 `time_deleted is null` 口径对齐（spec §4.4）。
  const clauses = ["directory_key = ?"];
  const values: SQLInputValue[] = [key];
  if (input.fromMs !== undefined) {
    clauses.push("at_ms >= ?");
    values.push(input.fromMs);
  }
  if (input.toMs !== undefined) {
    clauses.push("at_ms < ?");
    values.push(input.toMs);
  }
  clauses.push(
    "session_id not in (select session_id from flow_board_session where directory_key = ? and deleted = 1)",
  );
  values.push(key);
  const eventRows = db
    .prepare(
      `select event_id, kind, session_id, at_ms, payload_json from flow_board_event
       where ${clauses.join(" and ")}
       order by at_ms asc, event_id asc`,
    )
    .all(...values) as unknown as EventDbRow[];
  const sessionRows = db
    .prepare(
      "select session_id, title, lane_json from flow_board_session where directory_key = ? and deleted = 0",
    )
    .all(key) as unknown as SessionDbRow[];
  return {
    meta: metaRow ? metaFromDbRow(metaRow) : null,
    events: eventRows.map(eventFromDbRow),
    sessions: sessionRows.map(sessionFromDbRow),
  };
}

export function writeFlowBoardSnapshot(db: DatabaseSync, input: SessionFlowBoardWriteInput): void {
  const key = directoryKey(input.directory);
  const nowMs = Date.now();
  const insertSession = db.prepare(
    `insert or replace into flow_board_session
       (directory_key, session_id, title, lane_json, deleted, time_updated_ms)
     values (?, ?, ?, ?, 0, ?)`,
  );
  const insertEvent = db.prepare(
    `insert or replace into flow_board_event
       (directory_key, event_id, kind, session_id, at_ms, payload_json, time_updated_ms)
     values (?, ?, ?, ?, ?, ?, ?)`,
  );
  db.exec("begin immediate");
  try {
    if (input.rebuild) {
      // 整段重建（版本迁移兜底 / 首开）：派生记录可随时丢弃，清空后按当前规则重灌。
      db.prepare("delete from flow_board_event where directory_key = ?").run(key);
      db.prepare("delete from flow_board_session where directory_key = ?").run(key);
    }
    for (const session of input.sessions) {
      insertSession.run(key, session.sessionId, session.title, session.laneJson, nowMs);
    }
    for (const event of input.events) {
      insertEvent.run(
        key,
        event.id,
        event.kind,
        event.sessionId,
        event.atMs,
        event.payloadJson,
        nowMs,
      );
    }
    db.prepare(
      `insert or replace into flow_board_workspace
         (directory_key, directory, derivation_version, watermark_ms, built_at_ms, updated_at_ms)
       values (?, ?, ?, ?, ?, ?)`,
    ).run(
      key,
      input.directory,
      input.derivationVersion,
      input.watermarkMs,
      nowMs,
      nowMs,
    );
    db.exec("commit");
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}

// ── 删除面清理挂钩（spec §4.4）：派生记录的一致性维护只挂删除面，新增面靠增量同步 ──

function chunked<T>(values: readonly T[], size = 500): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < values.length; i += size) chunks.push(values.slice(i, i + size));
  return chunks;
}

/** 软删除挂钩：标记会话快照 deleted=1（读板过滤其事件；跨全部 workspace 键）。 */
export function markFlowBoardSessionsDeleted(db: DatabaseSync, sessionIDs: readonly SessionId[]): void {
  if (sessionIDs.length === 0) return;
  const update = db.prepare("update flow_board_session set deleted = 1 where session_id = ?");
  for (const id of sessionIDs) update.run(id);
}

/** 彻底删除挂钩：清会话快照与事件行（跨全部 workspace 键；连带附属后代由调用方展开）。 */
export function deleteFlowBoardSessions(db: DatabaseSync, sessionIDs: readonly SessionId[]): void {
  const ids = [...new Set(sessionIDs)];
  if (ids.length === 0) return;
  db.exec("begin immediate");
  try {
    for (const chunk of chunked(ids)) {
      const marks = chunk.map(() => "?").join(",");
      db.prepare(`delete from flow_board_event where session_id in (${marks})`).run(...chunk);
      db.prepare(`delete from flow_board_session where session_id in (${marks})`).run(...chunk);
    }
    db.exec("commit");
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}

/** 清空会话挂钩：只清事件行，泳道快照保留（清空后新轮照常入板）。 */
export function clearFlowBoardSessionEvents(db: DatabaseSync, sessionID: SessionId): void {
  db.prepare("delete from flow_board_event where session_id = ?").run(sessionID);
}
