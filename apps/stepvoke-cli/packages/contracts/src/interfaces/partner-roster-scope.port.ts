import type { TraceContext } from "../tracing/tracer.js";

// ============================================================
// Partner Roster Scope Runtime Port - 成员名册可见集的 CLI→Host 反向通道
// ============================================================
// 2026-12-16（specs/partner-agents.md §5「可见智能体」名单裁剪）：可见集配置
// （AppSettings lanRemoteControlMemberVisibleAgents 勾选集）在桌面宿主，CLI 进程
// 不可达——bootstrap 以 partnerRosterScope 反向请求实现本端口（ProjectEnvRuntimePort
// 同款机制），host 现查「勾选集 ∪ 名册自有」worker id 全集。消费方 = Agent 工具名册
// 投影（agent listing）与 partner 域清单：未授权 worker 在成员侧名单中根本不出现
// （触达执法在 host 派发面已有，本端口补齐枚举面）。独立 CLI（无 Host）端口缺席 =
// 不过滤（fail-open；无勾选集概念，天然放行）。

export interface PartnerRosterScopeRequest {
  /** 发起方会话 id（协议反向请求的会话锚点，宿主据此解析工作区信封）。 */
  sessionId: string;
  /** 工作区主目录（宿主按 path 匹配按项目勾选的可见集）。 */
  workspacePath: string;
  /** 成员 personId（机制层从会话 partnerIdentity 派生，不采信模型传值）。 */
  personId: string;
  trace?: TraceContext;
}

export interface PartnerRosterScopeRuntimePort {
  allowedAgentIds(request: PartnerRosterScopeRequest): Promise<string[]>;
}
