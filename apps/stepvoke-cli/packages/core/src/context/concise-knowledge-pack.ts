// 精简模式知识包（0.0.8 批 4 v2，specs/concise-prompt-mode.md §2.4）：把标准模式里未
// 内联冷前缀的代码常量段（多智能体协作契约 / 脚本运行时 / 技能列表 / desktop 渲染协议）
// 渲染成盘上文件 `<cwd>/.stepvoke/docs/prompt/`，精简 system 的功能地图指向它们——agent
// 在首轮回复的工具调用里按需读取（读取发生在首字输出之后，不占冷前缀，§0 裁决 4/7）。
//
// 单一事实源：内容全部复用标准段构建器/常量渲染，零文案复制——标准模式改契约，知识包
// 自动跟随。幂等 = 进程级 per-cwd 去重（新进程必然重写，代码升级自动刷新；同进程同 cwd
// 只写一次）。失败语义 fail-soft：目录建不出（只读卷等）→ 整包放弃；单文件写失败跳过，
// 不阻断会话——功能地图仍指向路径，agent 读取失败自然降级。

import { join } from "node:path";
import type { ConcisePromptRole } from "./concise-sections.js";
import {
  SYSTEM_STATUS_PROTOCOL_NOTE,
  buildMultiAgentCollaborationSection,
  buildScriptRuntimeSection,
} from "./dynamic-sections.js";
import { buildDesktopContextSection } from "./sections/desktop.js";
import { buildSkillsSection } from "./sections/skills.js";

/** 结构化最小面：真实 FileSystemPort（contracts）方法参数的必选字段是本接口的子集。 */
interface ConcisePackFileSystemPort {
  createDirectory(request: { path: string }): Promise<unknown>;
  writeTextFile(request: { path: string; content: string }): Promise<unknown>;
}

type ConcisePackSkillsOutcome = Parameters<typeof buildSkillsSection>[0]["outcome"];

const PACK_DIRECTORY_SEGMENTS = [".stepvoke", "docs", "prompt"] as const;

/** 协作段 = 契约正文 + 协议注记（SYSTEM_STATUS_PROTOCOL_NOTE）拼装；注记已内联精简
 * system 核心节，知识包副本剥离之（避免同一段双子占用双倍读取）。 */
function withoutProtocolNote(content: string): string {
  const index = content.indexOf(SYSTEM_STATUS_PROTOCOL_NOTE);
  return (index >= 0 ? content.slice(0, index) : content).trim();
}

export async function ensureConciseKnowledgePack(params: {
  fileSystemPort: ConcisePackFileSystemPort | undefined;
  workingDirectory: string;
  role: ConcisePromptRole;
  skills?: ConcisePackSkillsOutcome;
  skillMetadataBudget?: number;
  genUiOutputDirectory?: string;
  onWriteError?: (message: string) => void;
}): Promise<void> {
  const port = params.fileSystemPort;
  if (!port) return;

  // 进程级 per-cwd 去重：模块级 Set 生命周期 = agent 进程，新进程（升级/重启）自然重写。
  const dedupeKey = params.workingDirectory;
  if (packWrittenCwds.has(dedupeKey)) return;
  packWrittenCwds.add(dedupeKey);

  const files = buildPackFiles(params);

  const directory = join(params.workingDirectory, ...PACK_DIRECTORY_SEGMENTS);
  try {
    await port.createDirectory({ path: directory });
  } catch {
    // 目录建不出来（只读卷等）→ 整包放弃，fail-soft（specs §2.4 失败语义）。
    return;
  }
  for (const file of files) {
    try {
      await port.writeTextFile({ path: join(directory, file.name), content: file.content });
    } catch (error) {
      params.onWriteError?.(`concise knowledge pack: failed to write ${file.name}: ${String(error)}`);
    }
  }
}

const packWrittenCwds = new Set<string>();

function buildPackFiles(params: {
  role: ConcisePromptRole;
  skills?: ConcisePackSkillsOutcome;
  skillMetadataBudget?: number;
  genUiOutputDirectory?: string;
}): Array<{ name: string; content: string }> {
  const files: Array<{ name: string; content: string }> = [];

  // 协作契约（标准模式最大单块 ~12K chars）：按会话身份渲染对应变体；worker 身份链
  // （define.md→agents.md→预定义段）已内联 system，无需协作文档。
  if (params.role !== "worker") {
    const kind = params.role === "partner" ? "partner" : "master";
    files.push({
      name: `collaboration-${kind}.md`,
      content: withoutProtocolNote(buildMultiAgentCollaborationSection(kind).content),
    });
  }

  // 脚本运行时参考：python/node 双变体并写（各自标注适用条件——引擎探测决定哪个生效，
  // 文档面不做探测，让 agent 对照现场提示词与本文档自行取用）。
  files.push({
    name: "trigger-scripting.md",
    content: [
      "# Trigger scripting reference",
      "",
      "## Python runtime (the preferred resident-script runtime when the engine reports python available)",
      "",
      buildScriptRuntimeSection("python").content,
      "",
      "## Node bridge fallback (used when the python runtime is unavailable)",
      "",
      buildScriptRuntimeSection("node").content,
    ].join("\n"),
  });

  // 技能列表：现扫现写（buildSkillsSection 无技能返回 null → 占位行），每进程重写保证
  // 技能集新鲜。
  const skillsSection = params.skills
    ? buildSkillsSection({
        outcome: params.skills,
        ...(params.skillMetadataBudget !== undefined
          ? { metadataBudget: params.skillMetadataBudget }
          : {}),
      })
    : null;
  files.push({
    name: "skills.md",
    content: skillsSection?.content ?? "No skills discovered in this environment.",
  });

  // desktop 渲染协议（gen-UI）：genUi 目录按当前会话解析值渲染（与标准模式注入内容一致）。
  files.push({
    name: "desktop-rendering.md",
    content: buildDesktopContextSection(params.genUiOutputDirectory).content,
  });

  return files;
}
