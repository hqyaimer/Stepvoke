import { useEffect } from "react";
import { workerGroupId } from "@stepvoke/shared";
import { logger } from "@/logger.js";
import { usePrincipal } from "@/principal/PrincipalContext.js";
import type { VirtualProject } from "@/project-sidebar/contract.js";
import type { useTaskGroups } from "@/project-sidebar/useTaskGroups.js";

type TaskGroupsOrganization = ReturnType<typeof useTaskGroups>;

/**
 * worker 名册 → 会话组织组物化（2026-11-16 裁决，自 TaskGroupedView 抽出）：active worker
 * 各拥有确定性任务组（stepvoke-worker-<workerId>）经既有任务组管线渲染，标题同步以名册
 * 为准（注册表赢）；structure 已有同 id 且标题一致的组时跳过写，防止 ensure→广播→refresh
 * 的写放大回环。
 *
 * 成员角色不参与物化（2026-12-14 未响应回归根治点）：成员结构视图经 host scoping 按
 * 「可见智能体勾选集」收敛，未勾选的 worker 组在其视图里永远缺席 → 守卫恒不满足 →
 * ensure→refresh→organization 换引用→effect 重跑的写放大自激环路（实测 ~50 次/秒
 * ensureWorkerGroup + ~250 次/秒 read 持续数小时，main 进程日志洪泛 + RPC 拥塞，桌面端
 * 反复未响应、LAN 桥接 replayGraceExceeded 降级）。物化/标题同步是机主侧职责，成员可见
 * 的 worker 组由 scoping 放行既有组，无需成员侧兜底。
 */
export function useWorkerGroupMaterialization(params: {
  enteredProject: VirtualProject | null;
  workers: ReadonlyArray<{ id: string; name: string }>;
  organization: TaskGroupsOrganization;
}): void {
  const { enteredProject, workers, organization } = params;
  const principal = usePrincipal();
  useEffect(() => {
    // 2026-12-23 诊断（模板建项目 worker 组未物化排查）：effect 入口与跳过原因升 info
    // 留痕——此前全链静默，「读失败 / 名册空 / 成员跳过」在日志里不可区分。
    if (principal.role === "member") return;
    if (!enteredProject || workers.length === 0) {
      logger.info("[workers] 物化跳过", {
        role: principal.role,
        entered: enteredProject?.id ?? null,
        workers: workers.length,
      });
      return;
    }
    const existing = new Map(organization.structure.groups.map((group) => [group.id, group.title]));
    for (const worker of workers) {
      if (existing.get(workerGroupId(enteredProject.id, worker.id)) === worker.name) continue;
      logger.info("[workers] 物化 worker 组", { workerId: worker.id, title: worker.name });
      organization
        .ensureWorkerGroup({
          projectId: enteredProject.id,
          workerId: worker.id,
          title: worker.name,
        })
        // Error 对象直接序列化是 {}，转成字符串才能在日志里看到（如 host 未重启时的
        // "Method not found: ensureWorkerGroup"）。
        .catch((cause) =>
          logger.warn("[workers] worker 会话组织组同步失败", { error: String(cause) }),
        );
    }
  }, [enteredProject, workers, organization, principal]);
}
