import { describe, expect, it, vi } from "vitest";
import { createProtocolProjectEnvPort } from "../src/stepvoke-protocol/project-env-port.js";
import {
  stepvokeProjectEnvSetParamsSchema,
  stepvokeProjectEnvListParamsSchema,
} from "@stepvoke/shared";
import type { StepvokeProtocolAgentServerContext } from "../src/stepvoke-protocol/server-types.js";

/**
 * projectEnv/* 反向请求 wire 契约守卫（2026-12-10，specs/project-env-vars.md）。
 * 两个真机暴露的回归面：
 * ① host 分发此前把 set/delete 也用 list 的 strict schema 先 parse 一遍——payload 字段
 *    （key/value/isSecret/description）被判 unrecognized_keys，set 恒失败而 list 正常
 *    （修复在 packages/services stepvokeAgentService，按方法各自 schema；本文件守
 *    CLI 侧产物的 wire 形状，保证 host 侧 schema 必然接受）。
 * ② 端口 workspace 信封此前把 workspacePath/identity 平铺在 params 顶层，协议 schema
 *    声明的是嵌套 workspace ref（strict 且必填 workspaceKey）——带身份/远端标记的会话
 *    恒被拒。守卫：嵌套形状 + workspaceKey 必须在位。
 */

function fixture(options?: { workspaceIdentity?: string; remoteSessionId?: string }) {
  const captured: Array<{ method: string; params: unknown }> = [];
  const requestClient = vi.fn(async (method: string, params: unknown) => {
    captured.push({ method, params });
    return method === "projectEnv/set" ? { envVar: { key: "X" } } : { vars: [] };
  });
  const context = {
    requestClient,
    sessions: new Map([
      [
        "session-1",
        {
          workspace: {
            workspacePath: "E:/proj/demo",
            ...(options?.workspaceIdentity ? { workspaceIdentity: options.workspaceIdentity } : {}),
            ...(options?.remoteSessionId
              ? { remoteSessionId: options.remoteSessionId }
              : {}),
          },
        },
      ],
    ]),
  } as unknown as StepvokeProtocolAgentServerContext;
  return { port: createProtocolProjectEnvPort(context), captured };
}

const actor = { role: "agent", agentId: "master" } as const;

describe("createProtocolProjectEnvPort wire contract", () => {
  it("本地会话 set：payload 字段完整平铺，不携带 workspace", async () => {
    const { port, captured } = fixture();
    await port.set({
      sessionId: "session-1",
      actor,
      key: "API_TOKEN",
      value: "token-value",
      isSecret: true,
      description: "demo",
    });
    expect(captured).toHaveLength(1);
    const { method, params } = captured[0]!;
    expect(method).toBe("projectEnv/set");
    // host 侧 set schema（strict）必须原样接受——修复①的 wire 对拍。
    expect(() => stepvokeProjectEnvSetParamsSchema.parse(params)).not.toThrow();
    const parsed = stepvokeProjectEnvSetParamsSchema.parse(params);
    expect(parsed).toMatchObject({
      sessionId: "session-1",
      actor,
      key: "API_TOKEN",
      value: "token-value",
      isSecret: true,
      description: "demo",
    });
    expect("workspace" in (params as object)).toBe(false);
    expect("workspacePath" in (params as object)).toBe(false);
  });

  it("带身份会话：workspace 信封为嵌套 ref 且带 workspaceKey，顶层无平铺字段", async () => {
    const { port, captured } = fixture({
      workspaceIdentity: "wsi-demo",
      remoteSessionId: "remote-1",
    });
    await port.list({ sessionId: "session-1", actor });
    const { params } = captured[0]!;
    expect(() => stepvokeProjectEnvListParamsSchema.parse(params)).not.toThrow();
    const parsed = stepvokeProjectEnvListParamsSchema.parse(params);
    expect(parsed.workspace).toEqual({
      workspacePath: "E:/proj/demo",
      workspaceIdentity: "wsi-demo",
      remoteSessionId: "remote-1",
      workspaceKey: "wsi-demo",
    });
    expect("workspacePath" in (params as object)).toBe(false);
  });

  it("本地会话 list：params 仅 sessionId + actor", async () => {
    const { port, captured } = fixture();
    await port.list({ sessionId: "session-1", actor });
    const { params } = captured[0]!;
    expect(stepvokeProjectEnvListParamsSchema.parse(params)).toEqual({
      sessionId: "session-1",
      actor,
    });
  });
});
