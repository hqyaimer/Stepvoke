import { z } from "zod";
import { toToolJsonSchema } from "./json-schema.js";

// ============================================================
// ManageOpsPanel Tool - 项目进度账本的智能体工具面
// ============================================================
// 2026-11-25 进度账本（specs/progress-ledger.md）；2026-12-26 运营面板退役后本工具
// 只承载进度账本四动作（specs/requirements-approval-feedback-panel.md §0-A：审核反馈
// 动作与 worker 变体已随面板删除；工具名按机制层命名不变纪律保留）。智能体不直连
// 账本服务，经 OpsPanelRuntimePort 反向请求落到 host 的 IOpsPanelService（master 独占
// 在服务层 assert，本文件只是形状）。条目形状与 @stepvoke/shared progressEntrySchema
// 同构；contracts 不组合另一份 zod 实例的 schema（manage-triggers 输出镜像同款约定），
// 形状漂移由契约测试守。

export const MANAGE_OPS_PANEL_TOOL_NAME = "ManageOpsPanel";

/** master 变体动作面（4）：进度账本读/追加/原位改/删除。 */
export const MANAGE_OPS_PANEL_MASTER_ACTIONS = [
  "list_progress",
  "append_progress",
  "update_progress",
  "delete_progress",
] as const;

const entryIdSchema = z
  .string()
  .regex(/^PRG-(\d{3,})$/, "Entry id must look like PRG-0001");

/** 进度条目输出镜像（strict，形状对齐 @stepvoke/shared progressEntrySchema）。 */
const progressEntryOutputSchema = z
  .object({
    id: z.string().regex(/^PRG-(\d{3,})$/, "Progress entry id must look like PRG-0001"),
    title: z.string(),
    body: z.string().optional(),
    links: z.array(z.string()).optional(),
    createdBy: z.enum(["master", "system"]),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

const opsPanelOutputBase = {
  /** list_progress 返回现存进度条目（时间正序，软删已过滤）。 */
  progressEntries: z.array(progressEntryOutputSchema).optional(),
  /** append_progress / update_progress 返回受影响进度条目本体。 */
  progressEntry: progressEntryOutputSchema.optional(),
  /** delete_progress 返回被删条目编号（软删：读路径过滤，无痕）。 */
  deletedProgressId: z.string().optional(),
  message: z.string().optional(),
  error: z.string().optional(),
} as const;

/** 输出 schema。 */
export const ManageOpsPanelOutputSchema = z.object(opsPanelOutputBase).strict();
export type ManageOpsPanelOutput = z.infer<typeof ManageOpsPanelOutputSchema>;
export const ManageOpsPanelOutputJsonSchema = toToolJsonSchema(ManageOpsPanelOutputSchema);

export const ManageOpsPanelInputSchema = z
  .object({
    action: z
      .enum(MANAGE_OPS_PANEL_MASTER_ACTIONS)
      .describe(
        "list_progress: read the project progress ledger (milestone timeline, chronological, oldest first); append_progress: record a project milestone (final states only - a phase completed, a direction change, a major decision landed, a major risk surfaced; never plans, single tasks, or in-progress churn); update_progress: fix a milestone entry in place (no edit history is kept); delete_progress: remove an ineffective or mistaken entry (the system anchor cannot be deleted).",
      ),
    entryId: entryIdSchema
      .optional()
      .describe("Target entry id (required by update_progress / delete_progress)."),
    title: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .describe("Milestone title, one line (required by append_progress; optional replacement by update_progress)."),
    body: z
      .string()
      .max(20_000)
      .optional()
      .describe("Optional detail (append_progress; optional replacement for update_progress - empty string clears it). Keep it short: depth lives in the files linked below."),
    links: z
      .array(z.string().min(1).max(512))
      .max(8)
      .optional()
      .describe("Related file paths, max 8 (append_progress / update_progress): the ledger stays one line per milestone and depth lives in these files. Empty array clears links."),
  })
  .strict()
  .superRefine((input, ctx) => {
    const needsEntry =
      input.action === "update_progress" || input.action === "delete_progress";
    if (needsEntry && input.entryId === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["entryId"], message: `${input.action} requires entryId.` });
    }
    // append_progress 必带 title；body 放宽为可空串只为 update_progress 的"清空详情"
    // 语义（实测缺陷 P2-5：文档承诺空串清空、输入层却 min(1) 拒收）；其余动作 body
    // 出现时必须非空——append_progress 空详情无意义，省略字段即可。
    if (input.action === "append_progress" && input.title === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["title"],
        message: "append_progress requires title.",
      });
    }
    if (
      input.action !== "update_progress" &&
      input.body !== undefined &&
      input.body.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["body"],
        message: `${input.action} requires a non-empty body (omit the field instead).`,
      });
    }
  });

export type ManageOpsPanelInput = z.infer<typeof ManageOpsPanelInputSchema>;
export const ManageOpsPanelInputJsonSchema = toToolJsonSchema(ManageOpsPanelInputSchema);
