import { z } from "zod";

/**
 * Stepvoke agent 提供方的单一真源。
 *
 * 类型 StepvokeProvider、运行时 schema stepvokeProviderSchema 都从这里派生,
 * 避免各处内联 z.enum([...]) 副本随新增/删除 provider 漂移。
 * 本模块只依赖 zod(叶子),可被 validation / stepvoke-protocol 等无环引用。
 */
export const STEPVOKE_PROVIDERS = ["glm"] as const;

export const stepvokeProviderSchema = z.enum(STEPVOKE_PROVIDERS);

export type StepvokeProvider = (typeof STEPVOKE_PROVIDERS)[number];
