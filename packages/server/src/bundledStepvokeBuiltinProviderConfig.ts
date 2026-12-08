import { materializeStepvokeBuiltinProviderConfig } from "@stepvoke/services/node";

declare const __STEPVOKE_BUILTIN_PROVIDER_CONFIG_JSON__: string | undefined;

export interface MaterializeBundledStepvokeBuiltinProviderConfigOptions {
  readonly environmentConfigRoot: string;
  readonly content: string;
}

/** 返回构建时嵌入远端 Server 的 Stepvoke Built-in Provider Config。 */
export function readBundledStepvokeBuiltinProviderConfig(): string {
  if (typeof __STEPVOKE_BUILTIN_PROVIDER_CONFIG_JSON__ !== "string") {
    throw new Error("当前构建未嵌入 Stepvoke Built-in Provider Config");
  }
  return __STEPVOKE_BUILTIN_PROVIDER_CONFIG_JSON__;
}

/**
 * 将 Stepvoke Built-in Config 原子物化到所属环境的固定资源副本。
 * 升级前退出旧进程；不保留按内容 hash 增长的历史文件。
 */
export async function materializeBundledStepvokeBuiltinProviderConfig(
  options: MaterializeBundledStepvokeBuiltinProviderConfigOptions,
): Promise<string> {
  return materializeStepvokeBuiltinProviderConfig(options);
}
