import {
  stepvokeProtocolMethods,
  stepvokePluginsReferenceCatalogResultSchema,
  type StepvokePluginsReferenceCatalogParams,
} from "@stepvoke/shared";
import type { StepvokeProtocolClient } from "#src/stepvoke-agent/stepvokeProtocolClient.js";

/** 旧协议严格校验响应；新展示字段走独立入口，只有 -32601 能证明旧 Agent 不支持。 */
export async function requestPluginReferenceCatalog(
  client: Pick<StepvokeProtocolClient, "request">,
  params: StepvokePluginsReferenceCatalogParams,
) {
  try {
    return await client.request(
      stepvokeProtocolMethods.pluginsReferenceCatalogWithCategory,
      params,
      stepvokePluginsReferenceCatalogResultSchema,
    );
  } catch (error) {
    if (!(typeof error === "object" && error !== null && "code" in error && error.code === -32601))
      throw error;
    return client.request(
      stepvokeProtocolMethods.pluginsReferenceCatalog,
      params,
      stepvokePluginsReferenceCatalogResultSchema,
    );
  }
}
