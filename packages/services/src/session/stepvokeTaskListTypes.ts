import type { WorkspacePurpose, StepvokeTaskMeta } from "@stepvoke/shared";

export type StepvokeTaskListKind = "pinned" | "archived" | "timeline" | "active";
export type StepvokeTaskListSortBy = "created" | "updated";

export interface StepvokeTaskListWorkspaceScope {
  workspacePath: string;
  workspaceIdentity?: string;
  workspacePurpose?: WorkspacePurpose;
}

export interface StepvokeTaskListQuery {
  kind: StepvokeTaskListKind | "all";
  /** host 由存储 owner 确定全部范围，不接受 UI 已打开工作区作为历史目录。 */
  workspaceScopes: StepvokeTaskListWorkspaceScope[] | "host";
  sortBy: StepvokeTaskListSortBy;
  search?: string;
  limit?: number;
}

export type StepvokeTaskListItem = StepvokeTaskMeta & {
  searchSnippet?: string;
  searchSnippets?: string[];
};

export interface StepvokeTaskListResult {
  items: StepvokeTaskListItem[];
  total: number;
  hasMore: boolean;
}

export interface StepvokeWorkspaceEventSubscriptionParams {
  workspacePath: string;
  workspaceIdentity?: string;
}
