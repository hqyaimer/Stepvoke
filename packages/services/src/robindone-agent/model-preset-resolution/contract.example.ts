/**
 * model-preset-resolution 标准调用示例：任务门面 createTask 在模型缺省时解析
 * 宿主自动创建会话（触发器/ContactAgent 派发等路径）的方案槽位模型。
 */
import type { ModelSelection } from "@robindone/shared";
import type { ISettingService } from "../../setting/setting.js";
import { resolveActiveModelPreset, resolveAutoSessionModelSelection } from "./contract.js";
import type { ModelPresetSettings } from "./contract.js";

export async function exampleAutoSessionModelSelection(
  settingService: Pick<ISettingService, "get"> | undefined,
  workspacePath: string,
  agentIdentity?: { kind: "worker"; workerId: string },
): Promise<ModelSelection | undefined> {
  if (!settingService) return undefined;
  // 读取失败按缺省处理（undefined = 既有模型链），不阻断会话创建。
  const settings = await settingService.get().catch(() => undefined);
  return resolveAutoSessionModelSelection({ settings, workspacePath, agentIdentity });
}

export function exampleActivePreset(settings: ModelPresetSettings | undefined) {
  // 悬空 activeModelPresetId 按"未启用方案"处理（spec §3.1）。
  return resolveActiveModelPreset(settings);
}
