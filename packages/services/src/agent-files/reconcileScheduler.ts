/* 对账 scheduled 订阅播种与唤醒正文渲染（2026-12-13，specs/partner-agents.md §7）。
   对账轮 = 触发器引擎 system 型 + schedule 条目（scheduled 系统订阅，ops-panel 订阅
   同款机制 + 2026-12-13 增补的 schedule 维度）：本模块按 AppSettings 现状维护每个项目
   的对账条目（2026-12-26 用户裁决「没设置多用户的项目不该有该触发器」——播种真门控：
   合伙制项目确保在册〔幂等——字段比对不一致自动重播种，周期改动即时生效〕，非合伙制
   项目确保条目移除〔平台侧 removeSystemSubscription〕）；到点投递正文由
   buildReconcileWakeupPrompt 渲染（无 diff 返回 undefined 静默跳过）。水位推进归
   master 消费后 ManageAgentFiles mark_reconciled（§7 步骤 4）。 */
import {
  AGENT_RECONCILE_DEFAULT_CRON,
  AGENT_RECONCILE_TRIGGER_ID,
  AGENT_RECONCILE_TRIGGER_NAME,
  AGENT_RECONCILE_TRIGGER_README,
  type AgentReconcileSchedule,
} from "@stepvoke/shared";
import type { TriggerEntry } from "@stepvoke/shared";
import type { ReconcileReport } from "./contract.js";

export interface AgentReconcileSchedulerDeps {
  /** AppSettings 现读（成员注册表 + 项目白名单 + 对账周期设置）。 */
  getSettings(): Promise<{
    lanRemoteControlPersons?: Array<{ personId: string; disabled?: boolean }>;
    lanRemoteControlPersonProjectAccess?: Record<string, string[]>;
    agentReconcileSchedules?: Record<string, AgentReconcileSchedule>;
  }>;
  /** 项目树 → 工作区列表（主 root；与引擎 listWorkspaces 同源）。 */
  listWorkspaces(): Promise<Array<{ workspacePath: string; projectId: string }>>;
  /** 引擎 system 订阅播种端口（幂等；triggerEngineService.ensureSystemSubscription）。 */
  ensureSystemSubscription(params: {
    workspacePath: string;
    subscription: {
      id: string;
      name: string;
      events: string[];
      schedule?: { kind: "cron"; schedule: string } | { kind: "interval"; intervalMinutes: number };
      readme: string;
    };
  }): Promise<TriggerEntry>;
  /**
   * 引擎 system 订阅移除端口（幂等；triggerEngineService.removeSystemSubscription）。
   * 非合伙制项目确保条目不存在（2026-12-26 门控裁决；system 条目正常途径删不掉）。
   */
  removeSystemSubscription(params: { workspacePath: string; triggerId: string }): Promise<void>;
  /**
   * 登记表启用回填（specs/partner-agents.md §6）：播种到合伙制项目时顺带一次存量扫描
   * 登记（幂等自愈语义）；缺席 = 不回填（测试形态）。仅合伙制项目调用（单 master 项目
   * 零写入零变化）。
   */
  backfillWorkspace?(workspacePath: string): Promise<void>;
  log(message: string): void;
}

/** AppSettings 周期条目 → 注册表 schedule 形状；仅手动（manual）→ undefined（条目在册但不调度）。 */
function scheduleFromSetting(setting: AgentReconcileSchedule):
  | { kind: "cron"; schedule: string }
  | { kind: "interval"; intervalMinutes: number }
  | undefined {
  if (setting.mode === "cron" && setting.cron?.trim()) {
    return { kind: "cron", schedule: setting.cron.trim() };
  }
  if (setting.mode === "interval" && setting.intervalMinutes !== undefined) {
    return { kind: "interval", intervalMinutes: setting.intervalMinutes };
  }
  return undefined;
}

/** 白名单主目录命中：workspace 即主目录本身或其子树（不要求大小写归一，与录入口径一致）。 */
function isWorkspaceUnderPath(workspacePath: string, rootPath: string): boolean {
  if (workspacePath === rootPath) {
    return true;
  }
  const separator = rootPath.includes("\\") ? "\\" : "/";
  const prefix = rootPath.endsWith(separator) ? rootPath : `${rootPath}${separator}`;
  return workspacePath.startsWith(prefix);
}

/**
 * 全量对账订阅维护（幂等，可重复调用）：合伙制项目（≥1 个启用成员白名单命中——
 * 2026-12-13 二轮裁决后分管 = 成员天然身份，合伙制判定按项目白名单）确保对账条目按
 * 当前周期在册；「仅手动」播种为无 schedule 条目（在册不调度——保留 /sync 手动语义
 * 与触发器文件夹可见性，同时零唤醒零成本）；**非合伙制项目确保条目移除**（2026-12-26
 * 用户裁决「没设置多用户的项目不该有该触发器」，取代旧「在册不调度」设计——不可读的
 * 无 schedule 条目只造成触发器文件夹噪音）。启动后调一次；成员/白名单/周期设置变更后
 * 由宿主（onDidUpdate 桥）再调。
 */
export async function syncAgentReconcileSubscriptions(deps: AgentReconcileSchedulerDeps): Promise<void> {
  const settings = await deps.getSettings();
  const enabledPersonIds = new Set(
    (settings.lanRemoteControlPersons ?? [])
      .filter((person) => person.disabled !== true)
      .map((person) => person.personId),
  );
  const workspaces = await deps.listWorkspaces();
  for (const workspace of workspaces) {
    // 白名单命中（specs/multi-user.md §5.6 同语义：workspace 在白名单主目录或其子树内）。
    const isPartnership = Object.entries(settings.lanRemoteControlPersonProjectAccess ?? {}).some(
      ([personId, paths]) =>
        enabledPersonIds.has(personId) &&
        paths.some((path) => isWorkspaceUnderPath(workspace.workspacePath, path)),
    );
    try {
      if (!isPartnership) {
        await deps.removeSystemSubscription({
          workspacePath: workspace.workspacePath,
          triggerId: AGENT_RECONCILE_TRIGGER_ID,
        });
        continue;
      }
      const scheduleSetting = settings.agentReconcileSchedules?.[workspace.workspacePath];
      const schedule = scheduleSetting === undefined
        ? { kind: "cron" as const, schedule: AGENT_RECONCILE_DEFAULT_CRON }
        : scheduleFromSetting(scheduleSetting);
      await deps.ensureSystemSubscription({
        workspacePath: workspace.workspacePath,
        subscription: {
          id: AGENT_RECONCILE_TRIGGER_ID,
          name: AGENT_RECONCILE_TRIGGER_NAME,
          events: [],
          ...(schedule !== undefined ? { schedule } : {}),
          readme: AGENT_RECONCILE_TRIGGER_README,
        },
      });
      if (deps.backfillWorkspace) {
        // 启用回填（§6）：合伙制项目播种时顺带一次存量登记扫描（幂等——已登记路径
        // 跳过）；fire-and-forget，失败不阻断订阅播种（下一轮对账自愈兜底）。
        void deps
          .backfillWorkspace(workspace.workspacePath)
          .catch((error: unknown) =>
            deps.log(
              `agent files backfill failed for ${workspace.workspacePath}: ${
                error instanceof Error ? error.message : String(error)
              }`,
            ),
          );
      }
    } catch (error) {
      deps.log(
        `reconcile subscription sync failed for ${workspace.workspacePath}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}

/**
 * 对账唤醒正文（engine.systemScheduleFire 装配消费）：diff 清单（自带谁改的）+ 自愈
 * 结果 + 固定四步流程指引。diff 与自愈皆空 → undefined（无盲区不唤醒——对账定位是
 * 定期消除盲区，不是例行播报）。
 */
export function buildReconcileWakeupPrompt(params: {
  workspacePath: string;
  report: ReconcileReport;
}): string | undefined {
  const { report } = params;
  const hasDiff = report.diff.length > 0;
  const heal = report.selfHeal;
  const hasHeal =
    heal.registered.length > 0 || heal.tombstoned.length > 0 || heal.renamed.length > 0;
  if (!hasDiff && !hasHeal) return undefined;

  const diffLines: string[] = [];
  for (const item of report.diff) {
    const who = item.changedBy.map((modifier) => `${modifier.writer}(${modifier.personId})`).join(", ");
    diffLines.push(
      `- ${item.entry.relPath} [${item.entry.kind}${item.entry.domain ? `, domain ${item.entry.domain}` : ", shared"}]${who ? ` — changed by ${who}` : ""}`,
    );
  }
  const healLines: string[] = [];
  if (heal.registered.length > 0) healLines.push(`- auto-registered (were missing from the registry): ${heal.registered.join(", ")}`);
  if (heal.tombstoned.length > 0) healLines.push(`- tombstoned (registered but gone from disk): ${heal.tombstoned.join(", ")}`);
  if (heal.renamed.length > 0) {
    healLines.push(
      `- renamed (history preserved by hash pairing): ${heal.renamed.map((entry) => `${entry.from} → ${entry.to}`).join("; ")}`,
    );
  }

  return [
    "# Scheduled progress inspection (多用户进度巡检)",
    "",
    `The scheduled reconciliation for this project fired (watermark was ${new Date(report.watermarkMs).toISOString()}). Follow the fixed routine — this list is a VIEW for closing your blind spots, NOT a task list: read it to spot cross-domain conflicts, rule violations, and integration risks; never micro-manage another node's domain because of what you see here.`,
    "",
    ...(hasDiff ? ["## Registry changes since the watermark", "", ...diffLines, ""] : []),
    ...(hasHeal ? ["## Self-heal applied", "", ...healLines, ""] : []),
    "## Routine",
    "",
    "1. Skim the diff above; deep-read only what matters (shared-face rule changes, cross-domain conflicts, integration risks) — read the files themselves for context.",
    "2. Write a short reconciliation note under `.stepvoke/agents/shared/coord/` (what you learned, any follow-ups on YOUR plate only).",
    "3. Call ManageAgentFiles with action `mark_reconciled` to advance the watermark.",
    "",
    "If nothing needed your attention beyond the note, keep this turn short. Do not dispatch instructions to partner domains based on this pass — coordination goes through the necessary-communication contract.",
  ].join("\n");
}
