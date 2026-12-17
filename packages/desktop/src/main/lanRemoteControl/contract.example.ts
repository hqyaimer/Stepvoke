/**
 * desktop-lan-remote-control 标准调用示例：agent 靠模仿写代码，这里放的就是该模仿的那份。
 */
import { createLanRemoteControlController } from "./lanRemoteControlController.js";

export function exampleDesktopLanRemoteControl(): void {
  // main index.ts 的实际装配形态：控制器随应用启动，设置开关驱动启停。
  const controller = createLanRemoteControlController({
    loadCredential: (_key) => Promise.resolve(null),
    saveCredential: () => Promise.resolve(),
    // 多用户成员注册表（specs/multi-user.md §4）：名单落 AppSettings，token 落 credential。
    loadSettings: () => Promise.resolve({}),
    patchSettings: () => Promise.resolve(),
    logger: { info: () => {}, warn: () => {}, error: () => {} },
    resourcesPath: process.resourcesPath,
    deviceMid: "mid",
    deviceName: "desktop",
    appVersion: "0.0.0",
  });
  void controller.initialize({ lanRemoteControlEnabled: true });
  // manager 注入分支在 isLanModeActive() 时取本地 endpointUrls（device 走 loopback）。
  void controller.buildEndpointUrls("0.0.0.0").then((urls) => {
    void urls;
  });
}
