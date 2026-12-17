import { describe, expect, it } from "vitest";
import type {
  WebRemoteControlAppPayload,
  WebRemoteControlWorkspaceTarget,
} from "@stepvoke/shared";
import type { WebRemoteControlDeviceTransportOptions } from "#src/main/web-remote-relay/index.js";
import { createWebRemoteControlManager } from "#src/main/webRemoteControlManager.js";

/**
 * LAN 成员 device 会话工程测试（2026-12-11 真机修复，specs/multi-user.md §5.2）：
 * 成员专属链接的 sid（lan-u-<personId>）需要自己的 device 连接才能在 relay 配对成功。
 * 契约：按启用成员对账建连/吊销停连、host 面调用落宿主窗口、成员 principal 反查注入、
 * attachment 释放按成员隔离（disposalKey）、成员状态不上报弹窗、不认领 host 终端 owner。
 */

type ManagerDeps = Parameters<typeof createWebRemoteControlManager>[0];

const MEMBER_SID = "lan-u-m-11111111";
const MEMBER_PRINCIPAL = { personId: "m-11111111", role: "member" as const, displayName: "甲" };
const HOST_WINDOW_ID = 42;

interface CapturedTransport {
  options: WebRemoteControlDeviceTransportOptions;
  sent: Array<Record<string, unknown>>;
  disposed: boolean;
}

function createFakePort() {
  const listeners = new Set<(event: { data: unknown }) => void>();
  const posted: unknown[] = [];
  // wrapElectronPort 走 Electron MessagePortMain 的 on/off（非 DOM addEventListener）。
  return {
    posted,
    on: (_type: "message", listener: (event: { data: unknown }) => void) => {
      listeners.add(listener);
    },
    off: (_type: "message", listener: (event: { data: unknown }) => void) => {
      listeners.delete(listener);
    },
    postMessage: (data: unknown) => {
      posted.push(data);
    },
    start: () => {},
    close: () => {},
  };
}

function createHarness() {
  const transports: CapturedTransport[] = [];
  const statusCalls: Array<{ windowId: number; status: string }> = [];
  const attachCalls: Array<{ windowId: number; context: Record<string, unknown> }> = [];
  const hostPorts: ReturnType<typeof createFakePort>[] = [];
  const setTerminalOwnerCalls: Array<{ windowId: number; ownerId: string | null }> = [];
  const disposedAttachmentWindows: number[] = [];
  // 成员项目访问白名单（specs/multi-user.md §5.6）：principal 固化值（连接时快照）与
  // 现查加载器返回值（当前配置）分开模拟——即时收回用例只改现查值。
  let memberAllowedProjectPaths: string[] | undefined;
  let memberLiveAllowedProjectPaths: string[] | undefined;

  const deps = {
    relayWsUrl: "ws://127.0.0.1:1/relay",
    mobileRemoteControlUrl: "http://127.0.0.1:1/remote/v4",
    deviceMid: "mid-test",
    deviceName: "desktop-test",
    appVersion: "0.0.0-test",
    getLogin: async () => ({ userId: "lan", jwt: "pair-code" }),
    deviceStorage: {
      load: async () => undefined,
      save: async () => {},
      clear: async () => {},
      clearLegacy: async () => {},
    },
    startupRestoreStorageProvider: {
      load: async () => undefined,
      save: async () => {},
      clear: async () => {},
    },
    featureGate: { isEnabled: () => true, assertEnabled: () => {} },
    logger: {
      info: (...args: unknown[]) => console.log("[manager-info]", ...args),
      warn: (...args: unknown[]) => console.log("[manager-warn]", ...args),
      error: (...args: unknown[]) => console.log("[manager-error]", ...args),
    },
    // 成员会话路径不触达 platform methods；误触达即测试失败。
    platformHandlers: new Proxy(
      {},
      {
        get: (_target, key) =>
          async () => {
            throw new Error(`unexpected platform method: ${String(key)}`);
          },
      },
    ),
    reconnectWorkspace: async () => {},
    attachWorkspaceHost: async (windowId: number, context: Record<string, unknown>) => {
      attachCalls.push({ windowId, context });
      const port = createFakePort();
      hostPorts.push(port);
      return {
        entryId: `desktop-host:${windowId}`,
        attachmentId: `attachment-${attachCalls.length}`,
        process: {},
        port,
      };
    },
    setTerminalOwner: (windowId: number, ownerId: string | null) => {
      setTerminalOwnerCalls.push({ windowId, ownerId });
    },
    releaseWorkspaceHostAttachment: () => {},
    disposeWorkspaceHostAttachmentsForWindow: (windowId: number) => {
      disposedAttachmentWindows.push(windowId);
    },
    disposeWorkspaceHostAttachmentsForRemoteSession: () => {},
    createDeviceTransport: (options: WebRemoteControlDeviceTransportOptions) => {
      const record: CapturedTransport = { options, sent: [], disposed: false };
      transports.push(record);
      return {
        start: () => {},
        sendPayload: (payload: WebRemoteControlAppPayload) => {
          record.sent.push(payload as Record<string, unknown>);
          return true;
        },
        sendPayloadResult: (payload: WebRemoteControlAppPayload) => {
          record.sent.push(payload as Record<string, unknown>);
          return { kind: "sent" as const, bytes: 2 };
        },
        measurePayloadBytes: () => 16,
        dispose: () => {
          record.disposed = true;
        },
      };
    },
    getEndpointUrls: async () => undefined,
    getTerminalPrincipal: (deviceSid: string) =>
      deviceSid === MEMBER_SID
        ? {
            ...MEMBER_PRINCIPAL,
            ...(memberAllowedProjectPaths ? { allowedProjectPaths: [...memberAllowedProjectPaths] } : {}),
          }
        : { personId: "owner", role: "owner" as const },
    // 现查加载器（§5.6 即时生效）：manager 同步缓存的数据源；undefined = 该人无条目（fail-closed）。
    loadLanMemberAllowedProjectPaths: async (personId: string) =>
      personId === MEMBER_PRINCIPAL.personId ? memberLiveAllowedProjectPaths : undefined,
    getLanMemberHostWindowId: () => HOST_WINDOW_ID,
    onStatusChanged: (windowId: number, status: { status: string }) => {
      statusCalls.push({ windowId, status: status.status });
    },
  } as unknown as ManagerDeps;

  const manager = createWebRemoteControlManager(deps);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 25));
  return {
    manager,
    transports,
    statusCalls,
    attachCalls,
    hostPorts,
    setTerminalOwnerCalls,
    disposedAttachmentWindows,
    setMemberAllowedProjectPaths: (paths: string[] | undefined) => {
      memberAllowedProjectPaths = paths;
      memberLiveAllowedProjectPaths = paths;
    },
    // 只改现查值（模拟 principal 固化值尚未刷新的已连接成员）。
    setMemberLiveAllowedProjectPaths: (paths: string[] | undefined) => {
      memberLiveAllowedProjectPaths = paths;
    },
    settle,
  };
}

function sentOf(
  transport: CapturedTransport,
  stepvokeType: string,
): Record<string, unknown> | undefined {
  return transport.sent.find((payload) => payload.stepvoke_type === stepvokeType);
}

describe("webRemoteControlManager LAN 成员会话", () => {
  it("按启用成员对账：一人一条 device 会话（sid 固定）、重复 sync 幂等、吊销即停", async () => {
    const h = createHarness();
    h.manager.syncLanMemberSessions([
      { deviceSid: MEMBER_SID, displayName: "甲" },
      { deviceSid: "lan-u-m-22222222", displayName: "乙" },
    ]);
    await h.settle();
    expect(h.transports.length).toBe(2);
    const sids = await Promise.all(
      h.transports.map((transport) => transport.options.resolveDeviceSid!(null as never, false)),
    );
    expect([...sids].sort()).toEqual([MEMBER_SID, "lan-u-m-22222222"]);

    // 幂等：已存在的成员不重复建连；缺席成员吊销停止。
    h.manager.syncLanMemberSessions([{ deviceSid: MEMBER_SID, displayName: "甲" }]);
    await h.settle();
    expect(h.transports.length).toBe(2);
    expect(h.transports[1]!.disposed).toBe(true);
    // 吊销按成员 synthetic id 释放 attachment（绝不能落到宿主窗口的机主 attachment）。
    expect(h.disposedAttachmentWindows.length).toBeGreaterThan(0);
    expect(h.disposedAttachmentWindows.every((id) => id < 0)).toBe(true);
    // 成员会话状态不上报弹窗。
    expect(h.statusCalls).toEqual([]);
  });

  it("成员 bootstrap：principal 按成员 sid 反查、工作区快照读宿主窗口、本地 claim 不进 host 槽位", async () => {
    const h = createHarness();
    h.setMemberAllowedProjectPaths(["E:/proj-a"]);
    h.manager.syncLanMemberSessions([{ deviceSid: MEMBER_SID, displayName: "甲" }]);
    await h.settle();
    const transport = h.transports[0]!;
    h.manager.syncAvailableWorkspaces(HOST_WINDOW_ID, [
      {
        workspacePath: "E:/proj-a",
        label: "proj-a",
        kind: "local",
      } as WebRemoteControlWorkspaceTarget,
    ]);
    transport.options.onPayload({
      terminalClientSessionId: "page-1",
      stepvoke_type: "bootstrap-request",
      requestId: "r1",
    } as WebRemoteControlAppPayload);

    const response = sentOf(transport, "bootstrap-response");
    expect(response).toBeTruthy();
    const result = response!.result as {
      principal?: typeof MEMBER_PRINCIPAL;
      workspaces: Array<{ workspacePath: string }>;
    };
    // principal 回页面时携带项目访问白名单（specs/multi-user.md §5.6；页面侧 wire schema
    // 剥掉白名单——页面不是执法面，服务端才是）。
    expect(result.principal).toEqual({ ...MEMBER_PRINCIPAL, allowedProjectPaths: ["E:/proj-a"] });
    expect(result.workspaces.map((workspace) => workspace.workspacePath)).toEqual(["E:/proj-a"]);
    // 成员不向 host 终端 owner 槽位发消息（机主槽位不被成员连接打扰）。
    expect(h.setTerminalOwnerCalls).toEqual([]);
  });

  it("成员 bridge-open：attachment 落宿主窗口、带成员 principal 与 disposalKey；吊销后按成员释放", async () => {
    const h = createHarness();
    h.setMemberAllowedProjectPaths(["E:/proj-a"]);
    h.manager.syncLanMemberSessions([{ deviceSid: MEMBER_SID, displayName: "甲" }]);
    await h.settle();
    const transport = h.transports[0]!;
    h.manager.syncAvailableWorkspaces(HOST_WINDOW_ID, [
      {
        workspacePath: "E:/proj-a",
        label: "proj-a",
        kind: "local",
      } as WebRemoteControlWorkspaceTarget,
    ]);
    transport.options.onPayload({
      terminalClientSessionId: "page-1",
      stepvoke_type: "bootstrap-request",
      requestId: "r1",
    } as WebRemoteControlAppPayload);
    transport.options.onPayload({
      terminalClientSessionId: "page-1",
      stepvoke_type: "workspace-bridge-open",
      requestId: "r2",
      bridgeSessionId: "bridge-1",
      workspaceKey: "E:/proj-a",
    } as WebRemoteControlAppPayload);
    await h.settle();

    expect(h.attachCalls.length).toBe(1);
    expect(h.attachCalls[0]!.windowId).toBe(HOST_WINDOW_ID);
    expect(h.attachCalls[0]!.context.workspacePath).toBe("E:/proj-a");
    expect(h.attachCalls[0]!.context.principal).toEqual({
      ...MEMBER_PRINCIPAL,
      allowedProjectPaths: ["E:/proj-a"],
    });
    const disposalKey = h.attachCalls[0]!.context.disposalKey as number;
    expect(disposalKey).toBeLessThan(0);
    // attachment 不带 terminalOwnerId：host 按 attachment 生命周期回收成员终端。
    expect(h.attachCalls[0]!.context.terminalOwnerId).toBeUndefined();
    expect(sentOf(transport, "workspace-bridge-ready")).toBeTruthy();

    h.manager.syncLanMemberSessions([]);
    await h.settle();
    expect(transport.disposed).toBe(true);
    expect(h.disposedAttachmentWindows).toEqual([disposalKey]);
  });

  it("成员项目访问控制：工作区列表按白名单过滤（fail-closed），白名单外项目不可见", async () => {
    const h = createHarness();
    h.manager.syncLanMemberSessions([{ deviceSid: MEMBER_SID, displayName: "甲" }]);
    await h.settle();
    const transport = h.transports[0]!;
    const syncWorkspaces = () => {
      h.manager.syncAvailableWorkspaces(HOST_WINDOW_ID, [
        { workspacePath: "E:/proj-a", label: "proj-a", kind: "local" } as WebRemoteControlWorkspaceTarget,
        { workspacePath: "E:/proj-b", label: "proj-b", kind: "local" } as WebRemoteControlWorkspaceTarget,
      ]);
    };

    // 白名单未配置（fail-closed）：推送与 bootstrap 的工作区列表都为空。
    syncWorkspaces();
    transport.options.onPayload({
      terminalClientSessionId: "page-1",
      stepvoke_type: "bootstrap-request",
      requestId: "r1",
    } as WebRemoteControlAppPayload);
    const deniedPush = sentOf(transport, "workspace-list-updated")!.result as {
      workspaces: unknown[];
    };
    expect(deniedPush.workspaces).toEqual([]);
    const deniedBootstrap = sentOf(transport, "bootstrap-response")!.result as {
      workspaces: unknown[];
    };
    expect(deniedBootstrap.workspaces).toEqual([]);

    // 白名单含 proj-b：成员只见 proj-b（proj-a 不可见）；白名单外路径不进任何成员列表。
    h.setMemberAllowedProjectPaths(["E:/proj-b"]);
    await h.manager.refreshLanMemberProjectAccess(MEMBER_PRINCIPAL.personId);
    syncWorkspaces();
    const pushes = transport.sent.filter(
      (payload) => payload.stepvoke_type === "workspace-list-updated",
    );
    const latestPush = pushes[pushes.length - 1] as {
      result: { workspaces: Array<{ workspacePath: string }> };
    };
    expect(latestPush.result.workspaces.map((workspace) => workspace.workspacePath)).toEqual([
      "E:/proj-b",
    ]);
    transport.options.onPayload({
      terminalClientSessionId: "page-1",
      stepvoke_type: "bootstrap-request",
      requestId: "r2",
    } as WebRemoteControlAppPayload);
    const bootstrapResponses = transport.sent.filter(
      (payload) => payload.stepvoke_type === "bootstrap-response",
    );
    const latestBootstrap = bootstrapResponses[bootstrapResponses.length - 1] as {
      result: { workspaces: Array<{ workspacePath: string }> };
    };
    expect(latestBootstrap.result.workspaces.map((workspace) => workspace.workspacePath)).toEqual([
      "E:/proj-b",
    ]);
    expect(transport.disposed).toBe(false);
  });

  it("成员项目访问即时收回：bridge 降级踢出、rpc-frame 拒转发、列表重推（现查与固化分离）", async () => {
    const h = createHarness();
    h.setMemberAllowedProjectPaths(["E:/proj-a", "E:/proj-b"]);
    h.manager.syncLanMemberSessions([{ deviceSid: MEMBER_SID, displayName: "甲" }]);
    await h.settle();
    const transport = h.transports[0]!;
    h.manager.syncAvailableWorkspaces(HOST_WINDOW_ID, [
      { workspacePath: "E:/proj-a", label: "proj-a", kind: "local" } as WebRemoteControlWorkspaceTarget,
      { workspacePath: "E:/proj-b", label: "proj-b", kind: "local" } as WebRemoteControlWorkspaceTarget,
    ]);
    transport.options.onPayload({
      terminalClientSessionId: "page-1",
      stepvoke_type: "bootstrap-request",
      requestId: "r1",
    } as WebRemoteControlAppPayload);
    transport.options.onPayload({
      terminalClientSessionId: "page-1",
      stepvoke_type: "workspace-bridge-open",
      requestId: "r2",
      bridgeSessionId: "bridge-1",
      workspaceKey: "E:/proj-a",
    } as WebRemoteControlAppPayload);
    await h.settle();
    expect(h.attachCalls.length).toBe(1);
    expect(h.attachCalls[0]!.context.workspacePath).toBe("E:/proj-a");
    const hostPort = h.hostPorts[0]!;

    // 只改现查值（principal 固化值仍是 [proj-a, proj-b]——模拟已连接成员的旧身份），
    // 走 main 白名单写盘后的同一刷新入口。
    h.setMemberLiveAllowedProjectPaths([]);
    await h.manager.refreshLanMemberProjectAccess(MEMBER_PRINCIPAL.personId);

    // ① 进行中 bridge 立即降级：bridge-degraded 通知页面 + 成员 attachment 释放。
    expect(sentOf(transport, "bridge-degraded")).toBeTruthy();
    // ② 工作区列表强制重推：现查白名单为空 → 列表清空（不等重连）。
    const pushes = transport.sent.filter(
      (payload) => payload.stepvoke_type === "workspace-list-updated",
    );
    const latestPush = pushes[pushes.length - 1] as { result: { workspaces: unknown[] } };
    expect(latestPush.result.workspaces).toEqual([]);
    // ③ rpc-frame 每帧现查：降级后的帧不再转发到 host attachment。
    const postedBefore = hostPort.posted.length;
    transport.options.onPayload({
      terminalClientSessionId: "page-1",
      stepvoke_type: "rpc-frame",
      requestId: "r3",
      bridgeSessionId: "bridge-1",
    } as WebRemoteControlAppPayload);
    await h.settle();
    expect(hostPort.posted.length).toBe(postedBefore);
    // ④ 固化 principal 仍含 proj-b，但现查白名单为空 → bridge-open 被拒（workspace-bridge-error）。
    transport.options.onPayload({
      terminalClientSessionId: "page-1",
      stepvoke_type: "workspace-bridge-open",
      requestId: "r4",
      bridgeSessionId: "bridge-2",
      workspaceKey: "E:/proj-b",
    } as WebRemoteControlAppPayload);
    await h.settle();
    expect(sentOf(transport, "workspace-bridge-error")).toBeTruthy();
  });
});
