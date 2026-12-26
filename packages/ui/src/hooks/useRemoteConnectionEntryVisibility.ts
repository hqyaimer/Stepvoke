import type { StepvokeEnv } from "@stepvoke/shared";

export function shouldShowRemoteConnectionEntry(params: {
  env: StepvokeEnv;
  isIntranet: boolean;
}): boolean {
  void params;
  return true;
}

export function useRemoteConnectionEntryVisibility(): boolean {
  // SSH 入口之前复用了 internal-only gate，生产态外网环境会被一并隐藏。
  // 但 SSH 是否可用取决于目标机器、网络链路和凭据，不应该依赖“当前客户端是否在内网”。
  // 远程连接是通用 SSH 能力，不应被已退役产品的内网策略门禁。
  // Stepvoke(2026-12-18): [prune-remote-devices] 0.0.8 批 2 设置页裁剪（用户裁决「远程设备
  // 新建项目时也去掉此项」）：远程设备/SSH 连接入口整体下线——本 hook 是全部入口的可见性
  // 总闸（composer「新建远程连接…」、新建项目设备下拉、远程历史入口），恒 false 一处断开。
  // 远程项目编辑/固定目录流（host/fixedFolder）不受影响；恢复入口时改回 true 即可。
  return false;
}
