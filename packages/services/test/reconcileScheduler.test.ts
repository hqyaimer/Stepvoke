// 对账订阅播种门控（2026-12-26 用户裁决「没设置多用户的项目不该有该触发器」，取代
// 旧「非合伙制播种为无 schedule 在册条目」设计）：合伙制项目（≥1 启用成员白名单命中）
// ensure 带周期在册；非合伙制项目不 ensure 且调 remove（幂等移除；引擎层移除语义见
// triggerSystemSubscription.test.ts 的 prune describe——同一实现）；「仅手动」= 在册
// 无 schedule。specs/partner-agents.md §7。
import { describe, expect, it } from "vitest";

import {
  AGENT_RECONCILE_DEFAULT_CRON,
  AGENT_RECONCILE_TRIGGER_ID,
  AGENT_RECONCILE_TRIGGER_NAME,
  type AgentReconcileSchedule,
  type TriggerEntry,
} from "@stepvoke/shared";
import {
  syncAgentReconcileSubscriptions,
  type AgentReconcileSchedulerDeps,
} from "../src/agent-files/reconcileScheduler.js";

const PARTNER_ROOT = "E:\\proj-partner";
const SOLO_ROOT = "E:\\proj-solo";

interface Harness {
  deps: AgentReconcileSchedulerDeps;
  ensured: Array<{ workspacePath: string; schedule: unknown; name: string }>;
  removed: Array<{ workspacePath: string; triggerId: string }>;
  backfilled: string[];
}

function buildHarness(options: {
  persons?: Array<{ personId: string; disabled?: boolean }>;
  projectAccess?: Record<string, string[]>;
  schedules?: Record<string, AgentReconcileSchedule>;
  workspaces?: Array<{ workspacePath: string; projectId: string }>;
}): Harness {
  const ensured: Harness["ensured"] = [];
  const removed: Harness["removed"] = [];
  const backfilled: string[] = [];
  const deps: AgentReconcileSchedulerDeps = {
    getSettings: async () => ({
      lanRemoteControlPersons: options.persons ?? [],
      lanRemoteControlPersonProjectAccess: options.projectAccess,
      agentReconcileSchedules: options.schedules,
    }),
    listWorkspaces: async () => options.workspaces ?? [],
    ensureSystemSubscription: async (params) => {
      ensured.push({
        workspacePath: params.workspacePath,
        schedule: (params.subscription as { schedule?: unknown }).schedule,
        name: params.subscription.name,
      });
      // TriggerEntry 完整形状由引擎级测试覆盖；调度面只关心端口收到的参数。
      return { id: params.subscription.id } as unknown as TriggerEntry;
    },
    removeSystemSubscription: async (params) => {
      removed.push(params);
    },
    backfillWorkspace: async (workspacePath) => {
      backfilled.push(workspacePath);
    },
    log: () => {},
  };
  return { deps, ensured, removed, backfilled };
}

describe("syncAgentReconcileSubscriptions（合伙制门控）", () => {
  it("合伙制项目 ensure 带默认周期在册；非合伙项目改走移除、不播种不回填", async () => {
    const h = buildHarness({
      persons: [{ personId: "m-1" }],
      projectAccess: { "m-1": [PARTNER_ROOT] },
      workspaces: [
        { workspacePath: PARTNER_ROOT, projectId: "p1" },
        { workspacePath: SOLO_ROOT, projectId: "p2" },
      ],
    });
    await syncAgentReconcileSubscriptions(h.deps);
    expect(h.ensured).toEqual([
      {
        workspacePath: PARTNER_ROOT,
        schedule: { kind: "cron", schedule: AGENT_RECONCILE_DEFAULT_CRON },
        name: AGENT_RECONCILE_TRIGGER_NAME,
      },
    ]);
    expect(h.removed).toEqual([{ workspacePath: SOLO_ROOT, triggerId: AGENT_RECONCILE_TRIGGER_ID }]);
    expect(h.backfilled).toEqual([PARTNER_ROOT]);
  });

  it("无任何成员配置：所有项目都按非合伙移除（无在册噪音条目）", async () => {
    const h = buildHarness({
      workspaces: [{ workspacePath: SOLO_ROOT, projectId: "p1" }],
    });
    await syncAgentReconcileSubscriptions(h.deps);
    expect(h.ensured).toEqual([]);
    expect(h.removed).toEqual([{ workspacePath: SOLO_ROOT, triggerId: AGENT_RECONCILE_TRIGGER_ID }]);
    expect(h.backfilled).toEqual([]);
  });

  it("成员禁用（disabled）后其白名单不再构成合伙判定（视同非合伙移除）", async () => {
    const h = buildHarness({
      persons: [{ personId: "m-1", disabled: true }],
      projectAccess: { "m-1": [SOLO_ROOT] },
      workspaces: [{ workspacePath: SOLO_ROOT, projectId: "p1" }],
    });
    await syncAgentReconcileSubscriptions(h.deps);
    expect(h.ensured).toEqual([]);
    expect(h.removed).toEqual([{ workspacePath: SOLO_ROOT, triggerId: AGENT_RECONCILE_TRIGGER_ID }]);
  });

  it("「仅手动」= 在册无 schedule（/sync 手动语义保留）；interval 设置按映射透传", async () => {
    const h = buildHarness({
      persons: [{ personId: "m-1" }],
      projectAccess: { "m-1": [PARTNER_ROOT, SOLO_ROOT] },
      schedules: {
        [PARTNER_ROOT]: { mode: "manual" },
        [SOLO_ROOT]: { mode: "interval", intervalMinutes: 30 },
      },
      workspaces: [
        { workspacePath: PARTNER_ROOT, projectId: "p1" },
        { workspacePath: SOLO_ROOT, projectId: "p2" },
      ],
    });
    await syncAgentReconcileSubscriptions(h.deps);
    expect(h.ensured).toEqual([
      { workspacePath: PARTNER_ROOT, schedule: undefined, name: AGENT_RECONCILE_TRIGGER_NAME },
      {
        workspacePath: SOLO_ROOT,
        schedule: { kind: "interval", intervalMinutes: 30 },
        name: AGENT_RECONCILE_TRIGGER_NAME,
      },
    ]);
    expect(h.removed).toEqual([]);
  });
});
