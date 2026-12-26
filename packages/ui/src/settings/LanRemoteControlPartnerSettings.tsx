import { useEffect, useRef, useState } from "react";
import {
  AGENT_RECONCILE_DEFAULT_CRON,
  isWorkerGroupId,
  workerIdFromWorkerGroupId,
  type AgentReconcileSchedule,
} from "@stepvoke/shared";
import { Button } from "@/components/ui/button.js";
import { Checkbox } from "@/components/ui/checkbox.js";
import { Input } from "@/components/ui/input.js";
import { toast } from "@/components/ui/toast.js";
import { useOptionalBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useStepvokeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";

/**
 * 受管环境条目（IWorktreeEnvService.listEnvironments 行的渲染进程最小结构面）。**刻意
 * 不 import @stepvoke/shared/worktree-env**——该模块 layout.ts 顶层 import node:crypto
 * （bucket hash），vite 对渲染进程 externalize 即崩（2026-12-15 真机首验实测）；类型经
 * services dist d.ts 传导，这里用同形结构收窄（结构赋值兼容）。
 */
interface ManagedWorktreeEntryView {
  path: string;
  bucket: string;
  name: string;
  sourceRoot: string | null;
  branchName: string | null;
  personId: string | null;
  state: "ok" | "missing" | "source-missing";
  dirty: boolean | null;
}

// LAN 用户管理的成员可见智能体与对账周期控件（2026-12-13 二轮修订，specs/partner-agents.md
// §5/§7）。从 LanRemoteControlSettingsSection 拆出（文件行数上限纪律）。2026-12-16 三轮
// 修订（用户裁决「可见智能体作为展开项放到已勾选的项目下面，在一个框内」）：独立编辑器
// 组件退役，worker 清单改为 hook 供 ProjectAccessPicker 内联渲染——每个已勾选项目行下
// 直接展开该成员可见的智能体勾选（master 不再作为可授权项出现，其职责与用户代理重叠；
// 存量 "master" 哨兵读兼容保留，勾选面不再提供）；对账周期控件不变。

/** 单项目内的可勾选智能体条目（worker 来自任务组投影；2026-12-16 起 master 不再列出）。 */
export interface ProjectAgentOption {
  id: string;
  label: string;
}

/**
 * worker 勾选清单数据源（原 MemberVisibleAgentsEditor 的加载逻辑提为 hook）：任务组
 * 投影的 worker 组（标题随 workers.json 注册表同步，组 id 后缀即 worker id = 可见智能体
 * 存储值），随勾选项目清单变化重载。编辑弹窗与添加成员弹窗各挂一份（路径集不同）。
 */
export function useWorkerOptionsByRootPath(
  editablePaths: readonly string[],
): Record<string, ProjectAgentOption[]> {
  const baseServices = useOptionalBaseWorkspaceServices();
  const [workersByRootPath, setWorkersByRootPath] = useState<
    Record<string, ProjectAgentOption[]>
  >({});

  useEffect(() => {
    let disposed = false;
    const load = async () => {
      const projectService = baseServices?.projectService;
      const taskGroupService = baseServices?.taskGroupService;
      if (!projectService || !taskGroupService || editablePaths.length === 0) {
        setWorkersByRootPath({});
        return;
      }
      try {
        const [projects, structure] = await Promise.all([
          projectService.readProjects(),
          taskGroupService.read(),
        ]);
        const editableSet = new Set(editablePaths);
        const next: Record<string, ProjectAgentOption[]> = {};
        for (const project of projects) {
          if (project.deleted) continue;
          const rootPath =
            project.roots.find((root) => root.isPrimary)?.rootPath ?? project.roots[0]?.rootPath;
          if (!rootPath || !editableSet.has(rootPath)) continue;
          next[rootPath] = structure.groups
            .filter((group) => group.projectId === project.id && isWorkerGroupId(group.id))
            .map((group) => ({
              id: workerIdFromWorkerGroupId(group.id),
              label: group.title,
            }));
        }
        if (!disposed) setWorkersByRootPath(next);
      } catch (error) {
        logger.warn("[LanRemoteControlSettings] load member visible agent options failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    };
    void load();
    return () => {
      disposed = true;
    };
  }, [baseServices, editablePaths]);

  return workersByRootPath;
}

export type LanRemoteControlProjectOption = { rootPath: string; name: string };

/**
 * 「可访问项目」勾选清单（配置弹窗与添加成员弹窗共用）：搜索过滤 + 滚动清单 + 主目录 path 副行。
 * 勾选语义由调用方决定——配置弹窗即时落盘，添加弹窗先存草稿、创建时一并提交。
 * 2026-12-16 三轮修订（用户裁决）：可见智能体内联到已勾选项目行下展开（同一框，不再
 * 单独分区）——传 onToggleAgent 即启用；master 不再作为可授权项出现（职责与用户代理
 * 重叠，存量哨兵读兼容由种子过滤清理）。
 */
export function ProjectAccessPicker({
  options,
  search,
  onSearchChange,
  selectedPaths,
  onToggle,
  agentsByRootPath,
  selectedAgents,
  onToggleAgent,
}: {
  options: LanRemoteControlProjectOption[];
  search: string;
  onSearchChange: (next: string) => void;
  selectedPaths: readonly string[];
  onToggle: (rootPath: string, checked: boolean) => void;
  /** 项目主目录 path → 该项目可勾选的 worker 清单；与 onToggleAgent 成对提供。 */
  agentsByRootPath?: Record<string, ProjectAgentOption[]>;
  /** 项目主目录 path → 已勾选的可见智能体 id 草稿。 */
  selectedAgents?: Record<string, string[]>;
  onToggleAgent?: (rootPath: string, agentId: string, checked: boolean) => void;
}) {
  const { intl } = useStepvokeIntl();
  const query = search.trim().toLowerCase();
  const filtered =
    query.length === 0
      ? options
      : options.filter(
          (option) =>
            option.name.toLowerCase().includes(query) ||
            option.rootPath.toLowerCase().includes(query),
        );
  return (
    <>
      {options.length > 0 ? (
        <Input
          value={search}
          placeholder={intl.formatMessage({
            id: "settings.lanRemoteControl.persons.projects.searchPlaceholder",
          })}
          onChange={(event) => onSearchChange(event.target.value)}
        />
      ) : null}
      <div className="max-h-[min(420px,60vh)] space-y-1 overflow-y-auto">
        {options.length === 0 ? (
          <p className="px-1 py-2 text-ui-sm text-foreground-subtle">
            {intl.formatMessage({ id: "settings.lanRemoteControl.persons.projects.empty" })}
          </p>
        ) : filtered.length === 0 ? (
          <p className="px-1 py-2 text-ui-sm text-foreground-subtle">
            {intl.formatMessage({ id: "settings.lanRemoteControl.persons.projects.searchEmpty" })}
          </p>
        ) : (
          filtered.map((project) => {
            const checked = selectedPaths.includes(project.rootPath);
            const workers = agentsByRootPath?.[project.rootPath] ?? [];
            const agentSelected = selectedAgents?.[project.rootPath] ?? [];
            return (
              <div key={project.rootPath}>
                <label
                  className="flex items-center gap-2 rounded-lg px-2 py-2 text-ui-sm transition-colors hover:bg-hover"
                  data-testid={`settings-lan-remote-control-person-project-${project.rootPath}`}
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(next) => onToggle(project.rootPath, next === true)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{project.name}</span>
                    <span className="block truncate text-ui-xs text-foreground-subtle">
                      {project.rootPath}
                    </span>
                  </span>
                </label>
                {/* 可见智能体内联展开（仅已勾选项目；2026-12-16 用户裁决「一个框内」）：
                    勾选项目后其 worker 清单缩进出现在项目行下，不勾不展开。 */}
                {checked && onToggleAgent ? (
                  <div className="mb-1 ml-7 mr-1 flex flex-col gap-1 rounded-md border border-border px-2 py-1.5">
                    {workers.map((worker) => (
                      <label key={worker.id} className="flex items-center gap-2 text-ui-sm">
                        <Checkbox
                          checked={agentSelected.includes(worker.id)}
                          onCheckedChange={(next) =>
                            onToggleAgent(project.rootPath, worker.id, next === true)
                          }
                        />
                        <span className="truncate">{worker.label}</span>
                      </label>
                    ))}
                    {workers.length === 0 ? (
                      <span className="text-ui-sm text-foreground-subtle">
                        {intl.formatMessage({
                          id: "settings.lanRemoteControl.persons.visibleAgentsEmpty",
                        })}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </>
  );
}

/**
 * LAN 多用户用户管理（2026-12-11 批 2，specs/multi-user.md §4/§5.1）：建人/专属链接/启停/项目白名单。
 * 添加成员走弹窗一次设置名字 + 可访问项目（2026-12-12 用户裁决）；配置既有成员走「可访问项目」弹窗。
 */
/**
 * 固定间隔分钟合法域（与 agentReconcileScheduleSchema 同域：下限 1 分钟〔2026-12-21 放开
 * 原 15 下限，测试期需要分钟级间隔；无 diff 到点静默跳过，短周期空转零成本〕~ 上限 10080
 * 分钟 = 7 天）；越界值失焦时回退已提交值并以 toast 告知，不落盘。
 */
const RECONCILE_INTERVAL_MIN_MINUTES = 1;
const RECONCILE_INTERVAL_MAX_MINUTES = 10_080;

/**
 * 对账周期控件（specs/partner-agents.md §7）：模式选择（默认 cron / 自定义 cron /
 * 固定间隔 / 仅手动）+ 对应值输入。缺席 = 默认每日 04:00（AGENT_RECONCILE_DEFAULT_CRON）。
 */
export function ReconcileScheduleControl({
  value,
  onChange,
}: {
  value: AgentReconcileSchedule | undefined;
  onChange: (next: AgentReconcileSchedule) => void;
}) {
  const { intl } = useStepvokeIntl();
  const mode = value?.mode ?? "cron";
  const committedCron = value?.cron ?? "";
  const committedInterval =
    value?.intervalMinutes !== undefined ? String(value.intervalMinutes) : "";
  const cronRef = useRef<HTMLInputElement>(null);
  const intervalRef = useRef<HTMLInputElement>(null);
  // **非受控输入**（2026-12-21 用户裁决「失去焦点时才保存」，终版形态）。演进三步：
  // ①初版受控值 + 逐键提交——有效性门丢弃越界中间态（打了不动）、逐键落盘往返回灌吞键，
  //   且逐键触发订阅重播种；②受控草稿态——草稿回灌若挂上失焦引发的 state 变化，会在 IPC
  //   往返完成前用旧已提交值冲掉草稿（「失焦瞬间变回原值」）；③**真机截图实锤终局**：存在
  //   onChange 不触发的输入路径（输入法组字期间 React 抑制 onChange），草稿停旧值，任何一次
  //   父级重渲染都用旧受控值覆盖输入框 DOM——用户输入 "2" 未失焦即弹回 "24"。受控路线在此
  //   类输入下结构性不可修，改 **uncontrolled**：DOM 即编辑期唯一事实源，重渲染永不触碰；
  //   已提交值变化只在**未聚焦**时同步 DOM（聚焦中绝不打断输入）；失焦/回车提交 DOM 真值
  //   （`event.currentTarget.value`），组字中的回车是确认组字不是提交（isComposing 守卫）。
  useEffect(() => {
    const el = cronRef.current;
    if (el && document.activeElement !== el && el.value !== committedCron) {
      el.value = committedCron;
    }
  }, [committedCron]);
  useEffect(() => {
    const el = intervalRef.current;
    if (el && document.activeElement !== el && el.value !== committedInterval) {
      el.value = committedInterval;
    }
  }, [committedInterval]);

  const commitCron = (domValue: string) => {
    const next = domValue.trim();
    const el = cronRef.current;
    if (next.length > 0 && next !== committedCron) {
      onChange({ mode: "cron", cron: next });
    } else if (el && el.value !== committedCron) {
      // 值未变化（含清空/非法回退）：直接把 DOM 归一回已提交值，不落盘。
      el.value = committedCron;
    }
  };
  const commitInterval = (domValue: string) => {
    const parsed = Number(domValue.trim());
    const el = intervalRef.current;
    const valid =
      domValue.trim() !== "" &&
      Number.isInteger(parsed) &&
      parsed >= RECONCILE_INTERVAL_MIN_MINUTES &&
      parsed <= RECONCILE_INTERVAL_MAX_MINUTES;
    if (valid) {
      if (parsed !== value?.intervalMinutes) {
        onChange({ mode: "interval", intervalMinutes: parsed });
      }
      if (el && el.value !== String(parsed)) {
        el.value = String(parsed); // 归一显示（如前导 0）
      }
    } else {
      if (el && el.value !== committedInterval) {
        el.value = committedInterval; // 越界/清空：回退已提交值，不落盘
        // 静默回退曾让「输 2 被弹回 24」被误判为输入 bug 四轮排查（2026-12-21 实锤）——
        // 回退必须可见。
        toast(
          intl.formatMessage(
            { id: "settings.lanRemoteControl.persons.reconcile.intervalInvalid" },
            { min: RECONCILE_INTERVAL_MIN_MINUTES, max: RECONCILE_INTERVAL_MAX_MINUTES },
          ),
          { durationMs: 4000, position: "top-center", variant: "warning" },
        );
      }
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label={intl.formatMessage({ id: "settings.lanRemoteControl.persons.reconcile.mode" })}
        value={mode}
        onChange={(event) => {
          const nextMode = event.target.value as AgentReconcileSchedule["mode"];
          if (nextMode === "manual") {
            onChange({ mode: "manual" });
          } else if (nextMode === "interval") {
            onChange({ mode: "interval", intervalMinutes: value?.intervalMinutes ?? 1440 });
          } else {
            onChange({ mode: "cron", cron: value?.cron ?? AGENT_RECONCILE_DEFAULT_CRON });
          }
        }}
        className="h-8 rounded-md border border-border bg-background px-2 text-ui-sm"
      >
        <option value="cron">
          {intl.formatMessage({ id: "settings.lanRemoteControl.persons.reconcile.modeCron" })}
        </option>
        <option value="interval">
          {intl.formatMessage({ id: "settings.lanRemoteControl.persons.reconcile.modeInterval" })}
        </option>
        <option value="manual">
          {intl.formatMessage({ id: "settings.lanRemoteControl.persons.reconcile.modeManual" })}
        </option>
      </select>
      {mode === "cron" ? (
        <Input
          ref={cronRef}
          defaultValue={committedCron}
          placeholder={AGENT_RECONCILE_DEFAULT_CRON}
          onBlur={(event) => commitCron(event.currentTarget.value)}
          onKeyDown={(event) => {
            // 组字中的 Enter 是「确认组字」不是提交（IME isComposing 守卫）。
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              commitCron(event.currentTarget.value);
            }
          }}
          className="w-40 text-ui-sm"
        />
      ) : null}
      {mode === "interval" ? (
        <Input
          ref={intervalRef}
          defaultValue={committedInterval}
          inputMode="numeric"
          placeholder="1440"
          onBlur={(event) => commitInterval(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              commitInterval(event.currentTarget.value);
            }
          }}
          className="w-24 text-ui-sm"
        />
      ) : null}
    </div>
  );
}

/** 可见智能体表条目类型再导出（SettingsPage 装配链共用，避免重复 import 面）。 */
export type MemberVisibleAgentsMap = Record<string, Record<string, string[]>>;

/**
 * 成员环境列表（2026-12-15 批 4，specs/multi-user.md §8.2 裁决 6 / §12.14）：用户管理
 * 编辑弹窗内按人列出其受管 worktree（项目 / 分支 / 状态），支持删除（忙会话与未提交
 * 改动由服务面守卫拒绝；未提交改动二次确认走 force）。服务缺席（旧 wire/测试 double）
 * 整块不渲染（可选能力降级，同 partnerSessionDirectory 口径）。
 */
export function MemberEnvironmentsList({
  personId,
  projectPaths,
  projectOptions,
}: {
  personId: string;
  projectPaths: string[];
  projectOptions: Array<{ rootPath: string; name: string }>;
}) {
  const { intl } = useStepvokeIntl();
  const baseServices = useOptionalBaseWorkspaceServices();
  const worktreeEnvService = baseServices?.worktreeEnvService;
  const [entries, setEntries] = useState<ManagedWorktreeEntryView[] | null>(null);
  const [confirmingPath, setConfirmingPath] = useState<string | null>(null);
  const [busyPath, setBusyPath] = useState<string | null>(null);

  useEffect(() => {
    if (!worktreeEnvService) {
      setEntries(null);
      return;
    }
    let disposed = false;
    const load = async () => {
      try {
        const all = await worktreeEnvService.listEnvironments(projectPaths);
        if (!disposed) {
          setEntries(all.filter((entry) => entry.personId === personId));
        }
      } catch (error) {
        logger.warn("[LanRemoteControlSettings] list member environments failed", {
          error: error instanceof Error ? error.message : String(error),
        });
        if (!disposed) setEntries([]);
      }
    };
    void load();
    return () => {
      disposed = true;
    };
  }, [worktreeEnvService, personId, projectPaths]);

  if (!worktreeEnvService || entries === null || entries.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-ui-sm text-foreground-subtle">
        {intl.formatMessage({ id: "settings.lanRemoteControl.persons.environments.title" })}
      </p>
      {entries.map((entry) => {
        const projectName =
          projectOptions.find((candidate) => candidate.rootPath === entry.sourceRoot)?.name ??
          entry.name;
        return (
          <div
            key={entry.path}
            className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1.5"
          >
            <div className="min-w-0">
              <span className="truncate text-ui-sm font-medium">{projectName}</span>
              <span className="ml-2 truncate text-ui-sm text-foreground-subtle">
                {entry.branchName ?? "—"}
                {entry.dirty === true
                  ? ` · ${intl.formatMessage({ id: "settings.lanRemoteControl.persons.environments.dirty" })}`
                  : ""}
                {entry.state === "missing" || entry.state === "source-missing"
                  ? ` · ${intl.formatMessage({ id: "settings.lanRemoteControl.persons.environments.broken" })}`
                  : ""}
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={busyPath === entry.path}
              onClick={() => {
                // 两段确认：首击 = 确认删除（脏环境二次确认才带 force）。
                if (confirmingPath !== entry.path) {
                  setConfirmingPath(entry.path);
                  return;
                }
                setBusyPath(entry.path);
                setConfirmingPath(null);
                void worktreeEnvService
                  .removeEnvironment({
                    personId,
                    // 孤儿/残条目（sourceRoot 失效）没有可寻址项目——按 not-managed 拒绝即报错。
                    projectPath: entry.sourceRoot ?? entry.path,
                    ...(entry.dirty === true ? { force: true } : {}),
                  })
                  .then(() => {
                    toast(
                      intl.formatMessage({
                        id: "settings.lanRemoteControl.persons.environments.deleted",
                      }),
                    );
                    return worktreeEnvService
                      .listEnvironments(projectPaths)
                      .then((all) => setEntries(all.filter((e) => e.personId === personId)));
                  })
                  .catch((error: unknown) => {
                    toast(
                      intl.formatMessage(
                        { id: "settings.lanRemoteControl.persons.environments.deleteFailed" },
                        {
                          reason:
                            error instanceof Error ? error.message : String(error ?? "unknown"),
                        },
                      ),
                    );
                  })
                  .finally(() => setBusyPath(null));
              }}
            >
              {confirmingPath === entry.path
                ? intl.formatMessage({ id: "settings.lanRemoteControl.persons.environments.confirmDelete" })
                : intl.formatMessage({ id: "settings.lanRemoteControl.persons.environments.delete" })}
            </Button>
          </div>
        );
      })}
    </div>
  );
}
