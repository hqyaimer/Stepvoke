import {
  createMemberAllowedProjectIdsResolver,
  scopeProjectServiceForMemberAccess,
  scopeTaskGroupServiceForMemberAccess,
} from "./contract.js";
import type { IProjectService, ITaskGroupService } from "@stepvoke/services";

/**
 * 成员 attachment 装配点（host/index.ts）用法：白名单 = 连接 principal 的
 * `allowedProjectPaths`（项目主目录 path，连接时固化）。path → 项目库 id 的反查在
 * 包装内部现查（装配函数同步、不能预查）；TaskGroups 通道注入同一反查器保证口径一致。
 * 机主/本机 attachment 不包装。空白名单 = 成员读面全空、写面全拒（fail-closed）。
 */
export function exampleMemberProjectAccessScoping(
  projectService: IProjectService,
  taskGroupService: ITaskGroupService,
) {
  const allowedPaths = ["E:/proj-a"];
  const resolveAllowedProjectIds = createMemberAllowedProjectIdsResolver(
    projectService,
    allowedPaths,
  );
  return {
    project: scopeProjectServiceForMemberAccess(projectService, allowedPaths),
    taskGroups: scopeTaskGroupServiceForMemberAccess(taskGroupService, resolveAllowedProjectIds),
  };
}
