import { z } from "zod";
import { toToolJsonSchema } from "./json-schema.js";

// ============================================================
// ManageAgentFiles Tool - 共享面文件登记表的智能体工具面
// ============================================================
// 2026-12-13（specs/partner-agents.md §6/§7）：共享面文件登记表（agent_files 中央目录，
// 只存相对路径不存内容）的唯一工具面。登记覆盖三层的第②层（提示词契约旁路）：凡未经
// 文件工具的写入（bash 重定向、mv、脚本写）都必须手动登记——契约文案在工具描述承载。
// 主路径（文件写工具 post-hook 自动登记）不经本工具。动作经 AgentFilesRuntimePort 反向
// 请求落到 host 登记服务（可见性并集读面过滤、墓碑/改名配对语义在服务层强制）。
// 对账三动作（reconcile_report / mark_reconciled）与 set_allowed_users 服务层仅放行
// master（v1 对账只有 master，specs §7 后置条款）。

export const MANAGE_AGENT_FILES_TOOL_NAME = "ManageAgentFiles";

export const MANAGE_AGENT_FILES_ACTIONS = [
  "list",
  "register",
  "set_status",
  "set_allowed_users",
  "reconcile_report",
  "mark_reconciled",
] as const;

/** 条目输出镜像（strict，形状对齐 @stepvoke/shared agentFileEntrySchema）。 */
const agentFileModifierOutputSchema = z
  .object({
    personId: z.string().min(1).max(64),
    writer: z.string().min(1).max(64),
    at: z.string().min(1),
  })
  .strict();

const agentFileEntryOutputSchema = z
  .object({
    fileId: z.string().min(1),
    relPath: z.string().min(1),
    kind: z.enum(["rules", "coord", "knowledge", "index", "status", "other"]),
    domain: z.string().nullable(),
    creator: z.string().min(1).max(64),
    creatorWriter: z.string().min(1).max(64),
    modifiers: z.array(agentFileModifierOutputSchema),
    allowedUsers: z.array(z.string()),
    createdAt: z.string(),
    updatedAt: z.string(),
    contentHash: z.string().nullable(),
    size: z.number().int().nonnegative().nullable(),
    mtime: z.number().int().nonnegative().nullable(),
    status: z.enum(["active", "deleted"]),
  })
  .strict();

export const ManageAgentFilesOutputSchema = z
  .object({
    /** list 返回可见条目（读面过滤后）。 */
    entries: z.array(agentFileEntryOutputSchema).optional(),
    /** register / set_allowed_users 返回受影响条目本体。 */
    entry: agentFileEntryOutputSchema.optional(),
    /** set_status / mark_reconciled 确认。 */
    ok: z.boolean().optional(),
    reconciledAtMs: z.number().int().nonnegative().optional(),
    /** reconcile_report 返回对账报告（水位 + diff + 自愈结果）。 */
    report: z
      .object({
        watermarkMs: z.number().int().nonnegative(),
        diff: z.array(
          z
            .object({
              entry: agentFileEntryOutputSchema,
              changedBy: z.array(agentFileModifierOutputSchema),
            })
            .strict(),
        ),
        selfHeal: z
          .object({
            registered: z.array(z.string()),
            tombstoned: z.array(z.string()),
            renamed: z.array(z.object({ from: z.string(), to: z.string() }).strict()),
          })
          .strict(),
      })
      .optional(),
    message: z.string().optional(),
    error: z.string().optional(),
  })
  .strict();
export type ManageAgentFilesOutput = z.infer<typeof ManageAgentFilesOutputSchema>;
export const ManageAgentFilesOutputJsonSchema = toToolJsonSchema(ManageAgentFilesOutputSchema);

export const ManageAgentFilesInputSchema = z
  .object({
    action: z
      .enum(MANAGE_AGENT_FILES_ACTIONS)
      .describe(
        [
          "Manage the shared-face file registry (specs/partner-agents.md): a central catalog of project rule/progress/knowledge files recording WHO created/modified each file and WHO can see it. The registry stores RELATIVE PATHS ONLY, never content.",
          "",
          "REGISTRATION CONTRACT: any write that did NOT go through the file tools (bash redirection, mv, scripts) MUST be manually registered here with `register` — same for path renames/moves done via commands. Writes through the file tools are auto-registered; use this tool to fix misses.",
          "",
          "Actions:",
          "- list: entries visible to you (visibility = creator ∪ all modifiers ∪ allowed_users; empty allowed_users means all modifiers can see).",
          "- register: register/update a file entry after a non-tool write (relPath relative to project root, inside AGENTS.md or .stepvoke/**).",
          "- set_status: tombstone (deleted) or restore (active) an entry - deletion is a tombstone, history is preserved.",
          "- set_allowed_users: manually grant visibility (master/owner only).",
          "- reconcile_report: master's reconcile routine step 1+2 - changed-entries diff since the watermark plus a self-heal scan (auto-registers missed files, tombstones missing ones, pairs renames by content hash). Master only.",
          "- mark_reconciled: advance the reconcile watermark after reading the report (master only).",
        ].join("\n"),
      ),
    relPath: z
      .string()
      .min(1)
      .max(512)
      .optional()
      .describe(
        "Project-root relative path (required by register / set_status when fileId absent). Forward slashes; must be AGENTS.md or under .stepvoke/.",
      ),
    fileId: z.string().min(1).optional().describe("Stable entry id (preferred over relPath for set_status / set_allowed_users)."),
    status: z.enum(["active", "deleted"]).optional().describe("set_status only."),
    personIds: z
      .array(z.string().min(1))
      .max(200)
      .optional()
      .describe("set_allowed_users only: person ids granted visibility (replaces the previous list)."),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (input.action === "register") {
      if (input.relPath === undefined) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["relPath"], message: "register requires relPath." });
      }
      return;
    }
    if (input.status !== undefined && input.action !== "set_status") {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["status"], message: "status is only valid for set_status." });
    }
    if (input.personIds !== undefined && input.action !== "set_allowed_users") {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["personIds"], message: "personIds is only valid for set_allowed_users." });
    }
    if (
      (input.action === "set_status" || input.action === "set_allowed_users") &&
      input.fileId === undefined &&
      input.relPath === undefined
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["fileId"],
        message: `${input.action} requires fileId or relPath.`,
      });
    }
  });

export type ManageAgentFilesInput = z.infer<typeof ManageAgentFilesInputSchema>;
export const ManageAgentFilesInputJsonSchema = toToolJsonSchema(ManageAgentFilesInputSchema);
