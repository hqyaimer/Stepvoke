import {
  collectVisibleStepvokeBackgroundTaskControlItems,
  getStepvokeBackgroundTaskControlItemElapsedMs,
  isActiveStepvokeBackgroundTaskControlItem,
  parseStepvokeBackgroundTaskControlItems,
  type StepvokeBackgroundTaskControlItem,
  type StepvokeBackgroundTaskControlStatus,
} from "./background-task-controls.js";

export type StepvokeBackgroundBashJobStatus = StepvokeBackgroundTaskControlStatus;
export type StepvokeBackgroundBashJob = StepvokeBackgroundTaskControlItem & {
  taskKind: "bash";
};

export function parseStepvokeBackgroundBashJobs(value: unknown): StepvokeBackgroundBashJob[] {
  return parseStepvokeBackgroundTaskControlItems(value).filter(isBackgroundBashJob);
}

export function isActiveStepvokeBackgroundBashJob(job: StepvokeBackgroundBashJob): boolean {
  return isActiveStepvokeBackgroundTaskControlItem(job);
}

export function getStepvokeBackgroundBashJobElapsedMs(
  job: StepvokeBackgroundBashJob,
  now = Date.now(),
): number {
  return getStepvokeBackgroundTaskControlItemElapsedMs(job, now);
}

export function collectVisibleStepvokeBackgroundBashJobs(
  jobs: readonly StepvokeBackgroundBashJob[],
  now = Date.now(),
  thresholdMs = 30_000,
): Array<StepvokeBackgroundBashJob & { elapsedMs: number }> {
  return collectVisibleStepvokeBackgroundTaskControlItems(jobs, now, thresholdMs) as Array<
    StepvokeBackgroundBashJob & { elapsedMs: number }
  >;
}

function isBackgroundBashJob(
  job: StepvokeBackgroundTaskControlItem,
): job is StepvokeBackgroundBashJob {
  return job.taskKind === "bash";
}
