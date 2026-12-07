import { describe, expect, it } from "vitest";
import {
  createModelPresetId,
  modelPresetSchema,
  resolvePresetSlot,
  resolveRoleModelSelection,
  type ModelPreset,
} from "../src/model-presets.js";
import { workerEntrySchema } from "../src/worker-roster/worker-registry.js";

function preset(overrides: Partial<ModelPreset> = {}): ModelPreset {
  return {
    id: "preset-aaaaaaaa",
    name: "日常运营",
    slots: {
      general: { providerId: "custom-openai", modelId: "glm-5.3" },
      plan: { providerId: "custom-openai", modelId: "glm-5.4", options: { reasoningLevel: "max" } },
      subtask: { providerId: "custom-openai", modelId: "glm-5.3-flash" },
    },
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

describe("modelPresetSchema", () => {
  it("accepts a preset with only the required general slot", () => {
    const parsed = modelPresetSchema.parse({
      id: "preset-bbbbbbbb",
      name: "最小方案",
      slots: { general: { providerId: "p", modelId: "m" } },
      createdAt: 0,
      updatedAt: 0,
    });
    expect(parsed.slots.general.modelId).toBe("m");
  });

  it("rejects an empty name or bad id", () => {
    expect(
      modelPresetSchema.safeParse({
        id: "preset-cccccccc",
        name: "  ",
        slots: { general: { providerId: "p", modelId: "m" } },
        createdAt: 0,
        updatedAt: 0,
      }).success,
    ).toBe(false);
    expect(
      modelPresetSchema.safeParse({
        id: "no-prefix",
        name: "x",
        slots: { general: { providerId: "p", modelId: "m" } },
        createdAt: 0,
        updatedAt: 0,
      }).success,
    ).toBe(false);
  });

  it("rejects unknown category slots (strict schema)", () => {
    expect(
      modelPresetSchema.safeParse({
        id: "preset-dddddddd",
        name: "x",
        slots: { general: { providerId: "p", modelId: "m" }, vision: { providerId: "p", modelId: "v" } },
        createdAt: 0,
        updatedAt: 0,
      }).success,
    ).toBe(false);
  });

  it("createModelPresetId yields preset-prefixed unique ids", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 32; i++) {
      const id = createModelPresetId();
      expect(id.startsWith("preset-")).toBe(true);
      seen.add(id);
    }
    expect(seen.size).toBe(32);
  });
});

describe("resolvePresetSlot", () => {
  it("returns the requested slot when present", () => {
    const selection = resolvePresetSlot(preset(), "plan");
    expect(selection?.modelId).toBe("glm-5.4");
    expect(selection?.options?.reasoningLevel).toBe("max");
  });

  it("falls back to general for a missing optional slot", () => {
    const selection = resolvePresetSlot(preset(), "coding");
    expect(selection?.modelId).toBe("glm-5.3");
  });

  it("returns undefined without a preset and clones the result (no shared references)", () => {
    expect(resolvePresetSlot(undefined, "general")).toBeUndefined();
    const source = preset();
    const first = resolvePresetSlot(source, "general");
    const second = resolvePresetSlot(source, "general");
    expect(first).not.toBe(second);
    expect(first).toEqual(second);
  });
});

describe("resolveRoleModelSelection", () => {
  it("resolves master/general by default", () => {
    expect(resolveRoleModelSelection({ preset: preset() })?.modelId).toBe("glm-5.3");
  });

  it("uses the plan slot for plan-enabled submissions and general otherwise", () => {
    expect(
      resolveRoleModelSelection({ preset: preset(), planEnabled: true })?.modelId,
    ).toBe("glm-5.4");
    expect(
      resolveRoleModelSelection({ preset: preset(), planEnabled: false })?.modelId,
    ).toBe("glm-5.3");
    // plan 槽位缺失回退 general（spec §1：可选槽位为空跟随通用）。
    expect(
      resolveRoleModelSelection({ preset: preset({ slots: { general: preset().slots.general } }), planEnabled: true })
        ?.modelId,
    ).toBe("glm-5.3");
  });

  it("resolves the worker category slot (worker creation assignment)", () => {
    expect(
      resolveRoleModelSelection({ preset: preset(), workerCategory: "subtask" })?.modelId,
    ).toBe("glm-5.3-flash");
    expect(
      resolveRoleModelSelection({ preset: preset(), workerCategory: "creation" })?.modelId,
    ).toBe("glm-5.3");
  });

  it("returns undefined without a preset (zero migration: existing chain untouched)", () => {
    expect(resolveRoleModelSelection({ preset: null, planEnabled: true })).toBeUndefined();
  });
});

describe("workerEntrySchema modelCategory（名册新增可选字段）", () => {
  it("accepts a valid category and defaults legacy entries (field absent)", () => {
    const legacy = workerEntrySchema.parse({
      id: "wkr-legacy01",
      name: "old",
      description: "legacy entry",
      status: "active",
      createdAt: "2026-12-03T00:00:00.000Z",
      updatedAt: "2026-12-03T00:00:00.000Z",
    });
    expect("modelCategory" in legacy).toBe(false);
    const categorized = workerEntrySchema.parse({
      id: "wkr-new00001",
      name: "new",
      description: "creation worker",
      modelCategory: "creation",
      status: "active",
      createdAt: "2026-12-03T00:00:00.000Z",
      updatedAt: "2026-12-03T00:00:00.000Z",
    });
    expect(categorized.modelCategory).toBe("creation");
  });

  it("rejects unknown categories", () => {
    expect(
      workerEntrySchema.safeParse({
        id: "wkr-badcat01",
        name: "bad",
        description: "bad category",
        modelCategory: "vision",
        status: "active",
        createdAt: "2026-12-03T00:00:00.000Z",
        updatedAt: "2026-12-03T00:00:00.000Z",
      }).success,
    ).toBe(false);
  });
});
