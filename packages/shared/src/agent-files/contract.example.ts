import {
  agentFileEntrySchema,
  classifyAgentFileKind,
  computeVisiblePersons,
  isAgentFileVisibleTo,
  validateAgentFileRelPath,
} from "./agent-files.js";

/** agent-files 模块边界示例：rel_path 收口 → 类别归类 → 条目 schema → 可见性并集。 */

// rel_path 唯一校验收口：范围（AGENTS.md / .stepvoke/**）、相对、无 .. 逃逸。
export const exampleValidPath = validateAgentFileRelPath(".stepvoke/agents/shared/rules.md");
export const exampleEscapedPath = validateAgentFileRelPath("../outside.md"); // { ok: false, ... }

// 类别按路径自动归类，不采信调用方传值。
export const exampleKind = classifyAgentFileKind(".stepvoke/agents/shared/rules.md"); // "rules"

// 条目 schema（strict）：modifiers 子表聚合 + allowedUsers 缺省空。
const exampleEntry = agentFileEntrySchema.parse({
  fileId: "file_example01",
  relPath: ".stepvoke/agents/shared/rules.md",
  kind: "rules",
  domain: null,
  creator: "m-87ef6ab0",
  creatorWriter: "partner:m-87ef6ab0",
  modifiers: [
    { personId: "m-87ef6ab0", writer: "partner:m-87ef6ab0", at: "2026-12-15T10:00:00.000Z" },
    { personId: "owner", writer: "master", at: "2026-12-15T10:01:00.000Z" },
  ],
  createdAt: "2026-12-15T10:00:00.000Z",
  updatedAt: "2026-12-15T10:01:00.000Z",
  contentHash: null,
  size: null,
  mtime: null,
  status: "active",
});

// 可见性并集（§6 裁决）：创建人 ∪ 全部历史修改人 ∪ allowed_users；allowed_users 为空
// 时默认全部修改人可见（回落不 fail-closed）。
export const exampleVisible = computeVisiblePersons(exampleEntry);
export const exampleVisibleToOwner = isAgentFileVisibleTo(exampleEntry, "owner");
