/* 成员用户代理目录服务契约（2026-12-13，specs/partner-agents.md §5）。**刻意与实现分文件**
   ——本文件进 services 公开导出（UI/renderer 可达），实现文件 import 了 task-groups 仓储
   （node:crypto/node:sqlite 链），一旦被渲染进程模块图吸进去会在 vite 的 node:crypto
   外部化桩上启动即崩（2026-12-13 白屏回归根因：index 曾同文件导出工厂 + 描述符）。
   agent-files 的 contract.ts/service 拆分同款纪律。 */
import { ServiceChannels } from "@stepvoke/shared";
import { createServiceDescriptor } from "#src/descriptors.js";

export interface PartnerSessionEntry {
  taskId: string;
  workspacePath: string;
  projectId?: string;
  partnerName?: string;
  /** 激活标志（任务行 meta_json partnerActivated；预建 = false）。 */
  activated: boolean;
}

export interface EnsurePartnerSessionParams {
  workspacePath: string;
  /** 项目库 id（会话创建归属）；缺席 = mirror 链按 workspace 反查归属。 */
  projectId?: string;
  personId: string;
  /** 成员显示名快照（组标题「用户代理-成员名」用；成员本人视图在 UI 层覆盖为「用户代理」）。 */
  partnerName?: string;
}

/**
 * 发送目标路由解析（2026-12-15 批 4，specs/multi-user.md §3.3 会话按用户隔离）：connection
 * scope 按连接 principal 现查，放行或拒绝用户输入。direct = 目标即本人名下会话
 * （meta partnerPersonId 章 = 本人），原样投递；forbidden = 其余一律拒绝——非本人
 * 创建的会话（owner 侧 master/worker 共享、他人用户代理）成员无交互权限，无改投
 * （2026-12-15 用户裁决终态：静默改投让成员「消息消失后出现在别处」困惑真机两次
 * 实锤；relatedUserIds 参与记账只是「与我相关」过滤数据面，不授予发送权）。成员跟
 * worker 对话走 ensureMemberWorkerSession 私有会话（worker 分组「新建对话」入口）。
 * 服务面是输入禁用 UI 门的执法后盾。
 */
export type MemberSendTargetResolution =
  | { kind: "direct" }
  | { kind: "forbidden"; reason: string };

/**
 * 成员用户代理目录服务（specs/partner-agents.md §5）。消费方：设置页成员创建/编辑
 * 保存流（预建）、成员连接 attachment 装配点（激活）、连接门面 partner 路由解析器
 * （复用查询）、连接门面用户输入记账挂钩（参与台账）。
 */
export interface IPartnerSessionDirectoryService {
  /** 查成员在某工作区的用户代理会话（路由复用查询面）；无则 undefined。 */
  findPartnerSession(params: {
    workspacePath: string;
    personId: string;
  }): Promise<PartnerSessionEntry | undefined>;
  /**
   * 预建用户代理会话（幂等）：已存在直接返回（created:false）；否则经注入的创建口建
   * 会话（partner 身份随行）并给任务行盖章（行未落库时盖章静默缺席——mirror 链凭
   * summary.partner 身份补章，两条时序收敛同一结果）。
   */
  ensurePartnerSession(
    params: EnsurePartnerSessionParams,
  ): Promise<{ taskId: string; created: boolean }>;
  /**
   * 激活该成员全部未激活用户代理（成员连接 attachment 装配点调用，specs §5「首次连接
   * 激活」）：翻激活标志 + 物化确定性组 + 任务行准入（幂等）。返回本次激活的会话数。
   */
  activateMemberPartners(params: { personId: string }): Promise<number>;
  /** 该成员已激活用户代理的确定性组 id 集（成员侧栏 TaskGroups 投影过滤数据面）。 */
  listActivatedPartnerGroupIds(params: { personId: string }): Promise<string[]>;
  /**
   * 参与台账：把 personId 并进任务行 relatedUserIds（scope 用户输入记账挂钩；幂等）。
   * 行不存在静默跳过（会话行未落库时记账无落点，后续输入重试自然补上）。
   */
  recordParticipation(params: {
    workspacePath: string;
    taskId: string;
    personId: string;
  }): Promise<void>;
  /**
   * 发送目标路由（2026-12-15 批 4，specs/multi-user.md §3.3）：成员/机主 sendText 的
   * 会话归属判定。实现必须幂等且现查 meta_json（机主改勾选/停用即时生效）；非本人
   * 创建的会话一律 forbidden（无改投，2026-12-15 用户裁决终态）。
   */
  resolveSendTarget(params: {
    workspacePath: string;
    principal: { personId: string; role: "owner" | "member" };
    sessionId: string;
  }): Promise<MemberSendTargetResolution>;
  /**
   * 成员私有 worker 会话**恒新建**（2026-12-16 用户裁决，specs/multi-user.md §12.18）：
   * connection scope 在成员 createSession 携带 targetWorkerId 时消费——可见性勾选集执法
   * → 创建（cwd=成员环境，agentIdentity=worker，创建即归属章 partnerPersonId + 激活章
   * partnerActivated + workerId + 创建者台账 relatedUserIds〔2026-12-16 二次回归：成员
   * UI 收敛过滤只认台账章内/组内行，派发会话不经连接记账必须创建即盖〕）。「成员跟机主
   * 行为一致，只是权限与环境不同」——新建对话每次都建新会话（同人同 worker 可并存多个）；
   * 初版「同人同 worker 最早行复用」已废止（新消息静默落旧会话，真机首验被用户纠正）。
   * 失败原样抛出（fail-closed）。
   */
  ensureMemberWorkerSession(params: {
    workspacePath: string;
    personId: string;
    workerId: string;
  }): Promise<{ sessionId: string; created: boolean }>;
  /**
   * 成员派发 worker 会话创建（2026-12-16 真机缺口修复，specs/multi-user.md §12.18）：
   * ContactAgent 派发执法面专用——成员用户代理经 agent 工具新建 worker 会话走本入口
   * （此前走默认创建落机主主目录且无归属章：worker 在机主目录读写 = 跨环境泄漏，会话
   * 无主反投影进机主 worker 组）。与 ensureMemberWorkerSession 同一创建核心（恒新建、
   * cwd=成员环境、四章同盖〔归属 + 激活 + workerId + 创建者台账〕），但**不做可见性
   * 勾选集复查**——派发执法面已完成
   * 「勾选集 ∪ 名册自有」更宽判定，名册自有 worker 不在勾选集，复查会误拒。失败原样
   * 抛出（fail-closed，派发面绝不回落主目录默认创建）。
   */
  createMemberDispatchWorkerSession(params: {
    workspacePath: string;
    personId: string;
    workerId: string;
  }): Promise<{ sessionId: string; created: boolean }>;
  /**
   * 成员用户代理会话**恒新建**（2026-12-17 用户裁决「成员行为与主用户完全一致，新建
   * 会话就是新建会话」——UA 组新建对话不再路由复用；批 5「一人一项目恒一个、路由复用」
   * 废止，specs/multi-user.md §8.2 裁决 4）。connection scope 在成员 createSession
   * （无 targetWorkerId = UA 目标）时消费——cwd=成员环境 + agentIdentity=partner（管理
   * 节点身份，syncer 凭 summary.partner 准入 partner 确定性组）+ 四章同盖（归属 + 激活
   * + 创建者台账；无 workerId——listPartnerTaskRows 的 UA 行判别）。预建链
   * （ensurePartnerSession）保留：成员的**首个**用户代理会话仍随成员创建/白名单编辑
   * 预建。失败原样抛出（fail-closed）。
   */
  createMemberPartnerSession(params: {
    workspacePath: string;
    personId: string;
    /** 成员显示名快照（UA 提示词与组标题用；缺席回落 personId）。 */
    partnerName?: string;
  }): Promise<{ sessionId: string; created: boolean }>;
}

export const IPartnerSessionDirectoryService = createServiceDescriptor<IPartnerSessionDirectoryService>(
  ServiceChannels.PartnerSessionDirectory,
);
