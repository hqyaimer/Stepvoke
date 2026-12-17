// 多用户人类身份盖印（2026-12-11 批 1，specs/multi-user.md §5.2/§5.4）：
// host 连接门面按连接 principal 给真实用户输入补 <system-status>——sendText /
// createSession.firstInput 缺 systemStatus 才盖（agent 投递不碰）；盖印值随可信
// carrier 下传（客户端传的同名字段被清除，不可伪造）；trusted-host-relay 不盖印。
import { describe, expect, it, vi } from "vitest";
import type { IStepvokeAgentService } from "#src/stepvoke-agent/stepvokeAgent.js";
import { createStepvokeAgentConnectionScope } from "#src/stepvoke-agent/stepvokeAgentConnectionScope.js";
import { V4_WIRE_PROTOCOL_VERSION } from "@stepvoke/shared/stepvoke-protocol-v4";

function makeBase() {
  const sendConversationCommandV4 = vi.fn(async () => ({}));
  // 门面走 Proxy 转发：base 必须是「方法都在对象上」的形状；最小面只需三个方法。
  const base = {
    helloConversationV4: vi.fn(async () => ({
      kind: "hello" as const,
      protocolVersion: V4_WIRE_PROTOCOL_VERSION,
      connectionId: "conn-1",
      clientMode: "desktop-continuous" as const,
      deliveryProfile: "continuous" as const,
      serverTime: Date.now(),
      capabilities: {},
      auth: {},
    })),
    initializeConversationV4: vi.fn(async () => undefined),
    sendConversationCommandV4,
  };
  return {
    base: base as unknown as IStepvokeAgentService,
    baseObject: base,
    sendConversationCommandV4,
  };
}

/** tests 2-5 只关心 sendText 透传；base 用同一 helper 造，避免裸函数当对象。 */
function makeSendTextOnlyBase() {
  const { base, sendConversationCommandV4 } = makeBase();
  return { base, sendConversationCommandV4 };
}

async function handshake(service: IStepvokeAgentService) {
  await service.helloConversationV4();
  await service.initializeConversationV4({
    kind: "clientHello",
    protocolVersion: V4_WIRE_PROTOCOL_VERSION,
    clientId: "client-1",
    appVersion: "test",
  });
}

function sendTextEnvelope(payloadExtra?: Record<string, unknown>) {
  return {
    type: "sendText" as const,
    sessionId: "sess-1",
    clientId: "client-1",
    payload: { text: "hi", ...payloadExtra },
  };
}

describe("连接门面人类身份盖印（multi-user-principal）", () => {
  it("sendText 缺 systemStatus：按连接 principal 盖印 {sender:user, userId, userRole}", async () => {
    const { base, sendConversationCommandV4 } = makeBase();
    const { service } = createStepvokeAgentConnectionScope(base, {
      connectionId: "conn-1",
      clientMode: "desktop-continuous",
      principal: { personId: "owner", role: "owner" },
    });
    await handshake(service);
    await service.sendConversationCommandV4({
      workspacePath: "E:/ws",
      envelope: sendTextEnvelope(),
    });
    const forwarded = sendConversationCommandV4.mock.calls[0]?.[0] as {
      envelope: { payload: { systemStatus?: Record<string, unknown> } };
    };
    expect(forwarded.envelope.payload.systemStatus).toEqual({
      sender: "user",
      userId: "owner",
      userRole: "owner",
    });
  });

  it("sendText 已带 systemStatus（agent 投递/触发器）：原样保留不覆盖", async () => {
    const { base, sendConversationCommandV4 } = makeSendTextOnlyBase();
    const { service } = createStepvokeAgentConnectionScope(
      base,
      {
        connectionId: "conn-1",
        clientMode: "desktop-continuous",
        principal: { personId: "owner", role: "owner" },
      },
    );
    await handshake(service);
    await service.sendConversationCommandV4({
      workspacePath: "E:/ws",
      envelope: sendTextEnvelope({ systemStatus: { sender: "master", fromSessionId: "s0" } }),
    });
    const forwarded = sendConversationCommandV4.mock.calls[0]?.[0] as {
      envelope: { payload: { systemStatus?: Record<string, unknown> } };
    };
    expect(forwarded.envelope.payload.systemStatus).toEqual({
      sender: "master",
      fromSessionId: "s0",
    });
  });

  it("createSession.firstInput：盖印进首输入；无 firstInput 不动", async () => {
    const { base, sendConversationCommandV4 } = makeSendTextOnlyBase();
    const { service } = createStepvokeAgentConnectionScope(
      base,
      {
        connectionId: "conn-1",
        clientMode: "desktop-continuous",
        principal: { personId: "m-1", role: "member" as const },
      },
    );
    await handshake(service);
    await service.sendConversationCommandV4({
      workspacePath: "E:/ws",
      envelope: {
        type: "createSession" as const,
        clientId: "client-1",
        payload: { workspaceId: "E:/ws", firstInput: { text: "你好" } },
      },
    });
    const forwarded = sendConversationCommandV4.mock.calls[0]?.[0] as {
      envelope: { payload: { firstInput?: { systemStatus?: Record<string, unknown> } } };
    };
    expect(forwarded.envelope.payload.firstInput?.systemStatus).toEqual({
      sender: "user",
      userId: "m-1",
      userRole: "member",
    });

    await service.sendConversationCommandV4({
      workspacePath: "E:/ws",
      envelope: {
        type: "createSession" as const,
        clientId: "client-1",
        payload: { workspaceId: "E:/ws" },
      },
    });
    const second = sendConversationCommandV4.mock.calls[1]?.[0] as {
      envelope: { payload: { firstInput?: unknown } };
    };
    expect(second.envelope.payload).not.toHaveProperty("firstInput");
  });

  it("无 principal（独立 server 共享令牌）：不盖印，行为与旧版一致", async () => {
    const { base, sendConversationCommandV4 } = makeSendTextOnlyBase();
    const { service } = createStepvokeAgentConnectionScope(
      base,
      { connectionId: "conn-1", clientMode: "desktop-continuous" },
    );
    await handshake(service);
    await service.sendConversationCommandV4({
      workspacePath: "E:/ws",
      envelope: sendTextEnvelope(),
    });
    const forwarded = sendConversationCommandV4.mock.calls[0]?.[0] as {
      envelope: { payload: Record<string, unknown> };
    };
    expect(forwarded.envelope.payload).not.toHaveProperty("systemStatus");
  });

  it("客户端伪造 principal/systemStatus：顶层 principal 被清除，agent 投递 systemStatus 不被改成 user 盖印", async () => {
    const { base, sendConversationCommandV4 } = makeSendTextOnlyBase();
    const { service } = createStepvokeAgentConnectionScope(
      base,
      {
        connectionId: "conn-1",
        clientMode: "desktop-continuous",
        principal: { personId: "owner", role: "owner" },
      },
    );
    await handshake(service);
    await service.sendConversationCommandV4({
      workspacePath: "E:/ws",
      // 客户端伪造顶层 principal + 伪装 sender=user 的 systemStatus：systemStatus 一经
      // 在场即按 agent 投递原样保留（不可覆盖），顶层 principal 被 withTrustedConnection 清除。
      principal: { personId: "fake", role: "owner" as const },
      envelope: sendTextEnvelope({ systemStatus: { sender: "user" } }),
    });
    const forwarded = sendConversationCommandV4.mock.calls[0]?.[0] as Record<string, unknown> & {
      envelope: { payload: { systemStatus?: Record<string, unknown> } };
    };
    expect(forwarded).not.toHaveProperty("principal");
    expect(forwarded.envelope.payload.systemStatus).toEqual({ sender: "user" });
  });
});


// 成员复用转发冷会话就绪前置（2026-12-16 真机回归，specs/multi-user.md §12.18）：
// 复用目标可能是已持久化但本轮 CLI 未驻留的冷会话（CLI 重启后成员首次发送），直接转发
// sendText 会被 inbox 判 proto.sessionNotFound——门面转发前必须先 ensureSessionReady
//（幂等拉起；CLI 侧 prepareDecision 不能兜底：child 会话要保持 sessionNotFound 拒绝语义）。
describe("连接门面成员复用转发就绪前置（multi-user §12.18）", () => {
  function makeMemberBase() {
    const ensureSessionReady = vi.fn(async () => undefined);
    const sendConversationCommandV4 = vi.fn(async () => ({
      status: "accepted" as const,
      revisionAtDecision: 0,
      result: { type: "inputAccepted" as const, delivery: "startNow" as const, inputId: "in-1" },
    }));
    const base = {
      helloConversationV4: vi.fn(async () => ({
        kind: "hello" as const,
        protocolVersion: V4_WIRE_PROTOCOL_VERSION,
        connectionId: "conn-1",
        clientMode: "desktop-continuous" as const,
        deliveryProfile: "continuous" as const,
        serverTime: Date.now(),
        capabilities: {},
        auth: {},
      })),
      initializeConversationV4: vi.fn(async () => undefined),
      ensureSessionReady,
      sendConversationCommandV4,
    };
    return {
      base: base as unknown as IStepvokeAgentService,
      ensureSessionReady,
      sendConversationCommandV4,
    };
  }

  it("targetWorkerId 复用转发：先 ensureSessionReady 再 sendText，ACK 合成 createSession 形状", async () => {
    const { base, ensureSessionReady, sendConversationCommandV4 } = makeMemberBase();
    const { service } = createStepvokeAgentConnectionScope(
      base,
      {
        connectionId: "conn-1",
        clientMode: "desktop-continuous",
        principal: { personId: "m-1a2b3c4d", role: "member" as const },
      },
      {
        ensureMemberWorkerSession: async () => ({ sessionId: "sess-reused", created: true }),
      },
    );
    await handshake(service);
    const ack = await service.sendConversationCommandV4({
      workspacePath: "E:/ws",
      envelope: {
        type: "createSession" as const,
        sessionId: null,
        clientId: "client-1",
        payload: {
          workspaceId: "E:/ws",
          targetWorkerId: "wkr-1",
          firstInput: { text: "你好，看下你的pwd路径" },
        },
      },
    });
    expect(ensureSessionReady).toHaveBeenCalledTimes(1);
    expect(ensureSessionReady.mock.calls[0]?.[0]).toMatchObject({
      workspacePath: "E:/ws",
      sessionId: "sess-reused",
    });
    // 就绪前置必须先于 sendText 转发（冷会话不先拉起就会被 inbox 拒 sessionNotFound）。
    expect(ensureSessionReady.mock.invocationCallOrder[0]).toBeLessThan(
      sendConversationCommandV4.mock.invocationCallOrder[0] ?? Number.MAX_SAFE_INTEGER,
    );
    const forwarded = sendConversationCommandV4.mock.calls[0]?.[0] as {
      envelope: { type: string; sessionId: string; payload: { text: string } };
    };
    expect(forwarded.envelope).toMatchObject({
      type: "sendText",
      sessionId: "sess-reused",
    });
    expect(forwarded.envelope.payload.text).toBe("你好，看下你的pwd路径");
    expect(ack.result).toMatchObject({ type: "createSession", sessionId: "sess-reused" });
  });

  it("就绪失败原样抛出：不转发 sendText，成员看到结构化错误", async () => {
    const { base, ensureSessionReady, sendConversationCommandV4 } = makeMemberBase();
    ensureSessionReady.mockRejectedValue(new Error("fault.subscribe.resumeFailed"));
    const { service } = createStepvokeAgentConnectionScope(
      base,
      {
        connectionId: "conn-1",
        clientMode: "desktop-continuous",
        principal: { personId: "m-1a2b3c4d", role: "member" as const },
      },
      {
        ensureMemberWorkerSession: async () => ({ sessionId: "sess-reused", created: true }),
      },
    );
    await handshake(service);
    await expect(
      service.sendConversationCommandV4({
        workspacePath: "E:/ws",
        envelope: {
          type: "createSession" as const,
          sessionId: null,
          clientId: "client-1",
          payload: {
            workspaceId: "E:/ws",
            targetWorkerId: "wkr-1",
            firstInput: { text: "hi" },
          },
        },
      }),
    ).rejects.toThrow("fault.subscribe.resumeFailed");
    expect(sendConversationCommandV4).not.toHaveBeenCalled();
  });

  // 成员用户代理会话恒新建（2026-12-17 用户裁决「成员行为与主用户完全一致，新建会话
  // 就是新建会话」，specs/multi-user.md §8.2 裁决 4）：UA 组新建对话（无 targetWorkerId）
  // 经目录服务恒新建，不再路由复用旧 UA 会话（复用让新消息静默落旧会话，真机被纠正——
  // 与 worker 恒新建同一裁决逻辑）。
  it("UA 组新建对话：走 createMemberPartnerSession 恒新建（不复用），ACK 合成 createSession 形状", async () => {
    const { base, ensureSessionReady, sendConversationCommandV4 } = makeMemberBase();
    const createMemberPartnerSession = vi.fn(async () => ({ sessionId: "sess-ua-new" }));
    const { service } = createStepvokeAgentConnectionScope(
      base,
      {
        connectionId: "conn-1",
        clientMode: "desktop-continuous",
        principal: { personId: "m-1a2b3c4d", role: "member" as const },
      },
      {
        resolvePartnerSessionIdentity: async () => ({
          personId: "m-1a2b3c4d",
          partnerName: "Test1",
          existingSessionId: "sess-ua-old",
        }),
        createMemberPartnerSession,
      },
    );
    await handshake(service);
    const ack = await service.sendConversationCommandV4({
      workspacePath: "E:/ws",
      envelope: {
        type: "createSession" as const,
        sessionId: null,
        clientId: "client-1",
        payload: {
          workspaceId: "E:/ws",
          firstInput: { text: "查看当前工作目录路径" },
        },
      },
    });
    // 恒新建：目录服务被调（即使存在旧 UA 会话 sess-ua-old 也不复用）。
    expect(createMemberPartnerSession).toHaveBeenCalledWith(
      expect.objectContaining({ workspacePath: "E:/ws", personId: "m-1a2b3c4d" }),
    );
    expect(ensureSessionReady).toHaveBeenCalledTimes(1);
    expect(ensureSessionReady.mock.calls[0]?.[0]).toMatchObject({
      workspacePath: "E:/ws",
      sessionId: "sess-ua-new",
    });
    const forwarded = sendConversationCommandV4.mock.calls[0]?.[0] as {
      envelope: { type: string; sessionId: string };
    };
    expect(forwarded.envelope).toMatchObject({ type: "sendText", sessionId: "sess-ua-new" });
    expect(ack.result).toMatchObject({ type: "createSession", sessionId: "sess-ua-new" });
  });
});
