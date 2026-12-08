import type { TraceContext } from "../tracing/tracer.js";

// ============================================================
// Project Env Runtime Port - 项目环境变量表的 CLI→Host 反向通道
// ============================================================
// 2026-12-03（specs/project-env-vars.md）：env 表服务（IProjectEnvService）在桌面宿主
// utility 进程，CLI 进程无法直接调用——bootstrap 以 projectEnv/* 反向请求实现本端口
// （OpsPanelRuntimePort/TriggerRuntimePort 同款机制）。请求在宿主侧落到 env 服务
// （key 校验/限额/机密加密与 merge 语义在服务层强制，本文件只是形状）。actor 由
// handler 按会话身份机制层派生，落库 updated_by。独立 CLI（无 Host）缺席：
// ManageProjectEnv 报错引导，不静默失败。

/** 调用者身份：由 handler 按会话身份机制层派生，不采信模型传值（ops-panel 同款）。 */
export type ProjectEnvPortActor =
  | { role: "agent"; agentId: "master" }
  | { role: "agent"; agentId: `worker:${string}` };

export interface ProjectEnvPortRequestBase {
  /** 发起方会话 id（协议反向请求的会话锚点，宿主据此解析工作区信封）。 */
  sessionId: string;
  actor: ProjectEnvPortActor;
  trace?: TraceContext;
}

export interface ProjectEnvListRequest extends ProjectEnvPortRequestBase {}

export interface ProjectEnvSetRequest extends ProjectEnvPortRequestBase {
  key: string;
  /** 明文值（必填——合并语义只作用于可选字段；加密在服务层）。 */
  value: string;
  /** 缺席 = 保持原值（新建行缺省 false）。 */
  isSecret?: boolean;
  description?: string;
  enabled?: boolean;
}

export interface ProjectEnvDeleteRequest extends ProjectEnvPortRequestBase {
  key: string;
}

/** 协议形状（承载 ProjectEnvVar 条目；形状漂移由契约测试与协议 schema 守）。 */
export interface ProjectEnvPortListResult {
  vars: unknown[];
}

export interface ProjectEnvPortVarResult {
  envVar: unknown;
}

export interface ProjectEnvPortDeleteResult {
  ok: true;
}

export interface ProjectEnvRuntimePort {
  list(request: ProjectEnvListRequest): Promise<ProjectEnvPortListResult>;
  set(request: ProjectEnvSetRequest): Promise<ProjectEnvPortVarResult>;
  delete(request: ProjectEnvDeleteRequest): Promise<ProjectEnvPortDeleteResult>;
}
