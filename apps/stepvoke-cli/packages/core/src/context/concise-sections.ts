// 精简提示词注入集（0.0.8 批 4，specs/concise-prompt-mode.md §2.1；同日 v2 二轮裁决）。
// v1 为纯最小提示词（~500 tokens、行为裸奔）；v2 改为「冷前缀最小 + 按需知识包」——
// 尽可能还原标准模式体验，只优化首字延迟：本文件只承载冷前缀核心节（身份/规则/角色行/
// 功能地图/协议注记），AGENTS.md 与角色身份文件全文由 builder 复用标准段内联，协作契约/
// 脚本运行时/技能列表/desktop 渲染协议落知识包（concise-knowledge-pack.ts）按需读。
//
// 结构契约：
// - 核心节字节稳定（不含时间戳/环境探测等易变值；`<workingDirectory>` 由调用方以稳定
//   cwd 注入同一字节串）；
// - `<system-status>` 协议注记复用 dynamic-sections 既有常量（消息来源解析必需，
//   契约测试锁定同一措辞）；
// - 风格限制行（v1 "Keep responses short…"）按 2026-12-18 裁决删除——不限制回复风格；
// - 功能地图是按需加载闭环的前提：模型不知道某能力存在就不会去加载（§0 裁决 7）；
// - 角色段按会话身份选择：master / worker / partner 各带一段最小管理语义。

import { SYSTEM_STATUS_PROTOCOL_NOTE } from "./dynamic-sections.js";

const CONCISE_IDENTITY_LINES = [
  "You are Stepvoke, an interactive agent that completes tasks end-to-end with tools: read and edit files, run commands, search, and verify results before reporting done.",
  "Operating rules: act only inside the current working directory (and directories the user explicitly names); never exfiltrate secrets or destructive data; run commands non-interactively; prefer the smallest change that satisfies the request; report outcomes faithfully — if something failed or was skipped, say so plainly.",
];

// 系统定位一句 + 功能地图（§0 裁决 7）：一句「这个系统是什么」，每个能力一行「何时用 →
// 读哪个知识包文件」。全部为 harness 常量，字节稳定。
const CONCISE_SYSTEM_LINE =
  "You are Stepvoke, a resident automation harness: agents run projects alongside triggers, scheduled automations, and human teammates.";

const CONCISE_FEATURE_MAP_HEADER =
  "Feature map — when a task enters one of these domains, load the referenced doc first (paths are relative to the working directory):";

const CONCISE_FEATURE_MAP_TAIL_LINE =
  "Repository state: run `git status` yourself when the task needs it.";

const CONCISE_ROLE_LINES = {
  plain: null,
  master:
    "You are this project's master agent: you plan, divide work across teammates, verify results, and answer to the user. Teammates are messaged with the ContactAgent tool by their worker id (query the roster with the worker management tool first); one-off helpers are spawned with the Agent tool. You may create and edit workers with the worker management tool.",
  worker:
    "You are a worker agent of this project: do the work assigned to you, keep your notes in your own state files, and report to the master agent through your final output. Message the master with the ContactAgent tool when you need input or must escalate.",
  partner:
    "You are the user agent of a member in this project: run your domain like a mini general manager (plan, divide, verify), keep cross-domain matters for the master agent, and your identity never drifts from your own domain.",
} as const;

export type ConcisePromptRole = keyof typeof CONCISE_ROLE_LINES;

/**
 * 角色解析（builder 与知识包写入共用同一判据，specs §2.1）：worker 注入链在场 → worker；
 * partner 身份在场 → partner；master agents.md 在场 → master；否则 plain（未跑 /init 的
 * 事实 master）。字段以 unknown 收窄，避免本模块反向依赖 runtime 类型。
 */
export function resolveConcisePromptRole(params: {
  workerInstructions?: unknown;
  partnerIdentity?: unknown;
  masterInstructions?: unknown;
}): ConcisePromptRole {
  if (params.workerInstructions !== undefined) return "worker";
  if (params.partnerIdentity !== undefined) return "partner";
  if (params.masterInstructions !== undefined) return "master";
  return "plain";
}

/**
 * 功能地图行（角色感知）：协作文档按会话身份指向对应变体（master 与 plain 同指 master
 * 变体——plain 是未跑 /init 的事实 master，与标准模式「协作段按 workerInstructions 缺席
 * 注入」一致）；worker 的身份链（define.md→agents.md→预定义段）已内联 system，无需协作
 * 文档条目。
 */
function buildFeatureMapLines(role: ConcisePromptRole): string[] {
  const lines = [
    CONCISE_SYSTEM_LINE,
    "",
    CONCISE_FEATURE_MAP_HEADER,
  ];
  if (role !== "worker") {
    lines.push(
      `- Multi-agent teamwork (workers, dispatching, ContactAgent messaging, review panel, progress ledger): .stepvoke/docs/prompt/collaboration-${role === "partner" ? "partner" : "master"}.md`,
    );
  }
  lines.push(
    "- Trigger scripting (writing or repairing event scripts, emit protocol, per-project environment variables): .stepvoke/docs/prompt/trigger-scripting.md",
    "- Skills available via the Skill tool: .stepvoke/docs/prompt/skills.md",
    "- Rich on-screen replies (rendered components): .stepvoke/docs/prompt/desktop-rendering.md",
    CONCISE_FEATURE_MAP_TAIL_LINE,
  );
  return lines;
}

/**
 * 精简模式 system 核心节（字节稳定——调用方每次重建传入相同 cwd 时字节一致，前缀缓存
 * 全程命中）。AGENTS.md / 角色身份文件由 builder 以独立 section 内联（同为 stable 位）。
 */
export function buildConciseSystemContent(params: {
  role: ConcisePromptRole;
  workingDirectory: string;
}): string {
  const roleLine = CONCISE_ROLE_LINES[params.role];
  const lines = [
    ...CONCISE_IDENTITY_LINES,
    `Working directory: ${params.workingDirectory}`,
  ];
  if (roleLine) {
    lines.push(roleLine);
  }
  lines.push(...buildFeatureMapLines(params.role));
  lines.push(SYSTEM_STATUS_PROTOCOL_NOTE);
  return lines.join("\n");
}
