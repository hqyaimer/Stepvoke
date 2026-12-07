import { ServiceChannels } from "@robindone/shared";
import { createServiceDescriptor } from "#src/descriptors.js";
import type { ProjectEnvResolution, ProjectEnvVar } from "@robindone/shared";

/**
 * 项目环境变量表服务（2026-12-03，specs/project-env-vars.md）：每项目一张 key-value
 * 配置表的读写与依赖解析。统一以 workspacePath 寻址（workspace→projectId 映射是装配
 * 注入的实现细节，调用方零感知）。UI（变量表弹窗）、CLI 工具面（ManageProjectEnv 反向
 * 请求 executor）与触发器引擎（resolveProjectEnv 回调）共用本服务面。
 */
export interface IProjectEnvService {
  /** 全列表（key ASC；机密值解密为明文——UI 掩码是显示层行为，裁决 2）。未归属项目返回空表。 */
  listVars(params: { workspacePath: string }): Promise<ProjectEnvVar[]>;
  /**
   * 写入（首次建行，已存在则合并：缺席可选字段保持原值；isSecret 翻转时按新标志
   * 重写值列加密格式，值不变）。key 合法性/保留名/限额在此层校验。
   */
  setVar(params: {
    workspacePath: string;
    key: string;
    value: string;
    isSecret?: boolean;
    description?: string;
    enabled?: boolean;
    /** 'user' 或 'agent:<agentId>'。 */
    updatedBy?: string;
  }): Promise<ProjectEnvVar>;
  /** 删除（不存在报错——让调用方感知 no-op，而不是静默成功）。 */
  deleteVar(params: { workspacePath: string; key: string }): Promise<void>;
  /**
   * 依赖解析（specs §4「声明即契约」）：只返回声明的 key——命中且有效（行存在 ∧
   * enabled ∧ value 非空）进 vars（机密已解密），其余进 missingKeys。未归属项目按
   * 全缺失收口（依赖声明的触发器呈「不可用」，诚实暴露而非静默注入空值）。
   */
  resolveEnv(params: { workspacePath: string; envKeys: string[] }): Promise<ProjectEnvResolution>;
}

export const IProjectEnvService = createServiceDescriptor<IProjectEnvService>(
  ServiceChannels.ProjectEnv,
);
