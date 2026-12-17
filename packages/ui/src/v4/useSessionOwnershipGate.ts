// 会话按用户隔离的输入门（2026-12-15 批 4，specs/multi-user.md §3.3/§12.17/§6.1）：每个会话
// 至多一个人类归属人——**成员对非本人名下会话一律输入禁用**（owner 只读围观成员会话、
// 成员对 master/worker 共享会话与他人会话只读；2026-12-15 用户裁决收口「只判断会话是否
// 本人创建的」——此前 worker 共享会话放行输入靠服务面路径 B 改投，「在别人会话打字、
// 消息出现在别处」与 master 改投同款困惑，真机复现后随改投一并撤除）。成员跟 worker
// 对话的正道 = 该 worker 分组「新建对话」→ 成员私有会话（cwd=成员环境，创建即归属，
// 草稿预热 createSession 携带 targetWorkerId，host 门面执法开/复用）；成员草稿
// （sessionId=null）放行——createSession 由服务面路由复用进本人用户代理。服务面执法
// （resolveSendTarget direct/forbidden）是权威，本门只是 UI 双保险面板。
// 归属数据三源并读（优先级递减）：
// - sessions-index summary（partner 用户代理章 + worker 会话身份；live 与冷种子由 CLI 投影。
//   partner 章依赖 CLI 落盘 worker_identity 列的 partner shape——2026-12-15 起落库补齐，
//   之前只在内存 runtime config，CLI 重启后本章全缺）；
// - 项目目录树 tree.tasks（ProjectDirectory 通道 host 现查，meta 全量；成员页无 listTasks
//   查询时是唯一可用的 host 侧章源）；
// - 任务查询缓存 taskMetaByEntityKey（owner 桌面的 listTasks 查询填充；成员页恒空）。
// 判定键 = personId 精确相等（显示名可重复，同 PrincipalContext 口径）。
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { usePrincipal } from "@/principal/PrincipalContext.js";
import { useOptionalProjectDirectory } from "@/project-sidebar/ProjectDirectoryProvider.js";
import { buildTaskWorkspaceKey } from "@/lib/taskQueryCache.js";
import { useTaskQueryCacheStore } from "@/store/taskQueryCacheStore.js";
import {
  acquireSessionsIndex,
  releaseSessionsIndex,
  type SessionsIndexScope,
} from "@/v4/sessionsIndexRegistry.js";
import type { SessionsIndexStore } from "@/v4/sessionsIndexStore.js";
import type { StepvokeTaskMeta } from "@stepvoke/shared";

export interface SessionOwnershipGate {
  /** true = 该会话归属他人，输入禁用（composer 移除/只读围观提示由消费方处理）。 */
  locked: boolean;
  /** 会话归属人 personId；无归属（owner 侧共享会话/草稿）为 null。 */
  ownerPersonId: string | null;
}

export function useSessionOwnershipGate(params: {
  workspacePath: string;
  workspaceIdentity?: string;
  /** CLI session id；null = 草稿（必无归属）。 */
  sessionId: string | null;
}): SessionOwnershipGate {
  const { workspacePath, workspaceIdentity, sessionId } = params;
  const principal = usePrincipal();
  const agentService = useBaseWorkspaceServices().stepvokeAgentService;
  const workspaceKey = workspaceIdentity?.trim() || workspacePath;

  // sessions-index 订阅（与 useWorkerSession 同款 acquire/release 引用计数生命周期）。
  const [store, setStore] = useState<SessionsIndexStore | null>(null);
  useEffect(() => {
    if (!agentService) {
      setStore(null);
      return;
    }
    const scope: SessionsIndexScope = {
      workspaceKey,
      workspacePath,
      ...(workspaceIdentity ? { workspaceIdentity } : {}),
    };
    const acquired = acquireSessionsIndex(scope, agentService);
    setStore(acquired);
    return () => releaseSessionsIndex(scope, acquired);
  }, [workspaceKey, workspacePath, workspaceIdentity, agentService]);

  const subscribe = useMemo(
    () => (listener: () => void) => store?.subscribe(listener) ?? (() => {}),
    [store],
  );
  const ownerFromIndex = useSyncExternalStore(
    subscribe,
    useMemo(() => {
      if (!store || !sessionId) return () => null;
      return () => store.getState().sessions.get(sessionId)?.partner?.personId ?? null;
    }, [store, sessionId]),
    () => null as string | null,
  );
  // host 侧 meta 章（成员私有 worker 会话）：zustand 选择器订阅，缺席 = null。
  const taskEntityKey = sessionId
    ? `${buildTaskWorkspaceKey(workspacePath, workspaceIdentity)}::${sessionId}`
    : null;
  const ownerFromMeta = useTaskQueryCacheStore((state) =>
    taskEntityKey
      ? (state.taskMetaByEntityKey[taskEntityKey] as StepvokeTaskMeta | undefined)
          ?.partnerPersonId ?? null
      : null,
  );

  // 项目目录树兜底源（2026-12-15 真机排障）：侧栏树走 ProjectDirectory 通道（host
  // readTasks 现查，ProjectTask = meta 全量），与 taskQueryCacheStore 是两条独立状态
  // ——成员页没有 listTasks 查询挂载，上面的 meta 缓存恒空，兜不住。树数据在成员页
  // 活跃（filterMemberScopedTasks 同源），按 sessionId 现查最可靠。可选订阅：独立
  // 窗口等无 Provider 场景返回 null。
  const directory = useOptionalProjectDirectory();
  const treeTask = useMemo(() => {
    if (!sessionId) return undefined;
    return directory?.tree.tasks.find((task) => task.taskId === sessionId);
  }, [directory, sessionId]);

  const ownerPersonId = ownerFromIndex ?? treeTask?.partnerPersonId ?? ownerFromMeta;
  return {
    // owner：无归属共享会话放行、他人归属（成员会话）围观锁定。
    // member（2026-12-15 用户裁决终态）：**非本人名下会话一律输入禁用**（master/worker
    // 共享、他人会话——按创建归属统一，无 worker 例外）；仅本人名下会话（UA / 私有
    // worker 会话，归属章 = 本人）与草稿放行。worker 私有会话入口 = worker 分组
    // 「新建对话」（草稿 createSession 携带 targetWorkerId）。
    locked:
      principal.role === "member"
        ? sessionId != null && ownerPersonId !== principal.personId
        : ownerPersonId != null && ownerPersonId !== principal.personId,
    ownerPersonId,
  };
}
