const STEPVOKE_PROCESS_PREFIX = "stepvoke";
const MAX_PROCESS_NAME_SEGMENT_LENGTH = 24;

function sanitizeProcessNameSegment(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!normalized) {
    return null;
  }

  return normalized.slice(0, MAX_PROCESS_NAME_SEGMENT_LENGTH);
}

function joinStepvokeProcessName(...segments: Array<string | null | undefined>): string {
  const sanitizedSegments = segments
    .map((segment) => sanitizeProcessNameSegment(segment))
    .filter((segment): segment is string => Boolean(segment));
  return [STEPVOKE_PROCESS_PREFIX, ...sanitizedSegments].join("-");
}

function pickWorkspaceTag(workspacePath: string | null | undefined): string | undefined {
  const trimmedPath = workspacePath?.trim();
  if (!trimmedPath) {
    return undefined;
  }

  const parts = trimmedPath.split(/[\\/]+/).filter(Boolean);
  return parts.at(-1) ?? trimmedPath;
}

export function formatStepvokeMainProcessName(): string {
  return joinStepvokeProcessName("main");
}

export function formatStepvokeGpuProcessName(): string {
  return joinStepvokeProcessName("gpu");
}

export function formatStepvokeHostProcessName(label?: string): string {
  return joinStepvokeProcessName("host", label);
}

export function formatStepvokeRendererProcessName(windowTitle?: string): string {
  const normalizedTitle = windowTitle?.trim();
  if (!normalizedTitle || normalizedTitle === "Stepvoke") {
    return joinStepvokeProcessName("renderer", "main");
  }

  if (normalizedTitle === "Resource Manager") {
    return joinStepvokeProcessName("renderer", "resource-manager");
  }

  const remoteWindowPrefix = "Stepvoke - ";
  if (normalizedTitle.startsWith(remoteWindowPrefix)) {
    return joinStepvokeProcessName(
      "renderer",
      "remote",
      normalizedTitle.slice(remoteWindowPrefix.length),
    );
  }

  return joinStepvokeProcessName("renderer", normalizedTitle);
}

export function formatStepvokeAgentProcessName(provider: string, workspacePath?: string): string {
  return joinStepvokeProcessName("agent", provider, pickWorkspaceTag(workspacePath));
}

export function formatStepvokeUtilityProcessName(name?: string, type = "utility"): string {
  return joinStepvokeProcessName(type, name);
}
