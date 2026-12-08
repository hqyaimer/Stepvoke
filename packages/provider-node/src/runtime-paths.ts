export const STEPVOKE_BUILTIN_PROVIDER_CONFIG_FILE_ENV = "STEPVOKE_BUILTIN_PROVIDER_CONFIG_FILE";
export const STEPVOKE_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE_ENV =
  "STEPVOKE_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE";
export const STEPVOKE_PERSONAL_PROVIDER_CONFIG_FILE_ENV =
  "STEPVOKE_PERSONAL_PROVIDER_CONFIG_FILE";
export const PERSONAL_PROVIDER_CONFIG_FILE_NAME = "provider_config.json";

export interface NodeProviderRuntimePaths {
  readonly stepvokeBuiltinFilePath: string;
  readonly personalFilePath: string;
}

export function createNodeProviderRuntimePathEnv(
  paths: NodeProviderRuntimePaths,
): Record<string, string> {
  return {
    [STEPVOKE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: paths.stepvokeBuiltinFilePath,
    [STEPVOKE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: paths.personalFilePath,
  };
}

export function resolveNodeProviderRuntimePaths(
  env: Readonly<Record<string, string | undefined>>,
): NodeProviderRuntimePaths | null {
  const stepvokeBuiltinFilePath = env[STEPVOKE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]?.trim();
  const personalFilePath = env[STEPVOKE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]?.trim();
  if (!stepvokeBuiltinFilePath && !personalFilePath) return null;
  if (!stepvokeBuiltinFilePath || !personalFilePath) {
    throw new Error("Stepvoke Built-in 与 Personal Provider Config 路径必须同时提供");
  }
  return Object.freeze({ stepvokeBuiltinFilePath, personalFilePath });
}
