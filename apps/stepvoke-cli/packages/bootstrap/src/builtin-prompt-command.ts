import { join } from "node:path";
import {
  BUILTIN_WORKFLOW_COMMAND_NAME,
  expandBuiltinWorkflowCommandPrompt,
} from "./builtin-workflow-command.js";

const BUILTIN_PROMPT_COMMAND_PATTERN = /^\/([^\s]+)(?:\s+([\s\S]*))?$/;
const INIT_COMMAND_NAME = "init";
/** 手动同步命令（2026-12-13，specs/partner-agents.md §7）：master 会话内立即执行对账例程。 */
const SYNC_COMMAND_NAME = "sync";
/** 智能导出命令（2026-12-22，specs/project-templates.md §9.2）：master 会话内执行模板导出流程。 */
const PROJECT_EXPORT_COMMAND_NAME = "project-export";

export interface ResolveStepvokeBuiltinPromptCommandOptions {
  /**
   * 动态工作流灰度门（docs/dynamic-workflow/launch.md「Gray release」）。**只有显式 false 才挡下**
   * `/workflow`：TUI / headless 从不设置该字段，那里的功能始终开启。挡下时返回 undefined，
   * 与「命令不存在」同形——`workflow` 是保留名，后续的自定义命令解析同样拒绝展开，于是原文作为
   * 普通 prompt 交给模型，与目录侧剔除它的结论一致（DWG-03）。
   */
  dynamicWorkflowEnabled?: boolean;
  workingDirectory?: string;
}

export interface ResolvedStepvokeBuiltinPromptCommand {
  /** 命中的内置命令名（`init` / `sync` / `workflow` / `project-export`），调用方据此挂命令特有的副作用（如 onDemand 激活）。 */
  name: string;
  prompt: string;
}

export function resolveStepvokeBuiltinPromptCommand(
  input: string,
  options: ResolveStepvokeBuiltinPromptCommandOptions = {},
): string | undefined {
  return resolveStepvokeBuiltinPromptCommandInvocation(input, options)?.prompt;
}

export function resolveStepvokeBuiltinPromptCommandInvocation(
  input: string,
  options: ResolveStepvokeBuiltinPromptCommandOptions = {},
): ResolvedStepvokeBuiltinPromptCommand | undefined {
  const invocation = parseBuiltinPromptCommandInvocation(input);
  if (!invocation) {
    return undefined;
  }

  if (invocation.name === INIT_COMMAND_NAME) {
    const workingDirectory = options.workingDirectory ?? process.cwd();
    return {
      name: INIT_COMMAND_NAME,
      prompt: buildInitAgentsPrompt({
        args: invocation.args,
        targetPath: join(workingDirectory, "AGENTS.md"),
        workingDirectory,
      }),
    };
  }

  if (invocation.name === SYNC_COMMAND_NAME) {
    return { name: SYNC_COMMAND_NAME, prompt: buildSyncPrompt() };
  }

  if (invocation.name === PROJECT_EXPORT_COMMAND_NAME) {
    const workingDirectory = options.workingDirectory ?? process.cwd();
    return {
      name: PROJECT_EXPORT_COMMAND_NAME,
      prompt: buildProjectExportPrompt({
        args: invocation.args,
        workingDirectory,
      }),
    };
  }

  if (invocation.name === BUILTIN_WORKFLOW_COMMAND_NAME) {
    if (options.dynamicWorkflowEnabled === false) {
      return undefined;
    }
    return {
      name: BUILTIN_WORKFLOW_COMMAND_NAME,
      prompt: expandBuiltinWorkflowCommandPrompt(invocation.args),
    };
  }

  return undefined;
}

function parseBuiltinPromptCommandInvocation(input: string): { args: string; name: string } | null {
  const match = BUILTIN_PROMPT_COMMAND_PATTERN.exec(input.trim());
  if (!match?.[1]) {
    return null;
  }
  return {
    args: match[2]?.trim() ?? "",
    name: match[1].toLowerCase(),
  };
}

function buildInitAgentsPrompt(params: {
  args: string;
  targetPath: string;
  workingDirectory: string;
}): string {
  const additionalInstructions = params.args
    ? ["", "Additional user instructions supplied with /init:", "```text", params.args, "```"].join(
        "\n",
      )
    : "";
  const masterAgentsMdPath = join(
    params.workingDirectory,
    ".stepvoke",
    "agents",
    "master",
    "agents.md",
  );

  return [
    "You are running Stepvoke's built-in /init command.",
    "",
    "Your task is to initialize the project's agent workspace in three steps: (1) the project instruction file AGENTS.md — a project briefing, not a constitution; (2) the worker roster, if recurring duties justify workers; (3) your own agent rules file (agents.md) as the master agent (主智能体) — the project's general manager (项目总管).",
    "",
    "Targets:",
    `- Workspace directory: ${params.workingDirectory}`,
    `- Project briefing file: ${params.targetPath}`,
    `- Master agent rules file: ${masterAgentsMdPath}`,
    `- Worker roster registry: ${join(params.workingDirectory, ".stepvoke", "agents", "workers.json")} (program-managed; change it only through the ManageWorkers tool)`,
    "- This command targets the current workspace only. Do not write ~/.stepvoke/AGENTS.md.",
    additionalInstructions,
    "",
    "Re-run semantics (per-step guards, no global abort): each step checks only its own target. A file that already exists is kept and never rewritten wholesale; missing pieces are filled in. Never abort the whole run because one target already exists.",
    "",
    "Step 1 — Project briefing (AGENTS.md):",
    "- If AGENTS.md already exists at the workspace root, keep it (use Edit only if an update is clearly needed) and continue with Step 2.",
    "- Otherwise inspect the repository first (Read, Glob, Grep, and safe Bash commands such as ls, find, git status, and package-manager script inspection), then create it at the workspace root.",
    "- File name must be exactly AGENTS.md.",
    "- Audience: every agent in this project (master, workers, one-off subagents) receives this file in its system prompt to quickly understand the project background. Keep it practical and short.",
    "- Content: project background and positioning; goals and current phase; overall structure (repo layout and architecture boundaries for code projects, business structure for non-code projects); collaboration notes (the roster is managed by the master agent, worker-to-worker communication goes through the master agent, outbound actions go through the review flow); glossary; recommended conventions; known gotchas.",
    "- Content discipline: this file is a briefing — project description, recommended conventions, and notes only. Anything only the master agent needs goes into your own agents.md (Step 3); anything only one worker needs goes into that worker's files (its define.md for duty statements, its agents.md or knowledge/ for the rest). Content that does not help an agent quickly understand the project must NOT go into this file.",
    "",
    "Step 2 — Worker roster:",
    "- Decide from the workspace's actual division of labor whether recurring duties justify workers. The master agent is the only required member; development and operations workers are common examples, not a required minimum. Merge roles when the project is small, and skip this step entirely for workspaces (including plain code or scratch ones) where workers add no value.",
    "- Create workers directly without asking the user for confirmation first.",
    "- Create each worker only through the ManageWorkers tool (never by writing files under .stepvoke/agents directly): pass name, description, and the prompt that becomes the worker's duty definition (define.md). The name is only the sidebar display label — pick a human-readable role name (natural words, Chinese welcome, e.g. 开发工程师), not a code-style slug; duplicates are allowed but discouraged, because addressing always uses the immutable wkr-id the tool returns (via ContactAgent, never the Agent tool). Keep the roster minimal — a worker is for a duty that will recur, not for a one-off task.",
    // 模型方案编制类别（2026-12-03，specs/model-presets.md §3.2）：与 /init 建队语义同步。
    "- Also pass each worker a modelCategory matching its duty: coding for logic/engineering duties, creation for content-production duties, plan for planning-heavy duties, general otherwise. The concrete model resolves from the user's active model preset at session time — do not pin exact models unless a worker truly needs one fixed model.",
    "- The prompt passed to ManageWorkers create IS the worker's duty definition (define.md). Write it as a duty statement:",
    "  - Who the worker is: a one-line duty; a roster member reporting to the master agent (主智能体).",
    "  - What it IS responsible for: the duty plus typical tasks.",
    "  - What it is NOT responsible for: neighboring duties it must leave alone (describe duties; never name other workers).",
    "  - Boundary handling: anything outside its duties → contact the master agent (ContactAgent); never expand on its own.",
    "  - Collaboration discipline: report to the master agent; outbound content always goes through the review flow.",
    "  - The tool scaffolds the rest: the worker's own agents.md starts as a skeleton the worker maintains itself (its findings, conventions, and knowledge index — never duty definitions), plus plan/ (one file per plan, progress updated in real time), knowledge/ (accumulated experience, freely organized), and tmp/ (disposable working files).",
    "- Re-run guard: workers that already exist are kept — never recreate them and never rewrite their define.md. Only fill gaps: if a worker's define.md exists but lacks the NOT-responsible/boundary sections, Edit to append them; if a worker's agents.md is missing, recreate only the skeleton (write the file directly: a title, one line stating it is the worker's own notes and that duty definitions live in define.md, and an empty '## Index' section).",
    "",
    "Step 3 — Master agents.md:",
    `- Create ${masterAgentsMdPath} (create the sibling plan/, knowledge/, tmp/ directories too). If it already exists, keep it.`,
    // F5（2026-11-23 用户裁决）：邮件系统未落地，媒体人工审核与重大决策的提报统一收敛为
    // "写待办（文件）"——不写 email、不写应用内通知（渠道落地前模型不应引用不存在的通道）。
    "- Write your own management rules: your identity — the project's general manager (项目总管), overall owner responsible for everything in the project; you may act in functions the roster leaves uncovered yourself, but your standing title is always 项目总管, never a single functional role; roster management rules (a worker is for a duty that will recur; when the roster or a worker's duties change, update the affected worker's define.md); dispatch strategy (worker vs one-off subagent, foreground vs background); review loop orchestration (outbound actions reviewed before publishing, media content goes to the user for manual review — record a todo item for them, keep the action ledger); pacing control (reply frequency, daily caps); major-decision threshold (write a todo item for the user before executing); file maintenance (keep AGENTS.md a briefing — anti-bloat self-check at session wrap-up); a knowledge/ index (user preferences, major decision log).",
    "",
    "After finishing, summarize: the sections you wrote in AGENTS.md, the workers you created with their duties and wkr-ids, the master agents.md path, and how the files are injected (every agent gets the project AGENTS.md in its system prompt; each worker additionally gets its define.md and its own agents.md, in that order).",
  ].join("\n");
}

/**
 * /sync 手动同步（2026-12-13，specs/partner-agents.md §7）：master 会话内立即执行与
 * 定时轮同一套对账例程（覆盖「特别重要的规则更新」场景）。正文钉固定流程与
 * 「清单是视野，不是任务清单」契约，与定时唤醒 prompt（reconcileScheduler.ts）同款纪律。
 */
function buildSyncPrompt(): string {
  return [
    "You are running Stepvoke's built-in /sync command — an immediate reconciliation pass (多用户进度巡检) of the shared-face file registry, identical to the scheduled routine (specs/partner-agents.md §7).",
    "",
    "Run the fixed routine:",
    "1. Call ManageAgentFiles with action `reconcile_report` — it returns the registry diff since the watermark (who changed what) plus a self-heal scan that has ALREADY been applied (auto-registered misses, tombstones, hash-paired renames).",
    "2. Skim the diff; deep-read only what matters (shared-face rule changes, cross-domain conflicts, integration risks). The list is a VIEW for closing your blind spots, NOT a task list — never micro-manage a partner's domain because of what you see.",
    "3. Write a short reconciliation note under `.stepvoke/agents/shared/coord/` (what you learned; follow-ups on YOUR plate only).",
    "4. Call ManageAgentFiles with action `mark_reconciled` to advance the watermark.",
    "",
    "If the report shows no changes at all, say so and stop — the watermark is already current; steps 2-4 apply only when there is a diff. Keep this turn short.",
  ].join("\n");
}

/**
 * /project-export 智能导出（2026-12-22，specs/project-templates.md §9.2）：master 会话内
 * 执行「复制 → subagent 裁剪敏感信息 → 清单 → zip → 报告」固定流程。命令正文内嵌排除
 * 清单（静态文本无法引用 services 常量——改 services/project-templates 的排除规则须
 * 同步改这里，specs §9.2 防漂移注记）。裁决纪律入文：只裁剪明确敏感信息不揣测、报告
 * 不含明文密钥、zip 先出建议后给。
 */
function buildProjectExportPrompt(params: { args: string; workingDirectory: string }): string {
  const additionalInstructions = params.args
    ? ["", "Additional user instructions supplied with /project-export:", "```text", params.args, "```"].join(
        "\n",
      )
    : "";

  return [
    "You are running Stepvoke's built-in /project-export command — export the current project as a shareable Stepvoke project template (specs/project-templates.md §9).",
    "",
    "Overview: copy the project to a staging folder, trim hardcoded sensitive information from THE COPY ONLY, write the template manifest, package the staging folder as a zip, then report to the user. The original project must remain untouched — nothing in it is modified.",
    "",
    "Hard rules:",
    "- Trim ONLY clearly sensitive values: API keys, tokens, passwords, cookies, login states, credentials embedded in URLs. Do NOT restructure, reformat, or \"improve\" anything else, and do not guess the user's intent about ambiguous content — uncertain items stay as-is and are reported instead.",
    "- NEVER quote raw secret values anywhere (conversation, subagent instructions, reports, summaries) — quoting would leak them into the session transcript. Refer to findings by file + location + category only.",
    "- Skip binary and media files (images, audio, video, archives, databases): do not read them.",
    "- Zip first, advise later: finish packaging before presenting suggestions; never block the zip on a user response.",
    "",
    "Targets:",
    `- Project directory (copy source): ${params.workingDirectory}`,
    "- Exports root (staging + zip output): the `exports` folder under the Stepvoke data root (`~/.stepvoke/exports`; resolve the user home yourself).",
    "- Staging directory: `<exportsRoot>/staging-<timestamp>/`. Zip output: `<exportsRoot>/<template-id>-<timestamp>.zip`.",
    additionalInstructions,
    "",
    "Fixed procedure (steps in order):",
    "1. Copy the whole project directory into the staging folder with shell commands, EXCLUDING exactly these paths (keep in sync with the import-side exclusion rules in specs/project-templates.md §1 plus the export-only node_modules):",
    "   `.git/`, `node_modules/`, `.stepvoke/worktrees/`, `.stepvoke/agents/*/tmp/`, `.stepvoke/triggers/*/log/`, `.stepvoke/triggers/*/state.json`, `.stepvoke/triggers/state/`.",
    "2. Trim: launch exactly ONE one-off subagent (Agent tool) against the staging folder. Its instructions:",
    "   - First locate likely-sensitive spots with pattern searches over text files (config files, dotfiles, scripts, docs with config blocks): password, passwd, secret, token, api key / api_key / apikey, credential, cookie, session, BEGIN PRIVATE KEY, sk-, bearer, authorization, jdbc, mongo://, postgres://, etc.",
    "   - Read the hits and trim ONLY clear credentials: replace each value with an obvious placeholder (e.g. YOUR_API_KEY). For a value that a script clearly reads as configuration, use the intended env var name as the placeholder (e.g. process.env.MY_API_KEY equivalent) — see the next bullet.",
    "   - When a trimmed secret was hardcoded inside a trigger script under `.stepvoke/triggers/*/`, ALSO update that trigger's entry in the copied registry `.stepvoke/triggers/registry.json`: add the env var name to the trigger's `envKeys` (create the field if missing), so the imported project surfaces a \"to fill\" env row instead of a silently broken trigger.",
    "   - Skip binary/media files. Do not touch anything non-sensitive.",
    "   - Report back to you (needReply): each trim as file + location + category/purpose (e.g. \"scripts/upload.py line 12 — hardcoded API key for the image CDN\"), each envKeys update, and the uncertain items it left untouched. No raw values.",
    "3. Manifest: create `stepvoke.template.json` at the staging root — schemaVersion: 1; id: the project directory name in kebab-case (lowercase letters/digits/hyphens); name: the project's display name (from the project AGENTS.md title if present, else the directory name); description: a 1-2 sentence introduction shown on the template card — what this project template is for and what it ships with (worker roster, triggers, env declarations to fill in); derive the wording from the project's own AGENTS.md/README intro when present, and never include sensitive values in it; envVarDeclarations: read the project env table via the ManageProjectEnv tool (list action) and emit ONLY key/description/isSecret per entry (NEVER values), merged with the env var names the trim step introduced.",
    "4. Zip: package the staging folder so the archive contains a single top-level folder named <template-id> (manifest lands at <template-id>/stepvoke.template.json). Tool choice matters for filename encoding: Windows → PowerShell `Compress-Archive`; macOS/Linux → `zip -r`. These write non-ASCII entry names as UTF-8 with the UTF-8 flag set. Do NOT use `tar -a -c -f` (bsdtar zip mode) or any tool that stores filenames in the system codepage without the UTF-8 flag — on machines with a different locale, non-ASCII names (e.g. Chinese) extract as mojibake (2026-12-23 real-machine finding).",
    "5. Clean up: verify the zip exists and is non-empty, then delete the staging folder.",
    "6. Report to the user in the conversation: the zip path; the trim summary (file + location + category — no values); which trimmed items would benefit from being set as project env vars after import (suggest keys); a reminder that a template contains no sessions and no env values — the importer fills env values in their own project.",
    "",
    "Keep this turn focused on the procedure; no exploration beyond it.",
  ].join("\n");
}
