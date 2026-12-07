import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  readWorkerRosterModelFacts,
  resolveActiveModelPreset,
  resolveAutoSessionModelSelection,
} from "#src/robindone-agent/model-preset-resolution/contract.js";
import type { ModelPreset, ModelPresetSettings } from "@robindone/shared";

// 清理登记必须存 thunk（() => rm(...)），不能 push rm(root) 本身——后者在 push 当刻就
// 开始删除，与测试体内的 mkdir/writeFile/读名册赛跑（真机复现：首个读成功、后续读
// ENOENT，fail-safe 回 general，断言时绿时红全看删除快慢）。
const cleanup: Array<() => Promise<void>> = [];
afterAll(async () => {
  for (const dispose of cleanup) await dispose().catch(() => {});
});

function preset(overrides: Partial<ModelPreset> = {}): ModelPreset {
  return {
    id: "preset-test0001",
    name: "测试方案",
    slots: {
      general: { providerId: "custom-openai", modelId: "glm-5.3" },
      coding: { providerId: "custom-openai", modelId: "coder-x" },
      creation: { providerId: "custom-openai", modelId: "writer-y" },
    },
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

function settings(modelPresets: ModelPreset[], activeModelPresetId?: string): ModelPresetSettings {
  return { modelPresets, ...(activeModelPresetId ? { activeModelPresetId } : {}) };
}

describe("resolveActiveModelPreset", () => {
  it("finds the active preset by id", () => {
    const a = preset({ id: "preset-aaaaaaaa", name: "a" });
    const b = preset({ id: "preset-bbbbbbbb", name: "b" });
    expect(resolveActiveModelPreset(settings([a, b], "preset-bbbbbbbb"))?.id).toBe(
      "preset-bbbbbbbb",
    );
  });

  it("treats missing/dangling id and empty registry as no preset (zero migration)", () => {
    expect(resolveActiveModelPreset(settings([]))).toBeUndefined();
    expect(resolveActiveModelPreset(settings([preset()], "preset-gone0000"))).toBeUndefined();
    expect(resolveActiveModelPreset(undefined)).toBeUndefined();
    expect(resolveActiveModelPreset({})).toBeUndefined();
  });
});

describe("resolveAutoSessionModelSelection", () => {
  const WORKSPACE = "E:/virtual/model-preset-resolution-test";

  it("returns general slot for master/anonymous sessions", async () => {
    const selection = await resolveAutoSessionModelSelection({
      settings: settings([preset()], "preset-test0001"),
      workspacePath: WORKSPACE,
    });
    expect(selection?.modelId).toBe("glm-5.3");
  });

  it("returns undefined without an active preset (existing chain untouched)", async () => {
    expect(
      await resolveAutoSessionModelSelection({
        settings: settings([]),
        workspacePath: WORKSPACE,
        agentIdentity: { kind: "worker", workerId: "wkr-any00000" },
      }),
    ).toBeUndefined();
  });

  it("worker category slot wins via roster modelCategory; unregistered worker falls to general", async () => {
    const root = await mkdtemp(join(tmpdir(), "model-preset-resolution-"));
    cleanup.push(() => rm(root, { recursive: true, force: true }));
    const agentsRoot = join(root, "project", ".robindone", "agents");
    await mkdir(agentsRoot, { recursive: true });
    await writeFile(
      join(agentsRoot, "workers.json"),
      JSON.stringify({
        version: 1,
        workers: [
          {
            id: "wkr-writer01",
            name: "writer",
            description: "content worker",
            modelCategory: "creation",
            status: "active",
            createdAt: "2026-12-03T00:00:00.000Z",
            updatedAt: "2026-12-03T00:00:00.000Z",
          },
          {
            id: "wkr-pinned1",
            name: "pinned",
            description: "explicit model worker",
            modelSelection: { providerId: "custom-openai", modelId: "pinned-z" },
            status: "active",
            createdAt: "2026-12-03T00:00:00.000Z",
            updatedAt: "2026-12-03T00:00:00.000Z",
          },
        ],
      }),
      "utf8",
    );

    const viaCategory = await resolveAutoSessionModelSelection({
      settings: settings([preset()], "preset-test0001"),
      workspacePath: join(root, "project"),
      agentIdentity: { kind: "worker", workerId: "wkr-writer01" },
    });
    expect(viaCategory?.modelId).toBe("writer-y");

    // 用户裁决 1：名册显式 modelSelection 优先于类别槽位。
    const viaExplicit = await resolveAutoSessionModelSelection({
      settings: settings([preset()], "preset-test0001"),
      workspacePath: join(root, "project"),
      agentIdentity: { kind: "worker", workerId: "wkr-pinned1" },
    });
    expect(viaExplicit?.modelId).toBe("pinned-z");

    const unregistered = await resolveAutoSessionModelSelection({
      settings: settings([preset()], "preset-test0001"),
      workspacePath: join(root, "project"),
      agentIdentity: { kind: "worker", workerId: "wkr-gone0000" },
    });
    expect(unregistered?.modelId).toBe("glm-5.3");
  });

  it("missing/corrupt roster fails safe to the general slot", async () => {
    const root = await mkdtemp(join(tmpdir(), "model-preset-resolution-"));
    cleanup.push(() => rm(root, { recursive: true, force: true }));
    const agentsRoot = join(root, "broken", ".robindone", "agents");
    await mkdir(agentsRoot, { recursive: true });
    await writeFile(join(agentsRoot, "workers.json"), "{ not json", "utf8");
    const selection = await resolveAutoSessionModelSelection({
      settings: settings([preset()], "preset-test0001"),
      workspacePath: join(root, "broken"),
      agentIdentity: { kind: "worker", workerId: "wkr-anything" },
    });
    expect(selection?.modelId).toBe("glm-5.3");
  });
});

describe("readWorkerRosterModelFacts", () => {
  it("returns undefined for missing registry and facts for registered workers", async () => {
    const root = await mkdtemp(join(tmpdir(), "model-preset-resolution-"));
    cleanup.push(() => rm(root, { recursive: true, force: true }));
    const agentsRoot = join(root, "ws", ".robindone", "agents");
    await mkdir(agentsRoot, { recursive: true });
    expect(await readWorkerRosterModelFacts(join(root, "ws"), "wkr-x")).toBeUndefined();
    await writeFile(
      join(agentsRoot, "workers.json"),
      JSON.stringify({
        version: 1,
        workers: [
          {
            id: "wkr-facts001",
            name: "facts",
            description: "facts worker",
            modelCategory: "coding",
            status: "active",
            createdAt: "2026-12-03T00:00:00.000Z",
            updatedAt: "2026-12-03T00:00:00.000Z",
          },
        ],
      }),
      "utf8",
    );
    const facts = await readWorkerRosterModelFacts(join(root, "ws"), "wkr-facts001");
    expect(facts?.modelCategory).toBe("coding");
    expect(facts?.explicitModelSelection).toBeUndefined();
  });
});
