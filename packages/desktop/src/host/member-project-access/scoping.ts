import { resolveWorkspaceKey } from "@stepvoke/shared";
import type { IProjectService, ITaskGroupService } from "@stepvoke/services";
import type { ProjectTree } from "@stepvoke/services";

/**
 * 成员项目访问控制（2026-12-12，specs/multi-user.md §5.6）：
 * 按 `PersonPrincipal.allowedProjectPaths`（**项目主目录 path 白名单**）包装 web-remote
 * 成员 attachment 的 `Project` / `TaskGroups` 两通道。
 *
 * 语义（fail-closed，用户裁决「只有配置了的项目对应用户才看得到且可操作」）：
 * - 白名单值是 path 而非项目 id——项目 id 有两套体系（AppSettings launcher 注册表 vs
 *   项目库 projects 表，同名不同 id），path 是勾选 UI/项目库/workspace 快照三层共享键；
 *   读面现场按 roots 匹配反查项目库 id（装配函数是同步的，不能预查）。
 * - 读面按白名单过滤（项目列表 / 项目树 / 会话组投影）；未绑定项目组对成员不可见。
 * - 写面：项目注册表管理（saveProject/deleteProject/restoreProject/reorderProjects/
 *   数据测量与删除）成员一律不可为；跨白名单的项目目标（moveTask/prepareSession）与
 *   组操作（涉及其它组或未绑定组）按 `feature_disabled` 拒绝（与手机 share 裁剪同款
 *   错误形状，UI 呈现「功能不可用」而非裸异常）。
 * - 沿 spec §5.3 边界声明：这是防误触不是安全边界；页面过滤即第一道，服务拒绝是兜底。
 * - 白名单为空数组时全部读面自然为空（交集语义），无需特判。
 */

function rejectMemberProjectAccess(method: string): never {
  throw Object.assign(new Error(`member project access denied: ${method}`), {
    kind: "feature_disabled" as const,
  });
}

/** 项目目录 ↔ workspacePath / 白名单匹配归一（Windows 大小写不敏感 + 反斜杠统一）。 */
export function normalizeProjectPathForAccess(path: string): string {
  const unified = path.replace(/\\/g, "/");
  return process.platform === "win32" ? unified.toLowerCase() : unified;
}

/** 成员视角过滤项目树：项目按白名单收敛；任务按项目归属收敛（未归类任务不可见）。 */
function filterProjectTreeForMember(
  tree: ProjectTree,
  allowedIds: ReadonlySet<string>,
  options?: { dropInactivePartnerTasks?: boolean },
): ProjectTree {
  return {
    ...(tree.legacySingleRoot ? { legacySingleRoot: tree.legacySingleRoot } : {}),
    projects: tree.projects.filter((project) => allowedIds.has(project.id)),
    tasks: tree.tasks
      .filter((task) => task.projectId !== null && allowedIds.has(task.projectId))
      // 未激活用户代理（specs/partner-agents.md §5「首次连接激活」）：预建会话对全角色
      // 不可见；组投影未物化窗口期的 ungrouped 泄漏在此收口。
      .filter(
        (task) =>
          !options?.dropInactivePartnerTasks ||
          task.partnerPersonId === undefined ||
          task.partnerActivated === true,
      ),
    // 软删任务恢复是项目注册表管理面（成员写面已拒），删除事实对成员不下发。
    deletedTasks: [],
  };
}

/** 成员视角过滤项目（roots 命中白名单 path 即视为该项目，含主目录之外的附加 root）。 */
function projectMatchesAllowedPaths(
  project: { id: string; roots: ReadonlyArray<{ rootPath: string }> },
  allowedPaths: ReadonlySet<string>,
): boolean {
  return project.roots.some((root) => allowedPaths.has(normalizeProjectPathForAccess(root.rootPath)));
}

export function scopeProjectServiceForMemberAccess(
  base: IProjectService,
  allowedPaths: readonly string[],
  options?: { dropInactivePartnerTasks?: boolean },
): IProjectService {
  const allowed = new Set(allowedPaths.map(normalizeProjectPathForAccess));
  // 写面校验用「白名单 path → 项目库 id」现查（白名单连接时固化，项目集合可能增减）。
  const resolveAllowedIds = async (): Promise<ReadonlySet<string>> => {
    const projects = await base.readProjects();
    return new Set(projects.filter((p) => projectMatchesAllowedPaths(p, allowed)).map((p) => p.id));
  };
  return {
    readDirectory: (params) => base.readDirectory(params),
    async readProjects(params) {
      const projects = await base.readProjects(params);
      return projects.filter((project) => projectMatchesAllowedPaths(project, allowed));
    },
    async readTree(params) {
      const tree = await base.readTree(params);
      const allowedIds = new Set(
        tree.projects.filter((project) => projectMatchesAllowedPaths(project, allowed)).map((p) => p.id),
      );
      return filterProjectTreeForMember(tree, allowedIds, options);
    },
    // 项目注册表与数据面管理归机主（specs/multi-user.md §5.6）：成员一律拒绝。
    async saveProject() {
      return rejectMemberProjectAccess("saveProject");
    },
    async deleteProject() {
      return rejectMemberProjectAccess("deleteProject");
    },
    async restoreProject() {
      return rejectMemberProjectAccess("restoreProject");
    },
    async moveTask(input) {
      // 目标项目必须在白名单内；目标缺失（移入未绑定区）同样拒绝（成员视图无未绑定区）。
      const allowedIds = await resolveAllowedIds();
      if (!input.projectId || !allowedIds.has(input.projectId)) {
        return rejectMemberProjectAccess("moveTask");
      }
      return base.moveTask(input);
    },
    async reorderProjects() {
      return rejectMemberProjectAccess("reorderProjects");
    },
    async prepareSession(params) {
      if (params?.projectId !== undefined) {
        const allowedIds = await resolveAllowedIds();
        if (!allowedIds.has(params.projectId)) {
          return rejectMemberProjectAccess("prepareSession");
        }
      }
      return base.prepareSession(params);
    },
    async measureProjectData() {
      return rejectMemberProjectAccess("measureProjectData");
    },
    async deleteProjectData() {
      return rejectMemberProjectAccess("deleteProjectData");
    },
    resolveSessionDirectories: (task) => base.resolveSessionDirectories(task),
  };
}

/**
 * 白名单 path → 项目库 id 集合的反查器（TaskGroups 通道没有项目服务面，由装配点注入
 * 同一反查器，保证两个通道的 id 口径一致）。
 */
export function createMemberAllowedProjectIdsResolver(
  projectService: Pick<IProjectService, "readProjects">,
  allowedPaths: readonly string[],
): () => Promise<ReadonlySet<string>> {
  const allowed = new Set(allowedPaths.map(normalizeProjectPathForAccess));
  return async () => {
    const projects = await projectService.readProjects();
    return new Set(
      projects.filter((p) => projectMatchesAllowedPaths(p, allowed)).map((p) => p.id),
    );
  };
}

export function scopeTaskGroupServiceForMemberAccess(
  base: ITaskGroupService,
  resolveAllowedProjectIds: () => Promise<ReadonlySet<string>>,
  memberView?: {
    /** 该成员已激活用户代理的确定性组 id 集（specs/partner-agents.md §5）。 */
    ownPartnerGroupIds: () => Promise<ReadonlySet<string>>;
    /**
     * 可见智能体组 id 集（机主可见智能体勾选展开：master 组哨兵 + 可见 worker 组）。
     * 不在该集也不在 ownPartnerGroupIds 的组（用户自建组/系统组等）对成员不可见——
     * 成员侧栏 = 用户代理 + 可见智能体（specs §5 可见树）。
     */
    visibleAgentGroupIds: () => Promise<ReadonlySet<string>>;
  },
): ITaskGroupService {
  /**
   * 读取成员视角收敛后的结构，并带回「白名单组 id 集 / 任务 key 集」供写面校验。
   * 任务 key = `JSON.stringify([workspaceKey, taskId])`（与 task-groups 仓储
   * `groupTaskKey` 同形；order 任务节点也用这个 key）。
   */
  async function readFilteredStructure() {
    const [structure, allowedIds, partnerGroupIds, agentGroupIds] = await Promise.all([
      base.read(),
      resolveAllowedProjectIds(),
      memberView?.ownPartnerGroupIds() ?? null,
      memberView?.visibleAgentGroupIds() ?? null,
    ]);
    const memberVisibleGroups =
      partnerGroupIds === null || agentGroupIds === null
        ? null
        : new Set<string>([...partnerGroupIds, ...agentGroupIds]);
    const allowedGroups = new Set(
      structure.groups
        .filter(
          (group) =>
            group.projectId !== null &&
            allowedIds.has(group.projectId) &&
            (memberVisibleGroups === null || memberVisibleGroups.has(group.id)),
        )
        .map((group) => group.id),
    );
    const allowedTaskKeys = new Set(
      structure.members
        .filter((member) => allowedGroups.has(member.groupId))
        .map((member) => JSON.stringify([member.workspaceKey, member.taskId])),
    );
    return {
      structure,
      allowedGroups,
      allowedTaskKeys,
      filtered: {
        groups: structure.groups.filter((group) => allowedGroups.has(group.id)),
        members: structure.members.filter((member) => allowedGroups.has(member.groupId)),
        order: structure.order.filter(
          (node) =>
            (node.type === "group" && allowedGroups.has(node.key)) ||
            (node.type === "task" && allowedTaskKeys.has(node.key)),
        ),
      },
    };
  }

  return {
    async read() {
      const { filtered } = await readFilteredStructure();
      return filtered;
    },
    async save(input) {
      // 成员建组/改组必须显式落在白名单项目内（未绑定组对成员不可见，拒绝制造）。
      const allowedIds = await resolveAllowedProjectIds();
      if (input.projectId === undefined || input.projectId === null || !allowedIds.has(input.projectId)) {
        return rejectMemberProjectAccess("taskGroup.save");
      }
      return base.save(input);
    },
    async ungroup(id) {
      // 目标组必须成员可见；把组内会话移入未绑定区会制造成员不可见的会话，一并拒绝。
      const { allowedGroups } = await readFilteredStructure();
      if (!allowedGroups.has(id)) return rejectMemberProjectAccess("taskGroup.ungroup");
      await base.ungroup(id);
    },
    async move(input) {
      // 目标组与来源组都必须成员可见；null = 未绑定区（成员不可见）一律拒绝。
      const { structure, allowedGroups, allowedTaskKeys } = await readFilteredStructure();
      const groupAllowed = (groupId: string | null | undefined): boolean =>
        typeof groupId === "string" && allowedGroups.has(groupId);
      if (!groupAllowed(input.groupId) || !groupAllowed(input.sourceGroupId)) {
        return rejectMemberProjectAccess("taskGroup.move");
      }
      if (input.anchor) {
        if (input.anchor.node.type === "group") {
          if (!allowedGroups.has(input.anchor.node.groupId)) {
            return rejectMemberProjectAccess("taskGroup.move");
          }
        } else {
          // 锚点是任务节点：按当前归属解析所在组，组不在白名单即拒绝。
          const anchorTask = input.anchor.node.task;
          const anchorKey = JSON.stringify([
            resolveWorkspaceKey(anchorTask),
            anchorTask.taskId,
          ]);
          const anchorMember = structure.members.find(
            (member) =>
              member.workspaceKey === resolveWorkspaceKey(anchorTask) &&
              member.taskId === anchorTask.taskId,
          );
          if (!allowedTaskKeys.has(anchorKey) || !anchorMember) {
            return rejectMemberProjectAccess("taskGroup.move");
          }
        }
      }
      await base.move(input);
    },
    async admit(input) {
      // 成员登记会话必须带 placement 且落成员可见组；无 placement/落未绑定区，拒绝。
      const { allowedGroups } = await readFilteredStructure();
      const placementGroupId = input.placement?.groupId;
      if (
        placementGroupId === undefined ||
        placementGroupId === null ||
        !allowedGroups.has(placementGroupId)
      ) {
        return rejectMemberProjectAccess("taskGroup.admit");
      }
      await base.admit(input);
    },
    async ensureMainAgentGroup(input) {
      const allowedIds = await resolveAllowedProjectIds();
      if (!allowedIds.has(input.projectId)) {
        return rejectMemberProjectAccess("taskGroup.ensureMainAgentGroup");
      }
      return base.ensureMainAgentGroup(input);
    },
    async ensureWorkerGroup(input) {
      const allowedIds = await resolveAllowedProjectIds();
      if (!allowedIds.has(input.projectId)) {
        return rejectMemberProjectAccess("taskGroup.ensureWorkerGroup");
      }
      return base.ensureWorkerGroup(input);
    },
    async ensurePartnerGroup(input) {
      const allowedIds = await resolveAllowedProjectIds();
      if (!allowedIds.has(input.projectId)) {
        return rejectMemberProjectAccess("taskGroup.ensurePartnerGroup");
      }
      return base.ensurePartnerGroup(input);
    },
  };
}
