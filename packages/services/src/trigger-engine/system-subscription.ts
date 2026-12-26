/* 系统特权订阅播种（2026-11-24 需求/审批/反馈面板引入的平台能力）。从 engine.ts 拆出
   （文件行数上限）：幂等播种 `system` 型条目 + `<id>/README.md` 说明——缺失/被删/被破坏
   时重建，已存在且完好（事件与豁免规则一致）时原样返回。系统订阅不可被任何智能体或
   用户停用/删除/修改（引擎与 ManageTriggers 双层拒绝）；事件不经调度器，由播种方服务
   直接驱动投递（唤醒链见 system-wakeup.ts）。2026-12-26 运营面板退役后，现存播种方
   仅合伙人制对账轮（agent-files/reconcileScheduler）；面板订阅 trg-ops-panel 走退役
   修剪（pruneRetiredSystemSubscription）。 */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  isSystemTriggerEntry,
  makeTriggerSessionKey,
  triggerReadmeFileName,
  type TriggerEntry,
} from "@stepvoke/shared";
import {
  appendAudit,
  mutateRegistry,
  saveSessionBindings,
  type RegistryWritableState,
} from "./registry-io.js";

/** 触发器根目录（engine/registry-io 各留一份私有定义的同款；本地私有避免跨文件引私有物）。 */
function triggersRoot(workspacePath: string): string {
  return join(workspacePath, ".stepvoke", "triggers");
}

export interface SystemSubscriptionDeps {
  /** 按需取工作区状态（引擎闭包：workspaces.get ?? ensureWorkspace）。 */
  resolveState(workspacePath: string): Promise<RegistryWritableState>;
  log(message: string): void;
}

export async function ensureSystemSubscriptionEntry(
  deps: SystemSubscriptionDeps,
  params: {
    workspacePath: string;
    subscription: {
      id: string;
      name: string;
      events: string[];
      /** 每事件唤醒豁免规则（2026-11-24 通用机制；随配置播种，幂等比对含本字段）。 */
      wakeRules?: Record<string, { exemptRecordedBy: string[] }>;
      /**
       * 到点投递计划（2026-12-13 合伙人制对账轮，specs/partner-agents.md §7；幂等比对
       * 含本字段——周期改动经不一致比对自动重播种，改 cron 即时生效）。缺席 = 纯事件驱动。
       */
      schedule?: { kind: "cron"; schedule: string } | { kind: "interval"; intervalMinutes: number };
      readme: string;
    };
  },
): Promise<TriggerEntry> {
  const state = await deps.resolveState(params.workspacePath);
  let result: TriggerEntry | undefined;
  let seeded = false;
  const wakeRules = params.subscription.wakeRules;
  const schedule = params.subscription.schedule;
  await mutateRegistry(state, (registry) => {
    const now = new Date().toISOString();
    const existing = registry.triggers.find((candidate) => candidate.id === params.subscription.id);
    const events = [...params.subscription.events];
    const canonical: TriggerEntry = {
      id: params.subscription.id,
      name: params.subscription.name,
      // owner 仅作展示归组（面板订阅归 master 触发器文件夹）；真正的平台保证由
      // system 标记承载（引擎与 ManageTriggers 双层拒改，见 setTriggerStatus/deleteTrigger）。
      ownerAgentId: "master",
      groupId: null,
      // 系统订阅恒 direct（2026-11-25 分发器裁决：面板 = 数据面，主智能体 = 处理方，
      // 不经分发器；幂等比对沿用下方逐字段比对，routing 不参与）。
      routing: "direct",
      config: {
        kind: "system",
        events,
        ...(wakeRules !== undefined ? { wakeRules } : {}),
        ...(schedule !== undefined ? { schedule } : {}),
      },
      status: "active",
      consecutiveFailures: 0,
      system: true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    // 幂等：已存在且完好（未删、system、active、名称/事件与豁免规则/到点计划一致）时
    // 原样返回，不扰动注册表——规则修订（如 wakeRules 调整、对账周期改动、平台侧改名）
    // 经不一致比对自动重播种（2026-11-25 订阅名"运营面板订阅"→"运营面板"即靠 name
    // 比对落到存量工作区）。
    const existingConfig =
      existing !== undefined && existing.config.kind === "system" ? existing.config : undefined;
    if (
      existing !== undefined &&
      existing.deleted !== true &&
      isSystemTriggerEntry(existing) &&
      existing.status === "active" &&
      existing.groupId === null &&
      existing.ownerAgentId === canonical.ownerAgentId &&
      existing.name === canonical.name &&
      existingConfig !== undefined &&
      JSON.stringify(existingConfig.events) === JSON.stringify(events) &&
      JSON.stringify(existingConfig.wakeRules) === JSON.stringify(wakeRules) &&
      JSON.stringify(existingConfig.schedule) === JSON.stringify(schedule)
    ) {
      result = existing;
      return;
    }
    const index = registry.triggers.findIndex(
      (candidate) => candidate.id === params.subscription.id,
    );
    if (index >= 0) {
      registry.triggers[index] = canonical;
    } else {
      registry.triggers.push(canonical);
    }
    result = canonical;
    seeded = true;
  });
  if (result === undefined) {
    throw new Error(
      state.corrupt
        ? "Trigger registry is corrupt; fix it before seeding the system subscription"
        : "Failed to seed the system subscription",
    );
  }
  if (seeded) {
    // 说明文件随播种写/覆盖（平台维护的订阅说明；幂等命中时不重写）。
    const readmePath = join(
      triggersRoot(params.workspacePath),
      params.subscription.id,
      triggerReadmeFileName,
    );
    await mkdir(dirname(readmePath), { recursive: true });
    await writeFile(readmePath, `${params.subscription.readme.trim()}\n`, "utf8");
    void appendAudit(params.workspacePath, params.subscription.id, {
      action: "system_subscription_seeded",
      actor: "platform",
      events: params.subscription.events,
    });
    deps.log(`system subscription ${params.subscription.id} seeded for ${params.workspacePath}`);
  }
  return result;
}

/** 退役系统订阅触发器 id：运营面板订阅（播种方已随 2026-12-26 面板退役删除）。 */
export const RETIRED_OPS_PANEL_TRIGGER_ID = "trg-ops-panel";

/**
 * 平台侧移除系统订阅条目（幂等——无条目即零写入）：splice 注册表条目（仅 `kind===
 * "system"` 判别命中才删，防同名普通条目误伤）+ README 目录 best-effort 删除 + 绑定
 * 会话记录清理。系统条目受双层拒改保护正常途径删不掉，只能走本平台通道——两个消费方：
 * 退役修剪（trg-ops-panel，引擎挂载时）与条件性移除（trg-agent-reconcile，合伙制判定
 * 不再命中时由播种方调用，2026-12-26 用户裁决「没设置多用户的项目不该有该触发器」）。
 */
export async function removeSystemSubscriptionEntry(
  deps: SystemSubscriptionDeps,
  params: { workspacePath: string; triggerId: string },
): Promise<void> {
  const state = await deps.resolveState(params.workspacePath);
  if (state.registry === null) return;
  const isTargetEntry = (candidate: TriggerEntry): boolean =>
    candidate.id === params.triggerId && candidate.config.kind === "system";
  if (!state.registry.triggers.some(isTargetEntry)) return;
  await mutateRegistry(state, (registry) => {
    for (let index = registry.triggers.length - 1; index >= 0; index -= 1) {
      const candidate = registry.triggers[index];
      if (candidate !== undefined && isTargetEntry(candidate)) {
        registry.triggers.splice(index, 1);
      }
    }
  });
  // README 目录 best-effort 删除（条目已不在注册表，目录无消费方；失败不阻塞）。
  try {
    await rm(join(triggersRoot(params.workspacePath), params.triggerId), {
      recursive: true,
      force: true,
    });
  } catch (error) {
    deps.log(
      `system subscription dir cleanup failed for ${params.workspacePath}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
  // 绑定会话记录一并清理（该 key 的绑定表残留无消费方）。
  const bindingKey = makeTriggerSessionKey(params.triggerId);
  if (state.sessionBindings[bindingKey] !== undefined) {
    delete state.sessionBindings[bindingKey];
    await saveSessionBindings(state);
  }
  // 不写被删条目的审计（appendAudit 落 <id>/log/audit.jsonl，会把刚删除的 <id>/
  // 目录重建——清理被自己撤销）；引擎日志即移除记录。
  deps.log(
    `system subscription ${params.triggerId} removed from ${params.workspacePath}`,
  );
}

/**
 * 退役系统订阅修剪（2026-12-26 运营面板退役，specs/requirements-approval-feedback-panel.md
 * §0-A）：播种方已删除，存量工作区注册表里的 trg-ops-panel 条目由引擎挂载时一次性移除。
 * 2026-12-26 起委托通用 removeSystemSubscriptionEntry（条件性移除共用同一实现）。
 */
export async function pruneRetiredSystemSubscription(
  deps: SystemSubscriptionDeps,
  params: { workspacePath: string },
): Promise<void> {
  await removeSystemSubscriptionEntry(deps, {
    workspacePath: params.workspacePath,
    triggerId: RETIRED_OPS_PANEL_TRIGGER_ID,
  });
}
