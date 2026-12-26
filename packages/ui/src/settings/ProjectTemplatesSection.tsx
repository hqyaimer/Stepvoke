// 项目模板分区（0.0.8 批 3，specs/project-templates.md）：已装模板列表 + zip/git 导入
// + 用户模板删除。服务缺席（旧 wire/远端 scope）时整块降级提示，不影响设置页其余分区。
import { useCallback, useEffect, useState } from "react";
import type { InstalledProjectTemplate } from "@stepvoke/shared";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useStepvokeIntl } from "@/i18n/IntlProvider.js";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import { TemplateWorkersList } from "@/components/template-workers-list.js";
import { useConfirmDialog } from "@/hooks/useConfirmDialog.js";
import { toast } from "@/components/ui/toast.js";
import { SettingsGroupCard } from "@/settings/SettingsPageParts.js";

export function ProjectTemplatesSection() {
  const services = useBaseWorkspaceServices();
  const service = services.projectTemplatesService;
  const platform = useOptionalPlatform();
  const { intl } = useStepvokeIntl();
  const confirm = useConfirmDialog();
  const [templates, setTemplates] = useState<InstalledProjectTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [gitUrl, setGitUrl] = useState("");
  const [gitImporting, setGitImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!service) return;
    setLoading(true);
    try {
      setTemplates(await service.listTemplates());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, [service]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const importZip = async () => {
    if (!service || !platform?.selectFile || busy) return;
    setBusy(true);
    setError(null);
    try {
      const zipPath = await platform.selectFile();
      if (!zipPath) return;
      await service.importFromZip({ zipPath });
      toast(intl.formatMessage({ id: "settings.templates.importDone" }));
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const importGit = async () => {
    if (!service || busy) return;
    const url = gitUrl.trim();
    if (!url) return;
    setBusy(true);
    setError(null);
    try {
      await service.importFromGit({ url });
      setGitUrl("");
      setGitImporting(false);
      toast(intl.formatMessage({ id: "settings.templates.importDone" }));
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (template: InstalledProjectTemplate) => {
    if (!service) return;
    const accepted = await confirm({
      title: intl.formatMessage(
        { id: "settings.templates.removeTitle" },
        { name: template.manifest.name },
      ),
      confirmLabel: intl.formatMessage({ id: "settings.templates.removeConfirm" }),
    });
    if (!accepted) return;
    setBusy(true);
    setError(null);
    try {
      await service.removeTemplate({ id: template.manifest.id });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  if (!service) {
    return (
      <SettingsGroupCard>
        <div className="px-4 py-3 text-ui-base text-foreground-subtle">
          {intl.formatMessage({ id: "settings.templates.unavailable" })}
        </div>
      </SettingsGroupCard>
    );
  }
  return (
    <div className="space-y-4">
      <SettingsGroupCard>
        <div className="border-t border-border px-4 py-3 first:border-t-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-ui-base font-medium text-foreground">
              {intl.formatMessage({ id: "settings.templates.listTitle" })}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => void importZip()}
                data-testid="settings-templates-import-zip"
              >
                {intl.formatMessage({ id: "settings.templates.importZip" })}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => setGitImporting((open) => !open)}
                data-testid="settings-templates-import-git"
              >
                {intl.formatMessage({ id: "settings.templates.importGit" })}
              </Button>
            </div>
          </div>
          {gitImporting ? (
            <div className="mt-3 flex items-center gap-2">
              <Input
                value={gitUrl}
                onChange={(event) => setGitUrl(event.target.value)}
                placeholder={intl.formatMessage({ id: "settings.templates.gitUrlPlaceholder" })}
                className="h-8 flex-1"
                data-testid="settings-templates-git-url"
              />
              <Button size="sm" disabled={busy || !gitUrl.trim()} onClick={() => void importGit()}>
                {intl.formatMessage({ id: "settings.templates.importGitGo" })}
              </Button>
            </div>
          ) : null}
          {error ? (
            <div className="mt-3 text-ui-sm text-destructive" data-testid="settings-templates-error">
              {error}
            </div>
          ) : null}
          <div className="mt-3 space-y-2" data-testid="settings-templates-list">
            {loading ? (
              <div className="text-ui-sm text-foreground-subtlest">
                {intl.formatMessage({ id: "common.loading" })}
              </div>
            ) : templates.length === 0 ? (
              <div className="text-ui-sm text-foreground-subtlest">
                {intl.formatMessage({ id: "settings.templates.empty" })}
              </div>
            ) : (
              templates.map((template) => (
                <div
                  key={template.manifest.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
                  data-testid={`settings-templates-item-${template.manifest.id}`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-ui-base font-medium text-foreground">
                        {template.manifest.name}
                      </span>
                      <span className="rounded bg-surface px-1.5 py-0.5 text-ui-xs text-foreground-subtle">
                        {template.manifest.builtIn
                          ? intl.formatMessage({ id: "settings.templates.builtinBadge" })
                          : intl.formatMessage({ id: "settings.templates.importedBadge" })}
                      </span>
                      {template.manifest.version ? (
                        <span className="text-ui-xs text-foreground-subtlest">
                          v{template.manifest.version}
                        </span>
                      ) : null}
                    </div>
                    {template.manifest.description ? (
                      <div className="mt-0.5 truncate text-ui-sm text-foreground-subtle">
                        {template.manifest.description}
                      </div>
                    ) : null}
                    {template.workers && template.workers.length > 0 ? (
                      <div className="mt-1.5">
                        <TemplateWorkersList workers={template.workers} />
                      </div>
                    ) : null}
                    {(template.manifest.envVarDeclarations?.length ?? 0) > 0 ? (
                      <div className="mt-0.5 text-ui-xs text-foreground-subtlest">
                        {intl.formatMessage(
                          { id: "settings.templates.envDeclCount" },
                          { count: template.manifest.envVarDeclarations?.length ?? 0 },
                        )}
                      </div>
                    ) : null}
                  </div>
                  {template.manifest.builtIn ? null : (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-foreground-subtle hover:text-destructive"
                      disabled={busy}
                      onClick={() => void remove(template)}
                      data-testid={`settings-templates-remove-${template.manifest.id}`}
                    >
                      {intl.formatMessage({ id: "settings.templates.remove" })}
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </SettingsGroupCard>
    </div>
  );
}
