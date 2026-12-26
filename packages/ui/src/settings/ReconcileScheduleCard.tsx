// 对账周期卡（2026-12-21 用户裁决，specs/partner-agents.md §7）：从局域网远控页用户管理
// 卡拆出的独立设置块，落位新「多用户协同」页。合伙制项目逐行列出对账周期 + **最近同步
// 时间**（引擎 lastFireAt——到点即写，无论有无 diff 投递；让静默跳过对用户可见）。
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AGENT_RECONCILE_TRIGGER_ID,
  type AgentReconcileSchedule,
  type LanRemoteControlPerson,
} from "@stepvoke/shared";
import { useOptionalBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useStepvokeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { SettingsGroupCard, SettingsRow } from "@/settings/SettingsPageParts.js";
import { ReconcileScheduleControl } from "@/settings/LanRemoteControlPartnerSettings.js";

type LanRemoteControlPersonRow = Pick<LanRemoteControlPerson, "personId" | "disabled"> & {
  allowedProjectPaths?: string[];
};

/** 与 ProjectEnvVarsPage 同款轮询兜底（state:triggers 广播 + 30s）。 */
const TRIGGER_SYNC_POLL_INTERVAL_MS = 30_000;

export function ReconcileScheduleCard({
  agentReconcileSchedules,
  onReconcileSchedulesChange,
}: {
  agentReconcileSchedules: Record<string, AgentReconcileSchedule> | undefined;
  onReconcileSchedulesChange: (next: Record<string, AgentReconcileSchedule>) => Promise<void>;
}) {
  const { intl } = useStepvokeIntl();
  const platform = useOptionalPlatform();
  const baseServices = useOptionalBaseWorkspaceServices();
  const [persons, setPersons] = useState<LanRemoteControlPersonRow[]>([]);
  const [projectOptions, setProjectOptions] = useState<
    Array<{ rootPath: string; name: string }>
  >([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  // 项目主目录 → 对账触发器最近触发时间（ISO；从未触发为 undefined）。
  const [lastFireByRoot, setLastFireByRoot] = useState<Record<string, string | undefined>>({});

  // 启用成员 + 白名单 → 合伙制项目判定（与 seeding 的 isWorkspaceUnderPath 同口径：主目录
  // 本身或其子树都算命中；本卡按主目录粒度展示，子树白名单归并到其主目录行）。
  const loadPersons = useCallback(async () => {
    if (!platform?.listLanRemoteControlPersons) {
      setPersons([]);
      return;
    }
    try {
      setPersons(await platform.listLanRemoteControlPersons());
    } catch (error) {
      logger.warn("[ReconcileScheduleCard] list persons failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, [platform]);

  const loadProjectOptions = useCallback(async () => {
    const projectService = baseServices?.projectService;
    if (!projectService) return;
    try {
      const projects = await projectService.readProjects();
      setProjectOptions(
        projects
          .filter((project) => !project.deleted)
          .map((project) => ({
            rootPath:
              project.roots.find((root) => root.isPrimary)?.rootPath ?? project.roots[0]?.rootPath,
            name: project.name,
          }))
          .filter((option): option is { rootPath: string; name: string } =>
            Boolean(option.rootPath),
          ),
      );
      setProjectsLoaded(true);
    } catch (error) {
      logger.warn("[ReconcileScheduleCard] list projects failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, [baseServices]);

  useEffect(() => {
    void loadPersons();
    void loadProjectOptions();
  }, [loadPersons, loadProjectOptions]);

  const knownRootPaths = useMemo(
    () => new Set(projectOptions.map((option) => option.rootPath)),
    [projectOptions],
  );

  // 合伙制项目 = ≥1 个启用成员白名单命中其主目录（与 PersonsCard 拆出前同口径）。
  const partnershipProjects = useMemo(() => {
    const enabledPaths = new Set<string>();
    for (const person of persons) {
      if (person.disabled) continue;
      for (const path of person.allowedProjectPaths ?? []) enabledPaths.add(path);
    }
    return projectsLoaded
      ? [...enabledPaths].filter((rootPath) => knownRootPaths.has(rootPath))
      : [];
  }, [knownRootPaths, persons, projectsLoaded]);

  const partnershipKey = partnershipProjects.join("|");
  // 最近同步时间：读各项目触发器注册表的 trg-agent-reconcile lastFireAt（引擎到点即写，
  // 无 diff 静默跳过同样留下痕迹）。state:triggers 广播 + 30s 轮询兜底，同
  // ProjectEnvVarsPage 的最小订阅先例（不引 project-sidebar 的 useTriggerSnapshots 防
  // 模块环；settings → project-sidebar 是反向依赖）。
  useEffect(() => {
    const triggerEngineService = baseServices?.triggerEngineService;
    const roots = partnershipKey.length > 0 ? partnershipKey.split("|") : [];
    if (!triggerEngineService || roots.length === 0) {
      setLastFireByRoot({});
      return;
    }
    let disposed = false;
    const load = async () => {
      const next: Record<string, string | undefined> = {};
      for (const rootPath of roots) {
        try {
          const view = await triggerEngineService.getSnapshot({ workspacePath: rootPath });
          next[rootPath] = view.triggers.find((entry) => entry.id === AGENT_RECONCILE_TRIGGER_ID)
            ?.lastFireAt;
        } catch (error) {
          // 单项目快照失败不阻断其余行（仅该行不显示时间）。
          logger.warn("[ReconcileScheduleCard] read trigger snapshot failed", {
            rootPath,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
      if (!disposed) setLastFireByRoot(next);
    };
    void load();
    const broadcastSubscription = baseServices?.broadcastService?.onMessage((event) => {
      if (event.channel === "state:triggers") void load();
    });
    const poll = window.setInterval(() => void load(), TRIGGER_SYNC_POLL_INTERVAL_MS);
    return () => {
      disposed = true;
      broadcastSubscription?.dispose();
      window.clearInterval(poll);
    };
  }, [baseServices, partnershipKey]);

  const formatLastSync = useCallback(
    (lastFireAt: string | undefined) => {
      if (!lastFireAt) {
        return intl.formatMessage({ id: "settings.lanRemoteControl.persons.reconcile.lastSyncNever" });
      }
      const parsed = Date.parse(lastFireAt);
      if (Number.isNaN(parsed)) {
        return intl.formatMessage({ id: "settings.lanRemoteControl.persons.reconcile.lastSyncNever" });
      }
      return intl.formatMessage(
        { id: "settings.lanRemoteControl.persons.reconcile.lastSync" },
        { time: new Date(parsed).toLocaleString() },
      );
    },
    [intl],
  );

  if (partnershipProjects.length === 0) {
    return null;
  }

  return (
    <SettingsGroupCard>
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
            description={
              <>
                {rootPath}
                <br />
                {formatLastSync(lastFireByRoot[rootPath])}
              </>
            }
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
    </SettingsGroupCard>
  );
}
