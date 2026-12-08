import { DEFAULT_STEPVOKE_ENDPOINT_ORIGIN } from "./stepvokeEndpoint.js";

export const STEPVOKE_SOURCE_HEADERS = {
  "User-Agent": "Stepvoke/unknown",
  "HTTP-Referer": DEFAULT_STEPVOKE_ENDPOINT_ORIGIN,
  "X-Title": "Stepvoke@electron",
} as const;

export interface BuildStepvokeSourceHeadersFromContextOptions {
  appVersion?: string;
  arch?: string;
  clientLanguage?: string;
  clientTimezone?: string;
  deviceMid?: string;
  endpointOrigin?: string;
  osVersion?: string;
  platform?: string;
  releaseChannel?: string;
  sourceTitle?: string;
}

export function normalizeStepvokeSourceHeaderValue(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || !/^[\x20-\x7e]+$/.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export function buildStepvokeSourceHeadersFromContext(
  options: BuildStepvokeSourceHeadersFromContextOptions = {},
): Record<string, string> {
  const appVersion = normalizeStepvokeSourceHeaderValue(options.appVersion);
  const arch = normalizeStepvokeSourceHeaderValue(options.arch);
  const clientLanguage = normalizeStepvokeSourceHeaderValue(options.clientLanguage) ?? "unknown";
  const clientTimezone = normalizeStepvokeSourceHeaderValue(options.clientTimezone) ?? "unknown";
  const deviceMid = normalizeStepvokeSourceHeaderValue(options.deviceMid);
  const endpointOrigin =
    normalizeStepvokeSourceHeaderValue(options.endpointOrigin) ??
    DEFAULT_STEPVOKE_ENDPOINT_ORIGIN;
  const osVersion = normalizeStepvokeSourceHeaderValue(options.osVersion);
  const platform = normalizeStepvokeSourceHeaderValue(options.platform);
  const releaseChannel = normalizeStepvokeSourceHeaderValue(options.releaseChannel);
  const sourceTitle = normalizeStepvokeSourceHeaderValue(options.sourceTitle) ?? "electron";

  return {
    ...STEPVOKE_SOURCE_HEADERS,
    "HTTP-Referer": endpointOrigin,
    "User-Agent": `Stepvoke/${appVersion ?? "unknown"}`,
    ...(appVersion ? { "X-Stepvoke-App-Version": appVersion } : {}),
    "X-Title": `Stepvoke@${sourceTitle}`,
    ...(platform && arch ? { "X-Platform": `${platform}-${arch}` } : {}),
    ...(releaseChannel ? { "X-Release-Channel": releaseChannel } : {}),
    "X-Client-Language": clientLanguage,
    "X-Client-Timezone": clientTimezone,
    ...(platform ? { "X-Os-Category": normalizeOsCategory(platform) } : {}),
    ...(osVersion ? { "X-Os-Version": osVersion } : {}),
    ...(deviceMid ? { "X-Device-Mid": deviceMid } : {}),
  };
}

function normalizeOsCategory(platform: string): string {
  switch (platform) {
    case "darwin":
      return "macos";
    case "win32":
      return "windows";
    default:
      return "linux";
  }
}
