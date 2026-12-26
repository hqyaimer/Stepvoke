// 会话管理命令组：createSession / renameSession / deleteSession。
// 每个命令组一个文件：handler 纯函数 (host, envelope) → CommandResult|undefined，
// 决策逻辑直驱 core，环境能力走 host 钩子（见 ../types.ts 的过渡标注）。
import type {
  CommandEnvelope,
  CommandPayloadMap,
  CommandResult,
} from "@stepvoke/shared/stepvoke-protocol-v4";
import { mapAttachmentRefsToTurnAttachments } from "../attachment-refs.js";
import { inputIntentMetadata } from "../input-intent.js";
import { commandAdmissionOf } from "../executor.js";
import { startPromptTurn } from "../prompt-turn.js";
import { requireRecord } from "../record-access.js";
import type { V4CommandCoreHost } from "../types.js";
import { applyRequestedSessionConfig } from "./model-config.js";
import {
  hasPromptInput,
  resolveSubmittedExecutionState,
  V4InputAdmissionRejectedError,
} from "../input-admission.js";

/**
 * createSession：回落面最后一项的原生化。
 * 语义决策（原生层持有）：
 * - draft 语义：新会话一律 deferred（不进 sqlite），首条发送时由 prompt-turn 提升
 *   immediate——record 创建钩子固定传 deferred，提升逻辑不在钩子里。
 * - firstInput 可选：有则经原生 prompt turn 提交（与 sendText 同一条写路径——
 *   draft 提升/提交即返/ready 边界三个语义免费获得），不再经旧 sendPrompt op。
 * - workspaceId：本地工作区 = workspacePath（Workspace Identity 约束的本地 fallback）；
 *   远程 identity（remote:ssh/wsl/docker:...）由 host.createSessionRecord 经
 *   @stepvoke/shared parseRemoteWorkspaceIdentity 统一解析（跨 workspace 分屏 pane）。
 * 执行面（过渡钩子）：record 建立/事件接线/catalog 同步/失败清理与旧宿主纠缠，
 * 走 host.createSessionRecord（见 ../types.ts）。
 */
async function createSession(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["createSession"];
  if (!host.createSessionRecord) {
    throw new Error("v4 createSession requires host.createSessionRecord capability");
  }
  // 完全空的 firstInput 必须在创建 record 前拒绝，避免失败请求遗留无效 deferred session。
  if (
    payload.firstInput &&
    !hasPromptInput(payload.firstInput.text, payload.firstInput.attachments)
  ) {
    throw new V4InputAdmissionRejectedError("proto.invalidPayload", "input must not be empty");
  }
  const { sessionId } = await host.createSessionRecord({
    ...(payload.sessionId ? { sessionId: payload.sessionId } : {}),
    ...(payload.additionalDirectories
      ? { additionalDirectories: payload.additionalDirectories }
      : {}),
    workspaceId: payload.workspaceId,
    // 受管 worktree 环境会话执行 cwd（specs/multi-user.md §8.2）：host 编排层把成员会话的
    // workspaceId 恒传项目主目录、cwd 传成员环境——CLI 侧透传给 createSessionRecord。
    ...(payload.cwd ? { cwd: payload.cwd } : {}),
    ...(payload.permissionScope ? { permissionScope: payload.permissionScope } : {}),
    mcpServers: payload.mcpServers,
    offPeakToolEnabled: payload.offPeakToolEnabled,
    dynamicWorkflowEnabled: payload.dynamicWorkflowEnabled,
    dynamicWorkflowMode: payload.dynamicWorkflowMode,
    // 分管合伙人路由（specs/partner-agents.md §5）：host 连接门面按 principal 注入；
    // CLI 侧只透传给 createRecord（workerIdentity 名册校验对 partner 分支不适用——
    // 配置事实源在 host 的分管配置，门面已校验）。
    ...(payload.agentIdentity ? { agentIdentity: payload.agentIdentity } : {}),
  });
  // createSession.config 消费——草稿态 UI 的先行选择（模型/思考深度/
  // 模式）在首发之前应用并补发事件，首条 turn 即用所选配置。必须在 firstInput 之前。
  // 普通配置保留既有 warn 降级；Guarded 是明确的授权选择，失败不得用缺省模式执行。
  if (payload.config) {
    const record = requireRecord(host, sessionId);
    try {
      await applyRequestedSessionConfig(host, record, payload.config);
    } catch (error) {
      if (payload.config.mode === "guarded" || payload.firstInput?.mode === "guarded") {
        // 根因：旧 catch 吞掉模式应用失败后仍提交首轮，Guarded 会静默退化。
        try {
          await host.deleteSession?.(sessionId);
        } catch (closeError) {
          host.logger?.warn?.("v4 guarded draft cleanup failed", { sessionId, closeError });
        }
        throw error;
      }
      host.logger?.warn?.("v4 createSession config apply failed; session keeps runtime defaults", {
        error: error instanceof Error ? error.message : String(error),
        sessionId,
      });
    }
  }
  // 分管用户代理创建即持久化（2026-12-14 回归十一，用户裁决「跟其他 agent 完全同步，
  // 不需要连接时检测」）：CLI 缺省空会话不落库（首条输入才落），CLI 重启即失——成员
  // 连接时探测扑空就得现场重建（秒级延迟，agent 出现明显晚于其他组）。partner 会话
  // 在创建时刻立即落空会话行（占位空标题、不发 first_input 标题事件），此后与其他
  // agent 同口径：行持久 + 冷恢复即用，连接收敛退化为毫秒级命中；真实首条消息因
  // sessionPersisted 短路首发落库，标题此后由后台 LLM title 生成接管。占位落库失败
  // 不阻断创建——连接时探测链仍兜底重建（自愈降级）。
  {
    const record = requireRecord(host, sessionId);
    if (!payload.firstInput && record.partnerIdentity) {
      await record.app.runtime
        .ensureSessionPersistedForExternalActivity("", {
          traceContext: record.traceContext,
          placeholderTitle: "",
        })
        .catch((error) => {
          host.logger?.warn?.("v4 partner session creation persistence failed", {
            sessionId,
            error: error instanceof Error ? error.message : String(error),
          });
        });
    }
  }
  let firstInput:
    | {
        delivery: "startNow" | "queue" | "guide";
        inputId: string;
        messageId?: string;
      }
    | undefined;
  if (payload.firstInput) {
    // 附件命令面：firstInput.attachments（AttachmentRef → TurnAttachment）随首条发送。
    const record = requireRecord(host, sessionId);
    const admission = commandAdmissionOf(envelope);
    const durableAdmission =
      (await host.admitInputCommand?.(envelope, sessionId, admission)) ?? null;
    try {
      const attachments = await mapAttachmentRefsToTurnAttachments(
        record.app,
        payload.firstInput.attachments,
      );
      const intent = inputIntentMetadata(envelope, {
        text: payload.firstInput.text,
        requestedDelivery: "startNow",
        attachmentRefs: payload.firstInput.attachments,
        ...resolveSubmittedExecutionState(record, payload.firstInput),
      });
      const started = await startPromptTurn(host, record, {
        content: payload.firstInput.text,
        inputId: envelope.commandId,
        intent,
        // 多用户人类身份（2026-12-11 批 1，specs/multi-user.md §5.4）：host 盖印的
        // 首输入 systemStatus 与后续 sendText 同链透传（prompt-turn → sendInput →
        // metadata.systemStatus 落库）；缺席 = 旧行为，归属按 owner 处理。
        ...(payload.firstInput.systemStatus ? { systemStatus: payload.firstInput.systemStatus } : {}),
        ...(attachments ? { attachments } : {}),
      });
      firstInput = {
        delivery: started.admission.kind === "queued" ? "queue" : "startNow",
        inputId: envelope.commandId,
        ...(started.messageId ? { messageId: started.messageId } : {}),
      };
    } catch (error) {
      if (durableAdmission) {
        try {
          await host.cancelInputCommand?.(
            sessionId,
            admission.queueItemId,
            "fault.command.inputRejected",
          );
        } catch (cancelError) {
          // 取消账本失败不能覆盖真正的首发失败；否则客户端会拿到错误的失败原因，
          // 而 admission 仍可在重启查询时按 discarded 收口，不会被误判为成功。
          host.logger?.warn?.("v4 createSession first input cancellation failed", {
            cancelError: cancelError instanceof Error ? cancelError.message : String(cancelError),
            inputError: error instanceof Error ? error.message : String(error),
            queueItemId: admission.queueItemId,
            sessionId,
          });
        }
      }
      throw error;
    }
  }
  return { type: "createSession", sessionId, ...(firstInput ? { input: firstInput } : {}) };
}

/**
 * renameSession：用户显式重命名 → core runtime.setCustomSessionTitle。
 * - titleSource=custom 的粘性（此后自动标题生成被 custom_title 短路跳过）由 core 保证
 *   （core/src/runtime/methods/session-title.ts），handler 不重复实现。
 * - traceContext 透传会话根 traceContext（record 窄视图字段）：重命名归属该会话的
 *   任务链，不另起 trace（可观测性纪律）。
 * - 不做 legacy 广播：core 发 SessionTitleUpdated 事件，经 gateway 投影收口，
 *   v4 消费者由此感知标题变更。
 * - 未持久化会话先落库（2026-12-26 触发器链修复）：触发器/自动化会话以 persistence
 *   "deferred" 创建（draft 不进 sqlite），host 在 createTask 之后、首发 sendPrompt 之前
 *   rename——此时 UPDATE 命中 0 行必然抛 "Session not found after write"（确定性缺陷，
 *   每次触发器建会话必现）。重命名属外部活动，按 partner 创建分支同款先例先
 *   ensureSessionPersistedForExternalActivity 落库再改标题；真实首条消息因
 *   sessionPersisted 短路首发落库，语义不变。
 */
async function renameSession(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["renameSession"];
  const record = requireRecord(host, envelope.sessionId);
  // 注意：方法必须经 runtime 调用（不可解构，实现依赖 this 绑定，见 methods/index.ts 挂载方式）。
  if (!record.app.runtime.isSessionPersisted()) {
    await record.app.runtime.ensureSessionPersistedForExternalActivity("", {
      traceContext: record.traceContext,
      placeholderTitle: "",
    });
  }
  await record.app.runtime.setCustomSessionTitle({
    title: payload.title,
    traceContext: record.traceContext,
  });
  return undefined;
}

/** CLI 先持久化软删除，再关闭运行实例；正文保留，后续冷种子不会复活该会话。 */
async function deleteSession(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const record = requireRecord(host, envelope.sessionId);
  if (!host.deleteSession) {
    // 关闭不能静默降级：钩子缺失说明 binder 接线不完整，直接失败（ACK failed）。
    throw new Error("v4 deleteSession requires host.deleteSession capability");
  }
  await host.deleteSession(record.app.sessionId);
  return undefined;
}

async function discardSharedContext(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["discardSharedContext"];
  const sessionId = envelope.sessionId;
  if (!sessionId || !host.discardSharedContext) {
    throw new Error("v4 discardSharedContext requires a session-scoped storage capability");
  }
  const updated = await host.discardSharedContext(sessionId, payload.contextId);
  if (!updated)
    throw new V4InputAdmissionRejectedError(
      "fault.command.inputRejected",
      "shared context is not pending",
    );
  return undefined;
}

export const sessionMgmtHandlers = {
  createSession,
  renameSession,
  deleteSession,
  discardSharedContext,
};
