import { useCallback, useEffect, useMemo, useState } from "react";
import {
  LAN_MEMBER_VISIBLE_AGENT_MASTER,
  type AgentReconcileSchedule,
  type LanRemoteControlMemberVisibleAgents,
  type LanRemoteControlPerson,
} from "@stepvoke/shared";
import { Button } from "@/components/ui/button.js";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog.js";
import { Input } from "@/components/ui/input.js";
import { Switch } from "@/components/ui/switch.js";
import { useOptionalBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useStepvokeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { toast } from "@/components/ui/toast.js";
import { SettingsGroupCard, SettingsRow } from "@/settings/SettingsPageParts.js";
import {
  MemberEnvironmentsList,
  ProjectAccessPicker,
  ReconcileScheduleControl,
  useWorkerOptionsByRootPath,
  type LanRemoteControlProjectOption,
} from "@/settings/LanRemoteControlPartnerSettings.js";

/**
 * LAN 用户管理卡（2026-12-11 批 2，specs/multi-user.md §4/§5.1）。2026-12-16 自
 * LanRemoteControlSettingsSection 拆出（文件行数上限纪律）：成员行/编辑弹窗/添加弹窗/
 * git 预检指引/对账周期 + 「可访问项目」勾选清单（可见智能体内联展开，2026-12-16
 * 三轮修订）。
 */

type LanRemoteControlPersonRow = LanRemoteControlPerson & {
  connectUrl?: string;
  /** 项目访问白名单（specs/multi-user.md §5.6）；缺席/空 = 该成员看不到任何项目。 */
  allowedProjectPaths?: string[];
};

/**
 * 「可访问项目」勾选列表的数据源：项目库（projectService.readProjects）的
 * 主目录 path + 显示名。**刻意不用 AppSettings `stepvokeProjects` 注册表**——
 * 项目 id 有两套体系（注册表 vs 项目库），白名单值必须与成员页项目树同源；
 * path 是勾选 UI/项目库/workspace 快照三层共享键。
 */
/** 平台化 git 安装指引（specs/multi-user.md §8.1）：渲染进程无 process.platform，按 userAgent 探测。 */
function gitInstallHint(): string {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/Win/i.test(ua)) return "winget install --id Git.Git -e";
  if (/Mac/i.test(ua)) return "xcode-select --install";
  if (/Linux/i.test(ua)) return "sudo apt install git   # 或发行版等价命令";
  return "https://git-scm.com/downloads";
}

export function LanRemoteControlPersonsCard({
  enabled,
  memberVisibleAgents,
  agentReconcileSchedules,
  onMemberVisibleAgentsChange,
  onReconcileSchedulesChange,
}: {
  enabled: boolean;
  memberVisibleAgents: LanRemoteControlMemberVisibleAgents | undefined;
  agentReconcileSchedules: Record<string, AgentReconcileSchedule> | undefined;
  onMemberVisibleAgentsChange: (next: LanRemoteControlMemberVisibleAgents) => Promise<void>;
  onReconcileSchedulesChange: (next: Record<string, AgentReconcileSchedule>) => Promise<void>;
}) {
  const { intl } = useStepvokeIntl();
  const platform = useOptionalPlatform();
  // 项目库直读（勾选列表数据源）：设置页挂在主窗口 shell 内，base services 可用。
  const baseServices = useOptionalBaseWorkspaceServices();
  const [persons, setPersons] = useState<LanRemoteControlPersonRow[]>([]);
  const [creating, setCreating] = useState(false);
  // 添加成员弹窗（2026-12-12 用户裁决「一次性设置名字和可访问项目」）：名字 + 项目勾选
  // 在弹窗内填好后创建时一并提交（勾选先存草稿，不逐次落盘）。
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [addDialogName, setAddDialogName] = useState("");
  const [addDraftPaths, setAddDraftPaths] = useState<string[]>([]);
  // 添加成员一次性设齐（2026-12-16 用户裁决「不要添加后还要编辑」）：可见智能体草稿与
  // 项目勾选同弹窗提交。
  const [addDraftAgents, setAddDraftAgents] = useState<Record<string, string[]>>({});
  // git 预检硬拦（specs/multi-user.md §8.1，2026-12-16 用户裁决落地）：点「添加成员」
  // 即预检机主本机 git，缺失弹平台化指引并拒开表单（不做无意义劳动）。
  const [gitMissingDialogOpen, setGitMissingDialogOpen] = useState(false);
  // 项目访问白名单（specs/multi-user.md §5.6）：配置弹窗（2026-12-12 用户裁决「改为弹窗，
  // 不要展开」）内勾选 + 搜索；不再行内展开。
  const [projectOptions, setProjectOptions] = useState<LanRemoteControlProjectOption[]>([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [accessDialogPersonId, setAccessDialogPersonId] = useState<string | undefined>(undefined);
  // 编辑成员弹窗草稿（2026-12-12 用户裁决「可访问项目按钮换成编辑按钮，同时改名和选项目」）：
  // 名字与勾选均为草稿，点「保存」一并落盘。
  const [editDraftName, setEditDraftName] = useState("");
  const [editDraftPaths, setEditDraftPaths] = useState<string[]>([]);
  const [projectSearch, setProjectSearch] = useState("");
  // 可见智能体草稿（2026-12-13 二轮修订，specs/partner-agents.md §5）：项目主目录 path →
  // 可见智能体 id（worker id；空数组 = 只见自己的用户代理）。2026-12-16 起 master 不再
  // 作为可授权项（职责与用户代理重叠），种子过滤掉存量 "master" 哨兵——编辑保存即自然清洗。
  const [editDraftVisibleAgents, setEditDraftVisibleAgents] = useState<Record<string, string[]>>({});
  const editWorkersByRootPath = useWorkerOptionsByRootPath(editDraftPaths);
  const addWorkersByRootPath = useWorkerOptionsByRootPath(addDraftPaths);

  const refresh = useCallback(async () => {
    if (!platform?.listLanRemoteControlPersons) {
      setPersons([]);
      return;
    }
    try {
      setPersons(await platform.listLanRemoteControlPersons());
    } catch (error) {
      logger.warn("[LanRemoteControlSettings] list persons failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, [platform]);

  // 预建用户代理（2026-12-13 三定，specs/partner-agents.md §5）：成员白名单落盘后对其
  // 每个项目幂等预建（未激活态，成员首次连接激活）。best-effort——失败不阻断保存流
  // （下次保存/编辑重跑 ensure 即幂等补齐）。
  const ensurePartnerSessions = useCallback(
    async (personId: string, displayName: string, projectPaths: string[]) => {
      const directory = baseServices?.partnerSessionDirectory;
      if (!directory || projectPaths.length === 0) return;
      for (const rootPath of projectPaths) {
        try {
          await directory.ensurePartnerSession({
            workspacePath: rootPath,
            personId,
            partnerName: displayName,
          });
        } catch (error) {
          logger.warn("[LanRemoteControlSettings] ensure partner session failed", {
            personId,
            rootPath,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    },
    [baseServices],
  );

  useEffect(() => {
    void refresh();
  }, [refresh, enabled]);

  const copyText = useCallback(
    (text: string) => {
      void navigator.clipboard
        .writeText(text)
        .then(() => toast(intl.formatMessage({ id: "settings.lanRemoteControl.copied" })))
        .catch(() => {
          toast(intl.formatMessage({ id: "settings.lanRemoteControl.copyFailed" }));
        });
    },
    [intl],
  );

  const createPerson = useCallback(async () => {
    const displayName = addDialogName.trim();
    if (!displayName || !platform?.createLanRemoteControlPerson || creating) return;
    setCreating(true);
    try {
      const created = await platform.createLanRemoteControlPerson(displayName);
      // 一次性设置：创建成功后立刻落盘弹窗里勾好的可访问项目（空勾选 = fail-closed，之后可再改）。
      if (addDraftPaths.length > 0 && platform.setLanRemoteControlPersonProjectAccess) {
        await platform.setLanRemoteControlPersonProjectAccess(created.person.personId, [
          ...addDraftPaths,
        ]);
      }
      // 一次性设齐可见智能体（2026-12-16 用户裁决）：有勾选才写条目（不勾 = 只见用户代理的
      // 缺省语义，无需落盘）。
      const addAgents: Record<string, string[]> = {};
      for (const rootPath of addDraftPaths) {
        const ids = addDraftAgents[rootPath] ?? [];
        if (ids.length > 0) addAgents[rootPath] = [...ids];
      }
      if (Object.keys(addAgents).length > 0) {
        await onMemberVisibleAgentsChange({
          ...(memberVisibleAgents ?? {}),
          [created.person.personId]: addAgents,
        });
      }
      // 白名单落盘后同批预建用户代理（specs/partner-agents.md §5 高内聚创建流程）。
      await ensurePartnerSessions(created.person.personId, displayName, addDraftPaths);
      setAddDialogOpen(false);
      setAddDialogName("");
      setAddDraftPaths([]);
      setAddDraftAgents({});
      await refresh();
      if (created.connectUrl) {
        copyText(created.connectUrl);
        toast(intl.formatMessage({ id: "settings.lanRemoteControl.persons.createdCopied" }));
      } else {
        toast(intl.formatMessage({ id: "settings.lanRemoteControl.persons.createdNoLink" }));
      }
    } catch (error) {
      logger.warn("[LanRemoteControlSettings] create person failed", {
        error: error instanceof Error ? error.message : String(error),
      });
      toast(intl.formatMessage({ id: "settings.lanRemoteControl.persons.createFailed" }));
    } finally {
      setCreating(false);
    }
  }, [
    addDialogName,
    addDraftAgents,
    addDraftPaths,
    copyText,
    creating,
    ensurePartnerSessions,
    intl,
    memberVisibleAgents,
    onMemberVisibleAgentsChange,
    platform,
    refresh,
  ]);

  const setDisabled = useCallback(
    async (personId: string, disabled: boolean) => {
      if (!platform?.setLanRemoteControlPersonDisabled) return;
      try {
        await platform.setLanRemoteControlPersonDisabled(personId, disabled);
        await refresh();
      } catch (error) {
        logger.warn("[LanRemoteControlSettings] set person disabled failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    },
    [platform, refresh],
  );

  // 拉一次机主项目库（projectService.readProjects，与成员页项目树同源）；选项变化在重开弹窗时刷新。
  const loadProjectOptions = useCallback(async (): Promise<LanRemoteControlProjectOption[]> => {
    const projectService = baseServices?.projectService;
    if (!projectService) return [];
    try {
      const projects = await projectService.readProjects();
      const options = projects
        .filter((project) => !project.deleted)
        .map((project) => ({
          rootPath: project.roots.find((root) => root.isPrimary)?.rootPath ?? project.roots[0]?.rootPath,
          name: project.name,
        }))
        .filter((option): option is { rootPath: string; name: string } => Boolean(option.rootPath));
      setProjectOptions(options);
      setProjectsLoaded(true);
      return options;
    } catch (error) {
      logger.warn("[LanRemoteControlSettings] list selectable projects failed", {
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    }
  }, [baseServices]);

  useEffect(() => {
    void loadProjectOptions();
  }, [loadProjectOptions]);

  const knownRootPaths = useMemo(
    () => new Set(projectOptions.map((option) => option.rootPath)),
    [projectOptions],
  );

  // 合伙制项目（specs/partner-agents.md §7）：≥1 个启用成员白名单命中该项目主目录
  // （2026-12-13 二轮裁决后分管 = 成员天然身份，合伙制判定按成员白名单，不再有分管配置表）。
  const partnershipProjects = useMemo(() => {
    const enabledPaths = new Set<string>();
    for (const person of persons) {
      if (person.disabled) continue;
      for (const path of person.allowedProjectPaths ?? []) enabledPaths.add(path);
    }
    return projectsLoaded
      ? [...enabledPaths].filter((rootPath) => knownRootPaths.has(rootPath))
      : [...enabledPaths];
  }, [knownRootPaths, persons, projectsLoaded]);

  // 行描述「可访问 N 个项目」按能匹配到真实项目主目录的条目计数——历史残留值（path 语义
  // 确立前误存的项目注册表 id，匹配不到任何项目、成员端本就看不到）不数进去，免得虚高。
  const visibleAccessCount = useCallback(
    (person: LanRemoteControlPersonRow) => {
      const paths = person.allowedProjectPaths;
      if (!paths || paths.length === 0) return 0;
      return projectsLoaded ? paths.filter((path) => knownRootPaths.has(path)).length : paths.length;
    },
    [knownRootPaths, projectsLoaded],
  );

  const accessDialogPerson = persons.find((person) => person.personId === accessDialogPersonId);

  const setPersonProjectAccess = useCallback(
    async (personId: string, projectPaths: string[]) => {
      if (!platform?.setLanRemoteControlPersonProjectAccess) return;
      try {
        // 立即落盘（与启停开关同交互）；生效时机 = 成员重连/页面刷新（principal 连接时固化）。
        await platform.setLanRemoteControlPersonProjectAccess(personId, projectPaths);
        setPersons((current) =>
          current.map((person) =>
            person.personId === personId
              ? projectPaths.length > 0
                ? { ...person, allowedProjectPaths: projectPaths }
                : { ...person, allowedProjectPaths: undefined }
              : person,
          ),
        );
      } catch (error) {
        logger.warn("[LanRemoteControlSettings] set person project access failed", {
          error: error instanceof Error ? error.message : String(error),
        });
        toast(intl.formatMessage({ id: "settings.lanRemoteControl.persons.projects.saveFailed" }));
      }
    },
    [intl, platform],
  );

  // 打开添加成员弹窗：git 预检硬拦（specs/multi-user.md §8.1）——机主本机无 git 时弹
  // 平台化指引并拒开表单（用户裁决「点添加成员按钮时就拒绝，不做无意义劳动」）；服务
  // 缺席（旧 wire/测试 double）跳过预检保持可开。随后清空草稿（名字 + 勾选 + 智能体 +
  // 搜索）并刷新项目库选项。
  const openAddDialog = useCallback(async () => {
    const worktreeEnv = baseServices?.worktreeEnvService;
    if (worktreeEnv?.resolveGitBinary) {
      const gitBinary = await worktreeEnv.resolveGitBinary().catch(() => null);
      if (gitBinary === null) {
        setGitMissingDialogOpen(true);
        return;
      }
    }
    setAddDialogName("");
    setAddDraftPaths([]);
    setAddDraftAgents({});
    setProjectSearch("");
    setAddDialogOpen(true);
    await loadProjectOptions();
  }, [baseServices, loadProjectOptions]);

  // 打开编辑成员弹窗（2026-12-12 用户裁决「可访问项目按钮换成编辑按钮，同时改名和选项目」）：
  // 刷新项目库选项并顺手清洗存量残留值（打开即自愈落盘，不依赖用户点保存），清洗后的
  // 集合作为勾选草稿种子；名字 + 勾选 + 可见智能体均为草稿，点「保存」一并落盘。
  const openEditDialog = useCallback(
    async (person: LanRemoteControlPersonRow) => {
      const options = await loadProjectOptions();
      const known = new Set(options.map((option) => option.rootPath));
      const stored = person.allowedProjectPaths;
      const sanitized = (stored ?? []).filter((path) => known.has(path));
      if (stored && stored.length !== sanitized.length) {
        await setPersonProjectAccess(person.personId, sanitized);
      }
      setEditDraftName(person.displayName);
      setEditDraftPaths(sanitized);
      // 可见智能体草稿种子（specs/partner-agents.md §5）：只取能对上真实项目的条目；
      // 过滤 "master" 哨兵（2026-12-16 起 master 不再作为可授权项，编辑保存即清洗存量）。
      setEditDraftVisibleAgents(() => {
        const drafts: Record<string, string[]> = {};
        const byProject = memberVisibleAgents?.[person.personId] ?? {};
        for (const [rootPath, agentIds] of Object.entries(byProject)) {
          if (!known.has(rootPath)) continue;
          drafts[rootPath] = agentIds.filter((id) => id !== LAN_MEMBER_VISIBLE_AGENT_MASTER);
        }
        return drafts;
      });
      setProjectSearch("");
      setAccessDialogPersonId(person.personId);
    },
    [loadProjectOptions, memberVisibleAgents, setPersonProjectAccess],
  );

  const saveEditDialog = useCallback(async () => {
    if (!accessDialogPerson) return;
    const trimmedName = editDraftName.trim();
    if (trimmedName.length === 0) return;
    try {
      // 改名只在名字真的变化时调用；白名单始终整集落盘（草稿即唯一事实源，残留无从复活）。
      if (
        trimmedName !== accessDialogPerson.displayName &&
        platform?.setLanRemoteControlPersonDisplayName
      ) {
        await platform.setLanRemoteControlPersonDisplayName(
          accessDialogPerson.personId,
          trimmedName,
        );
      }
      await setPersonProjectAccess(accessDialogPerson.personId, editDraftPaths);
      // 白名单落盘后同批预建（含编辑新增的项目；已预建的 ensure 幂等跳过）。
      await ensurePartnerSessions(accessDialogPerson.personId, trimmedName, editDraftPaths);
      // 可见智能体整集落盘（2026-12-13 二轮修订，specs/partner-agents.md §5）：草稿即唯一
      // 事实源——该成员在全部项目的条目按草稿重写（不在白名单/草稿缺项的项目移除条目 =
      // 只见用户代理的缺省语义），其余成员条目原样保留。
      const byPerson = { ...memberVisibleAgents };
      const nextByProject: Record<string, string[]> = {};
      for (const [rootPath, agentIds] of Object.entries(editDraftVisibleAgents)) {
        if (!editDraftPaths.includes(rootPath)) continue;
        nextByProject[rootPath] = [...agentIds];
      }
      if (Object.keys(nextByProject).length > 0) {
        byPerson[accessDialogPerson.personId] = nextByProject;
      } else {
        delete byPerson[accessDialogPerson.personId];
      }
      await onMemberVisibleAgentsChange(byPerson);
      setAccessDialogPersonId(undefined);
      await refresh();
    } catch (error) {
      logger.warn("[LanRemoteControlSettings] edit person failed", {
        error: error instanceof Error ? error.message : String(error),
      });
      toast(intl.formatMessage({ id: "settings.lanRemoteControl.persons.editFailed" }));
    }
  }, [
    accessDialogPerson,
    editDraftName,
    editDraftVisibleAgents,
    editDraftPaths,
    ensurePartnerSessions,
    intl,
    memberVisibleAgents,
    onMemberVisibleAgentsChange,
    platform,
    refresh,
    setPersonProjectAccess,
  ]);

  const copyPersonLink = useCallback(
    (person: LanRemoteControlPersonRow) => {
      if (!person.connectUrl) {
        toast(intl.formatMessage({ id: "settings.lanRemoteControl.persons.linkUnavailable" }));
        return;
      }
      copyText(person.connectUrl);
    },
    [copyText, intl],
  );

  return (
    <SettingsGroupCard>
      <SettingsRow
        controlLayout="wide"
        label={intl.formatMessage({ id: "settings.lanRemoteControl.persons.title" })}
        description={intl.formatMessage({
          id: "settings.lanRemoteControl.persons.description",
        })}
        control={
          <Button variant="outline" size="sm" onClick={() => void openAddDialog()}>
            {intl.formatMessage({ id: "settings.lanRemoteControl.persons.add" })}
          </Button>
        }
      />
      {persons.map((person) => {
        const allowedCount = visibleAccessCount(person);
        return (
          <div key={person.personId}>
            <SettingsRow
              controlLayout="wide"
              label={person.displayName}
              description={
                [
                  person.disabled
                    ? intl.formatMessage({ id: "settings.lanRemoteControl.persons.disabled" })
                    : allowedCount > 0
                      ? intl.formatMessage(
                          { id: "settings.lanRemoteControl.persons.projects.count" },
                          { count: String(allowedCount) },
                        )
                      : intl.formatMessage({ id: "settings.lanRemoteControl.persons.projects.none" }),
                ]
                  .filter((part) => part.length > 0)
                  .join(" · ")
              }
              control={
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void openEditDialog(person)}
                  >
                    {intl.formatMessage({ id: "settings.lanRemoteControl.persons.edit" })}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => copyPersonLink(person)}>
                    {intl.formatMessage({ id: "settings.lanRemoteControl.persons.copyLink" })}
                  </Button>
                  <Switch
                    aria-label={intl.formatMessage({ id: "settings.lanRemoteControl.persons.switchLabel" })}
                    checked={!person.disabled}
                    onCheckedChange={(checked) => void setDisabled(person.personId, !checked)}
                  />
                </div>
              }
            />
          </div>
        );
      })}
      {persons.length === 0 ? (
        <p className="px-2 pb-2 text-ui-sm text-foreground-subtle">
          {intl.formatMessage({ id: "settings.lanRemoteControl.persons.empty" })}
        </p>
      ) : null}
      {/* 编辑成员弹窗（specs/multi-user.md §5.6）：显示名 + 可访问项目草稿一次保存；
          打开时已顺手清洗存量残留值，草稿即唯一事实源。 */}
      <Dialog
        open={accessDialogPersonId !== undefined}
        onOpenChange={(open) => {
          if (!open) setAccessDialogPersonId(undefined);
        }}
      >
        <DialogContent
          className="w-[min(520px,calc(100vw-2rem))] max-w-none"
          data-testid="settings-lan-remote-control-edit-person-dialog"
        >
          <DialogTitle className="text-ui-lg font-medium text-foreground">
            {intl.formatMessage(
              { id: "settings.lanRemoteControl.persons.editDialogTitle" },
              { name: accessDialogPerson?.displayName ?? "" },
            )}
          </DialogTitle>
          <Input
            value={editDraftName}
            placeholder={intl.formatMessage({ id: "settings.lanRemoteControl.persons.placeholder" })}
            onChange={(event) => setEditDraftName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && editDraftName.trim().length > 0) void saveEditDialog();
            }}
          />
          <p className="text-ui-sm text-foreground-subtle">
            {intl.formatMessage({ id: "settings.lanRemoteControl.persons.projects.configure" })}
            {" · "}
            {intl.formatMessage({ id: "settings.lanRemoteControl.persons.projects.hint" })}
          </p>
          <p className="text-ui-sm text-foreground-subtle">
            {intl.formatMessage({ id: "settings.lanRemoteControl.persons.visibleAgentsSection" })}
          </p>
          <ProjectAccessPicker
            options={projectOptions}
            search={projectSearch}
            onSearchChange={setProjectSearch}
            selectedPaths={editDraftPaths}
            onToggle={(rootPath, checked) =>
              setEditDraftPaths((current) =>
                checked
                  ? current.includes(rootPath)
                    ? current
                    : [...current, rootPath]
                  : current.filter((path) => path !== rootPath),
              )
            }
            agentsByRootPath={editWorkersByRootPath}
            selectedAgents={editDraftVisibleAgents}
            onToggleAgent={(rootPath, agentId, checked) =>
              setEditDraftVisibleAgents((current) => {
                const list = current[rootPath] ?? [];
                return {
                  ...current,
                  [rootPath]: checked
                    ? list.includes(agentId)
                      ? list
                      : [...list, agentId]
                    : list.filter((id) => id !== agentId),
                };
              })
            }
          />
          {/* 可见智能体（2026-12-16 三轮修订，specs/partner-agents.md §5）：内联在已勾选
              项目行下展开（同一框）；分管 = 成员天然身份（无需勾选），真正编辑的是该成员
              在每个可访问项目里可见的 worker（缺省空 = 只见自己的用户代理）。 */}
          {/* 成员环境列表（2026-12-15 批 4，specs/multi-user.md §8.2/§12.14）：按人列出
              受管 worktree + 删除（忙/脏守卫在服务面）；服务缺席整块不渲染。 */}
          <MemberEnvironmentsList
            personId={accessDialogPerson?.personId ?? ""}
            projectPaths={editDraftPaths}
            projectOptions={projectOptions}
          />
          <div className="flex justify-end">
            <Button
              disabled={editDraftName.trim().length === 0}
              onClick={() => void saveEditDialog()}
            >
              {intl.formatMessage({ id: "settings.lanRemoteControl.persons.editDialogSave" })}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {/* 添加成员弹窗（2026-12-12 用户裁决「一次性设置名字和可访问项目」）：创建时一并落盘白名单。 */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent
          className="w-[min(520px,calc(100vw-2rem))] max-w-none"
          data-testid="settings-lan-remote-control-add-person-dialog"
        >
          <DialogTitle className="text-ui-lg font-medium text-foreground">
            {intl.formatMessage({ id: "settings.lanRemoteControl.persons.add" })}
          </DialogTitle>
          <Input
            value={addDialogName}
            placeholder={intl.formatMessage({ id: "settings.lanRemoteControl.persons.placeholder" })}
            onChange={(event) => setAddDialogName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && addDialogName.trim().length > 0) void createPerson();
            }}
          />
          <p className="text-ui-sm text-foreground-subtle">
            {intl.formatMessage({ id: "settings.lanRemoteControl.persons.addDialogProjectsLabel" })}
          </p>
          <p className="text-ui-sm text-foreground-subtle">
            {intl.formatMessage({ id: "settings.lanRemoteControl.persons.visibleAgentsSection" })}
          </p>
          <ProjectAccessPicker
            options={projectOptions}
            search={projectSearch}
            onSearchChange={setProjectSearch}
            selectedPaths={addDraftPaths}
            onToggle={(rootPath, checked) =>
              setAddDraftPaths((current) =>
                checked
                  ? current.includes(rootPath)
                    ? current
                    : [...current, rootPath]
                  : current.filter((path) => path !== rootPath),
              )
            }
            agentsByRootPath={addWorkersByRootPath}
            selectedAgents={addDraftAgents}
            onToggleAgent={(rootPath, agentId, checked) =>
              setAddDraftAgents((current) => {
                const list = current[rootPath] ?? [];
                return {
                  ...current,
                  [rootPath]: checked
                    ? list.includes(agentId)
                      ? list
                      : [...list, agentId]
                    : list.filter((id) => id !== agentId),
                };
              })
            }
          />
          <div className="flex justify-end">
            <Button
              disabled={creating || addDialogName.trim().length === 0}
              onClick={() => void createPerson()}
            >
              {intl.formatMessage({ id: "settings.lanRemoteControl.persons.addDialogConfirm" })}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {/* git 预检硬拦指引弹窗（specs/multi-user.md §8.1）：机主本机无 git，拒开添加表单
          并给平台化安装指引；装好 git 后重开弹窗即过预检。 */}
      <Dialog open={gitMissingDialogOpen} onOpenChange={setGitMissingDialogOpen}>
        <DialogContent
          className="w-[min(520px,calc(100vw-2rem))] max-w-none"
          data-testid="settings-lan-remote-control-git-missing-dialog"
        >
          <DialogTitle className="text-ui-lg font-medium text-foreground">
            {intl.formatMessage({ id: "settings.lanRemoteControl.persons.gitMissing.title" })}
          </DialogTitle>
          <p className="text-ui-sm text-foreground-subtle">
            {intl.formatMessage({ id: "settings.lanRemoteControl.persons.gitMissing.reason" })}
          </p>
          <pre className="overflow-x-auto rounded-md border border-border px-2 py-1.5 text-ui-xs">
            {gitInstallHint()}
          </pre>
          <div className="flex justify-end">
            <Button onClick={() => setGitMissingDialogOpen(false)}>
              {intl.formatMessage({ id: "settings.lanRemoteControl.persons.gitMissing.close" })}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {/* 对账周期（specs/partner-agents.md §7）：仅合伙制项目显示；缺席 = 默认每日 04:00；
          「仅手动」关掉定时只留 /sync。周期写入经 onDidUpdate 桥触发订阅重播种（即时生效）。 */}
      {partnershipProjects.length > 0 ? (
        <>
          <SettingsRow
            controlLayout="wide"
            label={intl.formatMessage({ id: "settings.lanRemoteControl.persons.reconcile.title" })}
            description={intl.formatMessage({
              id: "settings.lanRemoteControl.persons.reconcile.description",
            })}
            control={<span />}
          />
          {partnershipProjects.map((rootPath) => {
            const option = projectOptions.find((candidate) => candidate.rootPath === rootPath);
            return (
              <SettingsRow
                key={rootPath}
                controlLayout="wide"
                label={option?.name ?? rootPath}
                description={rootPath}
                control={
                  <ReconcileScheduleControl
                    value={agentReconcileSchedules?.[rootPath]}
                    onChange={(next) => {
                      void onReconcileSchedulesChange({
                        ...agentReconcileSchedules,
                        [rootPath]: next,
                      });
                    }}
                  />
                }
              />
            );
          })}
        </>
      ) : null}
    </SettingsGroupCard>
  );
}
