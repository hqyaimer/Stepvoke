// ============================================================
// composer 草稿的模型方案派生（2026-12-03，正身 specs/model-presets.md §5 注入点 #2、§7）
// ============================================================
// 纯函数（无 React/IO）：给定当前方案、草稿上下文与 Host 目录，产出草稿的有效
// modelSelection。优先级（用户裁决 1「单独指定优先」+ 第四轮裁决「所有对话默认跟随
// 方案」）：
//
// 1. 计划模式提交（planEnabled）：plan 槽位是全局裁决（原始需求：任意 agent 计划模式
//    用计划模型），覆盖显式选择；槽位不可用回退显式/既有链。
// 2. 普通态：**显式选择优先**——用户在 composer 手选的具体模型是会话级覆盖，不被方案
//    拉回（2026-12-03 真机勘误：首版实现无条件返回槽位，显式选择永远被吞掉，模型
//    切不动）；「跟随方案」菜单项把槽位值写回显式意图，即解除覆盖的回程票。
// 3. 未显式选过（草稿 intent 为空）：有效选择**实时** = 当前方案 general 槽位——设置页
//    切方案即时刷新（spec §8.2）；方案槽位不可用（模型被删/目录不可达）回退既有链。
//    不再往草稿 intent 写种子：intent 保持空 = 持续跟随；提交经
//    createComposerSubmissionConfig 冻结派生结果，与显式选择同一出口。

import { resolvePresetSlot, type ModelPreset, type ModelSelection } from "@robindone/shared";
import type { ModelSelectionView } from "@robindone/services";

/** 选中槽位模型仍存在于目录时才返回完整选择；目录不可达时按身份返回（由提交门禁兜底）。 */
function withViewValidation(
  view: ModelSelectionView | null,
  selection: ModelSelection | undefined,
): ModelSelection | undefined {
  if (!selection) return undefined;
  if (!view) return selection;
  const model = view.providers
    .find((provider) => provider.providerId === selection.providerId)
    ?.models.find((candidate) => candidate.modelId === selection.modelId);
  // 模型已不在目录（被删/禁用）：不采用，回退既有链（与 resolveDraftInitialModelSelection
  // 的失效语义一致）。
  if (!model) return undefined;
  const values = model.config.optionSpecs.reasoningLevel.values;
  const reasoningLevel = selection.options?.reasoningLevel;
  if (reasoningLevel !== undefined && !values.includes(reasoningLevel)) {
    // 槽位档位对该模型失效：保留身份、清档位（"模型默认档"），不静默换档。
    return { providerId: selection.providerId, modelId: selection.modelId };
  }
  return selection;
}

/** 草稿有效选择（注入点 #2）：计划模式用 plan 槽位（全局裁决）；普通态显式选择优先，未显式选过则实时跟随方案 general 槽位。 */
export function resolvePresetDraftEffectiveSelection(input: {
  preset: ModelPreset | undefined | null;
  view: ModelSelectionView | null;
  /** 草稿显式选择（用户手选 / 已绑定会话恢复 / 「跟随方案」写回）；空 = 持续跟随方案。 */
  draftSelection: ModelSelection | undefined | null;
  planEnabled: boolean;
}): ModelSelection | undefined {
  if (input.planEnabled) {
    const planSlot = withViewValidation(
      input.view,
      resolvePresetSlot(input.preset ?? undefined, "plan"),
    );
    return planSlot ?? input.draftSelection ?? undefined;
  }
  if (input.draftSelection) return input.draftSelection;
  return (
    withViewValidation(input.view, resolvePresetSlot(input.preset ?? undefined, "general")) ??
    input.draftSelection ??
    undefined
  );
}
