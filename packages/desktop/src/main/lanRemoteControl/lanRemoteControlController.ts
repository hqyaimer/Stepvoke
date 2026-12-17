import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  buildStepvokeEndpointUrls,
  buildWebRemoteControlExternalQrUrl,
  type LanRemoteControlPerson,
  type LanRemoteControlStatus,
  type StepvokeEndpointUrls,
} from "@stepvoke/shared";
import {
  LAN_REMOTE_CONTROL_DEFAULT_PORT,
  LAN_REMOTE_CONTROL_STATIC_DIR,
  type LanRemoteControlPrincipal,
  type LanRemoteControlServer,
  type LanRemoteControlServerStatus,
} from "./contract.js";
import {
  buildLanRemoteControlPersonUrl,
  createLanRemoteControlPersonsStore,
} from "./lanRemoteControlPersons.js";
import { createLanRemoteControlServer, deriveLanDeviceSid } from "./lanRemoteControlServer.js";
import { createPairingCodeStore } from "./pairingCodeStore.js";

/**
 * LAN 远控装配层（spec docs/web-remote-control/lan-remote-control.md §4）。
 *
 * 生命周期 = 应用进程 × `lanRemoteControlEnabled` 设置开关：
 * - 启动时按设置拉起服务器；开关切换启停。
 * - manager 注入分支读取 `isLanModeActive()`：激活时 getLogin 返回合成身份、
 *   getEndpointUrls 返回本地 URL（device 链路走 loopback，手机二维码走 LAN IP + 配对码）。
 * - 开关关闭时由 main 负责 stop 全部远控 runtime 并清除"上次启用目标"。
 */

export interface LanRemoteControlSettings {
  lanRemoteControlEnabled?: boolean;
  lanRemoteControlPort?: number;
}

export interface LanRemoteControlController {
  initialize(settings: LanRemoteControlSettings): Promise<void>;
  applySettings(settings: LanRemoteControlSettings): Promise<void>;
  rotatePairingCode(): Promise<string>;
  getPairingCode(): Promise<string | undefined>;
  isLanModeActive(): boolean;
  getServerStatus(): LanRemoteControlServerStatus;
  /** LAN 激活时返回 manager 注入用的本地 endpointUrls；未激活返回 undefined。 */
  buildEndpointUrls(appVersion: string): Promise<StepvokeEndpointUrls | undefined>;
  /** 设置页/弹窗展示用状态（含可收藏链接）。 */
  buildLanRemoteControlStatus(enabled: boolean): Promise<LanRemoteControlStatus>;
  /** 成员注册表（2026-12-11 批 2，specs/multi-user.md §4）：列表不含 token；带项目访问白名单。 */
  listPersons(): Promise<(LanRemoteControlPerson & { allowedProjectPaths?: string[] })[]>;
  /** 创建成员，返回带 token 一次（拼专属链接）；token 不再出现在任何查询里。 */
  createPerson(displayName: string): Promise<LanRemoteControlPerson & { token: string }>;
  /** 启停（吊销）：停用后该成员 token 立即失效。 */
  setPersonDisabled(personId: string, disabled: boolean): Promise<void>;
  /**
   * 写成员项目访问白名单（2026-12-12，specs/multi-user.md §5.6）；空数组 = 清空访问。
   * 值 = 项目主目录 path（勾选 UI 数据源 = projectService.readProjects，同源项目库）。
   */
  setPersonProjectAccess(personId: string, projectPaths: string[]): Promise<void>;
  /** 按人读当前白名单（§5.6 即时生效：manager 现查缓存的数据源）；无条目返回 undefined。 */
  getPersonProjectAccess(personId: string): Promise<string[] | undefined>;
  /** 改成员显示名（2026-12-12「编辑成员」弹窗）：归属链全按 personId，只动展示面。 */
  setPersonDisplayName(personId: string, displayName: string): Promise<void>;
  /** 成员专属链接（机主链接同形状：?sid=&pair=）；服务器未运行或缺 LAN IP 时缺省。 */
  buildPersonConnectUrl(personId: string, token: string): Promise<string | undefined>;
  /** 按已存 token 拼成员链接（列表行「复制链接」用）；成员不存在/服务器未运行返回 undefined。 */
  buildStoredPersonConnectUrl(personId: string): Promise<string | undefined>;
  /** terminal 连接主体反查（manager 建 attachment 时注入盖印链）。 */
  getTerminalPrincipal(deviceSid: string): LanRemoteControlPrincipal | undefined;
  dispose(): Promise<void>;
}

export interface LanRemoteControlControllerOptions {
  /** 凭据读写（main 进程 credential service），配对码不落 AppSettings（spec §1.2）。 */
  loadCredential(key: string): Promise<string | null>;
  saveCredential(key: string, value: string): Promise<void>;
  /** 成员注册表读写（AppSettings）；与凭据同注入，成员 token 落 credential。 */
  loadSettings: () => Promise<{
    lanRemoteControlPersons?: LanRemoteControlPerson[];
    /** 项目访问白名单（2026-12-12，specs/multi-user.md §5.6）：personId → 主目录 path 列表。 */
    lanRemoteControlPersonProjectAccess?: Record<string, string[]>;
  }>;
  patchSettings: (patch: {
    lanRemoteControlPersons?: LanRemoteControlPerson[];
    lanRemoteControlPersonProjectAccess?: Record<string, string[]>;
  }) => Promise<void>;
  logger: {
    info: (...args: unknown[]) => void;
    warn: (...args: unknown[]) => void;
    error: (...args: unknown[]) => void;
  };
  /** 打包态 resources 目录（process.resourcesPath）；dev 态由解析器回退仓库路径。 */
  resourcesPath?: string | undefined;
  /** 设备标识三元组：二维码/收藏链接的 sid/mid/name 派生来源（与 manager 注入一致）。 */
  deviceMid: string;
  deviceName: string;
  appVersion: string;
}

/**
 * 手机页静态根解析（spec §3）：env 覆盖 → 打包态 resources/remote-frontend →
 * 开发态仓库 packages/desktop/build/remote-frontend。
 */
export function resolveLanRemoteControlStaticRoot(
  resourcesPath?: string | undefined,
): string | undefined {
  const envOverride = process.env["STEPVOKE_LAN_REMOTE_STATIC_ROOT"]?.trim();
  if (envOverride) return resolve(envOverride);
  if (resourcesPath) {
    const packaged = join(resourcesPath, LAN_REMOTE_CONTROL_STATIC_DIR);
    if (existsSync(packaged)) return packaged;
  }
  // 本文件位于 packages/desktop/src/main/lanRemoteControl/，开发态产物在其 ../../build/。
  const devPath = resolve(import.meta.dirname, "../../build/remote-frontend");
  return existsSync(devPath) ? devPath : undefined;
}

export function createLanRemoteControlController(
  options: LanRemoteControlControllerOptions,
): LanRemoteControlController {
  const pairingCodeStore = createPairingCodeStore({
    load: options.loadCredential,
    save: options.saveCredential,
  });
  const personsStore = createLanRemoteControlPersonsStore({
    loadSettings: options.loadSettings,
    patchSettings: options.patchSettings,
    loadCredential: options.loadCredential,
    saveCredential: options.saveCredential,
  });
  let server: LanRemoteControlServer | undefined;
  let activePort: number | undefined;
  let preferredPort = LAN_REMOTE_CONTROL_DEFAULT_PORT;
  let startedThisRun = false;

  async function ensureServer(): Promise<LanRemoteControlServer> {
    server ??= createLanRemoteControlServer({
      preferredPort,
      staticRoot: resolveLanRemoteControlStaticRoot(options.resourcesPath),
      getPairingCode: () => pairingCodeStore.ensure(),
      // 多用户按人鉴权（specs/multi-user.md §5）：成员 token → 连接主体；disabled/未知
      // 由 store 返回 undefined（服务器按 401 收口 + 审计）。
      resolveMemberPrincipal: (credential) => personsStore.resolvePrincipalByCredential(credential),
      logger: options.logger,
    });
    return server;
  }

  async function startServer(): Promise<void> {
    if (startedThisRun) return;
    const instance = await ensureServer();
    const { port } = await instance.start();
    activePort = port;
    startedThisRun = true;
  }

  async function stopServer(): Promise<void> {
    if (!server) return;
    await server.stop();
    activePort = undefined;
    startedThisRun = false;
  }

  function resolvePreferredPort(port: number | undefined): number {
    return port && Number.isInteger(port) && port > 0 && port < 65536
      ? port
      : LAN_REMOTE_CONTROL_DEFAULT_PORT;
  }

  function buildLanQrRemoteUrl(pairingCode: string): string {
    // 手机页二维码/复制链接（用户裁决 2026-11-29）：服务绑定 0.0.0.0，链接统一用 127.0.0.1 展示，
    // 手机等其它设备由用户自行把 IP 段替换为本机局域网地址，不枚举多网卡候选。
    // buildWebRemoteControlExternalQrUrl 只覆盖已知参数并清除 hash/t，pair 参数原样保留。
    const baseUrl = `http://127.0.0.1:${activePort}/remote/v4?pair=${encodeURIComponent(pairingCode)}`;
    return buildWebRemoteControlExternalQrUrl({
      baseUrl,
      deviceSid: deriveLanDeviceSid(options.deviceMid),
      deviceMid: options.deviceMid,
      deviceName: options.deviceName,
      appVersion: options.appVersion,
    });
  }

  return {
    async initialize(settings) {
      preferredPort = resolvePreferredPort(settings.lanRemoteControlPort);
      if (!settings.lanRemoteControlEnabled) return;
      // 启动期失败不阻塞应用：记录错误，设置页状态卡可见，用户可改端口重试。
      await startServer().catch((error) => {
        options.logger.error("[lan-remote-control] startup failed", error);
      });
    },

    async applySettings(settings) {
      const nextPort = resolvePreferredPort(settings.lanRemoteControlPort);
      const portChanged = nextPort !== preferredPort;
      preferredPort = nextPort;
      if (!settings.lanRemoteControlEnabled) {
        await stopServer();
        return;
      }
      if (!startedThisRun) {
        await startServer().catch((error) => {
          options.logger.warn("[lan-remote-control] enable failed", error);
        });
        return;
      }
      if (portChanged) {
        // 端口热改：重启监听；manager 侧 origin 变化会触发既有身份失效路径。
        await stopServer();
        await startServer().catch((error) => {
          options.logger.warn("[lan-remote-control] port change restart failed", error);
        });
      }
    },

    async rotatePairingCode() {
      return pairingCodeStore.rotate();
    },

    async getPairingCode() {
      return pairingCodeStore.ensure();
    },

    isLanModeActive() {
      return startedThisRun;
    },

    getServerStatus(): LanRemoteControlServerStatus {
      return server?.getStatus() ?? { running: false, lanAddresses: [] };
    },

    async buildEndpointUrls(appVersion: string): Promise<StepvokeEndpointUrls | undefined> {
      if (!startedThisRun || activePort === undefined) return undefined;
      // device 链路（HTTP 注册/token + WS）固定 loopback；二维码/链接按用户裁决统一 127.0.0.1。
      const loopbackUrls = buildStepvokeEndpointUrls(`http://127.0.0.1:${activePort}`, {
        appVersion,
      });
      const pairingCode = await pairingCodeStore.ensure();
      return {
        ...loopbackUrls,
        // origin/relayWsUrl 保持 loopback（桌面自己连），仅 remoteUrl 是对外展示链接。
        remoteUrl: buildLanQrRemoteUrl(pairingCode),
      };
    },

    /** 设置页/弹窗展示用状态：服务器监听信息 + 可收藏链接（含确定性 sid 与配对码）。 */
    async buildLanRemoteControlStatus(enabled: boolean) {
      const serverStatus = this.getServerStatus();
      if (!serverStatus.running) {
        return {
          enabled,
          running: false,
          lanAddresses: serverStatus.lanAddresses,
        };
      }
      const pairingCode = await pairingCodeStore.ensure();
      return {
        enabled,
        running: true,
        ...(serverStatus.port !== undefined ? { port: serverStatus.port } : {}),
        lanAddresses: serverStatus.lanAddresses,
        connectUrl: buildLanQrRemoteUrl(pairingCode),
      };
    },

    async dispose() {
      await stopServer();
    },

    async listPersons() {
      // 项目访问白名单随行返回（specs/multi-user.md §5.6）：设置页勾选列表的回显数据。
      const [persons, projectAccess] = await Promise.all([
        personsStore.list(),
        personsStore.getProjectAccess(),
      ]);
      return persons.map((person) => {
        const allowedProjectPaths = projectAccess[person.personId];
        return Array.isArray(allowedProjectPaths) && allowedProjectPaths.length > 0
          ? { ...person, allowedProjectPaths }
          : person;
      });
    },

    async createPerson(displayName) {
      const person = await personsStore.create(displayName);
      return { ...person, token: person.token };
    },

    async setPersonDisabled(personId, disabled) {
      await personsStore.setDisabled(personId, disabled);
    },

    async setPersonProjectAccess(personId, projectPaths) {
      await personsStore.setProjectAccess(personId, projectPaths);
    },

    async getPersonProjectAccess(personId) {
      const access = await personsStore.getProjectAccess();
      return access[personId];
    },

    async setPersonDisplayName(personId, displayName) {
      await personsStore.setDisplayName(personId, displayName);
    },

    async buildPersonConnectUrl(personId, token) {
      if (!startedThisRun || activePort === undefined) return undefined;
      // 成员链接与机主链接同形状（?sid=&pair=）；sid 按人派生防互踢。
      // 展示用 127.0.0.1（用户裁决 2026-11-29：其它设备自行替换 IP 段）。
      return buildLanRemoteControlPersonUrl(`http://127.0.0.1:${activePort}`, token, personId);
    },

    async buildStoredPersonConnectUrl(personId) {
      const token = await personsStore.getPersonToken(personId);
      if (!token) return undefined;
      return this.buildPersonConnectUrl(personId, token);
    },

    getTerminalPrincipal(deviceSid) {
      return server?.getTerminalPrincipal(deviceSid);
    },
  };
}
