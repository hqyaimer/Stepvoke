// ============================================================
// 宿主自动创建会话的模型方案缺省解析（2026-12-03，正身 specs/model-presets.md）
// ============================================================
// 触发器投递 / ContactAgent 派发 / 自动化等宿主侧创建的会话不经过 UI 草稿，
// params.modelSelection 缺席时此前直接落 CLI 缺省——与权限缺省升格
// （auto-session-default-mode，P3 第十三批）同一形状的问题。本模块是模型方案
// （AppSettings.modelPresets + activeModelPresetId）在任务门面（createTask）的
// 缺省解析规则：
//
//   显式意图（params.modelSelection / params.model）→ 不经过本解析（调用方守卫）
//   agentIdentity = worker → 名册条目显式 modelSelection > modelCategory 槽位 > general
//   其余（触发器订阅者 = master 等）→ general 槽位
//   无方案 / 方案 id 悬空 → undefined = 既有链（CLI 缺省），零迁移
//
// 任何解析异常按 undefined 处理不阻断创建（与权限缺省解析同一容错纪律）。
// 名册纪律沿用裁决：损坏/缺失按空编制 fail-safe（worker 视作未登记 → general 槽位），
// 不做文件夹扫描兜底。

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  resolvePresetSlot,
  workerRegistrySchema,
  type AppSettings,
  type ModelPreset,
  type ModelPresetCategory,
  type ModelSelection,
  type WorkerRegistry,
} from "@stepvoke/shared";
import { resolveWorkspaceSubagentRoot } from "../../subagents/subagentStorage.js";

/** 解析所需的最小设置形状（结构化：测试与调用方无需依赖完整 AppSettings）。 */
export type ModelPresetSettings = Pick<AppSettings, "modelPresets" | "activeModelPresetId">;

/** 当前生效方案：id 必须命中注册表条目，悬空按未启用处理（spec §3.1）。 */
export function resolveActiveModelPreset(
  settings: ModelPresetSettings | null | undefined,
): ModelPreset | undefined {
  const activeId = settings?.activeModelPresetId?.trim();
  if (!activeId) return undefined;
  return (settings?.modelPresets ?? []).find((preset) => preset.id === activeId);
}

export interface WorkerRosterModelFacts {
  /** 名册条目显式模型（模型方案裁决 1：单独指定优先于方案槽位）。 */
  explicitModelSelection?: ModelSelection;
  /** 编制类别（master 经 ManageWorkers 指定；缺席 = general）。 */
  modelCategory?: ModelPresetCategory;
}

/** 读单个 worker 的模型相关事实；任何异常（含 ENOENT/损坏）返回 undefined，按未登记处理。 */
export async function readWorkerRosterModelFacts(
  workspacePath: string,
  workerId: string,
): Promise<WorkerRosterModelFacts | undefined> {
  const entry = await readWorkerRosterEntry(workspacePath, workerId);
  if (!entry) return undefined;
  return {
    ...(entry.modelSelection ? { explicitModelSelection: entry.modelSelection } : {}),
    ...(entry.modelCategory ? { modelCategory: entry.modelCategory } : {}),
  };
}

/**
 * 读单个 worker 的名册产权（ownerId，specs/partner-agents.md §4「创建即归属」）：
 * 分管联系人执法（agentContactDispatch resolvePartnerWorkerContact）的「名册自有」
 * 豁免数据面。任何异常（含 ENOENT/损坏）返回 undefined，按无归属处理（不豁免）。
 */
export async function readWorkerRosterOwnerId(
  workspacePath: string,
  workerId: string,
): Promise<string | undefined> {
  const entry = await readWorkerRosterEntry(workspacePath, workerId);
  return entry?.ownerId;
}

/**
 * 读单个 worker 的名册身份摘要（2026-12-25 机主 worker 组新建对话执法数据面，
 * specs/multi-user.md §12.18）：host 连接门面把 owner createSession 的 targetWorkerId
 * 翻成 agentIdentity 前的名册校验。任何异常（含 ENOENT/损坏）返回 undefined，按未登记
 * 处理（调用方 fail-closed 拒绝）。
 */
export async function readWorkerRosterIdentity(
  workspacePath: string,
  workerId: string,
): Promise<{ workerId: string; workerName: string; status: WorkerRosterRegistryEntry["status"] } | undefined> {
  const entry = await readWorkerRosterEntry(workspacePath, workerId);
  if (!entry) return undefined;
  return { workerId: entry.id, workerName: entry.name, status: entry.status };
}

/**
 * 读全量名册产权清单（2026-12-16 名单裁剪，specs/partner-agents.md §5）：成员名册可见集
 * 「勾选集 ∪ 名册自有」的并集数据面（partnerRosterScope 反向请求的 host 执行器消费）。
 * 任何异常（含 ENOENT/损坏）返回空数组（按无名册处理，只剩勾选集）。
 */
export async function readWorkerRosterOwnerIds(
  workspacePath: string,
): Promise<Array<{ id: string; ownerId?: string }>> {
  const registryPath = join(resolveWorkspaceSubagentRoot(workspacePath), "workers.json");
  let raw: string;
  try {
    raw = await readFile(registryPath, "utf8");
  } catch {
    return [];
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return [];
  }
  const parsed = workerRegistrySchema.safeParse(json);
  if (!parsed.success) return [];
  return parsed.data.workers.map((worker) => ({
    id: worker.id,
    ...(worker.ownerId ? { ownerId: worker.ownerId } : {}),
  }));
}

async function readWorkerRosterEntry(
  workspacePath: string,
  workerId: string,
): Promise<WorkerRosterRegistryEntry | undefined> {
  const registryPath = join(resolveWorkspaceSubagentRoot(workspacePath), "workers.json");
  let raw: string;
  try {
    raw = await readFile(registryPath, "utf8");
  } catch {
    return undefined;
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const parsed = workerRegistrySchema.safeParse(json);
  if (!parsed.success) return undefined;
  return parsed.data.workers.find((worker) => worker.id === workerId);
}

type WorkerRosterRegistryEntry = WorkerRegistry["workers"][number];

/**
 * 宿主自动会话的模型方案缺省（spec §5 注入点 4）。settings 缺席/无方案返回 undefined；
 * worker 身份读名册解析类别，其余按 general。显式意图由调用方（createTask）先行短路，
 * 不在本函数职责内。
 */
export async function resolveAutoSessionModelSelection(input: {
  settings?: ModelPresetSettings | null;
  workspacePath: string;
  agentIdentity?: { kind: "worker"; workerId: string } | null;
}): Promise<ModelSelection | undefined> {
  const preset = resolveActiveModelPreset(input.settings);
  if (!preset) return undefined;
  const identity = input.agentIdentity?.kind === "worker" ? input.agentIdentity : undefined;
  if (!identity) return resolvePresetSlot(preset, "general");
  const facts = await readWorkerRosterModelFacts(input.workspacePath, identity.workerId);
  // 名册显式 modelSelection 优先（用户裁决 1：单独指定优先）。
  if (facts?.explicitModelSelection) {
    return {
      providerId: facts.explicitModelSelection.providerId,
      modelId: facts.explicitModelSelection.modelId,
      ...(facts.explicitModelSelection.options
        ? { options: { ...facts.explicitModelSelection.options } }
        : {}),
    };
  }
  return resolvePresetSlot(preset, facts?.modelCategory ?? "general");
}
