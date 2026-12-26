import { z } from "zod";

/**
 * 共享面文件登记表协议（2026-12-13，正身 specs/partner-agents.md §6）：合伙人制多管理
 * 节点下，把项目内规则/进度/知识库等共享面文件登记成中央目录（manifest），登记粒度
 * 承载「谁创建、谁改过、谁能看」——master 对账轮的 diff 查询面（§7）与未来用户隔离
 * 环境的分发投影（某用户环境只拉取「可见人包含该用户」的文件）都以本表为计算面。
 *
 * 定位红线：**登记表是目录不是存储**——只存文件相对路径与元数据，永不存文件内容
 * （用户裁决「不是文件存表里，只存文件相对路径就行」）；「登记表是目录不是门禁」，
 * 可见性在单盘世界只是提示词契约与读面过滤（防误触非安全边界，specs/partner-agents.md §4），
 * 将来「只允许下载已授权文件」的强制力在分发服务层。
 *
 * 与 project_env_vars（0013）同构：中央库（tasks-index.sqlite）按项目分桶、内容在别处。
 * 登记覆盖三层（§6）：①文件写工具 post-hook 自动登记（主路径）②提示词契约手动登记
 * （bash 重定向/mv 等旁路写入，配套受管工具 ManageAgentFiles）③对账轮自愈扫描补登
 * （兜底，按 content_hash 配对识别改名）。
 */

/** 登记条目类别：按路径自动归类（classifyAgentFileKind），不采信调用方传值。 */
export const AGENT_FILE_KINDS = ["rules", "coord", "knowledge", "index", "status", "other"] as const;
export type AgentFileKind = (typeof AGENT_FILE_KINDS)[number];

/** 墓碑语义：删除 = status 置 deleted（行保留，同步时传播删除；对齐触发器伪删除先例）。 */
export const AGENT_FILE_STATUSES = ["active", "deleted"] as const;
export type AgentFileStatus = (typeof AGENT_FILE_STATUSES)[number];

/** 登记范围（specs/partner-agents.md §6）：项目根 AGENTS.md + .stepvoke/** ——不扫全仓库。 */
export const AGENT_FILE_SCOPE_PREFIXES = ["AGENTS.md", ".stepvoke/"] as const;

/** rel_path 归一化：反斜杠 → 正斜杠、trim、剥前导 ./（唯一收口，调用方不得自行处理）。 */
export function normalizeAgentFileRelPath(rawPath: string): string {
  const unified = rawPath.trim().replace(/\\/g, "/");
  const stripped = unified.startsWith("./") ? unified.slice(2) : unified;
  return stripped.replace(/\/+/g, "/");
}

export type AgentFileRelPathValidation =
  | { ok: true; relPath: string }
  | { ok: false; error: string };

/**
 * rel_path 唯一校验收口：必须落在登记范围内（AGENTS.md 或 .stepvoke/**）、相对路径、
 * 无 .. 逃逸、长度上限。服务写入与工具面输入共用（错误文案直出给模型/用户）。
 */
export function validateAgentFileRelPath(rawPath: string): AgentFileRelPathValidation {
  const relPath = normalizeAgentFileRelPath(rawPath);
  if (relPath.length === 0) return { ok: false, error: "文件相对路径不能为空" };
  if (relPath.length > 512) return { ok: false, error: `文件相对路径过长（上限 512 字符）：${relPath}` };
  if (relPath.startsWith("/") || /^[a-zA-Z]:/.test(relPath)) {
    return { ok: false, error: `文件相对路径必须是项目根相对路径，不允许绝对路径：${relPath}` };
  }
  const segments = relPath.split("/");
  if (segments.some((segment) => segment === ".." || segment.length === 0)) {
    return { ok: false, error: `文件相对路径不允许 .. 或空段：${relPath}` };
  }
  const inScope =
    relPath === "AGENTS.md" || relPath === ".stepvoke" || relPath.startsWith(".stepvoke/");
  if (!inScope) {
    return {
      ok: false,
      error: `文件不在登记范围内（仅 AGENTS.md 与 .stepvoke/** 登记为共享面）：${relPath}`,
    };
  }
  return { ok: true, relPath };
}

/**
 * 类别自动归类（登记时机制层派生，不采信模型传值）：
 * - rules：`.stepvoke/agents/shared/rules.md` 与 shared 规则文件
 * - coord：`.stepvoke/agents/shared/coord/**` 协调/对账注记
 * - knowledge：路径含 knowledge 段
 * - index：AGENTS.md / agents.md / define.md（概览与索引面）
 * - status：workers.json / reconcile-state.json / plan/** 等状态文件
 * - other：其余
 */
export function classifyAgentFileKind(relPath: string): AgentFileKind {
  const unified = normalizeAgentFileRelPath(relPath);
  const lower = unified.toLowerCase();
  if (lower === ".stepvoke/agents/shared/rules.md" || lower.startsWith(".stepvoke/agents/shared/rules")) {
    return "rules";
  }
  if (lower.startsWith(".stepvoke/agents/shared/coord/")) {
    return "coord";
  }
  if (lower.split("/").includes("knowledge")) {
    return "knowledge";
  }
  if (lower === "agents.md" || lower.endsWith("/agents.md") || lower.endsWith("/define.md")) {
    return "index";
  }
  if (
    lower === ".stepvoke/agents/workers.json" ||
    lower.endsWith("reconcile-state.json") ||
    lower.split("/").includes("plan") ||
    lower.endsWith("todo.md")
  ) {
    return "status";
  }
  return "other";
}

/** 单项目登记条目上限（防滥用；对齐 PROJECT_ENV_MAX_VARS_PER_PROJECT 的预算思路）。 */
export const AGENT_FILES_MAX_PER_PROJECT = 2_000;

/** 写入者身份（会话身份机制层派生，不采信模型传值）：user 直写 / master / worker:<id> /
    partner:<personId>（分管管理节点）。 */
export type AgentFileWriterIdentity = "user" | "master" | `worker:${string}` | `partner:${string}`;

export function isAgentFileWriterIdentity(value: unknown): value is AgentFileWriterIdentity {
  return (
    value === "user" ||
    value === "master" ||
    (typeof value === "string" &&
      (value.startsWith("worker:") || value.startsWith("partner:")) &&
      value.length > "worker:".length)
  );
}

/**
 * 登记动作发起者（人 + 写入者身份二元组；specs/partner-agents.md §6）：personId 来自
 * 批 1 轮级 requesterUserId 链（owner 恒 LOCAL_OWNER_PERSON_ID），writer 来自会话身份
 * 机制层派生（不采信模型传值，project-env actor 同款纪律）。分管合伙人会话 writer =
 * `partner:<personId>`（域归属元数据在 workers.json；可见性按 personId 并集，不受
 * writer 影响）。对账动作（reconcile_report / mark_reconciled / set_allowed_users）
 * 服务层仅放行 writer === "master"（v1 对账只有 master，§7 后置条款）。
 */
export interface AgentFileActor {
  /** 人（personId）。 */
  personId: string;
  /** 写入者身份（user / master / worker:<id> / partner:<personId>）。 */
  writer: AgentFileWriterIdentity;
  /**
   * 本次写入的域归属（登记时盖到条目 domain 列；仅当条目 domain 为空时生效——先到先得）：
   * master 会话 null（共享面）；分管会话 = 其 personId；worker 会话 = 名册 ownerId
   * （缺席 null）。读面过滤消费同一字段（§5：分管/worker 读自己域 + 共享面）。
   */
  domain?: string | null;
}

/** 登记条目（服务面/工具面/UI 共用形状；modifier 行来自子表聚合）。 */
export const agentFileModifierSchema = z
  .object({
    /** 人（personId；owner 恒 LOCAL_OWNER_PERSON_ID）。 */
    personId: z.string().min(1).max(64),
    /** 写入者身份（会话身份派生）。 */
    writer: z.string().min(1).max(64),
    /** 该人该写入者最后一次写入时间（ISO）。 */
    at: z.string().min(1),
  })
  .strict();
export type AgentFileModifier = z.infer<typeof agentFileModifierSchema>;

export const agentFileEntrySchema = z
  .object({
    /** 稳定条目 id（uuid；改名/移动只更新 rel_path，id 与修改历史不断——用户裁决）。 */
    fileId: z.string().min(1),
    /** 项目根相对路径（归一化正斜杠）。 */
    relPath: z.string().min(1),
    kind: z.enum(AGENT_FILE_KINDS),
    /** 归属域（分管 personId）；null = 共享面。 */
    domain: z.string().nullable(),
    /** 创建人（personId）。 */
    creator: z.string().min(1).max(64),
    /** 创建时的写入者身份。 */
    creatorWriter: z.string().min(1).max(64),
    /** 全部历史修改人（子表聚合；含创建时刻的首条）。 */
    modifiers: z.array(agentFileModifierSchema).default([]),
    /** 可访问人（手动设置；personId 列表）。为空 = 默认全部修改人可见（用户裁决，回落不 fail-closed）。 */
    allowedUsers: z.array(z.string().min(1).max(64)).default([]),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
    /** 内容 sha256（差量同步与对账改名配对用；登记时未知为 null）。 */
    contentHash: z.string().nullable(),
    size: z.number().int().nonnegative().nullable(),
    mtime: z.number().int().nonnegative().nullable(),
    status: z.enum(AGENT_FILE_STATUSES),
  })
  .strict();
export type AgentFileEntry = z.infer<typeof agentFileEntrySchema>;

/**
 * 可见性口径（specs/partner-agents.md §6 用户裁决）：**可见人 = 创建人 ∪ 全部历史修改人
 * ∪ allowed_users**；allowed_users 为空时默认全部修改人可见（回落不 fail-closed）——
 * 并集公式本身已蕴含该回落，此处显式成函数是为了未来隔离环境的投影取数有唯一收口。
 */
export function computeVisiblePersons(entry: {
  creator: string;
  modifiers: Array<{ personId: string }>;
  allowedUsers: string[];
}): string[] {
  return [...new Set([entry.creator, ...entry.modifiers.map((m) => m.personId), ...entry.allowedUsers])];
}

export function isAgentFileVisibleTo(
  entry: { creator: string; modifiers: Array<{ personId: string }>; allowedUsers: string[] },
  personId: string,
): boolean {
  return computeVisiblePersons(entry).includes(personId);
}

/** 巡检周期设置（specs/partner-agents.md §7；仅合伙制项目生效，单 master 项目不挂）。 */
export const AGENT_RECONCILE_DEFAULT_CRON = "0 4 * * *";

/**
 * 巡检系统订阅（触发器注册表 system 型 + schedule；specs §7 实现挂点）。机制名对账轮
 * 不变；触发器展示名 2026-12-26 用户裁决改「多用户进度巡检」（原「对账」用户不可读），
 * 存量合伙制项目靠幂等 name 比对自动重播种改名。
 */
export const AGENT_RECONCILE_TRIGGER_ID = "trg-agent-reconcile";
export const AGENT_RECONCILE_TRIGGER_NAME = "多用户进度巡检";

/** 巡检订阅 README（触发器文件夹详情/系统提示词注入，同 ops-panel 订阅先例）。 */
export const AGENT_RECONCILE_TRIGGER_README = [
  "系统播种的多用户进度巡检（合伙人制多用户协同，specs/partner-agents.md §7）。",
  "",
  "- 订阅者：项目主智能体（master）；任何智能体与用户不可停用/删除/修改本条目。",
  "- 到点：引擎按注册表 schedule 定时 fire（默认每日 04:00，项目设置可调 cron/interval，",
  "  可设「仅手动」关闭定时）；无变更时不唤醒（巡检是定期消除盲区，不是例行播报）。",
  "- 手动同步：master 会话 /sync 命令，或直接调用 ManageAgentFiles reconcile_report。",
  "- 流程：查共享文件登记表水位 diff（谁改了什么）→ 自愈扫描（补登/墓碑/hash 配对改名）→",
  "  master 自主裁量阅读 → 写巡检注记到 .stepvoke/agents/shared/coord/ →",
  "  ManageAgentFiles mark_reconciled 推进水位。",
  "- 「清单是视野，不是任务清单」：diff 只用于消除盲区与发现冲突，不得越级指挥域内细节。",
].join("\n");

export const agentReconcileScheduleSchema = z
  .object({
    /** cron：自定义 cron 表达式（触发器引擎 scheduled 同款语义）；interval：固定分钟间隔；manual：仅手动。 */
    mode: z.enum(["cron", "interval", "manual"]),
    /** mode=cron 时的 5 段 cron 表达式（本机时区）。 */
    cron: z.string().min(1).max(64).optional(),
    /** mode=interval 时的间隔分钟数（下限 1：2026-12-21 用户裁决放开 15 下限——无 diff 到点静默跳过不唤醒 master，短周期空转零成本，测试期需要分钟级间隔；上限 10080 = 7 天）。 */
    intervalMinutes: z.number().int().min(1).max(10_080).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.mode === "cron" && (value.cron === undefined || value.cron.trim().length === 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["cron"], message: "mode=cron requires cron expression." });
    }
    if (value.mode === "interval" && value.intervalMinutes === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["intervalMinutes"],
        message: "mode=interval requires intervalMinutes.",
      });
    }
  });
export type AgentReconcileSchedule = z.infer<typeof agentReconcileScheduleSchema>;
