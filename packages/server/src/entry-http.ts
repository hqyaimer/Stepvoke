import {
  createServerHostServices,
  createTopicResourcePeers,
  getAppConfigDir,
} from "@stepvoke/services/node";
import {
  materializeBundledStepvokeBuiltinProviderConfig,
  readBundledStepvokeBuiltinProviderConfig,
} from "./bundledStepvokeBuiltinProviderConfig.js";
import { createHttpServer, resolveHttpServerId } from "./http.js";

async function main(): Promise<void> {
  const stepvokeBuiltinProviderConfigFilePath =
    await materializeBundledStepvokeBuiltinProviderConfig({
      environmentConfigRoot: getAppConfigDir(),
      content: readBundledStepvokeBuiltinProviderConfig(),
    });
  const port = Number(process.env["PORT"]) || 3030;
  const host =
    process.env["STEPVOKE_SERVER_HOST"]?.trim() || process.env["HOST"]?.trim() || undefined;
  const staticRoot = process.env["STEPVOKE_WEB_STATIC_ROOT"]?.trim() || undefined;
  const authToken = process.env["STEPVOKE_SERVER_AUTH_TOKEN"]?.trim() || undefined;
  const topicResourcePeers = createTopicResourcePeers();
  const serverId = resolveHttpServerId();
  const { services, workspaceIdentityMapper, migrationFailedPathCount } =
    await createServerHostServices({
      topicResourceRelayChannel: (request) => topicResourcePeers.getChannel(request),
      sourceServerId: serverId,
      stepvokeBuiltinProviderConfigFilePath,
      providerProvisioningTargetEnabled: Boolean(authToken),
    });

  createHttpServer(services, port, {
    serverId,
    workspaceIdentityMapper,
    migrationFailedPathCount,
    virtualProjects: true,
    topicResourcePeers,
    ...(host ? { host } : {}),
    ...(staticRoot ? { staticRoot, spaFallback: true } : {}),
    ...(authToken ? { authToken, authRequired: true } : {}),
  });
}

void main().catch((error: unknown) => {
  console.error("[stepvoke-server:http] startup failed", error);
  process.exitCode = 1;
});
