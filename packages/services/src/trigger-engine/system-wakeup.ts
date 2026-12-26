/* 系统订阅唤醒投递（2026-11-24 需求/审批/反馈面板；用户裁决：面板 = 数据面，主智能体 =
   处理方，订阅是两者唯一通道）。从 engine.ts 拆出（文件行数上限）：面板事件的唤醒按
   标准触发器会话模型投进 `trigger:<id>` 绑定会话——绑定解析/写回/sessions.json 持久化
   复用聚合器投递链同一套机制（触发器文件夹即面板事件的处理台账）；不经聚合器——串行
   与不合并由面板服务的唤醒队列保证（验收 #2），这里按来即投。绑定会话忙时依赖
   sendPrompt 的 automation 输入排队（同触发器忙语义），不做 hold。 */
import { makeTriggerSessionKey, type TriggerEntry } from "@stepvoke/shared";
import type { TriggerDispatchPort } from "./contract.js";
import { resolveBatchTriggerFromRegistry } from "./event-aggregator.js";
import {
  parseRegistry,
  readRawRegistry,
  saveSessionBindings,
  type RegistryWritableState,
} from "./registry-io.js";

/** 唤醒投递所需的引擎工作区状态最小投影（engine.WorkspaceState 结构兼容 + 身份/项目归属）。 */
export type WakeupWorkspaceState = RegistryWritableState & {
  workspaceIdentity?: string;
  projectId?: string;
};

export interface SystemSubscriptionWakeupDeps {
  /** 按需取工作区状态（引擎闭包：workspaces.get ?? ensureWorkspace）。 */
  resolveState(
    workspacePath: string,
    workspaceIdentity: string | undefined,
  ): Promise<WakeupWorkspaceState>;
  dispatch: TriggerDispatchPort;
  log(message: string): void;
}

export async function dispatchSystemSubscriptionWakeup(
  deps: SystemSubscriptionWakeupDeps,
  params: {
    workspacePath: string;
    workspaceIdentity?: string;
    triggerId: string;
    prompt: string;
    /**
     * 每次投递新建会话（2026-12-21 用户裁决：对账轮一次一议，不续用绑定会话）。
     * 缺席 = 既有绑定复用语义（面板事件：触发器文件夹即处理台账）。
     */
    newSessionPerDelivery?: boolean;
  },
): Promise<{ taskId: string }> {
  const state = await deps.resolveState(params.workspacePath, params.workspaceIdentity);
  // 系统订阅恒为直连条目（播种强制 groupId=null），key 即 trigger:<id>。
  const key = makeTriggerSessionKey(params.triggerId);
  let trigger =
    state.registry === null ? undefined : resolveBatchTriggerFromRegistry(state.registry, key);
  if (trigger === undefined) {
    // 内存注册表可能正被轮询的旧盘读回退（播种与 pollTick 的竞态窗口，2026-11-24
    // 实测：播种后首轮 poll 把空注册表覆盖回内存）。磁盘是权威——重读一次再判，
    // 仍缺失才拒绝（真被外部破坏且播种失败，不凭空造会话）。
    const raw = await readRawRegistry(state.workspacePath);
    if (raw !== state.raw) {
      const registry = parseRegistry(raw);
      state.raw = raw;
      state.registry = registry;
      state.corrupt = raw.trim().length > 0 && registry === null;
      trigger =
        state.registry === null ? undefined : resolveBatchTriggerFromRegistry(state.registry, key);
    }
  }
  if (trigger === undefined) {
    // 播种先行（面板服务 ensureWorkspacePanel 先 ensureSystemSubscription 再泵队列，
    // mutateRegistry 即时更新内存注册表）；走到这里说明订阅缺失，拒绝投递而不是
    // 凭空造会话。
    throw new Error(
      `System subscription ${params.triggerId} is not present in the registry; cannot dispatch wakeup`,
    );
  }
  // 会话策略（2026-12-21 用户裁决）：面板事件沿用绑定复用；对账轮每次投递新建会话——
  // 一次一议的同步事件不续聊旧轮次，绑定表不读不写（键下旧绑定自然闲置）。
  const newSessionPerDelivery = params.newSessionPerDelivery === true;
  const boundTaskId = newSessionPerDelivery ? undefined : state.sessionBindings[key];
  const firedAt = new Date().toISOString();
  const { taskId } = await deps.dispatch.dispatchTriggerEvent({
    workspacePath: state.workspacePath,
    ...(state.workspaceIdentity !== undefined
      ? { workspaceIdentity: state.workspaceIdentity }
      : {}),
    ...(state.projectId !== undefined ? { projectId: state.projectId } : {}),
    sessionKey: key,
    triggerId: trigger.id,
    triggerName: trigger.name,
    subscriberAgentId: trigger.ownerAgentId,
    // 系统订阅恒走 direct（面板裁决：面板 = 数据面，主智能体 = 处理方，不经分发器）。
    routing: "direct",
    ...(boundTaskId !== undefined ? { existingTaskId: boundTaskId } : {}),
    // 新会话路径带一条合成事件：host 侧建会话流水可用其摘要做侧栏区分（时间戳）。
    ...(newSessionPerDelivery
      ? {
          events: [
            {
              kind: "schedule" as const,
              at: firedAt,
              summary: new Date(firedAt).toLocaleTimeString(),
            },
          ],
        }
      : { events: [] }),
    promptOverride: params.prompt,
  });
  if (!newSessionPerDelivery && state.sessionBindings[key] !== taskId) {
    state.sessionBindings[key] = taskId;
    await saveSessionBindings(state);
  }
  return { taskId };
}

/** system 型 scheduled 条目到点投递（2026-12-13 合伙人制对账轮，specs/partner-agents.md
    §7；从 engine.ts 拆出——文件行数上限）：渲染正文（renderPrompt 缺席 = 诚实缺席不投）
    → system wakeup 直投订阅会话；无正文（如对账无 diff）静默跳过——对账是定期消除盲区，
    不是例行播报。**每次投递新建会话**（2026-12-21 用户裁决，一次一议不续用绑定会话）。 */
export async function fireSystemScheduledEntry(deps: {
  workspacePath: string;
  trigger: TriggerEntry;
  resolveState(
    workspacePath: string,
    workspaceIdentity: string | undefined,
  ): Promise<WakeupWorkspaceState>;
  dispatch: TriggerDispatchPort;
  renderPrompt?: (params: {
    workspacePath: string;
    trigger: TriggerEntry;
  }) => Promise<string | undefined>;
  log(message: string): void;
}): Promise<void> {
  const { workspacePath, trigger } = deps;
  const triggerId = trigger.id;
  if (deps.renderPrompt === undefined) {
    deps.log(`system schedule fire skipped for ${triggerId}: no systemScheduleFire port wired`);
    return;
  }
  try {
    const prompt = await deps.renderPrompt({ workspacePath, trigger });
    if (prompt === undefined || prompt.trim().length === 0) {
      deps.log(`system schedule fire skipped for ${triggerId}: nothing to deliver`);
      return;
    }
    await dispatchSystemSubscriptionWakeup(
      {
        resolveState: deps.resolveState,
        dispatch: deps.dispatch,
        log: deps.log,
      },
      { workspacePath, triggerId, prompt, newSessionPerDelivery: true },
    );
    deps.log(`system schedule fire delivered for ${triggerId}`);
  } catch (error) {
    deps.log(
      `system schedule fire failed for ${triggerId}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}
