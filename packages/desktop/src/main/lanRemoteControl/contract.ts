import type { WebRemoteControlRelayV2Meta } from "@stepvoke/shared/web-remote-relay";

/**
 * LAN 局域网远控契约（正身 docs/web-remote-control/lan-remote-control.md）。
 *
 * LAN 模式复用上游 Relay V2 客户端栈；本模块是桌面 main 进程内的本地 mini-relay：
 * 只实现 spec §3 表格中的暴露面（手机页静态托管 + V2 HTTP 子集 + ws2 配对透传），
 * 不持有 task/session/workspace 业务状态。
 */

// 默认端口 29901（2026-12-12 真机修复）：首版拍板 43112 恰落在 Windows 保留端口段
// （本机 netsh excludedportrange 含 43055-43154，Hyper-V/WSL 动态排除），每次绑定
// EACCES 后回退随机端口，成员/手机链接随重启失效。29901 不在排除段且是用户既有
// 链接的端口；被占用时仍走既有临时端口回退。
export const LAN_REMOTE_CONTROL_DEFAULT_PORT = 29901;

/** token 签发有效期（秒），与 V2 契约一致。 */
export const LAN_REMOTE_CONTROL_TOKEN_TTL_SECONDS = 60;

/** HTTP body 上限：与 WS 单消息 1 MiB 对齐。 */
export const LAN_REMOTE_CONTROL_MAX_BODY_BYTES = 1_048_576;

/** 手机页随包产物目录名（electron-builder extraResources 目标）。 */
export const LAN_REMOTE_CONTROL_STATIC_DIR = "remote-frontend";

/** LAN 连接的人类主体（2026-12-11 批 2，specs/multi-user.md §5）：随 token 签发绑定。 */
export interface LanRemoteControlPrincipal {
  personId: string;
  role: "owner" | "member";
  displayName?: string;
  /**
   * 成员项目访问白名单（2026-12-12，specs/multi-user.md §5.6）：**项目主目录 path**
   * 列表（不用项目 id——两套 id 体系，path 是跨层共享键）。缺席/空 = 看不到任何
   * 项目（fail-closed）。随 token 反解从 AppSettings 读出并固化进连接主体；owner 不消费。
   */
  allowedProjectPaths?: string[];
}

export interface LanRemoteControlServerOptions {
  /** 首选端口；被占用时回退临时端口。 */
  preferredPort: number;
  /** 手机页静态根目录；缺失时启动失败（spec §3：不静默）。 */
  staticRoot?: string | undefined;
  /** 配对码读取方（credential 存储）；服务器不缓存明文以外的副本。 */
  getPairingCode: () => Promise<string | undefined>;
  /**
   * 成员凭据反解（2026-12-11 批 2）：terminal 出示的 Bearer 不是机主配对码时，按成员
   * token 反解连接主体；disabled/未知返回 undefined（按 401 收口 + 审计）。
   * 缺席（未注入）= 单机主模式，非配对码一律 401（行为与批 1 前一致）。
   */
  resolveMemberPrincipal?: (credential: string) => Promise<LanRemoteControlPrincipal | undefined>;
  logger: {
    info: (...args: unknown[]) => void;
    warn: (...args: unknown[]) => void;
    error: (...args: unknown[]) => void;
  };
}

export interface LanRemoteControlServerStatus {
  running: boolean;
  /** 实际监听端口（回退后与 preferredPort 不同）。 */
  port?: number;
  /** 可供手机访问的局域网 IPv4 候选（首选在前）。 */
  lanAddresses: string[];
}

export interface LanRemoteControlStartResult {
  port: number;
}

export interface LanRemoteControlServer {
  start(): Promise<LanRemoteControlStartResult>;
  stop(): Promise<void>;
  getStatus(): LanRemoteControlServerStatus;
  /**
   * 查询 terminal 连接的人类主体（2026-12-11 批 2）：按 auth_init 上报的 device_sid
   * 反查（token 换取时绑定的 principal）。main 在 workspace-bridge-open 建 attachment
   * 时据此注入连接 principal（host 盖印链的源头）；未知 sid 返回 undefined。
   */
  getTerminalPrincipal(deviceSid: string): LanRemoteControlPrincipal | undefined;
}

/** 手机 auth_init 上报的受控元数据，仅用于设备展示。 */
export type LanRemoteControlDeviceMeta = WebRemoteControlRelayV2Meta;
