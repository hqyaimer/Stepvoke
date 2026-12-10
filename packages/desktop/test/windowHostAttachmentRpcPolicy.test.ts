import { describe, expect, it } from "vitest";
import { ServiceChannels } from "@stepvoke/shared";
import { resolveWindowHostServiceExposurePolicy } from "#src/host/windowHostAttachmentRpcPolicy.js";

/**
 * web-remote-replayable 通道白名单回归守卫（fail-closed 策略的正向清单断言）：
 * 远控整页主视图承载（2026-12-08，P3 第三十七批）依赖 ops-panel / project-env /
 * trigger-engine 三通道放行（specs/requirements-approval-feedback-panel.md §6.1、
 * specs/project-env-vars.md §7.4、docs/web-remote-control/lan-remote-control.md §1.3）；
 * 同步类通道的不放行规则（策略文件 58-60 行注释）不得被后续改动破坏。
 */
describe("resolveWindowHostServiceExposurePolicy", () => {
  it("web-remote-replayable 面板放行远控整页主视图所需的三个业务通道", () => {
    const policy = resolveWindowHostServiceExposurePolicy("web-remote-replayable");
    expect(policy).toBeDefined();
    const allowed = policy?.allowedChannels;
    expect(allowed?.has(ServiceChannels.OpsPanel)).toBe(true);
    expect(allowed?.has(ServiceChannels.ProjectEnv)).toBe(true);
    expect(allowed?.has(ServiceChannels.TriggerEngine)).toBe(true);
  });

  it("同步类通道保持 fail-closed（不进手机 allowlist）", () => {
    const policy = resolveWindowHostServiceExposurePolicy("web-remote-replayable");
    expect(policy?.allowedChannels?.has(ServiceChannels.SkillSync)).toBe(false);
    expect(policy?.allowedChannels?.has(ServiceChannels.PluginSync)).toBe(false);
  });

  it("桌面 clientMode 不设暴露策略（完整服务面）", () => {
    expect(resolveWindowHostServiceExposurePolicy("desktop-continuous")).toBeUndefined();
  });
});
