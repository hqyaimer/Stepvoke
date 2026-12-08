import { buildRuntimeStepvokeApiUrl, resolveZaiBusinessBaseUrl } from "@stepvoke/shared";

export const STEPVOKE_CLIENT_SCENES_URL = buildRuntimeStepvokeApiUrl(
  process.env,
  "/api/v1/client/scenes",
);

export const ZAI_API_HOST = resolveZaiBusinessBaseUrl(process.env);
