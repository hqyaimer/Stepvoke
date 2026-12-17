/* 成员用户代理目录服务实现（2026-12-13，specs/partner-agents.md §5）。分管 = 成员天然身份
   后的机制收口：①预建——机主创建成员/编辑白名单新增项目时为每个项目建用户代理会话
   （真会话持久化，任务行 meta_json 盖 partner 章；未激活态全侧栏不可见）；②激活——
   成员连接 attachment 装配点翻激活标志 + 物化确定性用户代理组（worker 组镜像）；
   ③复用查询——路由重定向的数据面（一人一项目恒一个会话）；④参与台账——「与我相关」
   会话过滤的数据面（创建者 + 直接发过言的人；经 master ContactAgent 转派的间接参与
   暂不入账，随批 3 派发链接入）。会话创建经注入的原始 agentService（host 真值路径，
   不经过连接门面 scope）。预建时同步直落 CLI facts（provider/cli_created_at，2026-12-14
   真机回归：草稿行被 readTasks 的 provider 过滤整个排除，成员树恒空）。**node 侧专用**
   （import 链含 node:crypto/sqlite）——UI/renderer 只许经 partnerSessionDirectoryContract.ts
   消费（白屏回归教训见该文件头注）。 */
import { TaskGroupRepository } from "#src/task-groups/index.js";
import type { StepvokeAgentCreateSessionParams } from "#src/stepvoke-agent/stepvokeAgent.js";
import {
  STEPVOKE_AGENT_PROVIDER,
  generateTraceId,
  partnerGroupId,
  type StepvokeSessionStateSnapshot,
} from "@stepvoke/shared";
import { isSamePath } from "@stepvoke/shared/worktree-env";
import type { TaskIndexRepo } from "./taskIndexRepo.js";
import type {
  EnsurePartnerSessionParams,
  IPartnerSessionDirectoryService,
  PartnerSessionEntry,
} from "./partnerSessionDirectoryContract.js";

export function createPartnerSessionDirectoryService(options: {
  taskIndexRepo: TaskIndexRepo;
  /** 用户代理会话创建口（原始 agentService.createSession；host 真值路径）。 */
  createPartnerSession(
    params: StepvokeAgentCreateSessionParams,
  ): Promise<StepvokeSessionStateSnapshot>;
  /**
   * CLI 会话在场探测（specs/partner-agents.md §5 空会话内存态自愈）：CLI 只在首条用户
   * 输入时落库会话行（persistSession(input)），预建空会话纯内存——CLI 重启即丢，主区
   * 打开报 Session not found。ensure 幂等命中时据此探测，缺席则以同一 taskId 重建。
   * 实现须覆盖两态：持久库（显式 sessionIds 查询无上限）与运行时内存视图。
   */
  hasPartnerCliSession(params: { workspacePath: string; sessionId: string }): Promise<boolean>;
  /**
   * 成员环境解析（2026-12-15 批 4，specs/multi-user.md §8.2）：路径 B 私有 worker 会话
   * 与用户代理会话创建时的 cwd 数据面（ensureEnvironment + worktreeCwd 能力探测）。
   * 缺席 = 环境隔离未装配（测试形态），会话回落主目录 cwd（批 4 前行为）。
   */
  resolveMemberWorktree?(
    params: { personId: string; workspacePath: string },
  ): Promise<{ cwd: string; worktreeRoot: string }>;
  /**
   * 可见智能体勾选集现查（specs/partner-agents.md §5「可见智能体」；路径 B 准入用）。
   * 缺席 = 跳过可见性执法（worker 共享会话一律按路径 B 改投本人私有会话）。
   */
  resolveVisibleAgents?(params: {
    workspacePath: string;
    personId: string;
    agentId: string;
  }): Promise<{ allowed: boolean; reason?: string }>;
  log(message: string): void;
}): IPartnerSessionDirectoryService {
  /**
   * CLI facts 直落（2026-12-14 真机回归修复）：任务行的 provider/cli_created_at 只随
   * CLI facts 同步补齐，而 facts 经 sessions-index 订阅流动——成员连接时该订阅往往不
   * 活跃（实测 partner 行停留草稿态），`readTasks` 的 `provider=? AND cli_created_at
   * IS NOT NULL` 过滤把行整个排除，任务进不了成员侧栏树（组恒空 →「暂无智能体」）。
   * 映射照 task-facts ingest 同款（mode default + STEPVOKE_AGENT_PROVIDER）。
   */
  const applyPartnerRowFacts = async (
    taskId: string,
    workspacePath: string,
    facts: { traceId?: string; title: string; createdAt: number; updatedAt: number; titleSource?: string },
  ) => {
    await options.taskIndexRepo.applyCliFacts({
      meta: {
        taskId,
        ...(facts.traceId ? { traceId: facts.traceId } : { traceId: generateTraceId(taskId) }),
        title: facts.title,
        workspacePath,
        createdAt: facts.createdAt,
        updatedAt: facts.updatedAt,
        mode: "default",
        provider: STEPVOKE_AGENT_PROVIDER,
      },
      ...(facts.titleSource ? { titleSource: facts.titleSource } : {}),
    });
  };
  /**
   * 残行修复（2026-12-14 真机回归修复）：预建早于 facts 直落修复的行（provider/
   * cli_created_at NULL，readTasks 排除 → 成员树不可见）在幂等命中时补齐 CLI 事实列，
   * 时间退化为当前时刻（草稿行 created_at=0，真实创建时刻已不可考）。
   */
  const repairPartnerRowFactsIfMissing = async (workspacePath: string, taskId: string) => {
    const db = await options.taskIndexRepo.getOrganizationDatabase();
    const row = db
      .prepare("SELECT provider, cli_created_at, meta_json FROM tasks WHERE workspace_path=? AND task_id=?")
      .get(workspacePath, taskId) as
      | { provider: string | null; cli_created_at: number | null; meta_json: string }
      | undefined;
    if (!row || (row.provider != null && row.cli_created_at != null)) return;
    let rowMeta: Record<string, unknown> = {};
    try {
      rowMeta = JSON.parse(row.meta_json) as Record<string, unknown>;
    } catch {
      // 解析失败按全缺省修复。
    }
    const now = Date.now();
    await applyPartnerRowFacts(taskId, workspacePath, {
      ...(typeof rowMeta.traceId === "string" ? { traceId: rowMeta.traceId } : {}),
      title: typeof rowMeta.title === "string" ? rowMeta.title : "",
      createdAt:
        typeof rowMeta.createdAt === "number" && rowMeta.createdAt > 0 ? rowMeta.createdAt : now,
      updatedAt:
        typeof rowMeta.updatedAt === "number" && rowMeta.updatedAt > 0 ? rowMeta.updatedAt : now,
    });
    options.log(`partner row cli facts repaired taskId=${taskId} workspace=${workspacePath}`);
  };
  /**
   * 成员环境解析闭包（路径 B / 用户代理会话 cwd 注入共用）：环境创建失败原样抛出
   * （fail-closed——成员会话绝不静默回落主目录执行）；未装配（测试形态）返回 undefined。
   */
  const resolveMemberWorktreeFor = async (
    personId: string,
    workspacePath: string,
  ): Promise<{ cwd: string; worktreeRoot: string } | undefined> => {
    if (!options.resolveMemberWorktree) return undefined;
    try {
      return await options.resolveMemberWorktree({ personId, workspacePath });
    } catch (error) {
      options.log(
        `member worktree ensure failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    }
  };

  /**
   * 成员私有 worker 会话创建核心（2026-12-16 从 ensureMemberWorkerSession 抽出）：路径 B
   * UI 入口与 ContactAgent 派发入口（createMemberDispatchWorkerSession）共用——恒新建、
   * cwd=成员受管环境、创建即三章同盖（归属 + 激活 + workerId）。可见性执法不在此层：
   * UI 入口查纯勾选集，派发入口查「勾选集 ∪ 名册自有」且已在 dispatch 执法面完成，
   * 两个入口各自前置后进核心。
   */
  const createMemberWorkerSessionCore = async ({
    workspacePath,
    personId,
    workerId,
  }: {
    workspacePath: string;
    personId: string;
    workerId: string;
  }): Promise<{ sessionId: string; created: boolean }> => {
    const worktree = await resolveMemberWorktreeFor(personId, workspacePath);
    const resolvedProjectId =
      options.taskIndexRepo.resolveProjectIdForAdmission(workspacePath) ?? undefined;
    const snapshot = await options.createPartnerSession({
      workspacePath,
      ...(resolvedProjectId ? { projectId: resolvedProjectId } : {}),
      agentIdentity: { kind: "worker", workerId },
      ...(worktree ? { cwd: worktree.cwd, worktreeRoot: worktree.worktreeRoot } : {}),
    });
    const taskId = snapshot.session.sessionId;
    try {
      await applyPartnerRowFacts(taskId, workspacePath, {
        ...(snapshot.session.traceId ? { traceId: snapshot.session.traceId } : {}),
        title: snapshot.session.title,
        createdAt: snapshot.session.createdAt,
        updatedAt: snapshot.session.updatedAt,
        ...(snapshot.session.titleSource ? { titleSource: snapshot.session.titleSource } : {}),
      });
      await options.taskIndexRepo.mergeTaskMetaFields({
        workspacePath,
        taskId,
        // 四章同盖（2026-12-16 真机回归，specs/multi-user.md §12.18）：只盖
        // partnerPersonId 时成员树 dropInactivePartnerTasks 过滤把行丢掉——路径 B
        // 会话由**已连接成员**即时创建，不存在「预建未激活窗口」（那是机主预建
        // 用户代理的语义），必须当场盖激活章；否则 UI 首发导航 commitCreatedTask
        // 等行到达才收敛，行永不可见 = 发送按钮永转、不进对话页（真机实锤）。
        // workerId 直落：UA 行判别（listPartnerTaskRows 排除 worker 行）与 worker
        // 组投影（syncer 按 workerId 准入）不等 facts 流，随创建即时成立。
        // relatedUserIds 创建者台账（2026-12-16 真机二次回归）：成员 UI 收敛过滤
        // （member-task-filter）对带归属章的行要求 relatedUserIds 含本人才渲染
        // （「UA 首言前不渲染」裁决的实现载体）——UI 新建会话由成员亲手发首条消息
        // 自然入账，**派发会话的首条输入走 agent 投递不经连接记账**，不盖创建者章
        // 就永远等不到人声 = 成员找不到自己 UA 代开的会话（真机实锤：库内三章齐、
        // worker 组成员在，侧栏不可见）。UA 预建（ensurePartnerSession）不盖此章，
        // 「首言前不渲染」裁决不受影响。
        fields: {
          partnerPersonId: personId,
          workerId,
          partnerActivated: true,
          relatedUserIds: [personId],
        },
      });
    } catch (error) {
      options.log(
        `member worker session stamp deferred: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    options.log(
      `member worker session created personId=${personId} workerId=${workerId} taskId=${taskId}`,
    );
    return { sessionId: taskId, created: true };
  };

  const service: IPartnerSessionDirectoryService = {
    async resolveSendTarget({ workspacePath, principal, sessionId }) {
      // 会话归属唯一事实源 = 任务行 meta_json（specs/multi-user.md §12.17）：reserve
      // 链在创建即盖章，现查无缓存（机主操作即时生效）。meta 缺席 = 无法证明归属
      // （会话行未落库 / 伪造 sessionId）→ fail-closed 拒绝，不放行任何猜测路径。
      // 判定标准（2026-12-15 用户裁决终态「只判断会话是否本人创建的」）：partnerPersonId
      // 章即创建归属——本人名下会话（用户代理 + 名下 worker 私有会话）direct；**其余一律
      // forbidden，无改投**（owner 侧 master/worker 共享、他人 UA、仅有参与记账
      // relatedUserIds 的会话都不豁免——记账只是「与我相关」过滤数据面）。静默改投
      // （master → UA / worker → 私有会话）均已撤：「在别人会话打字、消息出现在别处」
      // 真机困惑两次实锤。成员跟 worker 对话的正道 = worker 分组「新建对话」开/复用
      // 私有会话（ensureMemberWorkerSession，createSession 链 targetWorkerId 消费）。
      const meta = await options.taskIndexRepo
        .getTaskMeta({ workspacePath, taskId: sessionId })
        .catch(() => undefined);
      if (meta?.partnerPersonId) {
        if (meta.partnerPersonId === principal.personId) return { kind: "direct" };
        return {
          kind: "forbidden",
          reason:
            principal.role === "owner"
              ? "This session belongs to a member; owner views it read-only. Intervene via the master agent (ContactAgent delivery)."
              : "That session belongs to another member; sessions are isolated per user.",
        };
      }
      if (principal.role === "owner") {
        // 机主对自己（master/worker）会话原样投递；owner 只读围观的执法面已由上方
        // partnerPersonId 分支覆盖（成员会话必盖章）。
        return { kind: "direct" };
      }
      return {
        kind: "forbidden",
        reason:
          "This session was not created by you — members can only interact with sessions they own. Start a private conversation from the agent's group, or message your user agent instead.",
      };
    },
    async findPartnerSession({ workspacePath, personId }) {
      const rows = await options.taskIndexRepo.listPartnerTaskRows({ personId, workspacePath });
      return rows[0];
    },
    async ensureMemberWorkerSession({ workspacePath, personId, workerId }) {
      // 成员私有 worker 会话**恒新建**（2026-12-16 用户裁决，specs/multi-user.md §12.18）：
      // 「成员跟机主行为一致，只是由机主配置的权限不同、可访问的 worker 不同且环境隔离」
      // ——worker 分组「新建对话」每次都建新会话（同人同 worker 可并存多个），与机主在
      // worker 组新建的行为一致。初版「同人同 worker 最早行复用」是对裁决 4 的过度推导，
      // 真机首验被用户纠正后废止（复用导致新消息静默落进旧会话）。可见性勾选集执法不变；
      // 失败原样抛出（fail-closed）。
      if (options.resolveVisibleAgents) {
        const visibility = await options.resolveVisibleAgents({
          workspacePath,
          personId,
          agentId: workerId,
        });
        if (!visibility.allowed) {
          throw new Error(
            visibility.reason ??
              `Worker ${workerId} is not visible to this member; private conversations with it are not available.`,
          );
        }
      }
      return createMemberWorkerSessionCore({ workspacePath, personId, workerId });
    },
    async createMemberDispatchWorkerSession({ workspacePath, personId, workerId }) {
      // 成员派发会话创建（2026-12-16 真机缺口修复，specs/multi-user.md §12.18）：成员
      // 用户代理经 ContactAgent 新建 worker 会话的唯一入口。执法（勾选集 ∪ 名册自有）
      // 已在 dispatch 执法面完成，此处不做勾选集复查直接进创建核心（恒新建、cwd=成员
      // 环境、三章同盖）；失败原样抛出——dispatch 面对失败按 failed 收口，绝不回落
      // 主目录默认创建（那正是本次要消灭的跨环境泄漏）。
      return createMemberWorkerSessionCore({ workspacePath, personId, workerId });
    },
    async createMemberPartnerSession({ workspacePath, personId, partnerName }) {
      // 成员用户代理会话**恒新建**（2026-12-17 用户裁决「成员行为与主用户完全一致，
      // 新建会话就是新建会话。只是环境隔离，且有可访问权限限制」）：UA 组新建对话不再
      // 路由复用（批 5「一人一项目恒一个」废止，specs/multi-user.md §8.2 裁决 4）——
      // 与机主 master 组新建对话同构，每次都建新会话。cwd=成员环境 + agentIdentity=
      // partner（管理节点身份；syncer 凭 summary.partner 准入 partner 确定性组）+ 四章
      // 同盖（归属 + 激活 + 创建者台账；**无 workerId**——listPartnerTaskRows 的 UA 行
      // 判别依赖它，带 workerId 会被排除出 UA 集合）。预建链（ensurePartnerSession）
      // 保留作成员首个 UA 会话。失败原样抛出（fail-closed）。
      const worktree = await resolveMemberWorktreeFor(personId, workspacePath);
      const resolvedProjectId =
        options.taskIndexRepo.resolveProjectIdForAdmission(workspacePath) ?? undefined;
      const snapshot = await options.createPartnerSession({
        workspacePath,
        ...(resolvedProjectId ? { projectId: resolvedProjectId } : {}),
        agentIdentity: {
          kind: "partner",
          personId,
          ...(partnerName ? { partnerName } : {}),
        },
        ...(worktree ? { cwd: worktree.cwd, worktreeRoot: worktree.worktreeRoot } : {}),
      });
      const taskId = snapshot.session.sessionId;
      try {
        await applyPartnerRowFacts(taskId, workspacePath, {
          ...(snapshot.session.traceId ? { traceId: snapshot.session.traceId } : {}),
          title: snapshot.session.title,
          createdAt: snapshot.session.createdAt,
          updatedAt: snapshot.session.updatedAt,
          ...(snapshot.session.titleSource ? { titleSource: snapshot.session.titleSource } : {}),
        });
        await options.taskIndexRepo.mergeTaskMetaFields({
          workspacePath,
          taskId,
          // 四章同盖（无 workerId 变体）：归属章 + 激活章即时成立（成员树
          // dropInactivePartnerTasks 不过滤）；创建者台账（relatedUserIds）让成员收敛
          // 过滤（member-task-filter 对归属章行要求台账含本人）立即可见——UA 会话不经
          // 连接记账（同派发会话，2026-12-16 真机二次回归同款）。
          fields: { partnerPersonId: personId, partnerActivated: true, relatedUserIds: [personId] },
        });
      } catch (error) {
        options.log(
          `member partner session stamp deferred: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      options.log(`member partner session created personId=${personId} taskId=${taskId}`);
      return { sessionId: taskId, created: true };
    },
    async ensurePartnerSession(params) {
      // 环境解析前置（specs/multi-user.md §8.2 裁决 1：环境创建时机 = 会话；裁决 2 存量
      // 一律重建的判定基准）：复用/重建/新建三路统一；失败原样抛出（fail-closed——成员
      // 用户代理会话绝不静默回落主目录 cwd）。未装配（测试形态）= undefined，行回批 4
      // 前行为。
      const worktree = await resolveMemberWorktreeFor(params.personId, params.workspacePath);
      const existing = await options.taskIndexRepo.listPartnerTaskRows({
        personId: params.personId,
        workspacePath: params.workspacePath,
      });
      if (existing[0]) {
        const taskId = existing[0].taskId;
        // 存量一律重建（2026-12-15 批 4 裁决 2）：行 cwd 未落成员环境（批 4 前旧行
        // worktree_root 缺席，或环境根漂移）→ 旧行盖归档章（只读、不再路由复用——
        // listPartnerTaskRows 已排除）并落穿到下方换新重建。0.0.7 未发版、存量皆为
        // 测试数据，隔离语义优先；旧会话数据保留、归属历史不抹。
        if (worktree && (!existing[0].worktreeRoot || !isSamePath(existing[0].worktreeRoot, worktree.worktreeRoot))) {
          await options.taskIndexRepo.mergeTaskMetaFields({
            workspacePath: params.workspacePath,
            taskId,
            fields: { partnerArchived: true },
          });
          options.log(
            `partner session archived for env rebuild taskId=${taskId} workspace=${params.workspacePath}`,
          );
        } else {
          // CLI 会话在场性自愈（2026-12-14 真机回归）：预建空会话只活在 CLI 运行时内存
          // （首条输入才落库），CLI 重启后即丢——成员点开报 Session not found。幂等命中
          // 时探测 workspace 会话清单，缺席则以同一 taskId 重建内存会话（成员首条消息即
          // 持久化，此后不再触发重建）。重建 cwd=成员环境（批 4 后用户代理会话恒落成员
          // 环境，CLI 丢失重建不得回落主目录）。重建不带 projectId：prepareSessionCreation
          // 会重分配 id，任务行/组关系以 tasks-index 既有值为准（CLI 侧 projectID 按目录反解）。
          try {
            const alive = await options.hasPartnerCliSession({
              workspacePath: params.workspacePath,
              sessionId: taskId,
            });
            if (!alive) {
              await options.createPartnerSession({
                workspacePath: params.workspacePath,
                sessionId: taskId,
                agentIdentity: {
                  kind: "partner",
                  personId: params.personId,
                  ...(params.partnerName ? { partnerName: params.partnerName } : {}),
                },
                ...(worktree ? { cwd: worktree.cwd, worktreeRoot: worktree.worktreeRoot } : {}),
              });
              options.log(
                `partner session recreated in cli taskId=${taskId} workspace=${params.workspacePath}`,
              );
            }
          } catch (error) {
            options.log(
              `partner session cli reattach deferred: ${error instanceof Error ? error.message : String(error)}`,
            );
          }
          await repairPartnerRowFactsIfMissing(params.workspacePath, taskId);
          return { taskId, created: false };
        }
      }
      // projectId 兜底解析（2026-12-13 真机回归修复）：激活分支依赖任务行上的
      // projectId（缺了整段跳过），而预建调用方（设置页）只带 path——在此按项目树
      // root 反查补齐，createSession 经 prepareSessionCreation 确定性归属，不再依赖
      // 行预留期的路径发现时序。
      const resolvedProjectId =
        params.projectId ??
        options.taskIndexRepo.resolveProjectIdForAdmission(params.workspacePath) ??
        undefined;
      const snapshot = await options.createPartnerSession({
        workspacePath: params.workspacePath,
        ...(resolvedProjectId ? { projectId: resolvedProjectId } : {}),
        agentIdentity: {
          kind: "partner",
          personId: params.personId,
          ...(params.partnerName ? { partnerName: params.partnerName } : {}),
        },
        ...(worktree ? { cwd: worktree.cwd, worktreeRoot: worktree.worktreeRoot } : {}),
      });
      const taskId = snapshot.session.sessionId;
      // CLI facts 直落（取代原行落库轮询）：createSession 的预留行只有 CLI facts 同步
      // 才会补 provider/cli_created_at，而 facts 随 sessions-index 订阅流动，成员连接
      // 时不保证活跃（真机实测 partner 行停留草稿态、readTasks 排除 → 组恒空）。快照
      // 在手直接落 facts，行完整落库后再盖 partner 章，激活链同连接必然收敛。
      try {
        await applyPartnerRowFacts(taskId, params.workspacePath, {
          ...(snapshot.session.traceId ? { traceId: snapshot.session.traceId } : {}),
          title: snapshot.session.title,
          createdAt: snapshot.session.createdAt,
          updatedAt: snapshot.session.updatedAt,
          ...(snapshot.session.titleSource ? { titleSource: snapshot.session.titleSource } : {}),
        });
      } catch (error) {
        options.log(
          `partner session facts deferred: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      try {
        await options.taskIndexRepo.mergeTaskMetaFields({
          workspacePath: params.workspacePath,
          taskId,
          fields: {
            partnerPersonId: params.personId,
            ...(params.partnerName ? { partnerName: params.partnerName } : {}),
            partnerActivated: false,
          },
        });
      } catch (error) {
        options.log(
          `partner session stamp deferred: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      options.log(
        `partner session ensured personId=${params.personId} taskId=${taskId} workspace=${params.workspacePath}`,
      );
      return { taskId, created: true };
    },
    async activateMemberPartners({ personId }) {
      const rows = await options.taskIndexRepo.listPartnerTaskRows({ personId });
      const db = await options.taskIndexRepo.getOrganizationDatabase();
      const repository = new TaskGroupRepository(db);
      let activated = 0;
      for (const row of rows) {
        // 远程工作区行不在本机组投影内（与 worker 准入同门槛）；LAN 成员工作区均为本地。
        if (row.workspaceIdentity?.trim()) continue;
        if (!row.projectId) {
          options.log(`partner session activation skipped (no project row yet): taskId=${row.taskId}`);
          continue;
        }
        // 确定性组幂等物化 + title/颜色同步（2026-12-14 用户裁决：DB 标题
        // 「用户代理-<成员名>」给机主侧分辨多成员，成员本人视图在 UI 层覆盖为
        // 「用户代理」）。已激活行也走同步——组标题格式演进随每次连接收敛，
        // 不再只在首次激活时物化一次（存量「用户代理（名）」旧格式行由此自愈）。
        const group = repository.ensurePartnerGroup({
          projectId: row.projectId,
          personId,
          ...(row.partnerName ? { title: `用户代理-${row.partnerName}` } : {}),
        });
        const createdAt = await options.taskIndexRepo
          .getTaskMeta({ workspacePath: row.workspacePath, taskId: row.taskId })
          .then((meta) => meta?.createdAt ?? 0);
        const taskFact = {
          taskId: row.taskId,
          workspacePath: row.workspacePath,
          hostId: "local",
          createdAt,
        } as const;
        // 准入幂等 + 补洞（2026-12-14 回归十二）：creation_id 已登记时 placement 原本被
        // 整体跳过，删除事实留下的成员关系空洞无法自愈（恢复/重建的任务落"未分组"）。
        // repairMembership 仅在任务无组时补挂确定性组，用户手动移出的任务不会被回吸。
        repository.admit([taskFact], {
          task: taskFact,
          groupId: group.id,
          creationId: `partner-activate:${row.taskId}`,
          repairMembership: true,
        });
        if (row.activated) continue;
        await options.taskIndexRepo.mergeTaskMetaFields({
          workspacePath: row.workspacePath,
          taskId: row.taskId,
          fields: { partnerActivated: true },
        });
        activated += 1;
        options.log(
          `partner session activated personId=${personId} taskId=${row.taskId} group=${group.id}`,
        );
      }
      return activated;
    },
    async recordParticipation({ workspacePath, taskId, personId }) {
      const meta = await options.taskIndexRepo.getTaskMeta({ workspacePath, taskId });
      if (!meta) return;
      const related = meta.relatedUserIds ?? [];
      if (related.includes(personId)) return;
      await options.taskIndexRepo.mergeTaskMetaFields({
        workspacePath,
        taskId,
        fields: { relatedUserIds: [...related, personId] },
      });
    },
    async listActivatedPartnerGroupIds({ personId }) {
      const rows = await options.taskIndexRepo.listPartnerTaskRows({ personId });
      return rows
        .filter((row) => row.activated && row.projectId !== undefined)
        .map((row) => partnerGroupId(row.projectId!, personId));
    },
  };
  return service;
}

export type { EnsurePartnerSessionParams, PartnerSessionEntry } from "./partnerSessionDirectoryContract.js";
