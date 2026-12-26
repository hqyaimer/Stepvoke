// 模板 worker 编制预览（specs/project-templates.md §4）：设置页模板卡片与创建项目
// 选择器的共用小部件。数据由 host 在 listTemplates 时从模板目录 workers.json 派生
// （active 条目）；workers 缺席/为空不渲染。图标对齐侧栏 worker 表示（Bot），
// 悬浮浮层（与侧栏「待填写」角标同款 Tooltip）显示职责全文。
import { Bot } from "lucide-react";
import type { ProjectTemplateWorker } from "@stepvoke/shared";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.js";

export function TemplateWorkersList({ workers }: { workers?: ProjectTemplateWorker[] }) {
  if (!workers || workers.length === 0) return null;
  return (
    <div
      className="flex flex-wrap items-center gap-1.5"
      data-testid="template-workers-list"
    >
      {workers.map((worker) => (
        <Tooltip key={worker.name}>
          <TooltipTrigger asChild>
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-surface px-2 py-1 text-ui-sm text-foreground-subtle">
              <Bot className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{worker.name}</span>
            </span>
          </TooltipTrigger>
          {worker.description ? (
            <TooltipContent className="max-w-[360px] break-words">
              <span className="text-ui-sm">{worker.description}</span>
            </TooltipContent>
          ) : null}
        </Tooltip>
      ))}
    </div>
  );
}
