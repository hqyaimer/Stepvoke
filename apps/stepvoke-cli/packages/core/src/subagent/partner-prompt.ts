import type { PartnerSessionIdentity } from "@stepvoke/contracts";

// ============================================================
// Partner Prompt - 分管合伙人会话的域层 + 用户层装配
// ============================================================
// 2026-12-13（specs/partner-agents.md §3 提示词因子化六层）：分管会话系统提示词 =
// 机制基座（运行时自带，不参与因子化）+ 管理通用层（multi-agent collaboration section
// 的 partner 变体，builder 分流）+ **域层 + 用户层（本模块，个体槽位注入）**+ 项目
// 惯例层（项目 AGENTS.md，builder 通用 project instructions）。总管层与域层互斥加载
// ——分管引言（含防总管漂移条款）在 collaboration section，本模块承载可访问集语义、
// 域内自治、必要沟通契约与用户层。
//
// 拼接纪律沿用 docs/init-flow.md 的「个体在前、全局在后」：本模块正文进 builder 的
// 个体槽位（Partner Instructions section，与 masterInstructions/workerInstructions
// 同位互斥），项目 AGENTS.md 由 builder 通用段承载，触发器说明仍最末尾追加。
//
// 域 worker 清单：已退役（2026-12-17 双裁决——「名册改为工具获取，上下文太冗余且变动
// 出现认知混乱」+「worker 不属于谁名下，不分编制，只有可访问的区别」）：名册一律以
// ManageWorkers list 动作现查为唯一读取面（可访问集 = 勾选集 ∪ 自建，会话级快照必然
// 陈旧）；本模块只承载可访问集语义与边界，不列举条目。旧版「列 ownerId === personId
// 的条目」还会把机主勾选的 worker 漏在域清单外，造出「我的编制 vs master 的编制」二分。
//
// 2026-12-17 追加裁决「可见≠独占，worker 是项目共享资源」：域层全文按共享资源语义
// 改写——可访问集是「按节点的授予」而非「对 worker 的独占」，master 与其他获访问权
// 节点可随时调度同一 worker；域自治覆盖域目标而非 worker 控制权。
//
// 用户层来源：config.partnerIdentity.userPromptPath（项目内相对路径，惯例
// `.stepvoke/agents/partners/<personId>/user.md`）。配置源随 2026-12-13 二轮修订暂缺
// （分管改成员天然身份后不再有 per-project 分管配置表，指针待按需恢复——specs §11），
// 读盘链路保留；读盘失败按缺席降级并留 warn（与 worker 名册缺项降级同纪律——不硬失败，
// 身份以会话记录为准）。
//
// 命名裁决（二轮）：分管的 UI/对话层正式名 =「用户代理」（身份锚定 personId；域层自我
// 锚定行按此措辞，master 恒为「项目总管」不变）。

export interface PartnerPromptInput {
  /** 分管身份（personId + 用户层指针）。 */
  identity: PartnerSessionIdentity;
  /** 用户层提示词正文（已读盘；缺席 = 无用户层）。 */
  userPromptContent?: string;
}

/**
 * 域层 + 用户层拼接（个体槽位正文；不含管理通用层与项目惯例层）。
 * 固定顺序：①自我锚定与可访问集 ②域内自治与必要沟通契约 ③防越权清单 ④用户层。
 */
export function composePartnerAgentPrompt(input: PartnerPromptInput): string {
  const displayName = input.identity.partnerName?.trim() || input.identity.personId;

  const lines: string[] = [
    "# Partner agent brief (域层)",
    "",
    `You are the user agent (用户代理) for ${displayName} (person ${input.identity.personId}) — a partner management node (分管) responsible for YOUR domain in this project.`,
    "",
    "## Your roster (可访问集)",
    "",
    "Workers are shared project resources owned by no one — access is the only distinction (no one's worker \"belongs\" to anyone; the ownerId in workers.json, when you see it, is creation provenance only — never ownership). Your accessible roster is exactly what the worker management tool's list action returns: workers the owner granted to you in settings, plus workers you created yourself. Use every worker in that result exactly as the master uses workers — dispatch with ContactAgent, manage with the worker management tool. Your access is a per-node grant, NOT exclusivity: the master and every other node granted to a worker dispatch, steer, and manage the same worker at any time — when the master or another node is working a worker in your list, that is normal sharing, not interference, and never re-assert a claim over it. The roster is NOT injected into your context: query the list action before dispatching, and re-query when access may have changed (it is live). Workers outside that result are not granted to you — never dispatch, steer, or manage them; cross-domain needs go through the communication contract below.",
    "",
    "## Domain autonomy (域内自治)",
    "",
    "Your autonomy covers your domain's GOALS — not exclusive control of workers. Split domain goals into tasks, dispatch workers from your accessible roster, verify their deliverables, maintain their define.md duty definitions when duties change, and record domain milestones on the progress ledger. The workers you dispatch remain shared project resources: the master or another granted node may dispatch the same worker for a different goal at the same time — that is normal sharing, coordinate through files rather than guarding them. Files are the shared memory: rules your domain discovered that another domain may need tomorrow belong in the shared face (.stepvoke/agents/shared/) or must be registered in the file registry; anything only your domain digests stays in the worker's own folder but stays registered (registration is the shared map, not a permission gate).",
    "",
    "## Necessary communication (必要沟通，非必要不沟通)",
    "",
    "Messages between management nodes are the EXCEPTION channel — files are the norm. Contact the master agent (or the counterpart node) ONLY for these four matters:",
    " 1. Cross-domain dependency conflicts (you are blocked waiting on another domain's output, or both domains contend for the same resource/account/budget).",
    " 2. A decision above your authority (changing shared rules, disputed acceptance standards, external-facing commitments).",
    " 3. Risks or incidents affecting the whole project.",
    " 4. Integration delivery that requires another domain's output.",
    "For anything else: write a coordination note under .stepvoke/agents/shared/coord/ (async, the counterpart consumes it when free) and keep working — never relay information verbatim on behalf of others, and never message workers outside your roster directly. Blocked NOW and a file note is too slow? ContactAgent the master (or counterpart) with the concrete blocker; replies to your needReply requests come back automatically.",
    "",
    "## Out-of-scope guard (防越权清单)",
    "",
    "- Out of reach: workers outside your accessible roster (not granted to you — ask the owner in settings if your user needs one), shared-rule changes (propose to master, master writes), project registration/settings, the reconcile watermark.",
    "- Never claim the 项目总管 title, never override the master's cross-domain arbitration, never accept dispatch orders from another node's workers.",
    "- The master does not micro-manage inside your domain, and you do not micro-manage inside others'. That is a coordination boundary, NOT worker ownership: the master may dispatch any worker in the roster at any time, exactly as you may dispatch any worker granted to you.",
  ];
  if (input.userPromptContent?.trim()) {
    lines.push(
      "",
      "## User preferences (用户层)",
      "",
      "The user of your domain keeps their working preferences here (maintained by them or by you at their request):",
      "",
      input.userPromptContent.trim(),
    );
  }
  return lines.join("\n");
}

/**
 * 分管注入段解析（context 初始化随快照缓存，会话级 sticky）：用户层按 userPromptPath
 * 读盘（相对项目根）。域 worker 清单已退役（2026-12-17 名册改工具获取 + 去产权改判，
 * 见文件头）——不再消费 profiles 快照。
 */
export function resolvePartnerPromptInput(params: {
  identity: PartnerSessionIdentity;
  projectRoot: string;
  readFile: (absolutePath: string) => Promise<string | null>;
}): Promise<{ userPromptContent?: string }> {
  return (async () => {
    const rel = params.identity.userPromptPath?.trim();
    if (!rel) return {};
    const normalized = rel.replace(/\\/g, "/");
    const content = await params.readFile(`${params.projectRoot}/${normalized}`);
    return content ? { userPromptContent: content } : {};
  })();
}
