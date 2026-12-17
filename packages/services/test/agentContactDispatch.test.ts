// ContactAgent 寻址零耦合（2026-11-21 实测裁决，docs/worker-session-model.md §2）：
// 显式 sessionId = 续聊该会话；缺省 = 一定新建会话（worker 目标带 worker 身份）；
// 不做"目标智能体最新会话"回退——触发器/协作会话的汇报曾因此静默落进 master 正在
// 聊天的最新会话（实测 bug）。显式地址失效按 failed 收口并提示省略 sessionId 新建。
import { describe, expect, it, vi } from "vitest";
import {
  dispatchAgentContactToTaskService,
  type AgentContactDispatchHostRequest,
  type AgentContactDispatchTaskService,
} from "#src/stepvoke-agent/agentContactDispatch.js";

function makeTaskService(overrides?: Partial<AgentContactDispatchTaskService>) {
  const calls = {
    resumeTask: vi.fn(async () => undefined),
    createTask: vi.fn(async () => ({ taskId: "sess-new" })),
    sendPrompt: vi.fn(async () => undefined),
  };
  const service = { ...calls, ...overrides } as unknown as AgentContactDispatchTaskService;
  return { service, calls };
}

function baseRequest(
  overrides?: Partial<AgentContactDispatchHostRequest>,
): AgentContactDispatchHostRequest {
  return {
    workspacePath: "E:\\ws\\proj",
    targetAgentId: "master",
    fromSessionId: "sess-caller",
    senderKind: "master",
    senderDisplayName: "master",
    message: "hello",
    needReply: true,
    ...overrides,
  };
}

describe("ContactAgent 寻址（零耦合显式寻址）", () => {
  it("显式 sessionId：续聊该会话（resume+send），绝不新建", async () => {
    const { service, calls } = makeTaskService();
    const result = await dispatchAgentContactToTaskService(service, {
      ...baseRequest(),
      targetSessionId: "sess-target",
    });
    expect(result).toEqual({ status: "delivered", sessionId: "sess-target" });
    expect(calls.createTask).not.toHaveBeenCalled();
    expect(calls.resumeTask).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: "sess-target" }),
    );
    expect(calls.sendPrompt).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: "sess-target", content: "hello" }),
    );
  });

  it("缺省 master 目标：一定新建会话（无 worker 身份、不查清单回退）", async () => {
    const { service, calls } = makeTaskService();
    const result = await dispatchAgentContactToTaskService(service, baseRequest());
    expect(result).toEqual({ status: "delivered", sessionId: "sess-new" });
    expect(calls.createTask).toHaveBeenCalledTimes(1);
    expect(calls.createTask.mock.calls[0]?.[0]).not.toHaveProperty("agentIdentity");
    expect(calls.sendPrompt).toHaveBeenCalledWith(expect.objectContaining({ taskId: "sess-new" }));
  });

  it("缺省 wkr-* 目标：新建带 worker 身份的会话", async () => {
    const { service, calls } = makeTaskService();
    await dispatchAgentContactToTaskService(
      service,
      baseRequest({ targetAgentId: "wkr-ops-1", senderKind: "worker", senderId: "wkr-ops-1" }),
    );
    expect(calls.createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        agentIdentity: { kind: "worker", workerId: "wkr-ops-1" },
      }),
    );
  });

  it("新建会话解析项目归属（host 注入 resolveProjectId → createTask 带 projectId）", async () => {
    const { service, calls } = makeTaskService();
    await dispatchAgentContactToTaskService(service, baseRequest(), {
      resolveProjectId: async (workspacePath) =>
        workspacePath === "E:\\ws\\proj" ? "proj-1" : undefined,
    });
    expect(calls.createTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: "proj-1" }));
  });

  it("项目解析失败不阻断投递（createTask 不带 projectId，退回未归属态）", async () => {
    const { service, calls } = makeTaskService();
    const result = await dispatchAgentContactToTaskService(service, baseRequest(), {
      resolveProjectId: async () => {
        throw new Error("project tree unavailable");
      },
    });
    expect(result).toEqual({ status: "delivered", sessionId: "sess-new" });
    expect(calls.createTask).toHaveBeenCalledTimes(1);
    expect(calls.createTask.mock.calls[0]?.[0]).not.toHaveProperty("projectId");
  });

  it("显式续聊不触发项目解析（不新建会话）", async () => {
    const { service, calls } = makeTaskService();
    let resolveCalls = 0;
    await dispatchAgentContactToTaskService(
      service,
      { ...baseRequest(), targetSessionId: "sess-target" },
      {
        resolveProjectId: async () => {
          resolveCalls++;
          return "proj-1";
        },
      },
    );
    expect(resolveCalls).toBe(0);
    expect(calls.createTask).not.toHaveBeenCalled();
  });

  it("显式地址失效：诚实失败并提示省略 sessionId 新建，不回退到新建", async () => {
    const { service, calls } = makeTaskService({
      sendPrompt: vi.fn(async () => {
        throw new Error("Session is not active");
      }),
    });
    const result = await dispatchAgentContactToTaskService(service, {
      ...baseRequest(),
      targetSessionId: "sess-gone",
    });
    expect(result.status).toBe("failed");
    expect(result.error).toContain("omitting sessionId");
    expect(calls.createTask).not.toHaveBeenCalled();
  });

  it("发起方身份随 <system-status> 下发（fromSessionId/replyExpected/裸正文）", async () => {
    const { service, calls } = makeTaskService();
    await dispatchAgentContactToTaskService(
      service,
      baseRequest({
        targetAgentId: "wkr-ops-1",
        senderKind: "worker",
        senderId: "wkr-ops-1",
        senderDisplayName: "运营专员",
        message: "webhook 收到一条消息",
        needReply: false,
      }),
    );
    expect(calls.sendPrompt).toHaveBeenCalledWith(
      expect.objectContaining({
        systemStatus: {
          sender: "worker",
          senderId: "wkr-ops-1",
          senderName: "运营专员",
          fromSessionId: "sess-caller",
          replyExpected: false,
        },
        content: "webhook 收到一条消息",
      }),
    );
  });

  it("人类发起人随投递进接收方 systemStatus.userId（specs/multi-user.md §7）；缺席不占字段", async () => {
    const { service, calls } = makeTaskService();
    await dispatchAgentContactToTaskService(
      service,
      baseRequest({ targetAgentId: "wkr-dev-1", userId: "owner" }),
    );
    const dispatched = calls.sendPrompt.mock.calls[0]?.[0] as {
      systemStatus: Record<string, unknown>;
    };
    expect(dispatched.systemStatus).toMatchObject({ sender: "master", userId: "owner" });

    const { service: service2, calls: calls2 } = makeTaskService();
    await dispatchAgentContactToTaskService(service2, baseRequest());
    const anonymous = calls2.sendPrompt.mock.calls[0]?.[0] as {
      systemStatus: Record<string, unknown>;
    };
    expect(anonymous.systemStatus).not.toHaveProperty("userId");
  });

  it("task service 缺席：按 failed 收口，不给假成功", async () => {
    const result = await dispatchAgentContactToTaskService(undefined, baseRequest());
    expect(result.status).toBe("failed");
    expect(result.error).toBeTruthy();
  });

  // 分管联系人执法（2026-12-14 用户裁决，specs/partner-agents.md §5 可见智能体机制面传导）：
  // 拒绝在寻址前收口——未勾选目标连会话都不建；解析面异常 fail-open 不瘫痪投递。
  it("分管执法拒绝：寻址前 failed，不建会话不投递，拒因给模型", async () => {
    const { service, calls } = makeTaskService();
    const resolver = vi.fn(async () => ({ allowed: false, reason: "worker not visible" }));
    const result = await dispatchAgentContactToTaskService(service, baseRequest(), {
      resolvePartnerWorkerContact: resolver,
    });
    expect(result.status).toBe("failed");
    expect(result.error).toBe("worker not visible");
    expect(resolver).toHaveBeenCalledWith(
      expect.objectContaining({ workspacePath: "E:\\ws\\proj", fromSessionId: "sess-caller" }),
    );
    expect(calls.createTask).not.toHaveBeenCalled();
    expect(calls.sendPrompt).not.toHaveBeenCalled();
  });

  it("分管执法放行与缺席：不拦截；resolver 抛错 fail-open 照常投递", async () => {
    const { service, calls } = makeTaskService();
    const allowed = await dispatchAgentContactToTaskService(service, baseRequest(), {
      resolvePartnerWorkerContact: async () => ({ allowed: true }),
    });
    expect(allowed.status).toBe("delivered");
    expect(calls.sendPrompt).toHaveBeenCalledTimes(1);

    const { service: service2, calls: calls2 } = makeTaskService();
    const failOpen = await dispatchAgentContactToTaskService(service2, baseRequest(), {
      resolvePartnerWorkerContact: async () => {
        throw new Error("policy lookup failed");
      },
    });
    expect(failOpen.status).toBe("delivered");
    expect(calls2.sendPrompt).toHaveBeenCalledTimes(1);
  });

  // 成员派发环境接入（2026-12-16 真机缺口修复，specs/multi-user.md §12.18）：成员用户
  // 代理经 ContactAgent 新建 worker 会话必须落成员受管环境 + 三章同盖——此前默认
  // createTask 落机主主目录（真机实锤：worker 回复 pwd=主目录 master、任务行
  // worktree_root=null、无归属章），成员派发的 worker 在机主目录读写 = 跨环境泄漏。
  describe("成员派发环境接入（multi-user §12.18）", () => {
    it("成员来源 + worker 目标新建：走成员创建（createTask 不调），投递进成员会话", async () => {
      const { service, calls } = makeTaskService();
      const createMember = vi.fn(async () => ({ sessionId: "sess-member-new" }));
      const result = await dispatchAgentContactToTaskService(
        service,
        baseRequest({ targetAgentId: "wkr-ops-1" }),
        {
          resolvePartnerWorkerContact: async () => ({
            allowed: true,
            partnerPersonId: "m-1a2b3c4d",
          }),
          createMemberDispatchSession: createMember,
        },
      );
      expect(result).toEqual({ status: "delivered", sessionId: "sess-member-new" });
      expect(createMember).toHaveBeenCalledWith(
        expect.objectContaining({
          workspacePath: "E:\\ws\\proj",
          personId: "m-1a2b3c4d",
          workerId: "wkr-ops-1",
        }),
      );
      expect(calls.createTask).not.toHaveBeenCalled();
      expect(calls.resumeTask).toHaveBeenCalledWith(
        expect.objectContaining({ taskId: "sess-member-new" }),
      );
      expect(calls.sendPrompt).toHaveBeenCalledWith(
        expect.objectContaining({ taskId: "sess-member-new" }),
      );
    });

    it("成员创建失败：failed 收口（fail-closed），不回落默认 createTask", async () => {
      const { service, calls } = makeTaskService();
      const result = await dispatchAgentContactToTaskService(
        service,
        baseRequest({ targetAgentId: "wkr-ops-1" }),
        {
          resolvePartnerWorkerContact: async () => ({
            allowed: true,
            partnerPersonId: "m-1a2b3c4d",
          }),
          createMemberDispatchSession: async () => {
            throw new Error("worktree ensure failed");
          },
        },
      );
      expect(result.status).toBe("failed");
      expect(result.error).toContain("worktree ensure failed");
      expect(calls.createTask).not.toHaveBeenCalled();
      expect(calls.sendPrompt).not.toHaveBeenCalled();
    });

    it("非成员来源（verdict 无 partnerPersonId）：默认 createTask 路径零回归", async () => {
      const { service, calls } = makeTaskService();
      const createMember = vi.fn(async () => ({ sessionId: "sess-member-new" }));
      const result = await dispatchAgentContactToTaskService(
        service,
        baseRequest({ targetAgentId: "wkr-ops-1" }),
        {
          resolvePartnerWorkerContact: async () => ({ allowed: true }),
          createMemberDispatchSession: createMember,
        },
      );
      expect(result.status).toBe("delivered");
      expect(createMember).not.toHaveBeenCalled();
      expect(calls.createTask).toHaveBeenCalledTimes(1);
    });

    it("成员来源 + master 目标：master 恒主域（必要沟通契约），默认 createTask", async () => {
      const { service, calls } = makeTaskService();
      const createMember = vi.fn(async () => ({ sessionId: "sess-member-new" }));
      const result = await dispatchAgentContactToTaskService(service, baseRequest(), {
        resolvePartnerWorkerContact: async () => ({
          allowed: true,
          partnerPersonId: "m-1a2b3c4d",
        }),
        createMemberDispatchSession: createMember,
      });
      expect(result.status).toBe("delivered");
      expect(createMember).not.toHaveBeenCalled();
      expect(calls.createTask).toHaveBeenCalledTimes(1);
      expect(calls.createTask.mock.calls[0]?.[0]).not.toHaveProperty("agentIdentity");
    });

    it("创建依赖缺席（旧装配形态）：默认 createTask 路径兼容", async () => {
      const { service, calls } = makeTaskService();
      const result = await dispatchAgentContactToTaskService(
        service,
        baseRequest({ targetAgentId: "wkr-ops-1" }),
        {
          resolvePartnerWorkerContact: async () => ({
            allowed: true,
            partnerPersonId: "m-1a2b3c4d",
          }),
        },
      );
      expect(result.status).toBe("delivered");
      expect(calls.createTask).toHaveBeenCalledTimes(1);
    });
  });
});
