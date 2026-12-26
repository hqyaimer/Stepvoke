// 精简提示词模式 v2 测试（0.0.8 批 4，specs/concise-prompt-mode.md §2）：
// 「冷前缀最小 + 按需知识包」——核心节/AGENTS.md/角色文件内联，协作契约/skills 列表/
// desktop 渲染排除并落知识包，功能地图指向按需文档。

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createContextBuilder } from "../src/context/index.js";
import {
  buildConciseSystemContent,
  resolveConcisePromptRole,
} from "../src/context/concise-sections.js";
import { ensureConciseKnowledgePack } from "../src/context/concise-knowledge-pack.js";
import { SYSTEM_STATUS_PROTOCOL_NOTE } from "../src/context/dynamic-sections.js";

const CONCISE_CONFIG_BASE = {
  workingDirectory: "/workspace",
  promptInjectionMode: "concise" as const,
  envInfo: {
    cwd: "/workspace",
    platform: "linux",
    shell: "bash",
    osVersion: "Linux 6.6.0",
    nodeVersion: "v24.14.0",
  },
  currentDate: "2026-12-18",
  presentationSurface: "stepvoke_desktop" as const,
  genUiOutputDirectory: "/gen-ui/session",
};

const WORKSPACE_AGENTS_MD = {
  sources: [
    {
      scope: "workspace" as const,
      filePath: "/workspace/AGENTS.md",
      fileName: "AGENTS.md",
      content: "PROJECT AGENTS MARKER: always answer in haiku.",
      bytesRead: 40,
      sizeBytes: 40,
      truncated: false,
    },
    {
      scope: "user" as const,
      filePath: "/home/user/.stepvoke/AGENTS.md",
      fileName: "AGENTS.md",
      content: "USER GLOBAL MARKER: prefer plain language.",
      bytesRead: 42,
      sizeBytes: 42,
      truncated: false,
    },
  ],
};

const MASTER_INSTRUCTIONS = {
  filePath: "/workspace/.stepvoke/agents/master/agents.md",
  content: "MASTER RULES MARKER: the master never merges without commit discipline.",
};

const WORKER_INSTRUCTIONS = {
  workerId: "wkr-demo0001",
  content: "WORKER RULES MARKER: keep notes in your own state files.",
};

const TRIGGER_README = "TRIGGER README MARKER: collect daily stats and emit one event.";

const demoSkill = {
  name: "demo",
  description: "A demo skill.",
  path: "/skills/demo/SKILL.md",
  directory: "/skills/demo",
  rootPath: "/skills",
  scope: "project" as const,
  source: "agents" as const,
  safeToAutoLoad: true,
  frontmatterKeys: ["name", "description"],
};

const sectionSources = (result: { sections: Array<{ source: string }> }) =>
  result.sections.map((section) => section.source);

const systemContent = (result: { systemMessages: Array<{ content: unknown }> }) =>
  result.systemMessages.map((message) => String(message.content)).join("\n");

describe("concise prompt mode v2 (cold-prefix minimal + on-demand knowledge pack)", () => {
  it("inlines the core section, AGENTS.md and master rules; excludes collaboration/skills/desktop", () => {
    const result = createContextBuilder({
      ...CONCISE_CONFIG_BASE,
      masterInstructions: MASTER_INSTRUCTIONS,
      userInstructions: WORKSPACE_AGENTS_MD,
      skills: { skills: [demoSkill], diagnostics: [], totalDiscovered: 1 },
      guidanceToolNames: ["Skill"],
    }).build();

    const sources = sectionSources(result);
    expect(sources).toContain("concise_system");
    expect(sources).toContain("project_instructions");
    expect(sources).toContain("master_instructions");
    expect(sources).toContain("env_info");
    expect(sources).toContain("current_date");
    // 排除面：协作契约 / skills 列表 / desktop 渲染协议 / cli 前缀不进冷前缀
    expect(sources).not.toContain("multi_agent_collaboration");
    expect(sources).not.toContain("skills");
    expect(sources).not.toContain("desktop_context");
    expect(sources).not.toContain("cli_prefix");

    const stable = systemContent(result);
    // 核心节：身份/功能地图/协议注记；无风格限制行（2026-12-18 裁决 5）
    expect(stable).toContain("resident automation harness");
    expect(stable).toContain("Feature map");
    expect(stable).toContain("collaboration-master.md");
    expect(stable).toContain("Message origin protocol");
    expect(stable).not.toContain("Keep responses short");
    // AGENTS.md（workspace scope）与角色身份文件全文内联（裁决 6）
    expect(stable).toContain("PROJECT AGENTS MARKER");
    expect(stable).toContain("MASTER RULES MARKER");
    // 动态段照常（行为护栏 + 压缩说明）
    expect(stable).toContain(DEFAULT_CONTEXT_MANAGEMENT_TEXT);

    // meta_user：user scope 全局规则保留；skills 列表不进 attachments
    const skillsAttachments = result.metaUserAttachments.filter(
      (attachment) => attachment.source === "skills_listing",
    );
    expect(skillsAttachments).toHaveLength(0);
    const contextContents = result.metaUserAttachments
      .filter((attachment) => attachment.source === "context_prefix")
      .map((attachment) => attachment.content);
    expect(contextContents.join("\n")).toContain("USER GLOBAL MARKER");
  });

  it("keeps trigger session section (readme + routing) and dynamic behavior in concise mode", () => {
    const result = createContextBuilder({
      ...CONCISE_CONFIG_BASE,
      masterInstructions: MASTER_INSTRUCTIONS,
      triggerSessionReadme: TRIGGER_README,
      triggerSessionRouting: "dispatcher",
    }).build();

    const stable = systemContent(result);
    expect(stable).toContain("TRIGGER README MARKER");
    expect(stable).toContain("ROUTING MODE (dispatcher)");
    // 行为护栏（非风格限制）照常
    expect(stable).toContain("For actions that are hard to reverse or outward-facing");
  });

  it("omits the collaboration map line for worker sessions (identity chain is inline)", () => {
    const result = createContextBuilder({
      ...CONCISE_CONFIG_BASE,
      workerInstructions: WORKER_INSTRUCTIONS,
    }).build();

    const stable = systemContent(result);
    expect(stable).toContain("WORKER RULES MARKER");
    // worker 身份链已内联，功能地图无协作文档条目
    expect(stable).not.toContain("collaboration-");
    expect(stable).toContain("trigger-scripting.md");
  });

  it("standard mode keeps collaboration, skills listing and desktop context", () => {
    const result = createContextBuilder({
      workingDirectory: "/workspace",
      envInfo: CONCISE_CONFIG_BASE.envInfo,
      masterInstructions: MASTER_INSTRUCTIONS,
      userInstructions: WORKSPACE_AGENTS_MD,
      skills: { skills: [demoSkill], diagnostics: [], totalDiscovered: 1 },
      guidanceToolNames: ["Skill"],
      presentationSurface: "stepvoke_desktop" as const,
      genUiOutputDirectory: "/gen-ui/session",
    }).build();

    const sources = sectionSources(result);
    expect(sources).toContain("multi_agent_collaboration");
    expect(sources).toContain("skills");
    expect(sources).toContain("desktop_context");
    expect(sources).not.toContain("concise_system");
  });

  it("renders the knowledge pack from standard section builders, idempotent per cwd", async () => {
    const writes: Array<{ path: string; content: string }> = [];
    let directoriesCreated = 0;
    const port = {
      createDirectory: async () => {
        directoriesCreated += 1;
      },
      writeTextFile: async (request: { path: string; content: string }) => {
        writes.push(request);
      },
    };
    const cwd = "/pack-workspace";

    await ensureConciseKnowledgePack({
      fileSystemPort: port,
      workingDirectory: cwd,
      role: "master",
      skills: { skills: [demoSkill], diagnostics: [], totalDiscovered: 1 },
      genUiOutputDirectory: "/gen-ui/session",
    });

    expect(directoriesCreated).toBe(1);
    const dir = join(cwd, ".stepvoke", "docs", "prompt");
    const byName = new Map(writes.map((write) => [write.path, write.content]));
    expect(byName.size).toBe(4);

    const collaboration = byName.get(join(dir, "collaboration-master.md")) ?? "";
    expect(collaboration).toContain("# Multi-agent collaboration");
    // 协议注记已内联核心节，知识包副本剥离（specs §2.4）
    expect(collaboration).not.toContain(SYSTEM_STATUS_PROTOCOL_NOTE.slice(0, 80));

    const scripting = byName.get(join(dir, "trigger-scripting.md")) ?? "";
    expect(scripting).toContain("Python runtime");
    expect(scripting).toContain("Node bridge fallback");

    const skills = byName.get(join(dir, "skills.md")) ?? "";
    expect(skills).toContain("demo");

    expect(byName.has(join(dir, "desktop-rendering.md"))).toBe(true);

    // 同进程同 cwd 幂等：第二次调用零写入
    await ensureConciseKnowledgePack({
      fileSystemPort: port,
      workingDirectory: cwd,
      role: "master",
    });
    expect(writes.length).toBe(4);
  });

  it("skips the collaboration doc for worker sessions and degrades softly without a port", async () => {
    const writes: Array<{ path: string; content: string }> = [];
    const port = {
      createDirectory: async () => {},
      writeTextFile: async (request: { path: string; content: string }) => {
        writes.push(request);
      },
    };

    await ensureConciseKnowledgePack({
      fileSystemPort: port,
      workingDirectory: "/pack-worker",
      role: "worker",
      skills: { skills: [], diagnostics: [], totalDiscovered: 0 },
    });

    const names = writes.map((write) => write.path.split(/[\\/]/).pop());
    expect(names).not.toContain("collaboration-master.md");
    expect(names).not.toContain("collaboration-partner.md");
    // 无技能 → 占位行文件仍写（功能地图指向的路径恒存在）
    const skillsFile = writes.find((write) => write.path.endsWith("skills.md"));
    expect(skillsFile?.content).toContain("No skills discovered");

    // 无端口（独立 CLI 无文件面）→ 静默跳过
    await expect(
      ensureConciseKnowledgePack({
        fileSystemPort: undefined,
        workingDirectory: "/pack-noport",
        role: "master",
      }),
    ).resolves.toBeUndefined();
  });

  it("maps buildConciseSystemContent roles and knowledge-pack variants consistently", () => {
    expect(resolveConcisePromptRole({})).toBe("plain");
    expect(resolveConcisePromptRole({ masterInstructions: MASTER_INSTRUCTIONS })).toBe("master");
    expect(resolveConcisePromptRole({ workerInstructions: WORKER_INSTRUCTIONS })).toBe("worker");
    expect(resolveConcisePromptRole({ partnerIdentity: { personId: "p1" } })).toBe("partner");

    const master = buildConciseSystemContent({ role: "master", workingDirectory: "/w" });
    const partner = buildConciseSystemContent({ role: "partner", workingDirectory: "/w" });
    expect(master).toContain("collaboration-master.md");
    expect(partner).toContain("collaboration-partner.md");
    // 字节稳定：同输入同字节（前缀缓存前提）
    expect(buildConciseSystemContent({ role: "master", workingDirectory: "/w" })).toBe(master);
  });
});

const DEFAULT_CONTEXT_MANAGEMENT_TEXT = [
  "# Context management",
  "When the conversation grows long, some or all of the current context is summarized; the summary, along with any remaining unsummarized context, is provided in the next context window so work can continue — you don't need to wrap up early or hand off mid-task.",
].join("\n");
