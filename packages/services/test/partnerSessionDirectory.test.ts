// 成员用户代理目录服务回归（2026-12-14 真机修复，specs/partner-agents.md §5）：
// createSession 只落草稿预留行（provider/cli_created_at NULL），CLI facts 又随
// sessions-index 订阅流动、成员连接时不保证活跃——readTasks 的
// `provider=? AND cli_created_at IS NOT NULL` 过滤把行整个排除，任务进不了成员
// 侧栏树（组恒空 →「暂无智能体」）。修复后 ensure 直落 CLI facts（快照在手），
// 幂等命中时对残行补齐。
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { TaskIndexRepo } from "#src/session/taskIndexRepo.js";
import { createPartnerSessionDirectoryService } from "#src/session/partnerSessionDirectory.js";
import type { StepvokeSessionStateSnapshot } from "@stepvoke/shared";

const WORKSPACE = "E:\\ws\\partner-dir";
const PERSON = "m-9a8b7c6d";

function snapshotOf(taskId: string, title = "") {
  // 工厂只消费 snapshot.session 的身份/时间字段；其余按 schema 形状最小占位。
  return {
    protocol: { name: "stepvoke", version: 4 },
    session: {
      sessionId: taskId,
      traceId: `stepvoke-${taskId}`,
      workspace: { kind: "local", root: WORKSPACE },
      sessionKind: "user",
      title,
      titleSource: "default" as const,
      mode: "default" as const,
      status: "idle" as const,
      createdAt: 111,
      updatedAt: 222,
    },
    settings: {},
    projection: {},
    runtime: {},
    messages: [],
  } as unknown as StepvokeSessionStateSnapshot;
}

describe("partnerSessionDirectory 用户代理行 facts 收敛", () => {
  const dir = mkdtempSync(join(tmpdir(), "stepvoke-partner-directory-"));
  const repo = new TaskIndexRepo(undefined, "local", join(dir, "tasks-index.sqlite"));
  const service = createPartnerSessionDirectoryService({
    taskIndexRepo: repo,
    createPartnerSession: async (params) => {
      return snapshotOf(
        params.sessionId ?? `sess-${params.personId}-${Math.abs(hash(params.workspacePath))}`,
      );
    },
    // 探测面恒返回缺席 → 幂等命中必走 CLI 重建路径（fake createPartnerSession 幂等）。
    hasPartnerCliSession: async () => false,
    log: () => {},
  });
  let createdTaskId = "";

  function hash(input: string) {
    let acc = 0;
    for (const ch of input) acc = (acc * 31 + ch.charCodeAt(0)) | 0;
    return acc;
  }

  async function readRowFacts(taskId: string) {
    const db = await repo.getOrganizationDatabase();
    return db
      .prepare("SELECT provider, cli_created_at, project_id FROM tasks WHERE workspace_path=? AND task_id=?")
      .get(WORKSPACE, taskId) as { provider: string | null; cli_created_at: number | null; project_id: string | null };
  }

  afterAll(() => {
    repo.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("ensure 预建直落 CLI facts，激活后行可见且组准入", async () => {
    await repo.ensureReady();
    // 预置项目（激活分支依赖任务行 projectId；真实链路由 ensure 的 projectId 兜底解析
    // 带进 createSession，测试里经项目库 seed + admitTaskIdentity 路径发现同款收敛）。
    await (await repo.getProjectRepository()).saveProject({
      defaultName: "PartnerProject",
      roots: [WORKSPACE],
    });
    const created = await service.ensurePartnerSession({
      workspacePath: WORKSPACE,
      personId: PERSON,
      partnerName: "Test1",
    });
    createdTaskId = created.taskId;
    expect(created.created).toBe(true);
    const facts = await readRowFacts(createdTaskId);
    // 回归点：provider/cli_created_at 必须在场（否则 readTasks 排除该行）。
    expect(facts.provider).toBe("glm");
    expect(facts.cli_created_at).not.toBeNull();
    const meta = await repo.getTaskMeta({ workspacePath: WORKSPACE, taskId: createdTaskId });
    expect(meta?.partnerPersonId).toBe(PERSON);
    expect(meta?.partnerActivated).toBe(false);
    // 激活翻标志 + 确定性组物化。
    await service.activateMemberPartners({ personId: PERSON });
    const after = await repo.getTaskMeta({ workspacePath: WORKSPACE, taskId: createdTaskId });
    expect(after?.partnerActivated).toBe(true);
    const groupIds = await service.listActivatedPartnerGroupIds({ personId: PERSON });
    expect(groupIds.length).toBe(1);
  });

  it("幂等命中时对 facts 缺失的残行补齐（升级路径收敛）", async () => {
    await repo.ensureReady();
    // 造一条预建早于修复的残行：meta 有 partner 章，但 provider/cli_created_at NULL。
    const db = await repo.getOrganizationDatabase();
    db.prepare(
      "INSERT INTO tasks (workspace_key, workspace_path, task_id, title, mode, created_at, updated_at, meta_json) VALUES (?,?,?,?,?,?,?,?)",
    ).run(WORKSPACE, WORKSPACE, "sess-legacy-partner", "", "build", 0, 0,
      JSON.stringify({ taskId: "sess-legacy-partner", traceId: "stepvoke-sess-legacy-partner", title: "", workspacePath: WORKSPACE, createdAt: 0, updatedAt: 0, mode: "build", partnerPersonId: PERSON, partnerActivated: false }));
    const again = await service.ensurePartnerSession({
      workspacePath: WORKSPACE,
      personId: PERSON,
      partnerName: "Test1",
    });
    // 幂等命中（不新建）；created_at 升序让残行排前被修复补齐 facts。
    expect(again.created).toBe(false);
    const legacy = await readRowFacts("sess-legacy-partner");
    expect(legacy.provider).toBe("glm");
    expect(legacy.cli_created_at).not.toBeNull();
  });
});
