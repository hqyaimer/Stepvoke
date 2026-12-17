import { createMessageId, type TraceContext } from "@stepvoke/contracts";
import type { RuntimeAttachmentEntry, RuntimeMessageEntry } from "../../agent/message-history.js";
import { collectAgentListingAttachment } from "../../subagent/listing.js";
import type { AgentDefinitionsSnapshot } from "../../subagent/definitions.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { resolveRuntimeEmbeddedSearchEnabled } from "../methods/embedded-search-branch.js";
import { commitTurnRequestEntries } from "../methods/turn-output-token-continuation.js";
import type { TurnRequestState } from "../methods/turn-loop-state.js";

export async function collectRuntimeAgentListing(
  runtime: AgentRuntimeInternal,
  entries: readonly RuntimeMessageEntry[],
  tools: readonly { name: string }[],
): Promise<RuntimeAttachmentEntry | undefined> {
  if (!tools.some((tool) => tool.name === "Agent")) return undefined;
  return collectAgentListingAttachment({
    definitions: await filterAgentDefinitionsForSession(runtime, runtime.getAgentDefinitions()),
    entries,
    tools,
    embeddedSearchEnabled: resolveRuntimeEmbeddedSearchEnabled(runtime),
  });
}

/**
 * 名册投影退役（2026-12-17 用户裁决「名册改为工具获取」——注入面每轮冗余且名册变动时
 * 与现实打架，真机实锤：UA 先按注入清单误报编制再改口）：**全部会话**的 Agent 工具
 * 清单只保留一次性 subagent 类型（general-purpose/Explore/插件模板）。名册 worker 的
 * 唯一读取面 = ManageWorkers 的 list 动作（master 全量；分管会话按「勾选集 ∪ 名册自有」
 * 裁剪，specs/partner-agents.md §5 名单裁剪）。worker 会话的旧规则（名册成员不是可
 * 派发对象，Agent 工具本就拒绝 wkr-* id）随本条统一收口。
 */
function filterAgentDefinitionsForSession(
  runtime: AgentRuntimeInternal,
  snapshot: AgentDefinitionsSnapshot,
): AgentDefinitionsSnapshot {
  void runtime;
  return {
    activeAgents: snapshot.activeAgents.filter((profile) => profile.worker === undefined),
  };
}

export async function appendRuntimeAgentListing(
  runtime: AgentRuntimeInternal,
  state: TurnRequestState,
  tools: readonly { name: string }[],
  traceContext: TraceContext,
): Promise<void> {
  const entry = await collectRuntimeAgentListing(runtime, state.entries, tools);
  if (!entry) return;
  // 持久化成功后才提交到权威历史，失败不能让后续请求误判为已通知。
  await runtime.persistSyntheticUserNoticeForSession({
    messageID: createMessageId(),
    sessionId: runtime.sessionId,
    source: "agent_listing_delta",
    text: entry.content,
    metadata: { runtimeMessage: entry.metadata },
    traceContext,
  });
  commitTurnRequestEntries(runtime, state, [entry]);
}
