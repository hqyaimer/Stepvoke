// wire workspace ref 路由键回归（2026-12-16 真机，specs/multi-user.md §12.18）：受管
// worktree 执行 ref 的 workspacePath 被冷恢复改写为成员环境路径（执行面 I2），workspaceKey
// 恒为 Host 归属身份（项目主目录）。主机路由键必须优先取显式 workspaceKey——按
// workspacePath 推导会在路由表查不到成员环境路径，-32602「Request workspace is not owned
// by this CLI」把冷恢复 / runtime 偏好等 host-bound 请求全链拒绝
//（guard.runtimeInitializationFailed 根因）。
import { describe, expect, it } from "vitest";
import { resolveWorkspaceRoutingKey } from "@stepvoke/shared";

const MAIN = "E:\\Project\\Agent\\RobinDoneOps";
const WORKTREE = "C:\\Users\\Hst\\.stepvoke\\worktrees\\bd6e\\RobinDoneOps";

describe("resolveWorkspaceRoutingKey", () => {
  it("受管 worktree 执行 ref：workspacePath 是成员环境路径，路由键仍取 workspaceKey（主目录）", () => {
    expect(
      resolveWorkspaceRoutingKey({
        workspaceKey: MAIN,
        workspacePath: WORKTREE,
      }),
    ).toBe(MAIN);
  });

  it("带 identity 的远端 ref：workspaceKey 与 identity||path 同值，行为不变", () => {
    const identity = "remote:host-a";
    expect(
      resolveWorkspaceRoutingKey({
        workspaceKey: identity,
        workspaceIdentity: identity,
        workspacePath: "/srv/ws",
      }),
    ).toBe(identity);
  });

  it("workspaceKey 缺席（旧 wire 形态）回落 identity||path 旧推导", () => {
    expect(
      resolveWorkspaceRoutingKey({ workspaceIdentity: "remote:host-b", workspacePath: "/srv/b" }),
    ).toBe("remote:host-b");
    expect(resolveWorkspaceRoutingKey({ workspacePath: "/srv/plain" })).toBe("/srv/plain");
  });

  it("无路由信息的 ref 返回 undefined（交由调用方按会话映射/单工作区兜底）", () => {
    expect(resolveWorkspaceRoutingKey({})).toBeUndefined();
    expect(resolveWorkspaceRoutingKey({ workspaceKey: "  " })).toBeUndefined();
  });
});
