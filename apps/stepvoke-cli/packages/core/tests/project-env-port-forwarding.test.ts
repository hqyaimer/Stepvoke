import { expect, it, vi } from "vitest";
import { createSessionId, createTurnId } from "@stepvoke/contracts";
import { createToolRegistry } from "../src/tool/registry.js";
import { manageProjectEnvToolEntry } from "../src/tool/handlers/manage-project-env.js";
import { createToolExecutor } from "../src/tool/executor.js";
import { PermissionService, defaultPermissionConfig } from "../src/permission/service.js";
import type { ProjectEnvRuntimePort } from "@stepvoke/contracts";

/**
 * 项目环境变量表端口的转发守卫（2026-12-10，specs/project-env-vars.md）：ManageProjectEnv
 * 上线时类型里加了 projectEnvRuntimePort 字段，但抄写清单三处转发（runtime-tools /
 * executor impl / call-runner）全漏——端口死在清单里，真机恒报
 * "projectEnvRuntimePort missing"（agentContactPort P2.5、opsPanel 2026-11-24 同款回归，
 * 本守卫与 agent-contact-port-forwarding.test.ts 同型：走真实 executor，堵抄写清单）。
 */

function fixture(options?: { withPort?: boolean }) {
  const registry = createToolRegistry();
  registry.register(manageProjectEnvToolEntry);
  const lists: Array<{ sessionId: string; actor: { role: string; agentId: string } }> = [];
  const sets: Array<{ key?: string; value?: string }> = [];
  const projectEnvRuntimePort =
    options?.withPort === false
      ? undefined
      : ({
          list: vi.fn(async (request: { sessionId: string; actor: { role: string; agentId: string } }) => {
            lists.push({ sessionId: request.sessionId, actor: request.actor });
            return { vars: [] };
          }),
          set: vi.fn(async (request: { key: string; value: string }) => {
            sets.push({ key: request.key, value: request.value });
            // 输出走 strict 的 ManageProjectEnvOutputSchema 校验，fake 必须给全条目形状。
            return {
              envVar: {
                key: request.key,
                value: request.value,
                isSecret: false,
                description: "",
                enabled: true,
                updatedBy: "master",
                updatedAt: "2026-12-10T00:00:00.000Z",
              },
            };
          }),
          delete: vi.fn(async () => ({ ok: true as const })),
        } satisfies ProjectEnvRuntimePort);
  const executor = createToolExecutor({
    registry,
    emitEvent: async () => {},
    permissionService: new PermissionService(defaultPermissionConfig),
    getMode: () => "yolo",
    sessionId: createSessionId("project-env-port-forwarding"),
    turnId: createTurnId("turn"),
    projectEnvRuntimePort,
  });
  return { executor, lists, sets, projectEnvRuntimePort };
}

it("forwards projectEnvRuntimePort into the handler context so list reaches the port", async () => {
  const { executor, lists } = fixture();
  const result = await executor.execute({
    id: "call-env-list",
    name: "ManageProjectEnv",
    input: { action: "list" },
  });
  expect(result.success).toBe(true);
  expect(lists).toEqual([
    {
      sessionId: "sess_project-env-port-forwarding",
      actor: { role: "agent", agentId: "master" },
    },
  ]);
});

it("passes set key/value through to the port", async () => {
  const { executor, sets } = fixture();
  const result = await executor.execute({
    id: "call-env-set",
    name: "ManageProjectEnv",
    input: { action: "set", key: "API_TOKEN", value: "token-value" },
  });
  expect(result.success).toBe(true);
  expect(sets).toEqual([{ key: "API_TOKEN", value: "token-value" }]);
});

it("keeps the configuration error when no port is injected", async () => {
  const { executor, projectEnvRuntimePort } = fixture({ withPort: false });
  expect(projectEnvRuntimePort).toBeUndefined();
  const result = await executor.execute({
    id: "call-env-no-port",
    name: "ManageProjectEnv",
    input: { action: "list" },
  });
  expect(result.success).toBe(false);
  expect(result.error?.message ?? "").toContain("projectEnvRuntimePort missing");
});
