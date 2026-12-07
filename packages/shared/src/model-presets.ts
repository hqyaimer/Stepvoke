// ============================================================
// 模型方案（Model Presets）—— 角色槽位模板与全局解析（2026-12-03，正身 specs/model-presets.md）
// ============================================================
// 一份方案 = "角色槽位 → 模型"的模板：general 必填，plan/coding/creation/subtask 可选，
// 缺失槽位回退 general。AppSettings 全局保存方案注册表与当前生效 id；本模块只承载
// 纯 schema 与纯解析（无 IO），供 UI（设置页/composer）与 services（任务门面缺省解析）
// 共用。命名勘误：与 docs/model-provider-presets.md 的 provider 模板无关。
//
// 解析优先级总链见 spec §4：显式意图（自动化已存模型 / Subagents 覆盖 / 名册显式
// modelSelection / 会话已持久化选择）一律优先于方案；方案只在"无人显式指定"时充当缺省。

import { z } from "zod";
import { modelSelectionSchema, type ModelSelection } from "./model-selection.js";

/** 方案槽位类别：general 通用 / plan 计划 / coding 编程 / creation 创作 / subtask 子任务。 */
export const MODEL_PRESET_CATEGORIES = [
  "general",
  "plan",
  "coding",
  "creation",
  "subtask",
] as const;

export const modelPresetCategorySchema = z.enum(MODEL_PRESET_CATEGORIES);
export type ModelPresetCategory = z.infer<typeof modelPresetCategorySchema>;

/** UI 展示顺序 = 数组顺序；general 恒在首位（必填槽位）。 */
export const MODEL_PRESET_OPTIONAL_CATEGORIES = [
  "plan",
  "coding",
  "creation",
  "subtask",
] as const satisfies readonly Exclude<ModelPresetCategory, "general">[];

const modelPresetSlotsSchema = z
  .object({
    general: modelSelectionSchema,
    plan: modelSelectionSchema.optional(),
    coding: modelSelectionSchema.optional(),
    creation: modelSelectionSchema.optional(),
    subtask: modelSelectionSchema.optional(),
  })
  .strict();

const modelPresetIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^preset-[a-z0-9-]+$/, "preset id must match preset-<slug>");

export const modelPresetSchema = z
  .object({
    id: modelPresetIdSchema,
    name: z.string().trim().min(1).max(64),
    slots: modelPresetSlotsSchema,
    createdAt: z.number().int().nonnegative(),
    updatedAt: z.number().int().nonnegative(),
  })
  .strict();

export type ModelPreset = z.infer<typeof modelPresetSchema>;

/** 生成方案 id（preset-<8hex>）；UI 创建时调用，id 生成后不变（activeModelPresetId 的引用锚点）。 */
export function createModelPresetId(randomHex: () => string = defaultRandomHex): string {
  return `preset-${randomHex()}`;
}

function defaultRandomHex(): string {
  // shared 是同构包：优先 WebCrypto；这里只要求注册表内唯一性、不要求密码学强度，
  // 无 WebCrypto 的极端环境用时间戳 + Math.random 兜底即可。
  const globalCrypto = typeof globalThis.crypto !== "undefined" ? globalThis.crypto : undefined;
  if (globalCrypto?.getRandomValues) {
    const bytes = new Uint8Array(4);
    globalCrypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now().toString(16)}${Math.floor(Math.random() * 0xffff)
    .toString(16)
    .padStart(4, "0")}`.slice(-8);
}

/**
 * 槽位解析（spec §4 方案解析层）：指定类别槽位缺失 → 回退 general。
 * 返回 undefined = 无方案可解析，调用方回退既有链（Recent → Host preferred → CLI 缺省）。
 */
export function resolvePresetSlot(
  preset: ModelPreset | undefined | null,
  category: ModelPresetCategory,
): ModelSelection | undefined {
  if (!preset) return undefined;
  const slot = preset.slots[category];
  return slot ? cloneModelSelection(slot) : cloneModelSelection(preset.slots.general);
}

function cloneModelSelection(selection: ModelSelection): ModelSelection {
  return {
    providerId: selection.providerId,
    modelId: selection.modelId,
    ...(selection.options ? { options: { ...selection.options } } : {}),
  };
}

/**
 * 按角色映射类别（spec §4 角色表）：master/普通 UI 会话 = general；一次性 subagent =
 * subtask；计划模式提交 = plan；worker 会话的类别来自名册 modelCategory（调用方传入）。
 */
export function resolveRoleModelSelection(input: {
  preset: ModelPreset | undefined | null;
  /** worker 会话的编制类别；master/普通会话缺席。 */
  workerCategory?: ModelPresetCategory | null;
  /** 计划模式提交覆盖（UI 提交面）；只影响本次解析，不改变角色槽位。 */
  planEnabled?: boolean;
}): ModelSelection | undefined {
  if (input.planEnabled) return resolvePresetSlot(input.preset, "plan");
  if (input.workerCategory) return resolvePresetSlot(input.preset, input.workerCategory);
  return resolvePresetSlot(input.preset, "general");
}
