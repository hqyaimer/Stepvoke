// 批 4 环境隔离回归（2026-12-15，specs/multi-user.md §8.2 裁决 1/2/4 + §3.3/§12.17）：
// ①存量用户代理一律重建（旧行 partnerArchived 归档章 + 新会话 cwd=成员环境）；
// ②会话按用户隔离发送门：本人名下 direct；master/worker 共享会话直接拒绝（改投已撤，
// 2026-12-15 用户裁决终态）；③路径 B：成员私有 worker 会话**恒新建**（2026-12-16 用户
// 裁决「成员跟机主行为一致」——新建对话每次建新会话，同人同 worker 可并存多个；初版
// 复用规则废止）。
// 测试里的 stampWorktreeRoot 模拟生产链路的旁路写入：reserveCreatedTask 落
// tasks.worktree_root 列——本测试的 fake createPartnerSession 不经这条真实链路。
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { TaskIndexRepo } from "#src/session/taskIndexRepo.js";
import { createPartnerSessionDirectoryService } from "#src/session/partnerSessionDirectory.js";
import type { StepvokeAgentCreateSessionParams } from "#src/stepvoke-agent/stepvokeAgent.js";
import type { StepvokeSessionStateSnapshot } from "@stepvoke/shared";

const WORKSPACE = "E:\\ws\\wt-dir";
const ENV_ROOT = "E:\\wt\\00ab\\wt-dir";
const ENV_CWD = `${ENV_ROOT}\\sub`;
const PERSON = "m-1a2b3c4d";
const OTHER = "m-9f8e7d6c";

function snapshotOf(taskId: string) {
  return {
    protocol: { name: "stepvoke", version: 4 },
    session: {
      sessionId: taskId,
      traceId: `stepvoke-${taskId}`,
      workspace: { kind: "local", root: WORKSPACE },
      sessionKind: "user",
      title: "",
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

describe("partnerSessionDirectory 批 4 环境隔离", () => {
  const dir = mkdtempSync(join(tmpdir(), "stepvoke-partner-wt-"));
  const repo = new TaskIndexRepo(undefined, "local", join(dir, "tasks-index.sqlite"));
  const created: Array<{ params: StepvokeAgentCreateSessionParams; sessionId: string }> = [];
  let createCount = 0;
  let envFailure: Error | undefined;
  const service = createPartnerSessionDirectoryService({
    taskIndexRepo: repo,
    createPartnerSession: async (params) => {
      if (envFailure) throw envFailure;
      createCount += 1;
      const sessionId = params.sessionId ?? `sess-wt-${createCount}`;
      created.push({ params, sessionId });
      return snapshotOf(sessionId);
    },
    // 探测面恒缺席 → 幂等命中走 CLI 重建路径（可观察 create 参数）。
    hasPartnerCliSession: async () => false,
    resolveMemberWorktree: async ({ personId, workspacePath }) => {
      if (envFailure) throw envFailure;
      expect(personId).toBe(PERSON);
      expect(workspacePath).toBe(WORKSPACE);
      return { cwd: ENV_CWD, worktreeRoot: ENV_ROOT };
    },
    resolveVisibleAgents: async ({ agentId }) =>
      agentId === "wkr-visible"
        ? { allowed: true }
        : { allowed: false, reason: `Worker ${agentId} is not visible` },
    log: () => {},
  });

  /** 模拟 reserveCreatedTask：tasks.worktree_root 列随会话创建落库。 */
  async function stampWorktreeRoot(taskId: string) {
    const db = await repo.getOrganizationDatabase();
    db.prepare("UPDATE tasks SET worktree_root=? WHERE task_id=?").run(ENV_ROOT, taskId);
  }

  /** 模拟 CLI facts sync：worker 会话身份回填 meta.workerId（生产链路经 SessionSummary.worker）。 */
  async function simulateWorkerFacts(taskId: string, workerId: string) {
    await repo.mergeTaskMetaFields({
      workspacePath: WORKSPACE,
      taskId,
      fields: { workerId },
    });
  }

  afterAll(() => {
    repo.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("存量一律重建：旧行（无环境）归档，换新会话 cwd=成员环境", async () => {
    await repo.ensureReady();
    const db = await repo.getOrganizationDatabase();
    db.prepare(
      "INSERT INTO tasks (workspace_key, workspace_path, task_id, title, mode, created_at, updated_at, meta_json) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      WORKSPACE,
      WORKSPACE,
      "sess-legacy-ua",
      "",
      "build",
      0,
      0,
      JSON.stringify({
        taskId: "sess-legacy-ua",
        traceId: "stepvoke-sess-legacy-ua",
        title: "",
        workspacePath: WORKSPACE,
        createdAt: 0,
        updatedAt: 0,
        mode: "build",
        partnerPersonId: PERSON,
        partnerActivated: true,
      }),
    );
    const ensured = await service.ensurePartnerSession({ workspacePath: WORKSPACE, personId: PERSON });
    expect(ensured.created).toBe(true);
    const legacyMeta = await repo.getTaskMeta({ workspacePath: WORKSPACE, taskId: "sess-legacy-ua" });
    // 归档章：旧会话只读、listPartnerTaskRows（路由复用）不再返回它。
    expect(legacyMeta?.partnerArchived).toBe(true);
    expect(await service.findPartnerSession({ workspacePath: WORKSPACE, personId: PERSON }))
      .toMatchObject({ taskId: ensured.taskId });
    // 换新会话 cwd=成员环境（裁决 1），worktreeRoot 随行（tasks.worktree_root 落库语义）。
    const createdEntry = created.at(-1)!;
    expect(createdEntry.params.cwd).toBe(ENV_CWD);
    expect(createdEntry.params.worktreeRoot).toBe(ENV_ROOT);
    await stampWorktreeRoot(ensured.taskId);
  });

  it("环境已建行的幂等命中不重建；CLI 缺席重建仍带环境 cwd", async () => {
    const first = await service.findPartnerSession({ workspacePath: WORKSPACE, personId: PERSON });
    expect(first).toBeDefined();
    const again = await service.ensurePartnerSession({ workspacePath: WORKSPACE, personId: PERSON });
    expect(again.taskId).toBe(first!.taskId);
    expect(again.created).toBe(false);
    // 幂等命中但 CLI 会话丢失 → 以同一 taskId 重建，cwd=成员环境（不得回落主目录）。
    // created 总数 = 2（test1 首建 + 本次重建）；重建条目复用同一 taskId。
    expect(createCount).toBe(2);
    const rebuilt = created.at(-1)!;
    expect(rebuilt.sessionId).toBe(first!.taskId);
    expect(rebuilt.params.cwd).toBe(ENV_CWD);
  });

  it("环境 ensure 失败原样抛出（fail-closed，不回落主目录）", async () => {
    envFailure = new Error("not-repository");
    await expect(
      service.ensurePartnerSession({ workspacePath: WORKSPACE, personId: OTHER }),
    ).rejects.toThrow("not-repository");
    envFailure = undefined;
    expect(created.some((entry) => entry.params.personId === OTHER)).toBe(false);
  });

  it("resolveSendTarget：本人会话 direct；master 共享会话直接拒绝（2026-12-15 裁决撤改投）；他人会话 forbidden", async () => {
    const ua = await service.findPartnerSession({ workspacePath: WORKSPACE, personId: PERSON });
    expect(
      await service.resolveSendTarget({
        workspacePath: WORKSPACE,
        principal: { personId: PERSON, role: "member" },
        sessionId: ua!.taskId,
      }),
    ).toEqual({ kind: "direct" });
    // master 共享会话（无 meta 行）→ 直接拒绝（2026-12-15 用户裁决撤静默改投 UA；
    // UI 归属门已禁输入，本分支是非 UI 发送的显式拒绝面）。
    const masterRoute = await service.resolveSendTarget({
      workspacePath: WORKSPACE,
      principal: { personId: PERSON, role: "member" },
      sessionId: "sess-master-shared",
    });
    expect(masterRoute.kind).toBe("forbidden");
    expect((masterRoute as { reason?: string }).reason).toContain("user agent");
    // 他人用户代理会话 → forbidden（双保险服务面）。
    const db = await repo.getOrganizationDatabase();
    db.prepare(
      "INSERT INTO tasks (workspace_key, workspace_path, task_id, title, mode, created_at, updated_at, meta_json) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      WORKSPACE,
      WORKSPACE,
      "sess-other-ua",
      "",
      "build",
      0,
      0,
      JSON.stringify({
        taskId: "sess-other-ua",
        traceId: "stepvoke-sess-other-ua",
        title: "",
        workspacePath: WORKSPACE,
        createdAt: 0,
        updatedAt: 0,
        mode: "build",
        partnerPersonId: OTHER,
        partnerActivated: true,
      }),
    );
    const memberToOther = await service.resolveSendTarget({
      workspacePath: WORKSPACE,
      principal: { personId: PERSON, role: "member" },
      sessionId: "sess-other-ua",
    });
    expect(memberToOther.kind).toBe("forbidden");
    // owner 对成员会话：forbidden（只读围观，干预走 master ContactAgent）。
    const ownerToMember = await service.resolveSendTarget({
      workspacePath: WORKSPACE,
      principal: { personId: "owner", role: "owner" },
      sessionId: ua!.taskId,
    });
    expect(ownerToMember.kind).toBe("forbidden");
    // owner 对无归属（自己）会话：direct（零回归底线）。
    expect(
      await service.resolveSendTarget({
        workspacePath: WORKSPACE,
        principal: { personId: "owner", role: "owner" },
        sessionId: "sess-master-shared",
      }),
    ).toEqual({ kind: "direct" });
  });

  it("发送面终态（2026-12-15 用户裁决）：非本人创建的会话一律 forbidden（worker 共享无改投）；私有会话入口 = ensureMemberWorkerSession", async () => {
    const createdBefore = created.length;
    // owner 侧 worker 共享会话（meta.workerId，无 partner 章）→ 直接拒绝（原路径 B
    // 改投已随「在别人会话打字、消息出现在别处」二次真机困惑撤除；与 master 同规）。
    const db = await repo.getOrganizationDatabase();
    db.prepare(
      "INSERT INTO tasks (workspace_key, workspace_path, task_id, title, mode, created_at, updated_at, meta_json) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      WORKSPACE,
      WORKSPACE,
      "sess-shared-worker",
      "",
      "build",
      0,
      0,
      JSON.stringify({
        taskId: "sess-shared-worker",
        traceId: "stepvoke-sess-shared-worker",
        title: "",
        workspacePath: WORKSPACE,
        createdAt: 0,
        updatedAt: 0,
        mode: "build",
        workerId: "wkr-visible",
      }),
    );
    const shared = await service.resolveSendTarget({
      workspacePath: WORKSPACE,
      principal: { personId: PERSON, role: "member" },
      sessionId: "sess-shared-worker",
    });
    expect(shared.kind).toBe("forbidden");
    expect((shared as { reason?: string }).reason).toContain("not created by you");
    // 仅参与记账（relatedUserIds，无归属章）同样不豁免——记账只是过滤数据面。
    db.prepare(
      "INSERT INTO tasks (workspace_key, workspace_path, task_id, title, mode, created_at, updated_at, meta_json) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      WORKSPACE,
      WORKSPACE,
      "sess-related-only",
      "",
      "build",
      0,
      0,
      JSON.stringify({
        taskId: "sess-related-only",
        traceId: "stepvoke-sess-related-only",
        title: "",
        workspacePath: WORKSPACE,
        createdAt: 0,
        updatedAt: 0,
        mode: "build",
        workerId: "wkr-visible",
        relatedUserIds: [PERSON],
      }),
    );
    expect(
      await service.resolveSendTarget({
        workspacePath: WORKSPACE,
        principal: { personId: PERSON, role: "member" },
        sessionId: "sess-related-only",
      }).then((r) => r.kind),
    ).toBe("forbidden");
    // 发送面零创建（改投链已撤；私有会话创建只走 ensureMemberWorkerSession）。
    expect(created.length).toBe(createdBefore);

    // 私有会话入口：ensureMemberWorkerSession 首开（cwd=环境 + worker 身份 + 归属章）。
    const first = await service.ensureMemberWorkerSession({
      workspacePath: WORKSPACE,
      personId: PERSON,
      workerId: "wkr-visible",
    });
    expect(first.created).toBe(true);
    const privateTaskId = first.sessionId;
    const privateEntry = created.find((entry) => entry.sessionId === privateTaskId)!;
    expect(privateEntry.params.agentIdentity).toEqual({ kind: "worker", workerId: "wkr-visible" });
    expect(privateEntry.params.cwd).toBe(ENV_CWD);
    await stampWorktreeRoot(privateTaskId);
    // 三章同盖（2026-12-16 回归，specs/multi-user.md §12.18）：激活章 + workerId 随创建
    // 直落、不等 facts 流——缺激活章时成员树 dropInactivePartnerTasks 过滤掉行，UI 首发
    // 导航 commitCreatedTask 等行到达才收敛 = 发送按钮永转、不进对话页（真机实锤）。
    const stampedMeta = await repo.getTaskMeta({ workspacePath: WORKSPACE, taskId: privateTaskId });
    expect(stampedMeta?.partnerActivated).toBe(true);
    expect(stampedMeta?.workerId).toBe("wkr-visible");
    // 创建者台账章（2026-12-16 二次回归）：成员 UI 收敛过滤对归属章行要求 relatedUserIds
    // 含本人——派发会话首条输入走 agent 投递不经连接记账，创建即盖（否则成员找不到）。
    expect(stampedMeta?.relatedUserIds).toEqual([PERSON]);
    await simulateWorkerFacts(privateTaskId, "wkr-visible");
    const privateMeta = await repo.getTaskMeta({ workspacePath: WORKSPACE, taskId: privateTaskId });
    expect(privateMeta?.partnerPersonId).toBe(PERSON);
    expect(privateMeta?.workerId).toBe("wkr-visible");
    // 名下私有会话 → direct（本人名下，归属章命中）。
    expect(
      await service.resolveSendTarget({
        workspacePath: WORKSPACE,
        principal: { personId: PERSON, role: "member" },
        sessionId: privateTaskId,
      }),
    ).toEqual({ kind: "direct" });
    // 再次开同人同 worker → **恒新建**（2026-12-16 用户裁决：成员跟机主行为一致，
    // 新建对话每次都建新会话，可并存多个；复用已废止——新消息静默落旧会话被纠正）。
    const second = await service.ensureMemberWorkerSession({
      workspacePath: WORKSPACE,
      personId: PERSON,
      workerId: "wkr-visible",
    });
    expect(second.created).toBe(true);
    expect(second.sessionId).not.toBe(privateTaskId);
    const secondEntry = created.find((entry) => entry.sessionId === second.sessionId)!;
    expect(secondEntry.params.agentIdentity).toEqual({ kind: "worker", workerId: "wkr-visible" });
    expect(secondEntry.params.cwd).toBe(ENV_CWD);
    const secondMeta = await repo.getTaskMeta({ workspacePath: WORKSPACE, taskId: second.sessionId });
    expect(secondMeta?.partnerPersonId).toBe(PERSON);
    expect(secondMeta?.partnerActivated).toBe(true);
    // 不可见 worker → forbidden（勾选集执法，入口不开旁门）。
    await expect(
      service.ensureMemberWorkerSession({
        workspacePath: WORKSPACE,
        personId: PERSON,
        workerId: "wkr-hidden",
      }),
    ).rejects.toThrow(/not visible/);
    // 全链创建增量 = 私有会话首开 1 条 + 再次新建 1 条（恒新建，无复用）。
    expect(created.length).toBe(createdBefore + 2);
  });

  it("成员派发入口：跳过勾选集复查（名册自有不在勾选集），恒新建 + 环境 + 三章（multi-user §12.18）", async () => {
    const createdBefore = created.length;
    // wkr-hidden 不在勾选集——ensureMemberWorkerSession 会拒（上一用例实锤）；派发入口
    // 的执法（勾选集 ∪ 名册自有）在 dispatch 面完成，此处必须放行并落成员环境
    // （2026-12-16 真机缺口修复：成员 UA 经 ContactAgent 派发的 worker 会话此前落
    // 机主主目录、无归属章）。
    const dispatched = await service.createMemberDispatchWorkerSession({
      workspacePath: WORKSPACE,
      personId: PERSON,
      workerId: "wkr-hidden",
    });
    expect(dispatched.created).toBe(true);
    const entry = created.find((item) => item.sessionId === dispatched.sessionId)!;
    expect(entry.params.agentIdentity).toEqual({ kind: "worker", workerId: "wkr-hidden" });
    expect(entry.params.cwd).toBe(ENV_CWD);
    const meta = await repo.getTaskMeta({ workspacePath: WORKSPACE, taskId: dispatched.sessionId });
    expect(meta?.partnerPersonId).toBe(PERSON);
    expect(meta?.workerId).toBe("wkr-hidden");
    expect(meta?.partnerActivated).toBe(true);
    // 创建者台账章：派发会话不经连接记账，创建即入本人台账（成员「与我相关」/收敛过滤可见）。
    expect(meta?.relatedUserIds).toEqual([PERSON]);
    expect(created.length).toBe(createdBefore + 1);
  });

  it("成员用户代理会话恒新建（2026-12-17 用户裁决）：UA 组新建对话不再复用，环境 + partner 身份 + 四章", async () => {
    const createdBefore = created.length;
    // 第一次新建 → 新会话（cwd=成员环境、agentIdentity=partner）
    const first = await service.createMemberPartnerSession({
      workspacePath: WORKSPACE,
      personId: PERSON,
      partnerName: "Test1",
    });
    expect(first.created).toBe(true);
    // 第二次新建 → 又一个新会话（**不复用**——「成员行为与主用户完全一致，新建会话就是
    // 新建会话」；批 5「一人一项目恒一个、路由复用」废止）
    const second = await service.createMemberPartnerSession({
      workspacePath: WORKSPACE,
      personId: PERSON,
    });
    expect(second.created).toBe(true);
    expect(second.sessionId).not.toBe(first.sessionId);
    for (const sessionId of [first.sessionId, second.sessionId]) {
      const entry = created.find((item) => item.sessionId === sessionId)!;
      // partner 管理节点身份（syncer 凭 summary.partner 准入 partner 确定性组）。
      expect(entry.params.agentIdentity).toMatchObject({ kind: "partner", personId: PERSON });
      expect(entry.params.cwd).toBe(ENV_CWD);
      const meta = await repo.getTaskMeta({ workspacePath: WORKSPACE, taskId: sessionId });
      expect(meta?.partnerPersonId).toBe(PERSON);
      expect(meta?.partnerActivated).toBe(true);
      expect(meta?.relatedUserIds).toEqual([PERSON]);
      // **无 workerId**：listPartnerTaskRows 的 UA 行判别依赖它——带 workerId 会被排除
      // 出 UA 集合（复用查询/激活遍历找不到该会话）。
      expect(meta?.workerId).toBeUndefined();
      await stampWorktreeRoot(sessionId);
    }
    // 全链创建增量 = 两次新建（恒新建，无复用）。
    expect(created.length).toBe(createdBefore + 2);
  });
});
