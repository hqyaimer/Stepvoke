// 用户代理（分管）host 管理侧字段的两处真机回归（2026-12-13，specs/partner-agents.md §5）：
// ①applyCliFacts 预留行分支的 writeRecord 是 meta_json 全量替换——预建/激活先于首条 CLI
//   事实落章（草稿行 created_at=0 + cli_created_at NULL 命中该分支），不带保留块时首个
//   facts 快照把 partnerActivated 打掉（实测 sess_10311630 激活章消失 → 幂等查询扑空 →
//   复制出第二个用户代理会话）；
// ②listPartnerTaskRows 不做 personId 精判——workspace 分支按键取行，同工作区并存多成员
//   用户代理行时把别人的会话当自己的（ensure 幂等误跳过：新成员建不出用户代理；路由
//   重定向跨成员串人）。
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { TaskIndexRepo } from "#src/session/taskIndexRepo.js";

const WORKSPACE = "E:\\ws\\partner";
const WORKSPACE_2 = "E:\\ws\\partner-2";
const PERSON_A = "m-1a2b3c4d";
const PERSON_B = "m-5e6f7a8b";

function meta(overrides: Record<string, unknown>) {
  return {
    taskId: "sess-partner-1",
    traceId: "stepvoke-sess-partner-1",
    title: "first input title",
    workspacePath: WORKSPACE,
    createdAt: 100,
    updatedAt: 100,
    mode: "yolo" as const,
    provider: "glm" as const,
    ...overrides,
  };
}

describe("TaskIndexRepo 用户代理 host 管理字段回归", () => {
  // 两用例各持独立库实例（personId 精判用例要构造同工作区多成员并存，不与用例一的行互染）。
  const dir1 = mkdtempSync(join(tmpdir(), "stepvoke-task-index-"));
  const dir2 = mkdtempSync(join(tmpdir(), "stepvoke-task-index-"));
  const repo = new TaskIndexRepo(undefined, "local", join(dir1, "tasks-index.sqlite"));
  const repo2 = new TaskIndexRepo(undefined, "local", join(dir2, "tasks-index.sqlite"));
  afterAll(() => {
    repo.close();
    repo2.close();
    rmSync(dir1, { recursive: true, force: true });
    rmSync(dir2, { recursive: true, force: true });
  });

  it("预留行首条 CLI 事实全量替换 meta_json 时保留 partner 激活章与参与台账", async () => {
    await repo.ensureReady();
    // 1. 草稿态预留行（createSession 镜像先落行：created_at=0、cli_created_at NULL——
    //    正是 applyCliFacts 预留行分支的命中形态）。
    const db = await repo.getOrganizationDatabase();
    db.prepare(
      "INSERT INTO tasks (workspace_key, workspace_path, task_id, title, mode, created_at, updated_at, meta_json) VALUES (?,?,?,?,?,?,?,?)",
    ).run(WORKSPACE, WORKSPACE, "sess-partner-1", "", "build", 0, 0, "{}");
    // 2. 预建盖章 + 激活翻标志 + 参与记账（伙伴目录服务的落章顺序）。
    await repo.mergeTaskMetaFields({
      workspacePath: WORKSPACE,
      taskId: "sess-partner-1",
      fields: { partnerPersonId: PERSON_A, partnerName: "Test", partnerActivated: false },
    });
    await repo.mergeTaskMetaFields({
      workspacePath: WORKSPACE,
      taskId: "sess-partner-1",
      fields: { partnerActivated: true },
    });
    await repo.mergeTaskMetaFields({
      workspacePath: WORKSPACE,
      taskId: "sess-partner-1",
      fields: { relatedUserIds: [PERSON_A] },
    });
    // 3. 首条 CLI 事实到达（meta 只携带 partner 身份镜像〔task-facts 从 summary.partner
    //    补的〕，永不携带激活章/台账）。回归点：writeRecord 全量替换不得打掉管理侧字段。
    await repo.applyCliFacts({
      meta: meta({ createdAt: 0, updatedAt: 200, partnerPersonId: PERSON_A, partnerName: "Test" }),
      titleSource: "first_input",
    });
    const after = await repo.getTaskMeta({ workspacePath: WORKSPACE, taskId: "sess-partner-1" });
    expect(after?.partnerPersonId).toBe(PERSON_A);
    expect(after?.partnerName).toBe("Test");
    expect(after?.partnerActivated).toBe(true);
    expect(after?.relatedUserIds).toEqual([PERSON_A]);
    expect(after?.updatedAt).toBe(200);
    expect(after?.title).toBe("first input title");
  });

  it("listPartnerTaskRows 按 personId 精判，同工作区不串其他成员的用户代理行", async () => {
    await repo2.ensureReady();
    // 同工作区两名成员各一条用户代理行（CLI facts 携带各自 partner 身份落行）。
    await repo2.applyCliFacts({
      meta: meta({
        taskId: "sess-partner-a",
        traceId: "stepvoke-sess-partner-a",
        workspacePath: WORKSPACE_2,
        partnerPersonId: PERSON_A,
        partnerName: "A",
      }),
    });
    await repo2.applyCliFacts({
      meta: meta({
        taskId: "sess-partner-b",
        traceId: "stepvoke-sess-partner-b",
        workspacePath: WORKSPACE_2,
        partnerPersonId: PERSON_B,
        partnerName: "B",
      }),
    });
    // workspace 分支（按键取行）——回归点：不得返回 B 的行。
    const scoped = await repo2.listPartnerTaskRows({
      personId: PERSON_A,
      workspacePath: WORKSPACE_2,
    });
    expect(scoped.map((row) => row.taskId)).toEqual(["sess-partner-a"]);
    // 全库 prescan 分支（LIKE 预筛 + 精判）同样只认本人。
    const scanned = await repo2.listPartnerTaskRows({ personId: PERSON_A });
    expect(scanned.map((row) => row.taskId)).toEqual(["sess-partner-a"]);
    expect(scanned[0]?.partnerName).toBe("A");
    // 未打 partner 章的普通行不进结果。
    await repo2.applyCliFacts({
      meta: meta({ taskId: "sess-plain", traceId: "stepvoke-sess-plain", workspacePath: WORKSPACE_2 }),
    });
    const plain = await repo2.listPartnerTaskRows({
      personId: PERSON_A,
      workspacePath: WORKSPACE_2,
    });
    expect(plain.map((row) => row.taskId)).toEqual(["sess-partner-a"]);
    // 成员私有 worker 会话行（partnerPersonId + workerId 并存）不是用户代理行（2026-12-16
    // 回归，specs/multi-user.md §12.18）：listPartnerTaskRows 四个消费方全是 UA 语义——
    // 不排除的话激活遍历会把私有 worker 会话误挂进用户代理确定性组（成员重连即复现），
    // 复用/查重也存在按创建序误拾 worker 行的时序面。
    await repo2.applyCliFacts({
      meta: meta({
        taskId: "sess-member-worker",
        traceId: "stepvoke-sess-member-worker",
        workspacePath: WORKSPACE_2,
        partnerPersonId: PERSON_A,
        workerId: "wkr-ops",
      }),
    });
    const withWorkerRow = await repo2.listPartnerTaskRows({
      personId: PERSON_A,
      workspacePath: WORKSPACE_2,
    });
    expect(withWorkerRow.map((row) => row.taskId)).toEqual(["sess-partner-a"]);
  });
});
