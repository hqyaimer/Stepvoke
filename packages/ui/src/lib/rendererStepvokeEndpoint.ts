import {
  buildRuntimeStepvokeEndpointUrls,
  STEPVOKE_ENV,
  type RuntimeStepvokeEndpointEnv,
} from "@stepvoke/shared";

interface RendererImportMetaEnv {
  VITE_STEPVOKE_BASE_URL?: string;
  VITE_STEPVOKE_ENDPOINT_ORIGIN?: string;
}

function readRendererImportMetaEnv(): RendererImportMetaEnv {
  return ((import.meta as ImportMeta & { env?: RendererImportMetaEnv }).env ??
    {}) as RendererImportMetaEnv;
}

export function createRendererStepvokeEndpointEnv(
  env: RendererImportMetaEnv = readRendererImportMetaEnv(),
): RuntimeStepvokeEndpointEnv {
  return {
    STEPVOKE_ENV,
    // UI 侧的 stepvoke-plan 占位 provider 以前只看 STEPVOKE_ENV，
    // 没有消费 Vite 注入的 base url，导致自定义测试域名时 renderer 和 host/service 可能不一致。
    STEPVOKE_BASE_URL: env.VITE_STEPVOKE_BASE_URL,
    STEPVOKE_ENDPOINT_ORIGIN: env.VITE_STEPVOKE_ENDPOINT_ORIGIN,
  };
}

export const RENDERER_STEPVOKE_ENDPOINT_URLS = buildRuntimeStepvokeEndpointUrls(
  createRendererStepvokeEndpointEnv(),
);
