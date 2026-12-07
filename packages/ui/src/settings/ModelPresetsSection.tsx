import { useCallback, useMemo, useState } from "react";
import { Check, Layers, Pencil, Plus, Trash2 } from "lucide-react";
import {
  MODEL_PRESET_CATEGORIES,
  ROBINDONE_AGENT_PROVIDER,
  createModelPresetId,
  modelPresetSchema,
  type ModelPreset,
  type ModelPresetCategory,
  type ModelSelection,
} from "@robindone/shared";
import { completeNewModelSelection, type ModelSelectionView } from "@robindone/provider";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { useOptionalServices } from "@/hooks/useServices.js";
import { useModelSelectionServiceView } from "@/hooks/useModelSelectionView.js";
import { buildRegistryModelSelectGroups } from "@/lib/modelSelectionGroups.js";
import { decodeCustomModelValue } from "@/lib/robindoneCustomModelValue.js";
import { useRobinDoneIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { toast } from "@/components/ui/toast.js";
import { SettingsGroupCard, SettingsRow } from "@/settings/SettingsPageParts.js";
import {
  ModelConfigSelect,
  type ModelSelectFooterAction,
  type ModelSelectGroup,
  type ModelSelectGroupItem,
} from "@/ModelConfigSelect.js";
import { thoughtLevelLabelId } from "@/chat-input-toolbar/thoughtLevelLabels.js";

/**
 * 模型方案设置分区（2026-12-03，正身 specs/model-presets.md §6）。
 *
 * 方案 = 角色槽位 → 模型的模板：general 必填，plan/coding/creation/subtask 可选（空 =
 * 跟随通用）。列表 CRUD + 设为当前；保存写 AppSettings（useSettings 广播链），全部窗口/
 * 手机页即时生效（全局一份，用户裁决 3）。槽位候选与档位来自目标 Host Model Selection
 * View（与 composer/Subagents 设置同一候选来源）；选模型按 composer 同规填最高档
 * （completeNewModelSelection），档位可后改或清回「模型默认」。
 *
 * 触发器显示纪律（2026-12-03 真机首轮反馈）：设置页没有 composer 容器查询，
 * labelVisibilityClassName 必须显式传 inline-flex（缺省断点会把模型名整段隐藏只剩箭头）；
 * 空可选槽位触发器直接显示「跟随通用」，菜单底部提供同名默认项（selected 态随空槽位）；
 * 推理档位控件复用全局思考级别悬停提示与展示词表（max→「最高」），裸值不外露。
 */

const OPTIONAL_CATEGORIES: readonly Exclude<ModelPresetCategory, "general">[] = [
  "plan",
  "coding",
  "creation",
  "subtask",
];

/** Radix SelectItem 不接受空串 value；「模型默认」用哨兵表达并映射回 undefined。 */
const REASONING_DEFAULT_SENTINEL = "__preset_default__";

// memo 纪律（reactStableReferences）：ModelConfigSelect 的回调/常量不能是内联新引用。
const MODEL_ITEM_NEVER_LOCKED = () => false;

// 设置页没有 composer 容器查询；触发器必须传显式可见样式（同 SubagentsSection 先例），
// 否则 labelVisibilityClassName 缺省的 @xl/composer 断点会整段隐藏模型名只剩箭头。
const PRESET_SLOT_TRIGGER_CLASS_NAME =
  "h-8 w-fit max-w-56 min-w-0 justify-between gap-1 rounded-lg border border-input-border bg-input px-3 py-1.5 text-ui-base text-foreground hover:border-input-border-hover hover:bg-input focus-visible:border-input-border-focused focus-visible:bg-input-focused";

function findGroupsItemForSelection(
  groups: readonly ModelSelectGroup[],
  selection: ModelSelection | undefined,
): ModelSelectGroupItem | undefined {
  if (!selection) return undefined;
  for (const group of groups) {
    const matched = group.items.find((item) => {
      const decoded = decodeCustomModelValue(item.value);
      return decoded?.providerId === selection.providerId && decoded?.modelName === selection.modelId;
    });
    if (matched) return matched;
  }
  return undefined;
}

/** 档位值 → 展示词（查全局思考档位词表，"max"→「最高」等；表外值原样显示）。 */
function formatThoughtLevelLabel(
  intl: ReturnType<typeof useRobinDoneIntl>["intl"],
  value: string,
): string {
  const labelId = thoughtLevelLabelId(value);
  return labelId ? intl.formatMessage({ id: labelId }) : value;
}

function PresetSlotPicker({
  category,
  slot,
  groups,
  modelSelectionView,
  disabled,
  onModelChange,
  onReasoningChange,
  onClear,
}: {
  category: ModelPresetCategory;
  slot: ModelSelection | undefined;
  groups: readonly ModelSelectGroup[];
  modelSelectionView: ModelSelectionView | null;
  disabled: boolean;
  onModelChange: (selection: ModelSelection) => void;
  onReasoningChange: (level: string | undefined) => void;
  onClear: (() => void) | undefined;
}) {
  const { intl } = useRobinDoneIntl();
  const optional = category !== "general";
  // 空串身份（新建草稿种子 / 预填不可用）必须按「未设置」处理，否则触发器会渲染成 "/"。
  const hasIdentity = Boolean(slot?.providerId && slot.modelId);
  const reasoningLevels = useMemo(() => {
    if (!modelSelectionView || !hasIdentity) return [] as readonly string[];
    const model = modelSelectionView.providers
      .find((provider) => provider.providerId === slot?.providerId)
      ?.models.find((candidate) => candidate.modelId === slot?.modelId);
    return model?.config.optionSpecs.reasoningLevel.values ?? [];
  }, [modelSelectionView, hasIdentity, slot]);
  const matchedItem = useMemo(() => findGroupsItemForSelection(groups, slot), [groups, slot]);
  // 触发器显示名：候选命中用模型展示名，未命中回退 provider/model 原始值；
  // 空槽位即缺省语义——可选角色显示「跟随通用」，通用必填显示「选择模型」。
  const triggerLabel = hasIdentity
    ? (matchedItem?.name ?? `${slot?.providerId}/${slot?.modelId}`)
    : intl.formatMessage({
        id: optional
          ? "settings.modelPresets.slot.followGeneral"
          : "settings.modelPresets.slot.unset",
      });
  const footerActions = useMemo<readonly ModelSelectFooterAction[]>(
    () =>
      optional
        ? [
            {
              key: "model-preset-slot:follow-general",
              label: intl.formatMessage({ id: "settings.modelPresets.slot.followGeneral" }),
              selected: !slot,
              onSelect: () => onClear?.(),
            },
          ]
        : [],
    [intl, onClear, optional, slot],
  );
  const handleModelValueChange = useCallback(
    (value: string) => {
      const decoded = decodeCustomModelValue(value);
      if (!decoded?.providerId || !decoded.modelName) return;
      const selection = { providerId: decoded.providerId, modelId: decoded.modelName };
      // 选模型按 composer 同规补最高档（completeNewModelSelection）；该模型无档位
      // （返回 undefined）时只存身份，档位保持「模型默认」。
      onModelChange(
        modelSelectionView
          ? (completeNewModelSelection(modelSelectionView, selection) ?? selection)
          : selection,
      );
    },
    [modelSelectionView, onModelChange],
  );

  return (
    // SettingsRow wide 控制列只有 280px：模型触发器 + 档位下拉单行并排会溢出换行，
    // 左对齐留出右侧大片空白（真机反馈）。改右对齐竖排：模型一行、档位一行。
    <div className="flex flex-col items-end gap-1.5" data-testid={`model-preset-slot-${category}`}>
      <ModelConfigSelect
        modelGroups={groups}
        normalizedValue={matchedItem?.value ?? ""}
        triggerLabel={triggerLabel}
        showManageModelsAction={false}
        lockReasonMessage=""
        isItemLocked={MODEL_ITEM_NEVER_LOCKED}
        onValueChange={handleModelValueChange}
        disabled={disabled}
        contentAlign="end"
        focusSelectorOnClose={null}
        labelVisibilityClassName="inline-flex min-w-0"
        triggerLabelClassName="inline-flex min-w-0 truncate text-left"
        triggerClassName={PRESET_SLOT_TRIGGER_CLASS_NAME}
        footerActions={footerActions}
      />
      {hasIdentity && reasoningLevels.length > 0 ? (
        <div className="flex items-center gap-1.5">
          {/* 档位值（max 等）配可见小标，不再依赖悬停才可理解。 */}
          <span className="text-ui-xs text-foreground-subtle">
            {intl.formatMessage({ id: "chat.toolbar.thoughtLevel.tooltip" })}
          </span>
          <Select
            value={slot?.options?.reasoningLevel ?? REASONING_DEFAULT_SENTINEL}
            onValueChange={(next) =>
              onReasoningChange(next === REASONING_DEFAULT_SENTINEL ? undefined : next)
            }
            disabled={disabled}
          >
            <SelectTrigger
              className="h-8 w-32 gap-1 rounded-lg border border-input-border bg-input px-2 py-1.5 text-ui-base"
              aria-label={intl.formatMessage({ id: "chat.toolbar.thoughtLevel.tooltip" })}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={REASONING_DEFAULT_SENTINEL}>
                {intl.formatMessage({ id: "settings.modelPresets.slot.reasoningDefault" })}
              </SelectItem>
              {reasoningLevels.map((level) => (
                <SelectItem key={level} value={level}>
                  <span className="first-letter:uppercase">{formatThoughtLevelLabel(intl, level)}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </div>
  );
}

export function ModelPresetsSection({
  presets,
  activeModelPresetId,
  onPresetsChange,
  onActiveModelPresetIdChange,
}: {
  presets: readonly ModelPreset[];
  activeModelPresetId?: string;
  onPresetsChange: (next: ModelPreset[]) => Promise<void>;
  onActiveModelPresetIdChange: (next: string | undefined) => Promise<void>;
}) {
  const { intl } = useRobinDoneIntl();
  const services = useOptionalServices();
  // 方案是全局用户级事实；模型候选取当前上下文 Host 的 Selection View（与 composer 同源）。
  const modelSelectionRead = useModelSelectionServiceView(
    services?.modelSelectionService ?? null,
    true,
    "missing-target",
  );
  const modelSelectionView =
    modelSelectionRead.state.status === "ready" ? modelSelectionRead.state.view : null;
  const modelGroups = useMemo(() => {
    if (!modelSelectionView) return [];
    return buildRegistryModelSelectGroups(ROBINDONE_AGENT_PROVIDER, modelSelectionView, {
      startPlanBadgeLabel: intl.formatMessage({
        id: "settings.modelProvider.connectionMode.startPlanBadge",
      }),
      apiKeyLabel: intl.formatMessage({ id: "settings.modelProvider.apiKey" }),
      codingPlanLabel: intl.formatMessage({
        id: "settings.modelProvider.connectionMode.codingPlan",
      }),
    });
  }, [intl, modelSelectionView]);

  // 编辑态草稿（唯一 draft owner 是本组件；保存经 schema 校验后落 AppSettings）。
  const [draft, setDraft] = useState<ModelPreset | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);

  const startCreate = useCallback(() => {
    const now = Date.now();
    setIsNew(true);
    // 通用槽预填「模型设置里的默认模型」（preferredSelection，含档位）——与自动化新建
    // 固化 preferredSelection 同口径；默认模型不可用时留空，由必填校验兜底。
    const preferred = modelSelectionView?.preferredSelection;
    setDraft({
      id: createModelPresetId(),
      name: "",
      slots: {
        general: preferred
          ? {
              providerId: preferred.providerId,
              modelId: preferred.modelId,
              ...(preferred.options ? { options: { ...preferred.options } } : {}),
            }
          : { providerId: "", modelId: "" },
      },
      createdAt: now,
      updatedAt: now,
    });
  }, [modelSelectionView]);

  const startEdit = useCallback((preset: ModelPreset) => {
    setIsNew(false);
    setDraft(structuredClone(preset));
  }, []);

  const cancelEdit = useCallback(() => {
    setDraft(null);
    setIsNew(false);
  }, []);

  const saveDraft = useCallback(async () => {
    if (!draft || saving) return;
    const name = draft.name.trim();
    const general = draft.slots.general;
    // 保存校验：名称非空 + general 槽位身份完整（specs/model-presets.md §6；schema 再兜底）。
    if (!name || !general.providerId || !general.modelId) {
      toast(intl.formatMessage({ id: "settings.modelPresets.saveInvalid" }));
      return;
    }
    const parsed = modelPresetSchema.safeParse({
      ...draft,
      name,
      updatedAt: Date.now(),
    });
    if (!parsed.success) {
      logger.warn("[ModelPresetsSection] 方案校验失败", parsed.error.issues);
      toast(intl.formatMessage({ id: "settings.modelPresets.saveInvalid" }));
      return;
    }
    setSaving(true);
    try {
      const next = isNew
        ? [...presets, parsed.data]
        : presets.map((preset) => (preset.id === parsed.data.id ? parsed.data : preset));
      await onPresetsChange(next);
      // 新建方案不自动设为当前（显式「设为当前」才切换全局）。
      setDraft(null);
      setIsNew(false);
    } catch (error) {
      logger.warn("[ModelPresetsSection] 方案保存失败", error);
      toast(intl.formatMessage({ id: "settings.modelPresets.saveFailed" }));
    } finally {
      setSaving(false);
    }
  }, [draft, intl, isNew, onPresetsChange, presets, saving]);

  const deletePreset = useCallback(
    async (preset: ModelPreset) => {
      const next = presets.filter((entry) => entry.id !== preset.id);
      await onPresetsChange(next);
      // 删除当前使用中的方案一并清空 activeModelPresetId（spec §6：回到无方案态）。
      if (activeModelPresetId === preset.id) {
        await onActiveModelPresetIdChange(undefined);
      }
    },
    [activeModelPresetId, onActiveModelPresetIdChange, onPresetsChange, presets],
  );

  if (draft) {
    return (
      <SettingsGroupCard>
        <div className="flex flex-col gap-3 p-3">
          <div className="flex items-center gap-2">
            <Layers className="size-4 text-foreground-subtle" />
            <span className="text-ui-base font-semibold">
              {isNew
                ? intl.formatMessage({ id: "settings.modelPresets.createTitle" })
                : intl.formatMessage({ id: "settings.modelPresets.editTitle" })}
            </span>
          </div>
          <SettingsRow
            controlLayout="wide"
            label={intl.formatMessage({ id: "settings.modelPresets.name" })}
            control={
              <Input
                data-testid="model-preset-name"
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                className="w-64"
                placeholder={intl.formatMessage({ id: "settings.modelPresets.namePlaceholder" })}
              />
            }
          />
          {MODEL_PRESET_CATEGORIES.map((category) => {
            const slot = draft.slots[category];
            const optional = category !== "general";
            return (
              <SettingsRow
                key={category}
                controlLayout="wide"
                label={intl.formatMessage({ id: `settings.modelPresets.slot.${category}` })}
                description={intl.formatMessage({
                  id: `settings.modelPresets.slot.${category}Description`,
                })}
                control={
                  <div className="flex flex-col items-end gap-1">
                    <PresetSlotPicker
                      category={category}
                      slot={slot}
                      groups={modelGroups}
                      modelSelectionView={modelSelectionView}
                      disabled={saving}
                      onModelChange={(selection) =>
                        setDraft({
                          ...draft,
                          slots: { ...draft.slots, [category]: selection },
                        })
                      }
                      onReasoningChange={(level) => {
                        if (!slot) return;
                        setDraft({
                          ...draft,
                          slots: {
                            ...draft.slots,
                            [category]: level
                              ? {
                                  providerId: slot.providerId,
                                  modelId: slot.modelId,
                                  options: { reasoningLevel: level },
                                }
                              : {
                                  providerId: slot.providerId,
                                  modelId: slot.modelId,
                                },
                          },
                        });
                      }}
                      onClear={
                        optional
                          ? () =>
                              setDraft({
                                ...draft,
                                slots: {
                                  ...draft.slots,
                                  [category]: undefined,
                                } as typeof draft.slots,
                              })
                          : undefined
                      }
                    />
                    {optional ? (
                      <span className="text-ui-xs text-foreground-subtle">
                        {intl.formatMessage({ id: "settings.modelPresets.slot.optionalHint" })}
                      </span>
                    ) : null}
                  </div>
                }
              />
            );
          })}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" disabled={saving} onClick={cancelEdit}>
              {intl.formatMessage({ id: "common.cancel" })}
            </Button>
            <Button
              data-testid="model-preset-save"
              size="sm"
              disabled={saving || !draft.name.trim() || !draft.slots.general.providerId}
              onClick={() => void saveDraft()}
            >
              {intl.formatMessage({ id: "common.save" })}
            </Button>
          </div>
        </div>
      </SettingsGroupCard>
    );
  }

  return (
    <SettingsGroupCard>
      <div className="flex items-center justify-between p-3">
        <span className="text-ui-sm text-foreground-subtle">
          {intl.formatMessage({ id: "settings.modelPresets.description" })}
        </span>
        <Button data-testid="model-preset-create" variant="outline" size="sm" onClick={startCreate}>
          <Plus className="size-4" />
          {intl.formatMessage({ id: "settings.modelPresets.create" })}
        </Button>
      </div>
      {presets.length === 0 ? (
        <div className="px-3 pb-3 text-ui-sm text-foreground-subtle">
          {intl.formatMessage({ id: "settings.modelPresets.empty" })}
        </div>
      ) : (
        presets.map((preset) => {
          const active = preset.id === activeModelPresetId;
          const optionalCount = OPTIONAL_CATEGORIES.filter(
            (category) => preset.slots[category],
          ).length;
          return (
            <SettingsRow
              key={preset.id}
              controlLayout="wide"
              label={
                <span className="flex items-center gap-2">
                  {preset.name}
                  {active ? (
                    <span className="flex items-center gap-1 rounded-full bg-surface px-1.5 py-px text-ui-xs font-medium text-foreground">
                      <Check className="size-3" />
                      {intl.formatMessage({ id: "settings.modelPresets.activeBadge" })}
                    </span>
                  ) : null}
                </span>
              }
              description={`${preset.slots.general.providerId}/${preset.slots.general.modelId} · ${intl.formatMessage(
                { id: "settings.modelPresets.slotSummary" },
                { count: String(optionalCount) },
              )}`}
              control={
                <div className="flex items-center gap-1">
                  {active ? null : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void onActiveModelPresetIdChange(preset.id)}
                    >
                      {intl.formatMessage({ id: "settings.modelPresets.activate" })}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={intl.formatMessage({ id: "settings.modelPresets.edit" })}
                    onClick={() => startEdit(preset)}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={intl.formatMessage({ id: "settings.modelPresets.delete" })}
                    onClick={() => void deletePreset(preset)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              }
            />
          );
        })
      )}
    </SettingsGroupCard>
  );
}
