import type { StepvokeBackgroundTaskControlItem } from "./background-task-controls.js";

export function mergeStepvokeBackgroundTaskControlItems(
  current: readonly StepvokeBackgroundTaskControlItem[],
  updates: readonly StepvokeBackgroundTaskControlItem[],
): StepvokeBackgroundTaskControlItem[] {
  const jobsById = new Map(current.map((job) => [job.jobId, job] as const));
  for (const job of updates) {
    jobsById.set(job.jobId, job);
  }
  return Array.from(jobsById.values());
}
