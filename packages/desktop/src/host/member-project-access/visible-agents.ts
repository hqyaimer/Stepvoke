/* 成员可见智能体组展开（specs/partner-agents.md §5 可见树；2026-12-26 从 host/index.ts
   抽出为可测纯函数 + 修成员 worker 组不可见缺陷）：AppSettings
   lanRemoteControlMemberVisibleAgents[personId] 的勾选集（"master" 哨兵 + worker 本体
   id）按白名单项目展开成确定性组 id 集（master 组哨兵 → mainAgentGroupId；worker id →
   workerGroupId(projectId, workerId)——2026-12-23 批 7 三修的带项目维度新形状）。 */
import { mainAgentGroupId, workerGroupId } from "@stepvoke/shared";
import { normalizeProjectPathForAccess } from "./scoping.js";

/** 主智能体哨兵（specs §5：勾选 master 表示该成员可见主智能体组）。 */
export const LAN_MEMBER_VISIBLE_AGENT_MASTER = "master";

export interface MemberVisibleAgentSettings {
  lanRemoteControlMemberVisibleAgents?: Record<string, Record<string, string[]>>;
}

export interface MemberVisibleAgentProject {
  id: string;
  roots: Array<{ rootPath: string; isPrimary?: boolean }>;
}

export interface ResolveMemberVisibleAgentGroupIdsParams {
  /** 成员 personId（attachment principal）；空 = 空集（fail-closed）。 */
  memberPersonId: string;
  /** AppSettings 现读（settingsService.get()）。 */
  settings: MemberVisibleAgentSettings;
  /** 项目库现读（projectService.readProjects()，与勾选写入同源）。 */
  projects: MemberVisibleAgentProject[];
  /** 成员白名单主目录 path 集（principal.allowedProjectPaths）。 */
  allowedPaths: ReadonlyArray<string>;
}

/**
 * 勾选集 → 组 id 集：仅白名单命中的项目参与展开；settings 键按项目主目录 path 原始串
 * 记录（写入方设置页与项目库同源），读取侧的命中判定做归一（历史缺陷：键查找曾经
 * 不归一，盘符大小写/分隔符漂移即静默失配 → worker 组整组不可见）；worker 勾选展开为
 * `stepvoke-worker-<projectId>-<workerId>` 新形状组 id（与 0017 迁移后的库内形状一致）。
 */
export function resolveMemberVisibleAgentGroupIds(
  params: ResolveMemberVisibleAgentGroupIdsParams,
): Set<string> {
  const ids = new Set<string>();
  if (!params.memberPersonId) return ids;
  const byProjectRaw =
    params.settings.lanRemoteControlMemberVisibleAgents?.[params.memberPersonId] ?? {};
  // settings 键归一查找（历史缺陷修复）：键与项目库 rootPath 本应同源，但盘符大小写/
  // 分隔符一旦漂移，裸键查找静默失配 → 勾选集展开为空 → worker 组整组不可见。白名单
  // 匹配侧（scoping.ts）一直归一，本侧对齐同口径。
  const byProject = new Map<string, string[]>();
  for (const [key, value] of Object.entries(byProjectRaw)) {
    byProject.set(normalizeProjectPathForAccess(key), value);
  }
  const allowed = new Set(params.allowedPaths.map(normalizeProjectPathForAccess));
  for (const project of params.projects) {
    if (!project.roots.some((root) => allowed.has(normalizeProjectPathForAccess(root.rootPath)))) {
      continue;
    }
    const primary = project.roots.find((root) => root.isPrimary) ?? project.roots[0];
    if (!primary) continue;
    for (const agentId of byProject.get(normalizeProjectPathForAccess(primary.rootPath)) ?? []) {
      if (agentId === LAN_MEMBER_VISIBLE_AGENT_MASTER) {
        ids.add(mainAgentGroupId(project.id));
      } else {
        ids.add(workerGroupId(project.id, agentId));
      }
    }
  }
  return ids;
}
