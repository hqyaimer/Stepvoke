// ============================================================
// Artifact URI scheme 常量（含改名读兼容）—— 全仓单一事实源
// ============================================================
//
// 放在 shared（叶子包）的原因：读取持久化 artifact 引用的入口分布在三层——CLI 运行时
// （contracts / core / adapters）、host 业务服务（会话分享的防泄漏闸门）、renderer 侧的
// markdown 图片改写。三处必须认同一份代际链；上一次改名只在 contracts 收口了六个读点，
// core 里七处裸字面量与分享闸门都没跟上，这次统一改为从本文件派生。

/** 当前写入的唯一 scheme 前缀。 */
export const ARTIFACT_URI_PREFIX = "stepvoke-artifact://";
/**
 * 历史代 scheme 前缀（由近及远）。会话附件引用存于会话 JSON 与 part 表，不走 sqlite schema
 * 迁移链，按裁决「读路径双认、只写新值」处理：
 * - RobinDone(2026-11-27) 改名读兼容（specs/rename-robindone-migration.md §3.3）：RobinRun
 *   时代（≤v0.0.3）落盘的 `robinrun-artifact://`；
 * - Stepvoke(2026-12-07) 改名读兼容（specs/rename-stepvoke-migration.md §4.2）：v0.0.4 / v0.0.5
 *   落盘的 `robindone-artifact://`——真实数据里每个会话条目都带 snapshotRef / diffRef，附件
 *   url 也在其中，漏认即全部存量会话的附件与文件快照失效。
 * 品牌代际按链排列；再改一次名时把上一代前缀插到队首。
 */
export const LEGACY_ARTIFACT_URI_PREFIXES = ["robindone-artifact://", "robinrun-artifact://"] as const;

/** 全部可读的 scheme 前缀（当前 + 历史代）。 */
export const ARTIFACT_URI_PREFIXES = [ARTIFACT_URI_PREFIX, ...LEGACY_ARTIFACT_URI_PREFIXES] as const;

/**
 * 判定 uri 是否是（当前或任一历史代的）tool artifact 引用。
 * **所有读取持久化 URI 的入口必须走这里**（或 {@link artifactUriBelongsToSession}），不得直接
 * 字面量 startsWith——否则旧数据附件会被误判为非 artifact 引用：轻则不渲染，重则删除会话时
 * 被误回收。负向判定（「出现 artifact 引用即拒绝」的防泄漏闸门）同样必须走这里，否则旧代
 * 引用会绕过闸门。
 */
export function isArtifactUri(uri: string): boolean {
  return ARTIFACT_URI_PREFIXES.some((prefix) => uri.startsWith(prefix));
}

/** 判定 artifact 引用是否指向指定会话（全部 scheme 代际都认）。 */
export function artifactUriBelongsToSession(uri: string, sessionId: string): boolean {
  const encoded = encodeURIComponent(sessionId);
  return ARTIFACT_URI_PREFIXES.some((prefix) => uri.startsWith(`${prefix}${encoded}/`));
}

const ARTIFACT_URI_SCHEME_PATTERN = new RegExp(
  `^(?:${ARTIFACT_URI_PREFIXES.map(escapeRegExp).join("|")})`,
  "iu",
);

/**
 * 同 {@link isArtifactUri}，但 scheme 大小写不敏感（RFC 3986：scheme 不区分大小写）。供会话分享
 * 公开投影的防泄漏闸门使用——「出现 artifact 协议引用即拒绝」属于负向判定，改名时若闸门只认
 * 当前代，存量会话里的旧代引用会整体绕过闸门进入公开载荷。
 */
export function looksLikeArtifactUri(uri: string): boolean {
  return ARTIFACT_URI_SCHEME_PATTERN.test(uri);
}

function escapeRegExp(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}
