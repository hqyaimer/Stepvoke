// 触发记录整页（2026-12-21，docs/trigger-system.md「触发记录整页视图」）：核心纯逻辑
// 回归——历史会话过滤判据（cronAutomationId / creationOrigin 双判据、组条目成员并集、
// 非触发来源排除、去重与倒序）+ trigger-history 导航历史条目（入栈/相邻去重/守卫）。
import { describe, expect, it } from "vitest";
import {
  createTaskNavigationHistory,
  isTriggerHistoryNavEntry,
  pushTriggerHistoryNavEntry,
} from "@/lib/taskNavigationHistory.js";
import { selectTriggerSessions } from "@/trigger-history/selectTriggerSessions.js";
import type { StepvokeTaskMeta } from "@stepvoke/shared";

function session(
  overrides: Partial<StepvokeTaskMeta> & { taskId: string; createdAt: number },
): StepvokeTaskMeta {
  return {
    title: "t",
    workspacePath: "E:\\ws\\proj",
    updatedAt: overrides.createdAt,
    ...overrides,
  } as StepvokeTaskMeta;
}

describe("selectTriggerSessions", () => {
  it("cronAutomationId 与 creationOrigin.ref 双判据命中，其他来源排除", () => {
    const tasks = [
      session({ taskId: "s-cron-col", createdAt: 3, cronAutomationId: "trg-aaaa0001" }),
      session({
        taskId: "s-origin",
        createdAt: 2,
        creationOrigin: { kind: "trigger", ref: "trg-aaaa0001" },
      }),
      // 用户/agent/system 来源不命中；真 cron automation（automation-<uuid>）不命中。
      session({ taskId: "s-user", createdAt: 4, creationOrigin: { kind: "user", ref: "sess-x" } }),
      session({ taskId: "s-agent", createdAt: 5, creationOrigin: { kind: "agent", ref: "sess-y" } }),
      session({
        taskId: "s-cron-auto",
        createdAt: 6,
        cronAutomationId: "automation-0d809f34-4b18",
      }),
      session({ taskId: "s-other-trg", createdAt: 7, cronAutomationId: "trg-bbbb0002" }),
    ];
    const picked = selectTriggerSessions(tasks, new Set(["trg-aaaa0001"]));
    expect(picked.map((task) => task.taskId)).toEqual(["s-cron-col", "s-origin"]);
  });

  it("组条目按成员触发器 id 并集过滤（创建的会话 ref 是成员 id 不是组 id）", () => {
    const tasks = [
      session({ taskId: "s-m1", createdAt: 1, cronAutomationId: "trg-mem1" }),
      session({
        taskId: "s-m2",
        createdAt: 2,
        creationOrigin: { kind: "trigger", ref: "trg-mem2" },
      }),
      session({ taskId: "s-m3", createdAt: 3 }),
    ];
    const picked = selectTriggerSessions(tasks, new Set(["trg-mem1", "trg-mem2"]));
    expect(picked.map((task) => task.taskId)).toEqual(["s-m2", "s-m1"]);
  });

  it("同 taskId 去重保留 updatedAt 最新的一行，结果按 createdAt 倒序", () => {
    const tasks = [
      session({ taskId: "s-dup", createdAt: 5, updatedAt: 100, cronAutomationId: "trg-aaaa0001" }),
      session({
        taskId: "s-dup",
        createdAt: 5,
        updatedAt: 200,
        title: "新投影",
        cronAutomationId: "trg-aaaa0001",
      }),
      session({ taskId: "s-new", createdAt: 9, cronAutomationId: "trg-aaaa0001" }),
      session({ taskId: "s-old", createdAt: 1, cronAutomationId: "trg-aaaa0001" }),
    ];
    const picked = selectTriggerSessions(tasks, new Set(["trg-aaaa0001"]));
    expect(picked.map((task) => task.taskId)).toEqual(["s-new", "s-dup", "s-old"]);
    expect(picked.find((task) => task.taskId === "s-dup")?.title).toBe("新投影");
  });

  it("空 id 集合不过滤出任何行（条目缺失/伪删除后的安全回落）", () => {
    const tasks = [session({ taskId: "s-1", createdAt: 1, cronAutomationId: "trg-aaaa0001" })];
    expect(selectTriggerSessions(tasks, new Set())).toEqual([]);
  });
});

describe("pushTriggerHistoryNavEntry", () => {
  it("带 triggerEntryId 入栈，守卫与判等生效，相邻去重", () => {
    let history = createTaskNavigationHistory();
    history = pushTriggerHistoryNavEntry(history, "E:\\ws\\proj", "trg-aaaa0001");
    expect(history.entries).toHaveLength(1);
    expect(history.cursor).toBe(0);

    const current = history.entries[0];
    expect(isTriggerHistoryNavEntry(current)).toBe(true);
    if (!isTriggerHistoryNavEntry(current)) throw new Error("unreachable");
    expect(current.triggerEntryId).toBe("trg-aaaa0001");

    // 相邻同条目不重复入栈；不同条目入栈为新记录。
    history = pushTriggerHistoryNavEntry(history, "E:\\ws\\proj", "trg-aaaa0001");
    expect(history.entries).toHaveLength(1);
    history = pushTriggerHistoryNavEntry(history, "E:\\ws\\proj", "trg-bbbb0002");
    expect(history.entries).toHaveLength(2);
    expect(isTriggerHistoryNavEntry(history.entries[0])).toBe(true);
    expect(isTriggerHistoryNavEntry(history.entries[1])).toBe(true);
    expect(isTriggerHistoryNavEntry({ kind: "task", workspacePath: "p", taskId: "t" })).toBe(
      false,
    );
  });
});
