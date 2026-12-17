// ============================================================
// Agent contact dispatch → task service（2026-11-20 worker 会话同构化）
// ============================================================
// docs/worker-session-model.md §2/§3：ContactAgent 是 master↔worker 的唯一通道。
// 本助手把 CLI 的 agentContact/dispatch 反向请求落到桌面任务服务——机制与触发器投递
// （dispatchTriggerRun）完全同构：非活跃先 resumeTask（sendPrompt 要求 active 的既有
// 不变量）→ sendPrompt（<system-status> 标注发起方身份，接收端轮终态输出即回复）。
//
// 寻址（2026-11-21 实测裁决：零耦合显式寻址，docs/worker-session-model.md §2）：
// - 显式 sessionId = 续聊该会话；
// - 缺省 = 一定新建会话（worker 目标带 worker 身份）。
// 不做"目标智能体最新会话"回退——触发器/协作会话的汇报曾因此静默落进 master 正在
// 聊天的最新会话（实测 bug）。会话 id 的唯一来源是"之前被联系过"：上次 ContactAgent
// 输出的 sessionId，或收到的 <system-status>.fromSessionId；续聊由发起方显式给地址。
//
// 依赖按用途收窄为结构化类型（resumeTask/createTask/sendPrompt 的最小形状），不
// import session 模块的类型——本模块只消费这几个入口，声明整服务依赖会把
// trigger-system 与 session 模块焊死（架构检查 module-dependency/deep-import）。

import { randomUUID } from "node:crypto";
import type { TraceId } from "@stepvoke/shared";
import { sanitizeSystemStatusName } from "@stepvoke/shared";

/** 投递用到的任务服务最小形状（触发器投递同款两入口；寻址不再需要清单查询）。 */
export interface AgentContactDispatchTaskService {
  resumeTask(params: {
    taskId: string;
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<unknown>;
  createTask(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    agentIdentity?: { kind: "worker"; workerId: string };
    deferPersistenceUntilFirstPrompt?: boolean;
  }): Promise<{ taskId: string }>;
  sendPrompt(params: {
    taskId: string;
    traceId: TraceId;
    content: string;
    clientMode: "desktop-continuous";
    systemStatus: {
      /** partner = 分管用户代理（2026-12-14 回归九，specs/partner-agents.md §5）。 */
      sender: "master" | "worker" | "partner";
      senderId?: string;
      senderName?: string;
      fromSessionId: string;
      /** ContactAgent 投递专用（2026-11-21 裸投递）：true=回复契约 / false=仅通知。 */
      replyExpected: boolean;
      /** 回复绑定（2026-11-29）：请求 id，接收方轮终态一问一答结算的锚点。 */
      requestId?: string;
      /** 回复注入连线锚点（2026-12-09 消息流看板配套，specs/message-flow-board.md §5）。 */
      replyToRequestId?: string;
      /** 人类发起人（2026-12-11 specs/multi-user.md §7）：随投递进接收方输入。 */
      userId?: string;
    };
  }): Promise<void>;
}

export interface AgentContactDispatchHostRequest {
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
  targetAgentId: string;
  targetSessionId?: string;
  fromSessionId: string;
  /** 发起方身份（<system-status> sender；partner = 分管用户代理，2026-12-14 回归九）。 */
  senderKind: "master" | "worker" | "partner";
  /** 发起方身份 id（worker = wkr-id，partner = 成员 personId）；master 缺省。 */
  senderId?: string;
  senderDisplayName: string;
  /** 请求 id（2026-11-29 回复绑定）：needReply=true 的请求投递携带。 */
  requestId?: string;
  /** 回复注入连线锚点（2026-12-09 消息流看板配套）：回复注入投递携带。 */
  replyToRequestId?: string;
  /** 发起轮的人类发起人（2026-12-11 specs/multi-user.md §7）：随投递进接收方 systemStatus。 */
  userId?: string;
  message: string;
  needReply: boolean;
  trace?: unknown;
}

export type AgentContactDispatchHostResult = {
  status: "delivered" | "failed";
  sessionId?: string;
  error?: string;
};

/**
 * host 装配层注入的解析依赖（协议零改动：项目归属由 host 侧自行解析，模型无感）。
 */
export interface AgentContactDispatchDeps {
  /**
   * 工作区 → 项目 id（host 项目树解析，与触发器引擎 listWorkspaces 同源）。
   * 新建会话缺 projectId 会落"未分组"且 worker 组准入被跳过（2026-11-21 实测修复）；
   * 解析失败/未匹配返回 undefined，会话退回未归属态，不阻断投递。
   */
  resolveProjectId?(workspacePath: string): Promise<string | undefined>;
  /**
   * 分管联系人执法（2026-12-14 用户裁决，specs/partner-agents.md §5「可见智能体」机制
   * 面传导；2026-12-17 去产权改判——ownerId 只作创建来源记账，无产权语义）：source
   * 会话是成员用户代理时，ContactAgent 的 worker 目标必须在
   * 「机主勾选集 ∪ 本人自建」内；master 恒可达（必要沟通
   * 契约）。返回 undefined = 非分管来源/解析缺席（机主与 worker 来源不执法）；allowed
   * = false 时投递在寻址前拒绝（不给未勾选目标建会话的机会），reason 进工具面 failed
   * 输出。host 每次派发现查设置——机主改勾选即时生效，无会话快照陈旧问题。
   */
  resolvePartnerWorkerContact?(params: {
    workspacePath: string;
    fromSessionId: string;
    targetAgentId: string;
    targetSessionId?: string;
  }): Promise<{ allowed: boolean; reason?: string; partnerPersonId?: string } | undefined>;
  /**
   * 成员派发会话创建（2026-12-16 真机缺口修复，specs/multi-user.md §12.18）：source 是
   * 成员用户代理且目标为新建 worker 会话时，创建必须落成员受管环境 + 三章同盖——
   * 此前走默认 createTask 落机主主目录（真机实锤：worker 回复 pwd=主目录 master、任务行
   * worktree_root=null、无归属章），成员派发的 worker 在机主目录读写 = 跨环境泄漏，且
   * 会话无主（成员树不可见、反投影进机主 worker 组）。实现 = partner 目录服务的
   * createMemberDispatchWorkerSession（恒新建核心，跳过勾选集复查——本执法面已完成
   * 「勾选集 ∪ 名册自有」更宽判定）。创建失败由调用方按 failed 收口（fail-closed，
   * 绝不回落主目录默认创建）。
   */
  createMemberDispatchSession?(params: {
    workspacePath: string;
    personId: string;
    workerId: string;
  }): Promise<{ sessionId: string }>;
}

/**
 * ContactAgent 投递执行体（host 装配层注入 stepvokeAgentService）。task service 缺席
 * （极端装配）按 failed 收口——与无投递通道时不建 contact 端口一致，不给假成功。
 */
export async function dispatchAgentContactToTaskService(
  taskService: AgentContactDispatchTaskService | undefined,
  request: AgentContactDispatchHostRequest,
  deps?: AgentContactDispatchDeps,
): Promise<AgentContactDispatchHostResult> {
  if (!taskService) {
    return { status: "failed", error: "Stepvoke task service is unavailable on this host." };
  }
  try {
    // 0. 分管联系人执法（2026-12-14）：先于寻址拒绝——未勾选目标连会话都不建。解析
    // 面异常按不执法放行（fail-open：执法面自身故障不能瘫痪所有人的 ContactAgent）。
    // verdict.partnerPersonId（2026-12-16）：source 为成员用户代理时回带发起人，供
    // 新建分支路由成员环境创建（createMemberDispatchSession）。
    let contactVerdict:
      | { allowed: boolean; reason?: string; partnerPersonId?: string }
      | undefined;
    if (deps?.resolvePartnerWorkerContact) {
      contactVerdict = await deps
        .resolvePartnerWorkerContact({
          workspacePath: request.workspacePath,
          fromSessionId: request.fromSessionId,
          targetAgentId: request.targetAgentId,
          ...(request.targetSessionId ? { targetSessionId: request.targetSessionId } : {}),
        })
        .catch(() => undefined);
      if (contactVerdict && !contactVerdict.allowed) {
        return {
          status: "failed",
          // 拒因缺省只陈述不可达事实；不引导改道 master（用户裁决：用户代理本身即管理
          // 节点，且 master 可被不勾选——改道引导可能指向同样不可达的目标）。
          error:
            contactVerdict.reason ??
            `Worker ${request.targetAgentId} is not in your member's visible agent set (curated by the project owner) and is not owned by your domain — communication with it is not available.`,
        };
      }
    }
    // 1. 寻址（2026-11-21 实测裁决）：显式 sessionId = 续聊该会话；缺省 = 一定新建
    //（worker 会话带 agentIdentity；master 缺席 = 普通 master 会话）。不给"目标最新
    // 会话"回退——续聊地址必须来自"之前被联系过"（发起方显式给出）。
    let taskId: string;
    if (request.targetSessionId) {
      taskId = request.targetSessionId;
    } else if (
      contactVerdict?.partnerPersonId &&
      request.targetAgentId !== "master" &&
      deps?.createMemberDispatchSession
    ) {
      // 成员派发环境接入（2026-12-16 真机缺口修复，specs/multi-user.md §12.18）：成员
      // 用户代理经 ContactAgent 新建 worker 会话必须落成员受管环境（cwd=worktree）+
      // 三章同盖——走 partner 目录服务的恒新建核心，不走下方默认 createTask。fail-closed：
      // 创建失败按 failed 收口，绝不静默回落主目录默认创建（跨环境泄漏正是本次修复对象）。
      try {
        const memberCreated = await deps.createMemberDispatchSession({
          workspacePath: request.workspacePath,
          personId: contactVerdict.partnerPersonId,
          workerId: request.targetAgentId,
        });
        taskId = memberCreated.sessionId;
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        return {
          status: "failed",
          error: `Member session creation failed: ${detail}`,
        };
      }
    } else {
      // 新建会话补项目归属（2026-11-21 实测修复）：host 按工作区解析 projectId——缺失
      // 时任务行无法归入项目主智能体组（落"未分组"），worker 会话的组准入也会被跳过。
      // 解析失败不阻断投递（退回未归属态，与旧行为一致）。
      let projectId: string | undefined;
      try {
        projectId = await deps?.resolveProjectId?.(request.workspacePath);
      } catch {
        projectId = undefined;
      }
      const created = await taskService.createTask({
        workspacePath: request.workspacePath,
        ...(request.workspaceIdentity !== undefined
          ? { workspaceIdentity: request.workspaceIdentity }
          : {}),
        ...(projectId !== undefined ? { projectId } : {}),
        ...(request.targetAgentId !== "master"
          ? { agentIdentity: { kind: "worker" as const, workerId: request.targetAgentId } }
          : {}),
        deferPersistenceUntilFirstPrompt: true,
      });
      taskId = created.taskId;
    }
    // 2. 非活跃先恢复（dispatchTriggerRun 同款不变量）；失败不阻断投递尝试（active 会话
    // resume 幂等；已激活会话恢复失败仅记录——sendPrompt 会给出权威错误）。
    try {
      await taskService.resumeTask({
        taskId,
        workspacePath: request.workspacePath,
        ...(request.workspaceIdentity !== undefined
          ? { workspaceIdentity: request.workspaceIdentity }
          : {}),
      });
    } catch {
      // 与触发器投递的 defensive resume 同语义：让 sendPrompt 报权威错误而不是 resume 细节。
    }
    // 3. 投递：发起方身份随 <system-status> 下发（结构化元数据，runtime 动态渲染）。
    // 2026-11-21 裸投递：正文=裸消息原文（ContactAgentRequest XML 包装已移除），
    // replyExpected 随 systemStatus 承载回复契约（true=轮终态输出即回复 / false=仅通知）。
    const senderName = sanitizeSystemStatusName(request.senderDisplayName);
    await taskService.sendPrompt({
      taskId,
      traceId: `contact:${randomUUID()}` as TraceId,
      content: request.message,
      clientMode: "desktop-continuous",
      systemStatus: {
        sender: request.senderKind,
        ...(request.senderId ? { senderId: request.senderId } : {}),
        ...(senderName ? { senderName } : {}),
        fromSessionId: request.fromSessionId,
        replyExpected: request.needReply,
        // 回复绑定（2026-11-29 一问一答）：请求 id 随 systemStatus 进接收方输入——
        // 随忙时排队/插话全链保真（message-origin 契约），接收方轮终态据此只结算
        // 本轮实际消费的请求。
        ...(request.requestId ? { requestId: request.requestId } : {}),
        // 回复注入连线锚点（2026-12-09 消息流看板配套，specs/message-flow-board.md §5）：
        // 回注/合成回复注入进发起方会话时随 systemStatus 透传——发起方忙时排队同样
        // 保真（systemStatus 是唯一全链保真通道），看板据此把回复线钉死到请求线。
        ...(request.replyToRequestId ? { replyToRequestId: request.replyToRequestId } : {}),
        // 人类发起人（2026-12-11 specs/multi-user.md §7）：master 派发时把发起人带给
        // 接收方会话——接收方轮的参与者数据面与本轮工具审计（loop state 收集）都靠它。
        ...(request.userId ? { userId: request.userId } : {}),
      },
    });
    return { status: "delivered", sessionId: taskId };
  } catch (error) {
    // 显式地址失效（会话已删/不可投）按 failed 收口，给发起方可动作的提示：省略
    // sessionId 重新发起即新建会话；不静默改投其他会话（寻址零耦合）。
    const detail = error instanceof Error ? error.message : String(error);
    return {
      status: "failed",
      ...(request.targetSessionId ? { sessionId: request.targetSessionId } : {}),
      error: request.targetSessionId
        ? `Target session ${request.targetSessionId} could not be contacted: ${detail}. Start a new conversation by omitting sessionId.`
        : `Contact delivery failed: ${detail}`,
    };
  }
}
