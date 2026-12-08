// 项目配置文件历史代发现回归（specs/rename-stepvoke-migration.md §4.4）。
// 上一代版本在用户项目里写下的 robindone.json / .robindone/config.json（更早是 robinrun）
// 必须继续被发现——否则项目级 MCP / hooks / 插件声明被静默忽略。锁定：
// ①发现顺序：历史代（由远及近）在前、当前代在后（同目录并存时当前代优先）；
// ②configFileKind 覆盖全部代际（Hook 信任快照的 zod 枚举同源）；
// ③baseDir 推导对平铺 / 目录内两种形态、全部代际一致；
// ④可编辑目标只认当前工作区当前代文件（历史代只读）；
// ⑤无历史代文件时候选列表与旧实现逐项一致（不扰动既有 Hook 信任摘要）。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  WORKSPACE_HOOK_CONFIG_FILE_KINDS,
  createWorkspaceHookSourceInput,
  discoverWorkspaceHookConfigPaths,
  resolveProjectConfigBaseDir,
} from "@stepvoke/shared/workspace-hook-discovery";

const dirs: string[] = [];
function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), "hook-config-discovery-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function seedFile(root: string, relative: string): string {
  const path = join(root, relative);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, "{}");
  return path;
}

describe("项目配置文件发现（历史代）", () => {
  it("种类集合覆盖三代平铺 + 三代目录内 + explicit", () => {
    expect(WORKSPACE_HOOK_CONFIG_FILE_KINDS).toEqual([
      "stepvoke.json",
      ".stepvoke/config.json",
      "robindone.json",
      ".robindone/config.json",
      "robinrun.json",
      ".robinrun/config.json",
      "explicit",
    ]);
  });

  it("上一代文件被继续发现，种类标注为历史代", () => {
    const root = scratch();
    const previousFlat = seedFile(root, "robindone.json");
    const previousNested = seedFile(root, join(".robindone", "config.json"));
    const oldestFlat = seedFile(root, "robinrun.json");
    const refs = discoverWorkspaceHookConfigPaths({ workingDirectory: root });
    expect(refs.map((ref) => ref.path).sort()).toEqual(
      [previousFlat, previousNested, oldestFlat].sort(),
    );
  });

  it("同目录多代并存：列表顺序历史代在前、当前代在后（靠后者合并优先）", () => {
    const root = scratch();
    // 六个代际文件全部 seed：历史代（由远及近）在前、当前代在后
    seedFile(root, "robinrun.json");
    seedFile(root, join(".robinrun", "config.json"));
    seedFile(root, "robindone.json");
    seedFile(root, join(".robindone", "config.json"));
    seedFile(root, "stepvoke.json");
    seedFile(root, join(".stepvoke", "config.json"));
    const kinds = discoverWorkspaceHookConfigPaths({ workingDirectory: root }).map((ref) =>
      ref.path.slice(root.length + 1),
    );
    expect(kinds).toEqual([
      join("robinrun.json"),
      join(".robinrun", "config.json"),
      join("robindone.json"),
      join(".robindone", "config.json"),
      join("stepvoke.json"),
      join(".stepvoke", "config.json"),
    ]);
  });

  it("无历史代文件时候选与旧实现逐项一致（当前代两种形态）", () => {
    const root = scratch();
    seedFile(root, "stepvoke.json");
    seedFile(root, join(".stepvoke", "config.json"));
    expect(
      discoverWorkspaceHookConfigPaths({ workingDirectory: root }).map((ref) =>
        ref.path.slice(root.length + 1),
      ),
    ).toEqual([join("stepvoke.json"), join(".stepvoke", "config.json")]);
    const empty = scratch();
    expect(discoverWorkspaceHookConfigPaths({ workingDirectory: empty })).toEqual([]);
  });

  it("configFileKind 与 baseDir：两种形态、全部代际一致", () => {
    const root = scratch();
    for (const [relative, expectedKind, expectedBase] of [
      ["stepvoke.json", "stepvoke.json", root],
      [join(".stepvoke", "config.json"), ".stepvoke/config.json", root],
      ["robindone.json", "robindone.json", root],
      [join(".robindone", "config.json"), ".robindone/config.json", root],
      ["robinrun.json", "robinrun.json", root],
      [join(".robinrun", "config.json"), ".robinrun/config.json", root],
    ] as const) {
      const path = seedFile(root, relative);
      expect(resolveProjectConfigBaseDir(path)).toBe(expectedBase);
      const source = createWorkspaceHookSourceInput({
        path,
        workingDirectory: root,
        hooks: {},
        discoveryOrder: 0,
      });
      expect(source.configFileKind).toBe(expectedKind);
      expect(source.baseDir).toBe(expectedBase);
    }
  });

  it("可编辑目标只认当前工作区的 .stepvoke/config.json；历史代只读", () => {
    const root = scratch();
    const editable = seedFile(root, join(".stepvoke", "config.json"));
    const legacy = seedFile(root, join(".robindone", "config.json"));
    for (const path of [editable, legacy]) {
      const source = createWorkspaceHookSourceInput({
        path,
        workingDirectory: root,
        hooks: {},
        discoveryOrder: 0,
      });
      expect(source.editable).toBe(path === editable);
    }
  });
});
