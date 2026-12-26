// 导出为模板弹窗（specs/project-templates.md §9，2026-12-22）：单入口两模式。
// 直接导出 = 服务面程序化（复制+排除+清单+zip，快、零 token、不检查敏感信息）；
// 智能导出 = 主智能体会话 /project-export（master+subagent 裁剪，慢、适合分享）。
// 门控在侧栏装配处（机主+桌面+本地项目）；本组件假定已过门控，服务缺席不渲染主流程。
import { useState } from "react";
import { Check, FolderOpen, Rocket, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog.js";
import { Button } from "@/components/ui/button.js";
import { useOptionalBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useStepvokeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import type { ProjectTemplateExportResult } from "@stepvoke/shared";
import type { ProjectSidebarProps, VirtualProject } from "@/project-sidebar/contract.js";

export function ProjectTemplateExportDialog({
  project,
  onCreateTask,
  onClose,
}: {
  project: VirtualProject;
  onCreateTask: ProjectSidebarProps["onCreateTask"];
  onClose(): void;
}) {
  const { intl } = useStepvokeIntl();
  const msg = (id: string) => intl.formatMessage({ id: `project.templateExport.${id}` });
  const services = useOptionalBaseWorkspaceServices();
  const templatesService = services?.projectTemplatesService;
  const projectEnvService = services?.projectEnvService;
  const platform = useOptionalPlatform();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProjectTemplateExportResult | null>(null);

  const rootPath =
    project.roots.find((root) => root.isPrimary)?.rootPath ?? project.roots[0]?.rootPath;

  // 直接导出：env 表 → 只含声明的清单（key/description/isSecret，值不出库——specs §9.1
  // 职责分界同实例化链）；env 服务缺席/读取失败时声明降级为空（导出主链路不被连坐）。
  const runDirectExport = () => {
    if (!templatesService || !rootPath || busy) return;
    void (async () => {
      setBusy(true);
      setError(null);
      try {
        let declarations;
        if (projectEnvService) {
          try {
            const vars = await projectEnvService.listVars({ workspacePath: rootPath });
            declarations = vars.map((entry) => ({
              key: entry.key,
              ...(entry.description ? { description: entry.description } : {}),
              ...(entry.isSecret ? { isSecret: true } : {}),
            }));
          } catch (cause) {
            logger.warn("[project-template-export] env 声明读取失败，按空声明导出", { cause });
          }
        }
        const outcome = await templatesService.exportProjectToZip({
          sourceDir: rootPath,
          projectName: project.name,
          ...(declarations && declarations.length > 0 ? { envVarDeclarations: declarations } : {}),
        });
        setResult(outcome);
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        logger.error("[project-template-export] 直接导出失败", cause);
        setError(message);
      } finally {
        setBusy(false);
      }
    })();
  };

  // 智能导出：经既有新建任务链开主智能体会话，/project-export 预填草稿不自动发送
  // （specs §9.3；用户确认后发送——全应用新建入口同一语义）。
  const runSmartExport = () => {
    if (!rootPath) return;
    onCreateTask({
      projectId: project.id,
      initialPrompt: "/project-export",
      targetWorkspace: { workspacePath: rootPath },
    });
    onClose();
  };

  // 打开所在文件夹：走 openInFileManager（在文件管理器中定位选中 zip），不用
  // openExternalFile——那是默认程序打开（zip 会被压缩工具接管），Bugfix 2026-12-22 真机反馈。
  const openExportsFolder = () => {
    if (!result || !platform) return;
    void platform.openInFileManager(result.zipPath).then((outcome) => {
      if (!outcome.success) {
        logger.warn("[project-template-export] 打开所在文件夹失败", { error: outcome.error });
      }
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-w-lg gap-5" data-testid="project-template-export-dialog">
        {result ? (
          <>
            <DialogTitle>{msg("done")}</DialogTitle>
            <DialogDescription className="sr-only">{msg("title")}</DialogDescription>
            <div className="grid min-w-0 gap-3">
              <div className="flex items-center gap-2 text-foreground">
                <Check className="size-4 shrink-0 text-success" aria-hidden="true" />
                <span className="text-ui-sm">
                  {intl.formatMessage({ id: "project.templateExport.doneDetail" }, { count: result.fileCount })}
                </span>
              </div>
              <p
                className="min-w-0 break-all rounded-lg bg-surface-hover p-3 text-ui-sm text-foreground-subtle select-all"
                data-testid="project-template-export-path"
              >
                {result.zipPath}
              </p>
              <p className="text-ui-sm text-foreground-subtle">{msg("envNote")}</p>
            </div>
            <div className="flex items-center justify-end gap-2">
              {platform ? (
                <Button variant="outline" size="sm" onClick={openExportsFolder}>
                  <FolderOpen className="size-4" aria-hidden="true" />
                  {msg("openFolder")}
                </Button>
              ) : null}
              <Button size="sm" onClick={onClose}>
                {msg("close")}
              </Button>
            </div>
          </>
        ) : (
          <>
            <DialogTitle>{msg("title")}</DialogTitle>
            <DialogDescription className="sr-only">{msg("title")}</DialogDescription>
            <div className="grid min-w-0 gap-3" data-testid="project-template-export-options">
              <button
                type="button"
                data-testid="project-template-export-direct"
                disabled={busy || !templatesService || !rootPath}
                onClick={runDirectExport}
                className="grid min-w-0 gap-1 rounded-xl border border-border p-4 text-left transition-colors hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-50"
              >
                <span className="flex items-center gap-2 text-ui-base font-medium text-foreground">
                  <Rocket className="size-4 shrink-0" aria-hidden="true" />
                  {msg("direct.title")}
                  <span className="rounded-md bg-surface-hover px-1.5 py-0.5 text-ui-sm font-normal text-foreground-subtle">
                    {msg("direct.badge")}
                  </span>
                </span>
                <span className="text-ui-sm text-foreground-subtle">{msg("direct.description")}</span>
              </button>
              <button
                type="button"
                data-testid="project-template-export-smart"
                disabled={busy || !rootPath}
                onClick={runSmartExport}
                className="grid min-w-0 gap-1 rounded-xl border border-border p-4 text-left transition-colors hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-50"
              >
                <span className="flex items-center gap-2 text-ui-base font-medium text-foreground">
                  <Sparkles className="size-4 shrink-0" aria-hidden="true" />
                  {msg("smart.title")}
                </span>
                <span className="text-ui-sm text-foreground-subtle">{msg("smart.description")}</span>
                <span className="text-ui-sm text-foreground-subtle">{msg("smart.hint")}</span>
              </button>
              {error ? (
                <p role="alert" className="break-all text-ui-sm text-destructive" data-testid="project-template-export-error">
                  {msg("failed")}
                  {error}
                </p>
              ) : null}
              <p className="text-ui-sm text-foreground-subtle">{msg("envNote")}</p>
            </div>
            {busy ? (
              <p className="text-ui-sm text-foreground-subtle" data-testid="project-template-export-busy">
                {msg("running")}
              </p>
            ) : null}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
