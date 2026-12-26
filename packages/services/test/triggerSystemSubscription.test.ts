// 系统特权订阅（2026-11-24 需求/审批/反馈面板引入的平台能力；2026-12-26 运营面板退役后
// 播种方仅合伙人制对账轮）引擎级回归：ensureSystemSubscription 幂等播种 + 不可停用/
// 不可删除（引擎侧双层保护的一半，工具侧见 manage-triggers handler 用例）+ 退役订阅
// 修剪（pruneRetiredSystemSubscription：面板订阅 trg-ops-panel 存量条目挂载时一次性移除）。
// docs/trigger-system.md「系统特权订阅」。
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTriggerEngineService,
  type TriggerEngineOptions,
} from "../src/trigger-engine/engine.js";

const SUBSCRIPTION = {
  id: "trg-agent-reconcile",
  name: "进度巡检",
  events: [],
  readme: "# 进度巡检\n\n系统特权订阅：不可停用、不可删除。",
} as const;

describe("trigger engine system subscription", () => {
  let workspace = "";
  let engine: ReturnType<typeof createTriggerEngineService> | undefined;

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), "stepvoke-trg-sys-"));
  });

  afterEach(async () => {
    await engine?.dispose();
    engine = undefined;
    await rm(workspace, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  function buildEngine(): ReturnType<typeof createTriggerEngineService> {
    const options: TriggerEngineOptions = {
      listWorkspaces: async () => [{ workspacePath: workspace }],
      dispatch: { dispatchTriggerEvent: async () => ({ taskId: "sess-x" }) },
      pollIntervalMs: 60_000,
      debounceMs: 50,
      log: () => {},
    };
    return createTriggerEngineService(options);
  }

  function registryPath(): string {
    return join(workspace, ".stepvoke", "triggers", "triggers.json");
  }

  it("播种：写入 system 条目 + README，事件与状态正确", async () => {
    engine = buildEngine();
    const entry = await engine.ensureSystemSubscription({
      workspacePath: workspace,
      subscription: SUBSCRIPTION,
    });
    expect(entry.system).toBe(true);
    expect(entry.status).toBe("active");
    expect(entry.ownerAgentId).toBe("master");
    expect(entry.groupId).toBeNull();
    expect(entry.config).toEqual({ kind: "system", events: [...SUBSCRIPTION.events] });

    const registry = JSON.parse(await readFile(registryPath(), "utf8")) as {
      triggers: Array<{ id: string; system?: boolean }>;
    };
    expect(registry.triggers.filter((candidate) => candidate.system === true)).toHaveLength(1);

    const readme = await readFile(
      join(workspace, ".stepvoke", "triggers", SUBSCRIPTION.id, "README.md"),
      "utf8",
    );
    expect(readme).toContain("不可停用");
  });

  it("幂等：重复播种不扰动注册表（updatedAt 不变）", async () => {
    engine = buildEngine();
    const first = await engine.ensureSystemSubscription({
      workspacePath: workspace,
      subscription: SUBSCRIPTION,
    });
    const second = await engine.ensureSystemSubscription({
      workspacePath: workspace,
      subscription: SUBSCRIPTION,
    });
    expect(second.updatedAt).toBe(first.updatedAt);
    const registry = JSON.parse(await readFile(registryPath(), "utf8")) as {
      triggers: unknown[];
    };
    expect(registry.triggers).toHaveLength(1);
  });

  it("平台改名：订阅 name 漂移经幂等比对自动重播种（2026-11-25 改名裁决）", async () => {
    engine = buildEngine();
    const first = await engine.ensureSystemSubscription({
      workspacePath: workspace,
      subscription: SUBSCRIPTION,
    });
    // name 是平台维护字段（模型不可改，ManageTriggers/引擎双层拒绝）——平台侧改名后
    // 存量工作区靠 name 比对失配自动重播种，不该停留在旧名（修复前只比事件/wakeRules，
    // 改常量对已播种工作区无效）。
    const renamed = {
      ...SUBSCRIPTION,
      name: "多用户进度巡检",
      readme: "# 多用户进度巡检\n\n系统特权订阅：不可停用、不可删除。",
    };
    const renamedEntry = await engine.ensureSystemSubscription({
      workspacePath: workspace,
      subscription: renamed,
    });
    expect(renamedEntry.name).toBe("多用户进度巡检");
    expect(renamedEntry.createdAt).toBe(first.createdAt);
    const registry = JSON.parse(await readFile(registryPath(), "utf8")) as {
      triggers: Array<{ id: string; name: string; status: string; system?: boolean }>;
    };
    expect(registry.triggers).toHaveLength(1);
    expect(registry.triggers[0]?.name).toBe("多用户进度巡检");
    expect(registry.triggers[0]?.status).toBe("active");
    expect(registry.triggers[0]?.system).toBe(true);
    // README 随重播种覆盖为新文案（幂等命中时不重写，重播种路径写）。
    const readme = await readFile(
      join(workspace, ".stepvoke", "triggers", SUBSCRIPTION.id, "README.md"),
      "utf8",
    );
    expect(readme).toContain("# 多用户进度巡检\n");
  });

  it("保护：setTriggerStatus / deleteTrigger 对 system 条目拒绝", async () => {
    engine = buildEngine();
    await engine.ensureSystemSubscription({
      workspacePath: workspace,
      subscription: SUBSCRIPTION,
    });
    await expect(
      engine.setTriggerStatus({
        workspacePath: workspace,
        triggerId: SUBSCRIPTION.id,
        status: "deactivated",
      }),
    ).rejects.toThrow(/system subscription/);
    await expect(
      engine.deleteTrigger({ workspacePath: workspace, triggerId: SUBSCRIPTION.id }),
    ).rejects.toThrow(/system subscription/);
    // 注册表未被破坏：条目仍 active 且未删除。
    const registry = JSON.parse(await readFile(registryPath(), "utf8")) as {
      triggers: Array<{ id: string; status: string; deleted?: boolean }>;
    };
    expect(registry.triggers[0]?.status).toBe("active");
    expect(registry.triggers[0]?.deleted).toBeUndefined();
  });

  it("破坏重建：外部把条目改坏（伪删除/非 system）后播种恢复完好形态", async () => {
    engine = buildEngine();
    await engine.ensureSystemSubscription({
      workspacePath: workspace,
      subscription: SUBSCRIPTION,
    });
    const triggersRoot = join(workspace, ".stepvoke", "triggers");
    await writeFile(
      registryPath(),
      `${JSON.stringify(
        {
          version: 1,
          triggers: [
            {
              id: SUBSCRIPTION.id,
              name: "进度巡检",
              ownerAgentId: "master",
              groupId: null,
              config: { kind: "system", events: [...SUBSCRIPTION.events] },
              status: "deactivated",
              consecutiveFailures: 0,
              deleted: true,
              createdAt: "2026-11-24T00:00:00.000Z",
              updatedAt: "2026-11-24T00:00:00.000Z",
            },
          ],
          groups: [],
          profiles: [],
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    const restored = await engine.ensureSystemSubscription({
      workspacePath: workspace,
      subscription: SUBSCRIPTION,
    });
    expect(restored.status).toBe("active");
    expect(restored.system).toBe(true);
    expect(restored.deleted).toBeUndefined();
    // createdAt 保留首播时间（连续性），updatedAt 推进。
    expect(restored.createdAt).toBe("2026-11-24T00:00:00.000Z");
    expect(stat(join(triggersRoot, SUBSCRIPTION.id))).toBeDefined();
  });
});

// 退役系统订阅修剪（2026-12-26 运营面板退役，specs/requirements-approval-feedback-panel.md
// §0-A）：引擎挂载工作区时一次性移除存量 trg-ops-panel 条目（system 保护条目正常途径
// 删不掉，必须走平台侧退役通道），其余条目不受影响；README 目录一并清理。
describe("retired ops-panel subscription pruning", () => {
  let workspace = "";
  let engine: ReturnType<typeof createTriggerEngineService> | undefined;

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), "stepvoke-trg-prune-"));
  });

  afterEach(async () => {
    await engine?.dispose();
    engine = undefined;
    await rm(workspace, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  function buildEngine(): ReturnType<typeof createTriggerEngineService> {
    const options: TriggerEngineOptions = {
      listWorkspaces: async () => [{ workspacePath: workspace }],
      dispatch: { dispatchTriggerEvent: async () => ({ taskId: "sess-x" }) },
      pollIntervalMs: 60_000,
      debounceMs: 50,
      log: () => {},
    };
    return createTriggerEngineService(options);
  }

  function registryPath(): string {
    return join(workspace, ".stepvoke", "triggers", "triggers.json");
  }

  async function seedLegacyRegistry(): Promise<void> {
    const triggersRoot = join(workspace, ".stepvoke", "triggers");
    await mkdir(join(triggersRoot, "trg-ops-panel"), { recursive: true });
    await writeFile(
      registryPath(),
      `${JSON.stringify(
        {
          version: 1,
          triggers: [
            {
              id: "trg-ops-panel",
              name: "运营面板",
              ownerAgentId: "master",
              groupId: null,
              config: { kind: "system", events: ["review.decided", "feedback.created"] },
              status: "active",
              consecutiveFailures: 0,
              system: true,
              createdAt: "2026-11-24T00:00:00.000Z",
              updatedAt: "2026-11-24T00:00:00.000Z",
            },
            {
              id: "trg-plain",
              name: "普通触发器",
              ownerAgentId: "master",
              groupId: null,
              routing: "direct",
              config: { kind: "script", runtime: "node", entry: "main.js" },
              status: "active",
              consecutiveFailures: 0,
              createdAt: "2026-11-24T00:00:00.000Z",
              updatedAt: "2026-11-24T00:00:00.000Z",
            },
          ],
          groups: [],
          profiles: [],
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    await writeFile(join(triggersRoot, "trg-ops-panel", "README.md"), "# 运营面板\n", "utf8");
  }

  it("挂载即修剪：trg-ops-panel 条目与 README 目录移除，其余条目保留", async () => {
    await seedLegacyRegistry();
    engine = buildEngine();
    // getSnapshot 触发 ensureWorkspace 挂载（修剪挂在其上，fire-and-forget，含真实文件
    // IO——轮询等待盘面落地后再断言，微任务排空等不到异步写链）。
    await engine.getSnapshot({ workspacePath: workspace });
    const prunedIds = async (): Promise<string[]> => {
      const registry = JSON.parse(await readFile(registryPath(), "utf8")) as {
        triggers: Array<{ id: string }>;
      };
      return registry.triggers.map((candidate) => candidate.id);
    };
    let ids = await prunedIds();
    for (let waited = 0; ids.includes("trg-ops-panel") && waited < 2000; waited += 20) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      ids = await prunedIds();
    }
    expect(ids).toEqual(["trg-plain"]);
    // README 目录删除在修剪链尾（异步）；同样轮询等它落地。
    const dirGone = async (): Promise<boolean> => {
      try {
        await stat(join(workspace, ".stepvoke", "triggers", "trg-ops-panel"));
        return false;
      } catch {
        return true;
      }
    };
    let gone = await dirGone();
    for (let waited = 0; !gone && waited < 2000; waited += 20) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      gone = await dirGone();
    }
    expect(gone).toBe(true);
  });

  it("幂等：无退役条目的工作区零写入", async () => {
    engine = buildEngine();
    await engine.ensureSystemSubscription({
      workspacePath: workspace,
      subscription: SUBSCRIPTION,
    });
    const before = await readFile(registryPath(), "utf8");
    await engine.getSnapshot({ workspacePath: workspace });
    for (let i = 0; i < 30; i++) await Promise.resolve();
    const after = await readFile(registryPath(), "utf8");
    expect(after).toBe(before);
  });
});
