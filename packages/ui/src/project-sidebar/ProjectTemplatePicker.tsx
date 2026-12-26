// 模板选择器（0.0.8 批 3，specs/project-templates.md）：新建本地项目时可选「空白项目」
// 或已安装模板。服务缺席/列表空时整块不渲染（零回归）；仅本地创建提供（模板服务写的
// 是本机目录，远程创建不支持）。独立成文件：ProjectEditor 已贴 800 行上限。
import { useEffect, useState } from "react";
import type { InstalledProjectTemplate } from "@stepvoke/shared";
import { useOptionalBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useStepvokeIntl } from "@/i18n/IntlProvider.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { TemplateWorkersList } from "@/components/template-workers-list.js";

const TEMPLATE_PICKER_FIELD_LABEL = "text-ui-sm font-medium text-foreground";
const BLANK_TEMPLATE_VALUE = "__blank__";

export function ProjectTemplatePicker({
  selectedId,
  onSelect,
  disabled,
}: {
  selectedId: string | null;
  onSelect(id: string | null): void;
  disabled?: boolean;
}) {
  const { intl } = useStepvokeIntl();
  const services = useOptionalBaseWorkspaceServices();
  const service = services?.projectTemplatesService;
  const [templates, setTemplates] = useState<InstalledProjectTemplate[] | null>(null);
  useEffect(() => {
    if (!service) return;
    let alive = true;
    void service
      .listTemplates()
      .then((list) => {
        if (alive) setTemplates(list);
      })
      .catch(() => {
        if (alive) setTemplates([]);
      });
    return () => {
      alive = false;
    };
  }, [service]);
  if (!service || !templates || templates.length === 0) return null;
  return (
    <div className="grid min-w-0 gap-1.5" data-testid="project-template-picker">
      <label className={TEMPLATE_PICKER_FIELD_LABEL} htmlFor="project-template">
        {intl.formatMessage({ id: "project.template.title" })}
      </label>
      <Select
        value={selectedId ?? BLANK_TEMPLATE_VALUE}
        onValueChange={(value) => onSelect(value === BLANK_TEMPLATE_VALUE ? null : value)}
        disabled={disabled}
      >
        <SelectTrigger
          id="project-template"
          data-testid="project-template-select"
          className="h-9 w-full min-w-0 rounded-lg *:data-[slot=select-value]:w-full *:data-[slot=select-value]:min-w-0"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" className="w-(--radix-select-trigger-width)">
          <SelectItem value={BLANK_TEMPLATE_VALUE} data-template-id={BLANK_TEMPLATE_VALUE}>
            {intl.formatMessage({ id: "project.template.blank" })}
          </SelectItem>
          {templates.map((template) => (
            <SelectItem
              key={template.manifest.id}
              value={template.manifest.id}
              data-template-id={template.manifest.id}
            >
              {template.manifest.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {selectedId ? (
        <div className="grid min-w-0 gap-1.5" data-testid="project-template-detail">
          {(() => {
            const selected = templates.find((template) => template.manifest.id === selectedId);
            if (!selected) return null;
            return (
              <>
                {selected.manifest.description ? (
                  <p className="break-all text-ui-sm text-foreground-subtle">
                    {selected.manifest.description}
                  </p>
                ) : null}
                <TemplateWorkersList workers={selected.workers} />
              </>
            );
          })()}
        </div>
      ) : null}
    </div>
  );
}
