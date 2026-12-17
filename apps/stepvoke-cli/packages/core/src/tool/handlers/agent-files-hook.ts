import { relative } from "node:path";
import { validateAgentFileRelPath } from "@stepvoke/shared";
import { resolveAgentFilesActor } from "./manage-agent-files.js";
import type { ToolExecutionContext } from "../types.js";

// ============================================================
// Agent Files Write Hook - 文件写工具的自动登记（三层覆盖之①层主路径）
// ============================================================
// 2026-12-13（specs/partner-agents.md §6）：Write/Edit 落盘成功后，凡命中登记范围
// （AGENTS.md / .stepvoke/**，噪音目录由服务层扫描口径过滤）即 fire-and-forget 调
// ManageAgentFiles 同款反向端口登记——作者来自轮级身份（requesterUserId 链 + 会话
// 身份域派生），不依赖提示词自觉。登记失败只留 warn（注册表是目录不是门禁，登记
// 缺失由对账自愈兜底补登，不阻塞写路径）。命令行重定向/mv 等旁路写入不经本 hook
// （③层对账自愈 + ②层手动登记契约覆盖）。

export function registerAgentFileWriteAfterTool(context: ToolExecutionContext, absolutePath: string): void {
  const port = context.agentFilesRuntimePort;
  if (!port) return;
  const relPath = relative(context.workspaceRoot, absolutePath).replace(/\\/g, "/");
  const validated = validateAgentFileRelPath(relPath);
  if (!validated.ok) return; // 范围外文件不登记（不扫全仓库，specs §6）
  const actor = resolveAgentFilesActor(context);
  // 登记失败静默吞掉：注册表是目录不是门禁（specs §4），单次登记缺失由下一轮对账
  // 自愈扫描补登（③层兜底），不阻塞写路径也不噪声化工具结果。
  void port
    .register({
      sessionId: context.sessionId,
      actor,
      relPath: validated.relPath,
    })
    .catch(() => undefined);
}
