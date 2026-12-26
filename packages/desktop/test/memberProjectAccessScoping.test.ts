import { describe, expect, it, vi } from "vitest";
import type { IProjectService, ITaskGroupService } from "@stepvoke/services";
import type { ProjectTree, VirtualProject } from "@stepvoke/services";
import {
  createMemberAllowedProjectIdsResolver,
  resolveMemberVisibleAgentGroupIds,
  scopeProjectServiceForMemberAccess,
  scopeTaskGroupServiceForMemberAccess,
} from "#src/host/member-project-access/contract.js";

/**
 * 成员项目访问控制工程测试（2026-12-12，specs/multi-user.md §5.6）：
 * Project/TaskGroups 两通道按 `allowedProjectPaths`（项目主目录 path 白名单）收敛——
 * 白名单值刻意用 path 而非项目 id（两套 id 体系脱节，path 是跨层共享键），读面现场按
 * roots 匹配反查项目库 id；空白名单 = 空（fail-closed）；越权写 `feature_disabled` 拒绝。
 * 可见智能体勾选展开（2026-12-26，specs/partner-agents.md §5）：勾选集（"master" 哨兵 +
 * worker id）展开为确定性组 id（新形状 stepvoke-worker-<projectId>-<wkr-id>）；settings
 * 键与项目库 rootPath 的盘符大小写/分隔符漂移经归一匹配（成员 worker 组不可见缺陷修复）。
 */

const MEMBER_ERROR_KIND = { kind: "feature_disabled" };

function project(id: string, rootPath: string): VirtualProject {
  return {
    id,
    hostId: "host-1",
    name: id,
    nameOverridden: false,
    roots: [{ rootPath, position: 0, isPrimary: true }],
    position: 0,
    pinned: false,
    deleted: false,
    createdAt: 1,
    updatedAt: 1,
  };
}

const PROJ_A_ROOT = "E:\\proj-a";
const PROJ_B_ROOT = "E:\\proj-b";

describe("scopeProjectServiceForMemberAccess（path 白名单）", () => {
  const tree: ProjectTree = {
    projects: [project("proj-a", PROJ_A_ROOT), project("proj-b", PROJ_B_ROOT)],
    tasks: [
      { projectId: "proj-a", hostId: "host-1", taskId: "t-a", pinned: false, archived: false },
      { projectId: "proj-b", hostId: "host-1", taskId: "t-b", pinned: false, archived: false },
      { projectId: null, hostId: "host-1", taskId: "t-free", pinned: false, archived: false },
    ],
    deletedTasks: [{ hostId: "host-1", taskId: "t-del", workspacePath: "E:/x" }],
  };

  function createBaseProjectService() {
    return {
      readDirectory: vi.fn(),
      readProjects: vi.fn(async () => tree.projects),
      readTree: vi.fn(async () => tree),
      saveProject: vi.fn(),
      deleteProject: vi.fn(),
      restoreProject: vi.fn(),
      moveTask: vi.fn(async () => {}),
      reorderProjects: vi.fn(),
      prepareSession: vi.fn(async () => ({
        workspacePath: PROJ_A_ROOT,
        additionalDirectories: [],
        projectId: "proj-a",
      })),
      measureProjectData: vi.fn(),
      deleteProjectData: vi.fn(),
      resolveSessionDirectories: vi.fn(async () => ({
        workspacePath: PROJ_A_ROOT,
        additionalDirectories: [],
        projectId: "proj-a",
      })),
    } as unknown as IProjectService & Record<string, ReturnType<typeof vi.fn>>;
  }

  it("读面按 path 白名单反查项目库 id：readProjects/readTree 只留命中项目与归属任务（空白名单 = 空）", async () => {
    const base = createBaseProjectService();
    // 白名单用正斜杠写法也应命中（Windows 大小写/分隔符归一）。
    const scoped = scopeProjectServiceForMemberAccess(base, ["e:/proj-a"]);
    expect((await scoped.readProjects()).map((p) => p.id)).toEqual(["proj-a"]);
    const filtered = await scoped.readTree();
    expect(filtered.projects.map((p) => p.id)).toEqual(["proj-a"]);
    expect(filtered.tasks.map((t) => t.taskId)).toEqual(["t-a"]);
    // 软删任务恢复是机主管理面：删除事实对成员不下发。
    expect(filtered.deletedTasks).toEqual([]);

    const empty = scopeProjectServiceForMemberAccess(base, []);
    expect(await empty.readProjects()).toEqual([]);
    const emptyTree = await empty.readTree();
    expect(emptyTree.projects).toEqual([]);
    expect(emptyTree.tasks).toEqual([]);
  });

  it("createMemberAllowedProjectIdsResolver：path → 项目库 id（TaskGroups 同口径反查器）", async () => {
    const base = createBaseProjectService();
    const resolver = createMemberAllowedProjectIdsResolver(base, ["E:\\proj-a", "E:\\proj-b"]);
    expect([...(await resolver())].sort()).toEqual(["proj-a", "proj-b"]);
  });

  it("项目注册表管理写面一律拒绝（saveProject/delete/restore/reorder/measure/deleteData）", async () => {
    const base = createBaseProjectService();
    const scoped = scopeProjectServiceForMemberAccess(base, [PROJ_A_ROOT]);
    await expect(scoped.saveProject({ name: "x" })).rejects.toMatchObject(MEMBER_ERROR_KIND);
    await expect(scoped.deleteProject("proj-a")).rejects.toMatchObject(MEMBER_ERROR_KIND);
    await expect(scoped.restoreProject("proj-a")).rejects.toMatchObject(MEMBER_ERROR_KIND);
    await expect(scoped.reorderProjects(["proj-a"])).rejects.toMatchObject(MEMBER_ERROR_KIND);
    await expect(scoped.measureProjectData(["proj-a"])).rejects.toMatchObject(MEMBER_ERROR_KIND);
    await expect(scoped.deleteProjectData("proj-a")).rejects.toMatchObject(MEMBER_ERROR_KIND);
    expect(base.saveProject).not.toHaveBeenCalled();
  });

  it("moveTask/prepareSession 跨白名单目标拒绝、白名单内放行；resolveSessionDirectories 透传", async () => {
    const base = createBaseProjectService();
    const scoped = scopeProjectServiceForMemberAccess(base, [PROJ_A_ROOT]);
    await scoped.moveTask({
      task: { hostId: "host-1", taskId: "t-b", workspacePath: PROJ_B_ROOT },
      projectId: "proj-a",
    });
    expect(base.moveTask).toHaveBeenCalledTimes(1);
    await expect(
      scoped.moveTask({
        task: { hostId: "host-1", taskId: "t-a", workspacePath: PROJ_A_ROOT },
        projectId: "proj-b",
      }),
    ).rejects.toMatchObject(MEMBER_ERROR_KIND);
    await scoped.prepareSession({ projectId: "proj-a" });
    await scoped.prepareSession({});
    expect(base.prepareSession).toHaveBeenCalledTimes(2);
    await expect(scoped.prepareSession({ projectId: "proj-b" })).rejects.toMatchObject(
      MEMBER_ERROR_KIND,
    );
    await scoped.resolveSessionDirectories({
      hostId: "host-1",
      taskId: "t-a",
      workspacePath: PROJ_A_ROOT,
    });
    expect(base.resolveSessionDirectories).toHaveBeenCalledTimes(1);
  });
});

describe("scopeTaskGroupServiceForMemberAccess（path 反查器注入）", () => {
  const structure = {
    groups: [
      { id: "g-a", title: "A", color: "blue" as const, createdAt: 1, updatedAt: 1, projectId: "proj-a" },
      { id: "g-b", title: "B", color: "red" as const, createdAt: 1, updatedAt: 1, projectId: "proj-b" },
      { id: "g-free", title: "Free", color: "gray" as const, createdAt: 1, updatedAt: 1, projectId: null },
    ],
    members: [
      { groupId: "g-a", workspaceKey: "E:/proj-a", taskId: "t-a", sortOrder: 0 },
      { groupId: "g-b", workspaceKey: "E:/proj-b", taskId: "t-b", sortOrder: 0 },
      { groupId: "g-free", workspaceKey: "E:/free", taskId: "t-free", sortOrder: 0 },
    ],
    order: [
      { type: "group" as const, key: "g-a", sortOrder: 0 },
      { type: "task" as const, key: JSON.stringify(["E:/proj-a", "t-a"]), sortOrder: 1 },
      { type: "group" as const, key: "g-b", sortOrder: 2 },
      { type: "task" as const, key: JSON.stringify(["E:/proj-b", "t-b"]), sortOrder: 3 },
      { type: "group" as const, key: "g-free", sortOrder: 4 },
    ],
  };

  function createBaseTaskGroupService() {
    return {
      read: vi.fn(async () => structure),
      save: vi.fn(async () => structure.groups[0]!),
      ungroup: vi.fn(async () => {}),
      move: vi.fn(async () => {}),
      admit: vi.fn(async () => {}),
      ensureMainAgentGroup: vi.fn(async () => structure.groups[0]!),
      ensureWorkerGroup: vi.fn(async () => structure.groups[0]!),
    } as unknown as ITaskGroupService & Record<string, ReturnType<typeof vi.fn>>;
  }

  function allowedIds(): () => Promise<ReadonlySet<string>> {
    return async () => new Set(["proj-a"]);
  }

  it("read() 结构自洽收敛：组/成员/顺序只留白名单项目（未绑定组不可见）", async () => {
    const base = createBaseTaskGroupService();
    const scoped = scopeTaskGroupServiceForMemberAccess(base, allowedIds());
    const filtered = await scoped.read();
    expect(filtered.groups.map((g) => g.id)).toEqual(["g-a"]);
    expect(filtered.members).toEqual([{ groupId: "g-a", workspaceKey: "E:/proj-a", taskId: "t-a", sortOrder: 0 }]);
    expect(filtered.order).toEqual([
      { type: "group", key: "g-a", sortOrder: 0 },
      { type: "task", key: JSON.stringify(["E:/proj-a", "t-a"]), sortOrder: 1 },
    ]);
  });

  it("save/ensure* 白名单内放行、白名单外/未绑定拒绝", async () => {
    const base = createBaseTaskGroupService();
    const scoped = scopeTaskGroupServiceForMemberAccess(base, allowedIds());
    await scoped.save({ title: "新组", projectId: "proj-a" });
    expect(base.save).toHaveBeenCalledTimes(1);
    await scoped.ensureMainAgentGroup({ projectId: "proj-a" });
    await scoped.ensureWorkerGroup({ projectId: "proj-a", workerId: "wkr-1" });
    expect(base.ensureMainAgentGroup).toHaveBeenCalledTimes(1);
    await expect(scoped.save({ title: "x" })).rejects.toMatchObject(MEMBER_ERROR_KIND);
    await expect(scoped.save({ title: "x", projectId: "proj-b" })).rejects.toMatchObject(
      MEMBER_ERROR_KIND,
    );
    await expect(scoped.ensureMainAgentGroup({ projectId: "proj-b" })).rejects.toMatchObject(
      MEMBER_ERROR_KIND,
    );
    await expect(scoped.ensureWorkerGroup({ projectId: "proj-b", workerId: "wkr-1" })).rejects.toMatchObject(
      MEMBER_ERROR_KIND,
    );
    expect(base.save).toHaveBeenCalledTimes(1);
  });

  it("ungroup/admit/move 只在成员可见组之间放行；锚点任务按归属解析", async () => {
    const base = createBaseTaskGroupService();
    const scoped = scopeTaskGroupServiceForMemberAccess(base, allowedIds());
    await scoped.ungroup("g-a");
    expect(base.ungroup).toHaveBeenCalledWith("g-a");
    await expect(scoped.ungroup("g-b")).rejects.toMatchObject(MEMBER_ERROR_KIND);
    await expect(scoped.ungroup("g-free")).rejects.toMatchObject(MEMBER_ERROR_KIND);

    await scoped.admit({
      tasks: [{ hostId: "host-1", taskId: "t-new", workspacePath: "E:/proj-a" }],
      placement: {
        task: { hostId: "host-1", taskId: "t-new", workspacePath: "E:/proj-a" },
        groupId: "g-a",
        creationId: "c1",
      },
    });
    expect(base.admit).toHaveBeenCalledTimes(1);
    await expect(
      scoped.admit({
        tasks: [{ hostId: "host-1", taskId: "t-new", workspacePath: "E:/free" }],
      }),
    ).rejects.toMatchObject(MEMBER_ERROR_KIND);
    await expect(
      scoped.admit({
        tasks: [{ hostId: "host-1", taskId: "t-new", workspacePath: "E:/proj-b" }],
        placement: {
          task: { hostId: "host-1", taskId: "t-new", workspacePath: "E:/proj-b" },
          groupId: "g-b",
          creationId: "c2",
        },
      }),
    ).rejects.toMatchObject(MEMBER_ERROR_KIND);

    await scoped.move({
      node: { type: "task", task: { hostId: "host-1", taskId: "t-a", workspacePath: "E:/proj-a" } },
      sourceGroupId: "g-a",
      groupId: "g-a",
      anchor: { node: { type: "group", groupId: "g-a" }, side: "before" },
    });
    expect(base.move).toHaveBeenCalledTimes(1);
    await expect(
      scoped.move({
        node: { type: "task", task: { hostId: "host-1", taskId: "t-a", workspacePath: "E:/proj-a" } },
        sourceGroupId: null,
        groupId: "g-a",
      }),
    ).rejects.toMatchObject(MEMBER_ERROR_KIND);
    await expect(
      scoped.move({
        node: { type: "task", task: { hostId: "host-1", taskId: "t-b", workspacePath: "E:/proj-b" } },
        sourceGroupId: "g-a",
        groupId: "g-b",
      }),
    ).rejects.toMatchObject(MEMBER_ERROR_KIND);
    expect(base.move).toHaveBeenCalledTimes(1);
  });
});

describe("resolveMemberVisibleAgentGroupIds（可见智能体勾选展开）", () => {
  const projects = [
    project("11111111-1111-4111-8111-11111111111", "E:\\proj-a"),
    project("22222222-2222-4222-8222-22222222222", "E:\\proj-b"),
  ];
  const settings = {
    lanRemoteControlMemberVisibleAgents: {
      "m-00000001": {
        // 勾选写入方的键 = 项目主目录 path 原始串（与项目库 readProjects 同源）。
        "E:\\proj-a": ["master", "wkr-abc123"],
      },
    },
  };

  it("白名单命中项目：master 哨兵展开主智能体组、worker id 展开新形状组 id", () => {
    const ids = resolveMemberVisibleAgentGroupIds({
      memberPersonId: "m-00000001",
      settings,
      projects,
      allowedPaths: ["E:\\proj-a"],
    });
    // 新形状（2026-12-23 批 7 三修）：stepvoke-worker-<projectId>-<workerId>——与
    // 0017 迁移后的库内形状一致；旧形状（stepvoke-worker-<workerId>）永远匹配不上库。
    expect(ids.has("stepvoke-main-agent-11111111-1111-4111-8111-11111111111")).toBe(true);
    expect(ids.has("stepvoke-worker-11111111-1111-4111-8111-11111111111-wkr-abc123")).toBe(true);
    // 白名单外项目的勾选不展开。
    expect([...ids].some((id) => id.includes("22222222"))).toBe(false);
  });

  it("settings 键盘符大小写/分隔符漂移经归一命中（成员 worker 组不可见缺陷修复）", () => {
    const drifted = {
      lanRemoteControlMemberVisibleAgents: {
        "m-00000001": {
          // 键用正斜杠 + 小盘符写法（漂移形态），项目库 rootPath 是反斜杠大写。
          "e:/proj-a": ["wkr-abc123"],
        },
      },
    };
    const ids = resolveMemberVisibleAgentGroupIds({
      memberPersonId: "m-00000001",
      settings: drifted,
      projects,
      allowedPaths: ["E:\\proj-a"],
    });
    expect(ids.has("stepvoke-worker-11111111-1111-4111-8111-11111111111-wkr-abc123")).toBe(true);
  });

  it("未配置成员 / 空勾选 / 空 personId = 空集（fail-closed 缺省语义）", () => {
    expect(
      resolveMemberVisibleAgentGroupIds({
        memberPersonId: "m-00000002",
        settings,
        projects,
        allowedPaths: ["E:\\proj-a"],
      }),
    ).toEqual(new Set());
    expect(
      resolveMemberVisibleAgentGroupIds({
        memberPersonId: "",
        settings,
        projects,
        allowedPaths: ["E:\\proj-a"],
      }),
    ).toEqual(new Set());
    expect(
      resolveMemberVisibleAgentGroupIds({
        memberPersonId: "m-00000001",
        settings: { lanRemoteControlMemberVisibleAgents: { "m-00000001": { "E:\\proj-a": [] } } },
        projects,
        allowedPaths: ["E:\\proj-a"],
      }),
    ).toEqual(new Set());
  });
});
