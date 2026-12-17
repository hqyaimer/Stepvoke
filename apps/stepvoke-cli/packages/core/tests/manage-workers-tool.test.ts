import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createFileSystemError,
  ManageWorkersInputSchema,
  type FileSystemPort,
} from "@stepvoke/contracts";
import {
  workerAgentsMdFileName,
  workerDefineMdFileName,
  workerRegistryFileName,
  workerRegistrySchema,
  WORKER_REGISTRY_VERSION,
} from "@stepvoke/shared";
import { manageWorkersHandler, manageWorkersToolEntry } from "../src/tool/handlers/manage-workers.js";
import type { ToolExecutionContext } from "../src/tool/types.js";

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), "stepvoke-manage-workers-"));
});

afterEach(async () => {
  await rm(tmpDir, { recursive: true, force: true });
});

interface MemoryFileSystem extends FileSystemPort {
  files: Map<string, string>;
  directories: Set<string>;
}

function missingFile(path: string): Error {
  return createFileSystemError({ code: "not_found", message: `missing: ${path}`, path });
}

function createMemoryFileSystem(initial: Record<string, string> = {}): MemoryFileSystem {
  const files = new Map(Object.entries(initial));
  const directories = new Set<string>();
  return {
    files,
    directories,
    async stat(request) {
      const content = files.get(request.path);
      if (content === undefined) throw missingFile(request.path);
      return {
        kind: "file",
        path: request.path,
        mtimeMs: 1,
        revision: { id: "rev", mtimeMs: 1, sizeBytes: Buffer.byteLength(content), hash: "h" },
        sizeBytes: Buffer.byteLength(content, "utf8"),
      };
    },
    async readTextFile(request) {
      const content = files.get(request.path);
      if (content === undefined) throw missingFile(request.path);
      return {
        bytesRead: Buffer.byteLength(content, "utf8"),
        content,
        encoding: "utf8",
        lineEndings: "LF",
        path: request.path,
        revision: { id: "rev", mtimeMs: 1, sizeBytes: Buffer.byteLength(content), hash: "h" },
        sizeBytes: Buffer.byteLength(content, "utf8"),
        truncated: false,
      };
    },
    async writeTextFile(request) {
      files.set(request.path, request.content);
      return {
        path: request.path,
        bytesWritten: Buffer.byteLength(request.content, "utf8"),
        encoding: "utf8",
        lineEndings: "LF",
        revision: {
          id: "rev",
          mtimeMs: 1,
          sizeBytes: Buffer.byteLength(request.content, "utf8"),
          hash: "h",
        },
      };
    },
    async createDirectory(request) {
      directories.add(request.path);
      return { path: request.path };
    },
  } as MemoryFileSystem;
}

function contextWith(fileSystemPort: FileSystemPort | undefined): ToolExecutionContext {
  return {
    toolCallId: "tool_test",
    traceId: "trace_test",
    abortSignal: new AbortController().signal,
    fileSystemPort,
    workingDirectory: tmpDir,
    workspaceRoot: tmpDir,
    sessionId: "sess_test",
  } as ToolExecutionContext;
}

function registryPath(): string {
  return join(tmpDir, ".stepvoke", "agents", workerRegistryFileName);
}

const VALID_CREATE = {
  action: "create" as const,
  name: "dev",
  description: "Development worker",
  prompt: "Handle coding tasks",
};

describe("ManageWorkers tool", () => {
  it("creates a worker with id folder, define.md duty definition, agents.md skeleton, and registry entry", async () => {
    const fs = createMemoryFileSystem();

    const output = (await manageWorkersHandler(
      ManageWorkersInputSchema.parse(VALID_CREATE),
      contextWith(fs),
    )) as {
      worker: { id: string; name: string; status: string };
      defineMdPath: string;
      agentsMdPath: string;
    };

    expect(output.worker.name).toBe("dev");
    expect(output.worker.status).toBe("active");
    expect(output.worker.id).toMatch(/^wkr-[0-9a-f]{8}$/);
    expect(output.rosterSize).toBe(1);

    // 裁决 10 双文件：define.md 承载职责定义（prompt 即正文，master 独占维护）。
    expect(output.defineMdPath).toBe(
      join(tmpDir, ".stepvoke", "agents", output.worker.id, workerDefineMdFileName),
    );
    const defineMd = fs.files.get(output.defineMdPath);
    expect(defineMd).toContain("# Duty definition — dev");
    expect(defineMd).toContain("Handle coding tasks");

    // agents.md 只落自维护骨架（索引起点 + 职责边界声明），不携带职责正文。
    expect(output.agentsMdPath).toBe(
      join(tmpDir, ".stepvoke", "agents", output.worker.id, workerAgentsMdFileName),
    );
    const agentsMd = fs.files.get(output.agentsMdPath);
    expect(agentsMd).toContain("## Index");
    expect(agentsMd).toContain("define.md");
    expect(agentsMd).not.toContain("Handle coding tasks");
    expect(fs.directories.has(join(tmpDir, ".stepvoke", "agents", output.worker.id, "plan"))).toBe(
      true,
    );

    // 注册表是合法 JSON 且可被共享 schema 校验回读。
    const registry = workerRegistrySchema.parse(JSON.parse(fs.files.get(registryPath())!));
    expect(registry.workers).toHaveLength(1);
    expect(registry.workers[0]?.name).toBe("dev");
  });

  // 裁决 12（2026-11-17）：重名从拒绝改为 warnings 附注——name 只是显示名，重名允许但不推荐；
  // key/name 拆分后派发用 id，不再需要「改名让位再重建」。
  it("allows duplicate display names with a warning instead of rejecting", async () => {
    const fs = createMemoryFileSystem();
    const first = (await manageWorkersHandler(
      ManageWorkersInputSchema.parse(VALID_CREATE),
      contextWith(fs),
    )) as { worker: { id: string } };

    const second = (await manageWorkersHandler(
      ManageWorkersInputSchema.parse({ ...VALID_CREATE, name: "DEV" }),
      contextWith(fs),
    )) as { worker: { id: string }; warnings?: string[] };

    expect(second.worker.id).not.toBe(first.worker.id);
    expect(second.warnings?.join("\n")).toMatch(/DEV/);
    const registry = workerRegistrySchema.parse(JSON.parse(fs.files.get(registryPath())!));
    expect(registry.workers).toHaveLength(2);
  });

  it("renames by stable id without touching file paths", async () => {
    const fs = createMemoryFileSystem();
    const created = (await manageWorkersHandler(
      ManageWorkersInputSchema.parse(VALID_CREATE),
      contextWith(fs),
    )) as { worker: { id: string }; defineMdPath: string };

    const updated = (await manageWorkersHandler(
      ManageWorkersInputSchema.parse({
        action: "update",
        id: created.worker.id,
        name: "frontend",
      }),
      contextWith(fs),
    )) as { worker: { name: string }; defineMdPath: string };

    expect(updated.worker.name).toBe("frontend");
    // id 是路径锚点：改名后 define.md 路径不变。
    expect(updated.defineMdPath).toBe(created.defineMdPath);
    expect(fs.files.get(updated.defineMdPath)).toContain("# Duty definition — dev");
  });

  it("deactivates without deleting files, then reactivates", async () => {
    const fs = createMemoryFileSystem();
    const created = (await manageWorkersHandler(
      ManageWorkersInputSchema.parse(VALID_CREATE),
      contextWith(fs),
    )) as { worker: { id: string } };

    const off = (await manageWorkersHandler(
      ManageWorkersInputSchema.parse({
        action: "set_status",
        id: created.worker.id,
        status: "deactivated",
      }),
      contextWith(fs),
    )) as { worker: { status: string } };
    expect(off.worker.status).toBe("deactivated");
    // 停用是软状态：define.md/agents.md 与注册表条目都还在盘上。
    expect(
      fs.files.get(join(tmpDir, ".stepvoke", "agents", created.worker.id, workerAgentsMdFileName)),
    ).toBeDefined();
    expect(
      fs.files.get(join(tmpDir, ".stepvoke", "agents", created.worker.id, workerDefineMdFileName)),
    ).toBeDefined();
    const registry = workerRegistrySchema.parse(JSON.parse(fs.files.get(registryPath())!));
    expect(registry.workers[0]?.status).toBe("deactivated");

    const on = (await manageWorkersHandler(
      ManageWorkersInputSchema.parse({
        action: "set_status",
        id: created.worker.id,
        status: "active",
      }),
      contextWith(fs),
    )) as { worker: { status: string } };
    expect(on.worker.status).toBe("active");
  });

  it("refuses to write over a corrupt registry", async () => {
    const fs = createMemoryFileSystem({
      [registryPath()]: "{ not json",
    });

    await expect(
      manageWorkersHandler(ManageWorkersInputSchema.parse(VALID_CREATE), contextWith(fs)),
    ).rejects.toThrow(/invalid/);
    // 拒绝写入：损坏的注册表不被空表覆盖。
    expect(fs.files.get(registryPath())).toBe("{ not json");
  });

  it("treats a missing registry as an empty roster for create", async () => {
    const fs = createMemoryFileSystem();
    const output = (await manageWorkersHandler(
      ManageWorkersInputSchema.parse(VALID_CREATE),
      contextWith(fs),
    )) as { rosterSize: number };
    expect(output.rosterSize).toBe(1);
  });

  it("fails with a business error for unknown ids", async () => {
    const fs = createMemoryFileSystem();
    await expect(
      manageWorkersHandler(
        ManageWorkersInputSchema.parse({
          action: "set_status",
          id: "wkr-00000000",
          status: "deactivated",
        }),
        contextWith(fs),
      ),
    ).rejects.toThrow(/No worker with id/);
  });

  it("is registered with a workspace-scoped edit permission and child-forced exclusion", () => {
    expect(manageWorkersToolEntry.metadata.name).toBe("ManageWorkers");
    expect(manageWorkersToolEntry.permission?.permission).toBe("edit");
    expect(manageWorkersToolEntry.permission?.sideEffectScope).toBe("workspace");
    expect(manageWorkersToolEntry.runtimeOutputSchema).toBeDefined();
    expect(WORKER_REGISTRY_VERSION).toBe(1);
  });
});

  describe('list 动作（2026-12-17 名单改工具获取）', () => {
    const seedRegistry = (workers: unknown[]) => {
      const registry = { version: WORKER_REGISTRY_VERSION, workers };
      return createMemoryFileSystem({
        [registryPath()]: JSON.stringify(registry),
      });
    };
    const entry = (overrides: Record<string, unknown>) => ({
      id: 'wkr-a1b2c3d4',
      name: 'worker-a',
      description: 'duty a',
      status: 'active',
      createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z',
      ...overrides,
    });
    const base = { action: 'list' as const };

    it('master 全量：只列 active（停用已离开名册）', async () => {
      const fsPort = seedRegistry([
        entry({}),
        entry({ id: 'wkr-b2c3d4e5', name: 'worker-b', description: 'duty b' }),
        entry({ id: 'wkr-c3d4e5f6', name: 'worker-c', description: 'duty c', status: 'deactivated' }),
      ]);
      const output = (await manageWorkersHandler(
        ManageWorkersInputSchema.parse(base),
        contextWith(fsPort),
      )) as { action: string; workers: Array<{ id: string }>; rosterSize: number };
      expect(output.action).toBe('list');
      expect(output.workers.map((worker) => worker.id).sort()).toEqual([
        'wkr-a1b2c3d4',
        'wkr-b2c3d4e5',
      ]);
      expect(output.rosterSize).toBe(3);
    });

    it('分管会话按可见集裁剪（勾选集 ∪ 名册自有；端口缺席回落 ownerId 过滤）', async () => {
      const fsPort = seedRegistry([
        entry({}),
        entry({ id: 'wkr-b2c3d4e5', name: 'worker-b', description: 'duty b', ownerId: 'm-partner' }),
        entry({ id: 'wkr-c3d4e5f6', name: 'worker-c', description: 'duty c' }),
      ]);
      const partnerContext = {
        ...contextWith(fsPort),
        partnerIdentity: { personId: 'm-partner' },
        // 假端口模拟 host 执行器契约：返回的是并集（勾选集 ∪ 名册自有），不是裸勾选集。
        partnerRosterScopePort: {
          allowedAgentIds: async () => ['wkr-a1b2c3d4', 'wkr-b2c3d4e5', 'wkr-c3d4e5f6'],
        },
      } as ToolExecutionContext;
      const scoped = (await manageWorkersHandler(
        ManageWorkersInputSchema.parse(base),
        partnerContext,
      )) as { workers: Array<{ id: string }> };
      // 勾选集（a/c）∪ 自有（b）= 三条全部可见
      expect(scoped.workers.map((worker) => worker.id).sort()).toEqual([
        'wkr-a1b2c3d4',
        'wkr-b2c3d4e5',
        'wkr-c3d4e5f6',
      ]);

      // 端口缺席：回落 ownerId 过滤（枚举面 fail-closed——只给自有）
      const fallback = (await manageWorkersHandler(
        ManageWorkersInputSchema.parse(base),
        {
          ...contextWith(fsPort),
          partnerIdentity: { personId: 'm-partner' },
        } as ToolExecutionContext,
      )) as { workers: Array<{ id: string }> };
      expect(fallback.workers.map((worker) => worker.id)).toEqual(['wkr-b2c3d4e5']);
    });
  });

  describe('写面可访问集（2026-12-17 去产权改判：update/set_status 按「勾选集 ∪ 自建」放行）', () => {
    const seedRegistry = (workers: unknown[]) => {
      const registry = { version: WORKER_REGISTRY_VERSION, workers };
      return createMemoryFileSystem({
        [registryPath()]: JSON.stringify(registry),
      });
    };
    const entry = (overrides: Record<string, unknown>) => ({
      id: 'wkr-a1b2c3d4',
      name: 'worker-a',
      description: 'duty a',
      status: 'active',
      createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z',
      ...overrides,
    });
    // a = master 建（未勾选给成员）；b = 成员自建；c = master 建且已勾选给成员；
    // d = master 建未勾选——写面反例。
    const seedFour = () =>
      seedRegistry([
        entry({}),
        entry({ id: 'wkr-b2c3d4e5', name: 'worker-b', description: 'duty b', ownerId: 'm-partner' }),
        entry({ id: 'wkr-c3d4e5f6', name: 'worker-c', description: 'duty c' }),
        entry({ id: 'wkr-d4e5f6a7', name: 'worker-d', description: 'duty d' }),
      ]);
    const partnerContext = (fsPort: FileSystemPort) =>
      ({
        ...contextWith(fsPort),
        partnerIdentity: { personId: 'm-partner' },
        // 勾选集 = a + c（host 执行器契约返回并集，b 由自建短路放行，不依赖端口）。
        partnerRosterScopePort: {
          allowedAgentIds: async () => ['wkr-a1b2c3d4', 'wkr-c3d4e5f6'],
        },
      }) as ToolExecutionContext;

    it('勾选的 master 建 worker：分管可直接管理（行为与 master 一致）', async () => {
      const fsPort = seedFour();
      const output = (await manageWorkersHandler(
        ManageWorkersInputSchema.parse({
          action: 'update' as const,
          id: 'wkr-c3d4e5f6',
          description: 'duty c (revised by partner)',
        }),
        partnerContext(fsPort),
      )) as { worker: { description: string } };
      expect(output.worker.description).toBe('duty c (revised by partner)');
    });

    it('未勾选目标拒绝，文案按「未授予」陈述（不再有产权/编制措辞）', async () => {
      const fsPort = seedFour();
      const error: Error | null = await manageWorkersHandler(
        ManageWorkersInputSchema.parse({
          action: 'update' as const,
          id: 'wkr-d4e5f6a7',
          description: 'nope',
        }),
        partnerContext(fsPort),
      ).then(
        () => null,
        (e: Error) => e,
      );
      expect(error).toBeInstanceOf(Error);
      expect(error?.message).toMatch(/not in your accessible roster/);
      // 授权者（the owner = 机主）可提及；worker 产权措辞不得出现。
      expect(error?.message).not.toMatch(/belongs to|ownership/);
    });

    it('端口缺席：只放行自建条目（写面与枚举面同一 fail-closed 回落）', async () => {
      const fsPort = seedFour();
      const noPort = {
        ...contextWith(fsPort),
        partnerIdentity: { personId: 'm-partner' },
      } as ToolExecutionContext;
      // 自建 b：端口缺席仍可管理
      const own = (await manageWorkersHandler(
        ManageWorkersInputSchema.parse({ action: 'set_status' as const, id: 'wkr-b2c3d4e5', status: 'deactivated' as const }),
        noPort,
      )) as { worker: { status: string } };
      expect(own.worker.status).toBe('deactivated');
      // master 建 a：端口缺席即拒绝（宁少给不越权）
      await expect(
        manageWorkersHandler(
          ManageWorkersInputSchema.parse({ action: 'update' as const, id: 'wkr-a1b2c3d4', description: 'nope' }),
          noPort,
        ),
      ).rejects.toThrow(/not in your accessible roster/);
    });
  });

