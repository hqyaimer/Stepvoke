import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { StepvokeStdioTapDevState } from "@stepvoke/shared";
import { getAppConfigDir } from "#src/paths.js";
import { isEffectiveDevelopmentNodeEnv } from "#src/runtime-tools/nodeEnv.js";

interface StepvokeStdioTapStateFile {
  enabled?: boolean;
}

export function isStepvokeStdioTapDevVisible(): boolean {
  return isEffectiveDevelopmentNodeEnv();
}

export function getStepvokeStdioTapDevDir(): string {
  return join(getAppConfigDir(), "dev");
}

export function getStepvokeStdioTapDevLogDir(): string {
  return join(getStepvokeStdioTapDevDir(), "stdio-traffic");
}

export function getStepvokeStdioTapDevStatePath(): string {
  return join(getStepvokeStdioTapDevDir(), "stepvoke-stdio-tap.json");
}

function readStateFile(path: string): StepvokeStdioTapStateFile {
  if (!existsSync(path)) {
    return {};
  }

  try {
    const parsed = JSON.parse(readFileSync(path, "utf-8")) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as StepvokeStdioTapStateFile) : {};
  } catch {
    return {};
  }
}

export function readStepvokeStdioTapDevState(): StepvokeStdioTapDevState {
  const visible = isStepvokeStdioTapDevVisible();
  const statePath = getStepvokeStdioTapDevStatePath();
  const fileState = readStateFile(statePath);
  return {
    enabled: visible && fileState.enabled === true,
    visible,
    logDir: getStepvokeStdioTapDevLogDir(),
    statePath,
  };
}

export function setStepvokeStdioTapDevEnabled(enabled: boolean): StepvokeStdioTapDevState {
  const visible = isStepvokeStdioTapDevVisible();
  const statePath = getStepvokeStdioTapDevStatePath();
  mkdirSync(getStepvokeStdioTapDevDir(), { recursive: true });
  writeFileSync(
    statePath,
    `${JSON.stringify(
      {
        // 开发态 stdio 抓包是高频原始协议帧，只能通过显式开关写旁路文件，避免误进生产日志。
        enabled: visible && enabled,
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  );
  return readStepvokeStdioTapDevState();
}
