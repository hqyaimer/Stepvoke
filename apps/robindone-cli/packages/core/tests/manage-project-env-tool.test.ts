import { describe, expect, it } from "vitest";
import {
  MANAGE_PROJECT_ENV_TOOL_NAME,
  CoreErrorType,
  ManageProjectEnvInputSchema,
  ManageProjectEnvOutputSchema,
  type ProjectEnvRuntimePort,
  type ProjectEnvPortActor,
} from "@robindone/contracts";
import { createCoreError } from "@robindone/contracts";
import {
  manageProjectEnvToolEntry,
  manageProjectEnvHandler,
} from "../src/tool/handlers/manage-project-env.js";
import type { ToolExecutionContext } from "../src/tool/types.js";

// 项目环境变量表（2026-12-03，specs/project-env-vars.md）：handler 是身份派生 + 端口
// 投递的薄层——测试守动作路由、身份派生（机制层）与端口缺席报错；key 校验/限额/机密
// 加密在 host 服务层（projectEnvService.test.ts 覆盖）。裁决 2：机密值可读可写，list
// 返回明文——工具面不掩码（UI 掩码是显示层行为）。

const VAR = {
  key: "MY_API_KEY",
  value: "sk-test",
  isSecret: true,
  description: "sample platform key",
  enabled: true,
  updatedBy: "user",
  updatedAt: "2026-12-03T00:00:00.000Z",
};

function createPort(
  captured: { actor?: ProjectEnvPortActor; setRequest?: unknown; deleteRequest?: unknown } = {},
): ProjectEnvRuntimePort {
  return {
    async list(request) {
      captured.actor = request.actor;
      return { vars: [VAR] };
    },
    async set(request) {
      captured.actor = request.actor;
      captured.setRequest = request;
      return { envVar: VAR };
    },
    async delete(request) {
      captured.actor = request.actor;
      captured.deleteRequest = request;
      return { ok: true };
    },
  };
}

function contextWith(
  workerIdentity: { workerId: string; workerName?: string } | undefined,
  port: ProjectEnvRuntimePort | undefined,
): ToolExecutionContext {
  return {
    toolCallId: "tool_test",
    traceId: "trace_test",
    abortSignal: new AbortController().signal,
    workingDirectory: "/tmp",
    workspaceRoot: "/tmp",
    sessionId: "sess_test",
    ...(workerIdentity !== undefined ? { workerIdentity } : {}),
    ...(port !== undefined ? { projectEnvRuntimePort: port } : {}),
  } as ToolExecutionContext;
}

describe("ManageProjectEnv tool", () => {
  it("registers a single variant covering list/set/delete", () => {
    expect(manageProjectEnvToolEntry.metadata.name).toBe(MANAGE_PROJECT_ENV_TOOL_NAME);
    // superRefine 包裹后是 ZodEffects（无 .shape），动作面用 parse 行为守。
    expect(ManageProjectEnvInputSchema.safeParse({ action: "list" }).success).toBe(true);
    expect(ManageProjectEnvInputSchema.safeParse({ action: "bogus" }).success).toBe(false);
    // 输出 schema 是三动作共用的可选字段联合（vars / envVar / ok）。
    expect(ManageProjectEnvOutputSchema.shape.vars).toBeDefined();
    expect(ManageProjectEnvOutputSchema.shape.envVar).toBeDefined();
  });

  it("rejects when the env port is missing (standalone CLI)", async () => {
    await expect(
      manageProjectEnvHandler({ action: "list" }, contextWith(undefined, undefined)),
    ).rejects.toMatchObject({ type: CoreErrorType.ConfigurationError });
  });

  it("derives the actor mechanically from session identity (master/worker)", async () => {
    const captured: Parameters<typeof createPort>[0] = {};
    const port = createPort(captured);
    await manageProjectEnvHandler({ action: "list" }, contextWith(undefined, port));
    expect(captured.actor).toEqual({ role: "agent", agentId: "master" });
    await manageProjectEnvHandler(
      { action: "list" },
      contextWith({ workerId: "wkr-abc12345" }, port),
    );
    expect(captured.actor).toEqual({ role: "agent", agentId: "worker:wkr-abc12345" });
  });

  it("routes set with full payload and delete with key", async () => {
    const captured: Parameters<typeof createPort>[0] = {};
    const port = createPort(captured);
    const setResult = await manageProjectEnvHandler(
      {
        action: "set",
        key: "my_api_key",
        value: "sk-test",
        isSecret: true,
        description: "sample platform key",
      },
      contextWith(undefined, port),
    );
    expect((captured.setRequest as { key: string }).key).toBe("my_api_key");
    expect(setResult).toEqual({ envVar: VAR });
    const deleteResult = await manageProjectEnvHandler(
      { action: "delete", key: "MY_API_KEY" },
      contextWith(undefined, port),
    );
    expect((captured.deleteRequest as { key: string }).key).toBe("MY_API_KEY");
    expect(deleteResult).toEqual({ ok: true });
  });

  it("enforces action-field discipline at the input schema", () => {
    // set 必带 value（合并语义只作用于可选字段）；delete 禁带 value；list 禁带任何字段。
    expect(
      ManageProjectEnvInputSchema.safeParse({ action: "set", key: "K" }).success,
    ).toBe(false);
    expect(
      ManageProjectEnvInputSchema.safeParse({ action: "set", key: "K", value: "" }).success,
    ).toBe(true);
    expect(
      ManageProjectEnvInputSchema.safeParse({ action: "delete", key: "K", value: "v" }).success,
    ).toBe(false);
    expect(
      ManageProjectEnvInputSchema.safeParse({ action: "list", key: "K" }).success,
    ).toBe(false);
  });

  it("creates a typed core error for the missing port", () => {
    const error = createCoreError(
      CoreErrorType.ConfigurationError,
      "ManageProjectEnv is only available in sessions connected to a host with the project env service (projectEnvRuntimePort missing)",
      { context: { toolCallId: "t", toolName: MANAGE_PROJECT_ENV_TOOL_NAME }, recoverable: false },
    );
    expect(error.type).toBe(CoreErrorType.ConfigurationError);
  });
});
