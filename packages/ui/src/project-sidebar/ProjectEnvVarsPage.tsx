import { useCallback, useEffect, useMemo, useState } from "react";
import { KeyRound, LoaderCircle, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { normalizeProjectEnvKey, type ProjectEnvVar, type TriggerEntry } from "@stepvoke/shared";
import { Button } from "@/components/ui/button.js";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog.js";
import { Badge } from "@/components/ui/badge.js";
import { Input } from "@/components/ui/input.js";
import { Switch } from "@/components/ui/switch.js";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.js";
import { toast } from "@/components/ui/toast.js";
import { useStepvokeIntl } from "@/i18n/IntlProvider.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { logger } from "@/logger.js";

/**
 * 项目环境变量表整页视图（2026-12-03，specs/project-env-vars.md；同日用户裁决修订：
 * ①弹窗改整页——与运营面板同款导航链与窄边距版式；②表格状态优先——落地即表格
 * （表头 + 数据行 + 底部「添加变量」弱占位行），点占位行/行内编辑按钮才进入行内
 * 输入态，不预置常驻表单）。
 * 第四轮真机反馈（2026-12-04）三点修订：
 * ③容器/行分隔线显式 `border-border` 浅色 token——裸 `border` 在 Tailwind v4 下取
 *   currentColor，渲染成近黑边框，观感生硬（用户原话「不要用黑边框，浅灰色都行」）；
 * ④编辑态开关加常显文字标签——此前只有 aria-label，视觉上分不清；
 * ⑤触发器已声明（script config envKeys）但表中尚不存在的 key 投影为「待填写」行
 *   （值为空 + 「不可用」warning 徽章 + 声明触发器名 + 「填写」就地锁定 key 补值）——
 *   用户不必手动抄变量名。纯前端派生不落库，声明消失（触发器删除/改声明）即消失；
 *   补值保存后自然并入数据行，侧栏「不可用」徽章随引擎重解析消隐。
 * ⑥机密概念自 UI 退役（2026-12-04 用户裁决：「机密选项用户根本看不懂，先去掉吧，当前只
 *   明文存储」）——不再提供机密开关与掩码/眼睛，值一律明文展示；行保存显式 isSecret=false
 *   （存量 isSecret 行经 UI 编辑一并归一为明文落库；启停直改走 merge 保持字段不动）。
 *   服务面 isSecret 字段与加密机制保留（spec §3.1 数据模型不动，agent 工具面不动）。
 * 写路径成功后刷新列表；引擎侧消费变更（防抖重启依赖命中的常驻脚本）。
 */

/** 行内编辑态：null = 纯表格；new = 底部占位行激活；fill = 待填写行就地补值（key 锁定）；
 * edit:<key> = 该行进入输入态。 */
type EditingState =
  | { mode: "new" }
  | { mode: "fill"; pendingKey: string }
  | { mode: "edit"; originalKey: string }
  | null;

interface RowDraft {
  key: string;
  value: string;
  description: string;
  enabled: boolean;
}

const EMPTY_DRAFT: RowDraft = {
  key: "",
  value: "",
  description: "",
  enabled: true,
};

/** 五列表格（变量名/值/描述/启用/操作）的行网格；表头与各类行共用一套列宽。 */
const ROW_GRID =
  "grid grid-cols-[minmax(150px,1.1fr)_minmax(200px,1.5fr)_minmax(160px,1.5fr)_auto_auto] items-center gap-3";

/**
 * 截断单元格的悬浮全文（2026-12-20 用户反馈：截断后要点编辑才能看全）。用与侧栏
 * 「待填写」角标同款的 Tooltip 浮层（用户点名该样式），不限宽会顶出屏幕。
 */
function TruncatedHoverCell({ text, className }: { text: string; className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={className}>{text}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-[360px] break-words">
        <span className="text-ui-sm">{text}</span>
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * 触发器快照轮询兜底间隔：声明投影的刷新与 useTriggerSnapshots 同款三路合并
 * （挂载拉取 / `state:triggers` 广播 / 轮询兜底），间隔取同一值。
 */
const TRIGGER_DECL_POLL_INTERVAL_MS = 30_000;

/**
 * 行内编辑态的五个格子（key/值/描述/双开关/保存取消）。以 fragment 返回，由父级
 * grid 行直接排布；三种编辑形态（new/fill/edit）共用，key 字段按锁定与否切换渲染。
 * 双开关带常显文字标签（2026-12-04 用户反馈：裸开关分不清用途）。
 */
function EnvVarEditorCells(props: {
  draft: RowDraft;
  onDraftChange: (patch: Partial<RowDraft>) => void;
  /** 非 null = key 锁定（值为锁定 key，禁改）；null = key 可输入（new 形态）。 */
  keyLocked: string | null;
  autoFocusField?: "key" | "value";
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { intl } = useStepvokeIntl();
  return (
    <>
      {props.keyLocked !== null ? (
        <Input
          value={props.keyLocked}
          disabled
          aria-label={intl.formatMessage({ id: "projectEnv.field.key" })}
        />
      ) : (
        <Input
          value={props.draft.key}
          autoFocus={props.autoFocusField === "key"}
          placeholder="MY_API_KEY"
          onChange={(event) => props.onDraftChange({ key: event.target.value })}
          aria-label={intl.formatMessage({ id: "projectEnv.field.key" })}
        />
      )}
      <Input
        value={props.draft.value}
        autoFocus={props.autoFocusField === "value"}
        onChange={(event) => props.onDraftChange({ value: event.target.value })}
        aria-label={intl.formatMessage({ id: "projectEnv.field.value" })}
      />
      <Input
        value={props.draft.description}
        onChange={(event) => props.onDraftChange({ description: event.target.value })}
        aria-label={intl.formatMessage({ id: "projectEnv.field.description" })}
      />
      <div className="flex items-center gap-1.5">
        <span className="flex items-center gap-1.5 text-ui-xs text-foreground-subtle">
          <Switch
            checked={props.draft.enabled}
            onCheckedChange={(checked) => props.onDraftChange({ enabled: checked })}
            aria-label={intl.formatMessage({ id: "projectEnv.field.enabled" })}
          />
          {intl.formatMessage({ id: "projectEnv.field.enabled" })}
        </span>
      </div>
      <div className="flex items-center justify-end gap-1">
        <Button size="sm" disabled={props.saving} onClick={props.onSave}>
          {intl.formatMessage({ id: "projectEnv.action.save" })}
        </Button>
        <Button variant="ghost" size="sm" onClick={props.onCancel}>
          {intl.formatMessage({ id: "projectEnv.action.cancel" })}
        </Button>
      </div>
    </>
  );
}

export function ProjectEnvVarsPage({ workspacePath }: { workspacePath: string }) {
  const { intl } = useStepvokeIntl();
  const services = useBaseWorkspaceServices();
  const service = services.projectEnvService;
  const [vars, setVars] = useState<ProjectEnvVar[]>([]);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [editing, setEditing] = useState<EditingState>(null);
  const [draft, setDraft] = useState<RowDraft>(EMPTY_DRAFT);
  const [deleteTarget, setDeleteTarget] = useState<ProjectEnvVar | null>(null);
  const [saving, setSaving] = useState(false);
  // 触发器快照的最小本地订阅（只为 script config 的 envKeys 声明投影「待填写」行）。
  // 不复用 project-sidebar 的 useTriggerSnapshots——那会造出 project-env → project-sidebar
  // 依赖，与 project-sidebar → project-env 成环；按 ui-implementation-import 纪律在此做
  // 形状镜像的最小拉取（挂载拉取 + state:triggers 广播 + 30s 轮询兜底）。
  // 2026-12-20 修订：侧栏入口「待填写」tag 走引擎 missingEnvKeys 聚合（useTriggerSnapshots，
  // 语义=缺行/空值/停用，与触发器「不可用」徽章同源），与本页「待填写行」的缺行口径是
  // 两回事——本页行存在的意义是把不存在的 key 显式摆出来让用户建，不共享此订阅。
  const triggerEngineService = services.triggerEngineService;
  const [declaredTriggers, setDeclaredTriggers] = useState<TriggerEntry[]>([]);

  const refreshVars = useCallback(async () => {
    if (!service) return;
    setLoadState("loading");
    try {
      setVars(await service.listVars({ workspacePath }));
      setLoadState("ready");
    } catch (cause) {
      logger.error("[project-env] 读取环境变量失败", cause);
      setLoadState("error");
    }
  }, [service, workspacePath]);

  useEffect(() => {
    void refreshVars();
  }, [refreshVars]);

  useEffect(() => {
    if (!triggerEngineService) {
      setDeclaredTriggers([]);
      return;
    }
    let stale = false;
    const refreshDecl = async () => {
      try {
        const view = await triggerEngineService.getSnapshot({ workspacePath });
        if (!stale) setDeclaredTriggers(view.triggers);
      } catch (cause) {
        // 快照读取失败不阻断本页：声明投影按空处理（仅影响「待填写」行的有无）。
        logger.error("[project-env] 读取触发器声明失败", cause);
      }
    };
    void refreshDecl();
    const subscription = services.broadcastService.onMessage((event) => {
      if (event.channel === "state:triggers") void refreshDecl();
    });
    const poll = window.setInterval(() => void refreshDecl(), TRIGGER_DECL_POLL_INTERVAL_MS);
    return () => {
      stale = true;
      subscription.dispose();
      window.clearInterval(poll);
    };
  }, [triggerEngineService, services.broadcastService, workspacePath]);

  // 全工作区脚本触发器的 envKeys 声明：key → 声明它的触发器名列表（同名去重）。
  // 注册表写入侧已归一（trim+大写），这里再过一遍 normalize 兜底手写注册表场景。
  const declaredByKey = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const trigger of declaredTriggers) {
      if (trigger.config.kind !== "script") continue;
      for (const rawKey of trigger.config.envKeys ?? []) {
        const key = normalizeProjectEnvKey(rawKey);
        if (!key) continue;
        const names = map.get(key) ?? [];
        if (!names.includes(trigger.name)) names.push(trigger.name);
        map.set(key, names);
      }
    }
    return map;
  }, [declaredTriggers]);

  // 待填写行 = 已声明但表中不存在的 key（存在即算，含停用行——停用行有自己的启停开关）。
  const pendingKeys = useMemo(() => {
    const existing = new Set(vars.map((entry) => entry.key));
    return [...declaredByKey.keys()].filter((key) => !existing.has(key)).sort();
  }, [declaredByKey, vars]);

  const resetEditing = useCallback(() => {
    setEditing(null);
    setDraft(EMPTY_DRAFT);
  }, []);

  // 填写中的声明被并发收口（agent 侧已建同名变量 / 触发器改声明删掉了该 key）时
  // 收起填写态，落回表格展示。
  useEffect(() => {
    if (editing?.mode === "fill" && !pendingKeys.includes(editing.pendingKey)) {
      resetEditing();
    }
  }, [editing, pendingKeys, resetEditing]);

  const startNew = useCallback(() => {
    setEditing({ mode: "new" });
    setDraft(EMPTY_DRAFT);
  }, []);

  const startFillPending = useCallback((key: string) => {
    setEditing({ mode: "fill", pendingKey: key });
    setDraft({ ...EMPTY_DRAFT, key });
  }, []);

  const startEdit = useCallback((entry: ProjectEnvVar) => {
    setEditing({ mode: "edit", originalKey: entry.key });
    setDraft({
      key: entry.key,
      value: entry.value,
      description: entry.description,
      enabled: entry.enabled,
    });
  }, []);

  const patchDraft = useCallback((patch: Partial<RowDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
  }, []);

  const handleSave = async () => {
    if (!service || saving || editing === null) return;
    if (draft.key.trim().length === 0) {
      toast(intl.formatMessage({ id: "projectEnv.error.keyRequired" }));
      return;
    }
    setSaving(true);
    try {
      // 显式 isSecret: false（⑥裁决「当前只明文存储」）：UI 行保存=按所见内容落盘，
      // 存量 isSecret 行经编辑一并归一为明文落库（服务面解密→按新 flag 写回）。
      const saved = await service.setVar({
        workspacePath,
        key: draft.key,
        value: draft.value,
        isSecret: false,
        description: draft.description,
        enabled: draft.enabled,
      });
      toast(intl.formatMessage({ id: "projectEnv.toast.saved" }, { key: saved.key }));
      resetEditing();
      await refreshVars();
    } catch (cause) {
      logger.error("[project-env] 保存环境变量失败", cause);
      toast(
        intl.formatMessage(
          { id: "projectEnv.toast.saveFailed" },
          { error: cause instanceof Error ? cause.message : String(cause) },
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!service || deleteTarget === null) return;
    try {
      await service.deleteVar({ workspacePath, key: deleteTarget.key });
      toast(intl.formatMessage({ id: "projectEnv.toast.deleted" }, { key: deleteTarget.key }));
      if (editing?.mode === "edit" && editing.originalKey === deleteTarget.key) resetEditing();
      setDeleteTarget(null);
      await refreshVars();
    } catch (cause) {
      logger.error("[project-env] 删除环境变量失败", cause);
      toast(
        intl.formatMessage(
          { id: "projectEnv.toast.deleteFailed" },
          { error: cause instanceof Error ? cause.message : String(cause) },
        ),
      );
      setDeleteTarget(null);
    }
  };

  const toggleEnabled = async (entry: ProjectEnvVar, enabled: boolean) => {
    if (!service) return;
    try {
      await service.setVar({
        workspacePath,
        key: entry.key,
        value: entry.value,
        enabled,
        updatedBy: entry.updatedBy,
      });
      await refreshVars();
    } catch (cause) {
      logger.error("[project-env] 切换环境变量启停失败", cause);
      toast(
        intl.formatMessage(
          { id: "projectEnv.toast.saveFailed" },
          { error: cause instanceof Error ? cause.message : String(cause) },
        ),
      );
    }
  };

  const isNewRowActive = editing?.mode === "new";

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="text-ui-base font-medium">
          {intl.formatMessage({ id: "projectEnv.page.title" })}
        </h2>
        <p className="text-ui-sm text-foreground-subtle">
          {intl.formatMessage({ id: "projectEnv.page.description" })}
        </p>
      </div>
      {!service ? (
        <div className="py-10 text-center text-ui-sm text-foreground-subtle">
          {intl.formatMessage({ id: "projectEnv.page.unavailable" })}
        </div>
      ) : loadState === "idle" || loadState === "loading" ? (
        <div className="flex items-center justify-center gap-2 py-10 text-ui-sm text-foreground-subtle">
          <LoaderCircle className="size-4 animate-spin" />
          {intl.formatMessage({ id: "projectEnv.page.loading" })}
        </div>
      ) : loadState === "error" ? (
        <div className="py-10 text-center text-ui-sm text-destructive">
          {intl.formatMessage({ id: "projectEnv.page.loadFailed" })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <div className="min-w-[640px]">
            {/* 表头 */}
            <div className={`${ROW_GRID} border-b border-border bg-surface px-3 py-2 text-ui-sm font-medium text-foreground-subtle`}>
              <span>{intl.formatMessage({ id: "projectEnv.field.key" })}</span>
              <span>{intl.formatMessage({ id: "projectEnv.field.value" })}</span>
              <span>{intl.formatMessage({ id: "projectEnv.field.description" })}</span>
              <span>{intl.formatMessage({ id: "projectEnv.field.enabled" })}</span>
              <span />
            </div>
            {/* 数据行 */}
            {vars.map((entry) =>
              editing !== null && editing.mode === "edit" && editing.originalKey === entry.key ? (
                <div key={entry.key} className={`${ROW_GRID} border-b border-border px-3 py-1.5`}>
                  <EnvVarEditorCells
                    draft={draft}
                    onDraftChange={patchDraft}
                    keyLocked={editing.originalKey}
                    autoFocusField="value"
                    saving={saving}
                    onSave={() => void handleSave()}
                    onCancel={resetEditing}
                  />
                </div>
              ) : (
                <div
                  key={entry.key}
                  className={`group ${ROW_GRID} border-b border-border px-3 py-2 hover:bg-surface-hover`}
                >
                  <span className="min-w-0 truncate font-mono text-ui-sm">{entry.key}</span>
                  {/* 长值（URL 等）与描述截断后无法查看全文——悬浮浮层显示完整内容。 */}
                  <TruncatedHoverCell
                    text={entry.value}
                    className="min-w-0 truncate font-mono text-ui-sm"
                  />
                  <TruncatedHoverCell
                    text={entry.description}
                    className="min-w-0 truncate text-ui-sm text-foreground-subtle"
                  />
                  <Switch
                    checked={entry.enabled}
                    onCheckedChange={(checked) => void toggleEnabled(entry, checked)}
                  />
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={intl.formatMessage({ id: "projectEnv.action.edit" })}
                      onClick={() => startEdit(entry)}
                    >
                      <PencilIcon className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={intl.formatMessage({ id: "projectEnv.action.delete" })}
                      onClick={() => setDeleteTarget(entry)}
                    >
                      <Trash2Icon className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ),
            )}
            {/* 待填写行（第四轮真机反馈裁决）：触发器已声明但表中不存在的 key，值为空 +
                「不可用」徽章 + 声明触发器名；「填写」就地锁定 key 补值，保存后并入数据行。 */}
            {pendingKeys.map((key) => {
              const names = declaredByKey.get(key) ?? [];
              if (editing?.mode === "fill" && editing.pendingKey === key) {
                return (
                  <div key={`fill:${key}`} className={`${ROW_GRID} border-b border-border px-3 py-1.5`}>
                    <EnvVarEditorCells
                      draft={draft}
                      onDraftChange={patchDraft}
                      keyLocked={key}
                      autoFocusField="value"
                      saving={saving}
                      onSave={() => void handleSave()}
                      onCancel={resetEditing}
                    />
                  </div>
                );
              }
              return (
                <div
                  key={`pending:${key}`}
                  className={`group ${ROW_GRID} border-b border-border px-3 py-2 hover:bg-surface-hover`}
                >
                  <span className="min-w-0 truncate font-mono text-ui-sm">{key}</span>
                  <span className="text-ui-sm text-foreground-subtlest">
                    {intl.formatMessage({ id: "projectEnv.pending.valuePlaceholder" })}
                  </span>
                  <TruncatedHoverCell
                    text={intl.formatMessage(
                      { id: "projectEnv.pending.declaredBy" },
                      { names: names.join(", ") },
                    )}
                    className="min-w-0 truncate text-ui-sm text-foreground-subtle"
                  />
                  <Badge className="border-transparent bg-warning-surface text-warning-surface-foreground">
                    <KeyRound aria-hidden="true" data-icon="inline-start" />
                    {intl.formatMessage({ id: "triggerSidebar.status.envUnavailable" })}
                  </Badge>
                  <div className="flex items-center justify-end">
                    <Button variant="outline" size="sm" onClick={() => startFillPending(key)}>
                      {intl.formatMessage({ id: "projectEnv.pending.fill" })}
                    </Button>
                  </div>
                </div>
              );
            })}
            {/* 底部「添加变量」弱占位行（2026-12-03 用户裁决：不预置表单，点击才进入输入态）。 */}
            {isNewRowActive ? (
              <div className={`${ROW_GRID} px-3 py-1.5`}>
                <EnvVarEditorCells
                  draft={draft}
                  onDraftChange={patchDraft}
                  keyLocked={null}
                  autoFocusField="key"
                  saving={saving}
                  onSave={() => void handleSave()}
                  onCancel={resetEditing}
                />
              </div>
            ) : (
              <button
                type="button"
                data-testid="project-env-add-row"
                className="grid w-full grid-cols-[minmax(150px,1.1fr)_minmax(200px,1.5fr)_minmax(160px,1.5fr)_auto_auto] items-center gap-3 px-3 py-2 text-left text-ui-sm text-foreground-subtlest hover:bg-surface-hover hover:text-foreground-subtle"
                onClick={startNew}
              >
                <span className="flex items-center gap-1.5">
                  <PlusIcon className="size-3.5" />
                  {intl.formatMessage({ id: "projectEnv.action.addRow" })}
                </span>
                <span />
                <span />
                <span />
                <span />
              </button>
            )}
          </div>
        </div>
      )}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(next) => {
          if (!next) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {intl.formatMessage(
                { id: "projectEnv.delete.title" },
                { key: deleteTarget?.key ?? "" },
              )}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {intl.formatMessage({ id: "projectEnv.delete.description" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {intl.formatMessage({ id: "projectEnv.action.cancel" })}
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleDelete()}>
              {intl.formatMessage({ id: "projectEnv.action.delete" })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
