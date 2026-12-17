// 受管 worktree 环境命令组（2026-12-15 批 4，specs/multi-user.md §8）：能力探测 +
// 删除前的驻留卸载。两者都是全局命令（envelope.sessionId = null，与 createSession 同桶）。
import type {
  CommandEnvelope,
  CommandPayloadMap,
  CommandResult,
} from "@stepvoke/shared/stepvoke-protocol-v4";
import type { V4CommandCoreHost } from "../types.js";

/**
 * runtimeCapabilities：CLI 能力位探测（worktreeCwd）。本命令的存在本身就是能力——
 * 旧 CLI 无此命令会按未知命令失败，host 编排层把「命令失败」解析为能力缺席拒建成员
 * 环境会话（fail-closed）。
 */
async function runtimeCapabilities(
  _host: V4CommandCoreHost,
  _envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  return { type: "runtimeCapabilities", worktreeCwd: true };
}

/**
 * releaseUnderDirectory：删除成员环境前的驻留卸载。执行面（residency facts 判忙 +
 * 去激活）在 v4-bridge host 钩子（与 deleteSession 同一层）；钩子缺失说明 binder
 * 接线不完整，直接失败（ACK failed），不做静默空卸载。
 */
async function releaseUnderDirectory(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["releaseUnderDirectory"];
  if (!host.releaseSessionsUnderDirectory) {
    throw new Error("v4 releaseUnderDirectory requires host.releaseSessionsUnderDirectory capability");
  }
  const { released, busy } = await host.releaseSessionsUnderDirectory(payload.directory);
  return { type: "releaseUnderDirectory", released, busy };
}

export const worktreeHandlers = {
  runtimeCapabilities,
  releaseUnderDirectory,
};
