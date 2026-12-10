import { Blocks, ClipboardList, GitCompareArrows, KeyRound } from "lucide-react";
import { TID_OPS_PANEL_OPEN } from "@stepvoke/shared/test-ids";
import type { ProjectSidebarProps } from "@/project-sidebar/contract.js";
import { Button } from "@/components/ui/button.js";
import { useStepvokeIntl } from "@/i18n/IntlProvider.js";
import { WebRemoteControlDeviceHeader } from "@/web-remote-control/WebRemoteControlDeviceHeader.js";

/**
 * 顶部功能列表按页面区分（2026-11-24 用户裁决）：
 * - 项目列表页（未进入项目）：只显示插件市场——市场是全局的，与单个项目无关；
 * - 项目智能体页：显示运营面板 + 环境变量（2026-12-03，specs/project-env-vars.md
 *   裁决 4：环境变量入口在运营面板下方；同日修订：整页主视图，与 ops-panel 同款
 *   导航链——入口/激活态由装配面 props 注入，本组件不内聚弹窗与服务门控）；
 *   2026-12-08 起远控模式（isWebRemoteControl）也放开这两个入口：远控 shell 已承载
 *   这两个整页主视图（服务面靠 web-remote 通道白名单放行，specs 各自 §远控承载节），
 *   插件市场仍仅桌面——远控不承载该主视图，入口留着仍是死链；
 * - 自动化入口删除（触发器系统已承载其能力；自动化主视图路由保留给闲时任务组
 *   "+"等深链使用，此处不再提供顶级入口）。
 */
export function ProjectSidebarNavigation({
  props,
  agentPageMode,
}: {
  props: Pick<
    ProjectSidebarProps,
    | "isWebRemoteControl"
    | "onOpenPluginStore"
    | "pluginStoreActive"
    | "onOpenOpsPanel"
    | "opsPanelActive"
    | "onOpenProjectEnvVars"
    | "projectEnvVarsActive"
    | "onOpenMessageFlowBoard"
    | "messageFlowBoardActive"
    | "webRemoteControlWorkspaceSwitcher"
  >;
  /** 项目智能体页（已点开项目）= true；项目列表页 = false。 */
  agentPageMode: boolean;
}) {
  const { intl } = useStepvokeIntl();
  const deviceNavigation = props.webRemoteControlWorkspaceSwitcher?.deviceNavigation;
  return (
    <div
      data-testid="sidebar-primary-navigation"
      className={`flex flex-col gap-1 px-2 py-3 ${props.isWebRemoteControl && !deviceNavigation ? "max-md:pt-11" : ""}`}
    >
      {/* Relay V2 远控：当前电脑是项目与任务的上一级，放在导航首行；手机端占用原顶部留白。 */}
      {deviceNavigation ? <WebRemoteControlDeviceHeader navigation={deviceNavigation} /> : null}
      {/* 远控承载这两个整页主视图（2026-12-08，通道白名单已放行 ops-panel/project-env/
          trigger-engine），入口在远控模式照常显示；插件市场仍远控不承载、保持隐藏。 */}
      {agentPageMode && props.onOpenOpsPanel ? (
        <Button
          variant="ghost"
          size="lg"
          className={`w-full justify-start gap-2 ${props.opsPanelActive ? "bg-selected text-foreground" : ""}`}
          aria-pressed={props.opsPanelActive ?? false}
          data-testid={TID_OPS_PANEL_OPEN}
          onClick={() => props.onOpenOpsPanel?.()}
        >
          <ClipboardList className="size-4" />
          {intl.formatMessage({ id: "workspace.openOpsPanel" })}
        </Button>
      ) : null}
      {/* 项目环境变量（2026-12-03，specs/project-env-vars.md 裁决 4）：运营面板入口下方，
          整页主视图（与 ops-panel 同款导航；服务缺席时页面内自渲染不可用空态）；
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
        </Button>
      ) : null}
      {/* 消息流看板（2026-12-09，specs/message-flow-board.md）：项目级整页主视图，
          与 ops-panel/project-env-vars 同款导航链；项目智能体页显示。 */}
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
