// 工具按需加载打标回归（specs/concise-prompt-mode.md §5.2）：Stepvoke 低频大工具应恒为
// shouldDefer——打标丢失会让 schema 重新全量进冷前缀（真机 41.6K 预填充的主要构成之一）。
import { describe, expect, it } from "vitest";
import { appSettingsObjectSchema } from "@stepvoke/shared";
import { manageTriggersToolEntry } from "../src/tool/handlers/manage-triggers.js";
import { manageWorkersToolEntry } from "../src/tool/handlers/manage-workers.js";
import { manageOpsPanelToolEntry } from "../src/tool/handlers/manage-ops-panel.js";
import { manageProjectEnvToolEntry } from "../src/tool/handlers/manage-project-env.js";
import { manageAgentFilesToolEntry } from "../src/tool/handlers/manage-agent-files.js";
import { routeEventsToolEntry } from "../src/tool/handlers/route-events.js";
import { resolvePendingReplyToolEntry } from "../src/tool/handlers/pending-reply.js";
import { contactAgentToolEntry } from "../src/tool/handlers/contact-agent.js";

const DEFERRED_ENTRIES = [
  ["manage-triggers", manageTriggersToolEntry],
  ["manage-workers", manageWorkersToolEntry],
  ["manage-ops-panel", manageOpsPanelToolEntry],
  ["manage-project-env", manageProjectEnvToolEntry],
  ["manage-agent-files", manageAgentFilesToolEntry],
  ["route-events", routeEventsToolEntry],
  ["resolve-pending-reply", resolvePendingReplyToolEntry],
  ["contact-agent", contactAgentToolEntry],
] as const;

describe("tool deferral marks (module on-demand loading)", () => {
  it.each(DEFERRED_ENTRIES)("marks %s as deferred with a module search hint", (_name, entry) => {
    expect(entry.metadata.shouldDefer).toBe(true);
    expect(entry.metadata.searchHint?.length ?? 0).toBeGreaterThan(5);
  });

  it("defaults toolSearchMode to auto (safe fallback chain: native/local/off)", () => {
    const parsed = appSettingsObjectSchema.parse({});
    expect(parsed.toolSearchMode).toBe("auto");
  });
});
