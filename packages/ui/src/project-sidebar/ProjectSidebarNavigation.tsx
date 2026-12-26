import { useMemo } from "react";
import { Blocks, GitCompareArrows, KeyRound } from "lucide-react";
import type { ProjectSidebarProps } from "@/project-sidebar/contract.js";
import { Badge } from "@/components/ui/badge.js";
import { Button } from "@/components/ui/button.js";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip.js";
import { useStepvokeIntl } from "@/i18n/IntlProvider.js";
import { useTriggerSnapshots } from "@/project-sidebar/useTriggerSnapshots.js";
import { WebRemoteControlDeviceHeader } from "@/web-remote-control/WebRemoteControlDeviceHeader.js";

/**
 * 顶部功能列表按页面区分（2026-11-24 用户裁决；2026-12-26 运营面板退役，入口移除）：
 * - 项目列表页（未进入项目）：只显示插件市场——市场是全局的，与单个项目无关；
 * - 项目智能体页：显示环境变量（2026-12-03，specs/project-env-vars.md 裁决 4：整页
 *   主视图——入口/激活态由装配面 props 注入，本组件不内聚弹窗与服务门控）；
 *   2026-12-08 起远控模式（isWebRemoteControl）也放开该入口：远控 shell 已承载
 *   该整页主视图（服务面靠 web-remote 通道白名单放行，specs §远控承载节），
 *   插件市场仍仅桌面——远控不承载该主视图，入口留着仍是死链；
 * - 自动化入口删除（触发器系统已承载其能力；自动化主视图路由保留给闲时任务组
 *   "+"等深链使用，此处不再提供顶级入口）。
 */
export function ProjectSidebarNavigation({
  props,
  agentPageMode,
  workspacePath,
}: {
  props: Pick<
    ProjectSidebarProps,
    | "isWebRemoteControl"
    | "onOpenPluginStore"
    | "pluginStoreActive"
    | "onOpenProjectEnvVars"
    | "projectEnvVarsActive"
    | "onOpenMessageFlowBoard"
    | "messageFlowBoardActive"
    | "webRemoteControlWorkspaceSwitcher"
  >;
  /** 项目智能体页（已点开项目）= true；项目列表页 = false。 */
  agentPageMode: boolean;
  /** 当前项目根（装配面透传）；null/离开项目 = 不订阅，tag 消失。 */
  workspacePath: string | null;
}) {
  const { intl } = useStepvokeIntl();
  const deviceNavigation = props.webRemoteControlWorkspaceSwitcher?.deviceNavigation;
  // 环境变量「待填写」角标（2026-12-20，specs/project-env-vars.md §7.1）：聚合引擎
  // missingEnvKeysByTrigger（缺行/空值/停用 = 「不可用」口径，与触发器行徽章 1:1 同源）。
  // 首版误用整页「待填写行」的缺行口径——变量行已建但值为空时 tag 不亮，与用户预期
  // 「依赖还没补上」不符（同日真机反馈修正）。项目列表页不订阅；服务缺席按空处理。
  const { snapshot } = useTriggerSnapshots(agentPageMode ? workspacePath : null);
  const pendingKeys = useMemo(() => {
    const set = new Set<string>();
    for (const keys of Object.values(snapshot.missingEnvKeysByTrigger ?? {})) {
      for (const key of keys) set.add(key);
    }
    return [...set].sort();
  }, [snapshot]);
  return (
    <div
      data-testid="sidebar-primary-navigation"
      className={`flex flex-col gap-1 px-2 py-3 ${props.isWebRemoteControl && !deviceNavigation ? "max-md:pt-11" : ""}`}
    >
      {/* Relay V2 远控：当前电脑是项目与任务的上一级，放在导航首行；手机端占用原顶部留白。 */}
      {deviceNavigation ? <WebRemoteControlDeviceHeader navigation={deviceNavigation} /> : null}
      {/* 远控承载这些整页主视图（2026-12-08，通道白名单已放行 project-env/trigger-engine），
          入口在远控模式照常显示；插件市场仍远控不承载、保持隐藏。 */}
      {/* 项目环境变量（2026-12-03，specs/project-env-vars.md 裁决 4）：整页主视图
          （服务缺席时页面内自渲染不可用空态）；
          2026-12-08 起远控模式同样显示（specs/project-env-vars.md §7.4）。 */}
      {agentPageMode && props.onOpenProjectEnvVars ? (
        <Button
          variant="ghost"
          size="lg"
          className={`w-full justify-start gap-2 ${props.projectEnvVarsActive ? "bg-selected text-foreground" : ""}`}
          aria-pressed={props.projectEnvVarsActive ?? false}
          data-testid="project-env-vars-open"
          onClick={() => props.onOpenProjectEnvVars?.()}
        >
          <KeyRound className="size-4" />
          {intl.formatMessage({ id: "workspace.openProjectEnvVars" })}
          {pendingKeys.length > 0 ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge className="ml-auto border-transparent bg-warning-surface text-warning-surface-foreground">
                  {intl.formatMessage({ id: "projectEnv.pending.valuePlaceholder" })}
                </Badge>
              </TooltipTrigger>
              <TooltipContent side="right" align="center" sideOffset={6}>
                <span className="text-ui-sm">
                  {intl.formatMessage(
                    { id: "projectEnv.pending.tagHint" },
                    { keys: pendingKeys.join(", ") },
                  )}
                </span>
              </TooltipContent>
            </Tooltip>
          ) : null}
        </Button>
      ) : null}
      {/* 消息流看板（2026-12-09，specs/message-flow-board.md）：项目级整页主视图，
          与 project-env-vars 同款导航链；项目智能体页显示。 */}
      {agentPageMode && props.onOpenMessageFlowBoard ? (
        <Button
          variant="ghost"
          size="lg"
          className={`w-full justify-start gap-2 ${props.messageFlowBoardActive ? "bg-selected text-foreground" : ""}`}
          aria-pressed={props.messageFlowBoardActive ?? false}
          data-testid="message-flow-board-open"
          onClick={() => props.onOpenMessageFlowBoard?.()}
        >
          <GitCompareArrows className="size-4" />
          {intl.formatMessage({ id: "workspace.openFlowBoard" })}
        </Button>
      ) : null}
      {!props.isWebRemoteControl && !agentPageMode ? (
        <Button
          variant="ghost"
          size="lg"
          className={`w-full justify-start gap-2 ${props.pluginStoreActive ? "bg-selected text-foreground" : ""}`}
          aria-pressed={props.pluginStoreActive ?? false}
          data-testid="plugin-store-sidebar-open"
          onClick={() => props.onOpenPluginStore?.()}
        >
          <Blocks className="size-4" />
          {intl.formatMessage({ id: "workspace.openPluginsSettings" })}
        </Button>
      ) : null}
    </div>
  );
}
