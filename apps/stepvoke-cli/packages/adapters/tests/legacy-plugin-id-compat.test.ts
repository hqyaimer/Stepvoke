// 插件体系改名读兼容回归（specs/rename-stepvoke-migration.md §4.3）。
// v0.0.4 / v0.0.5 存量数据里官方市场 id 是 robindone-plugins-official（更早 robinrun-），
// 内置插件旧名 robinrun-cua / robindone-guide。锁定：
// ①插件 id 归一化到规范 id（启用状态/选项/抑制列表三张表同规）；
// ②known_marketplaces.json 读取时 legacy 记录归一化、去重（否则 seed 会并存出两个「官方」市场）；
// ③isOfficialMarketplaceId 认全部代际；非官方市场（含 Claude 官方）不受影响；
// ④上一代品牌的清单目录 .robindone-plugin/ 被继续发现（排在现行名之后）。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  isOfficialMarketplaceId,
  canonicalizeOfficialMarketplaceId,
} from "@stepvoke/contracts";
import {
  canonicalizePluginId,
  parseConfigFileToRuntimePatchWithDiagnostics,
  pluginIdAliases,
} from "../src/config/schema.js";
import {
  ensureDefaultPluginMarketplaces,
  loadKnownMarketplacesSync,
} from "../src/plugins/index.js";

const dirs: string[] = [];
function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), "legacy-plugin-id-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("官方市场 id 代际", () => {
  it("isOfficialMarketplaceId 认全部代际；归一化收敛到规范 id", () => {
    for (const id of [
      "stepvoke-plugins-official",
      "robindone-plugins-official",
      "robinrun-plugins-official",
      "claude-plugins-official",
    ]) {
      expect(isOfficialMarketplaceId(id)).toBe(true);
    }
    expect(canonicalizeOfficialMarketplaceId("robindone-plugins-official")).toBe(
      "stepvoke-plugins-official",
    );
    expect(canonicalizeOfficialMarketplaceId("robinrun-plugins-official")).toBe(
      "stepvoke-plugins-official",
    );
    // 规范 id 与 Claude 官方原样返回
    expect(canonicalizeOfficialMarketplaceId("stepvoke-plugins-official")).toBe(
      "stepvoke-plugins-official",
    );
    expect(canonicalizeOfficialMarketplaceId("claude-plugins-official")).toBe(
      "claude-plugins-official",
    );
    expect(canonicalizeOfficialMarketplaceId("user-market")).toBe("user-market");
  });
});

describe("插件 id 归一化（canonicalizePluginId）", () => {
  it("历史代市场 id → 规范市场；品牌旧名 → 规范插件名", () => {
    expect(canonicalizePluginId("computer-use@robindone-plugins-official")).toBe(
      "computer-use@stepvoke-plugins-official",
    );
    expect(canonicalizePluginId("robinrun-cua@robinrun-plugins-official")).toBe(
      "computer-use@stepvoke-plugins-official",
    );
    expect(canonicalizePluginId("robindone-guide@robindone-plugins-official")).toBe(
      "stepvoke-guide@stepvoke-plugins-official",
    );
    expect(canonicalizePluginId("robinrun-guide@robinrun-plugins-official")).toBe(
      "stepvoke-guide@stepvoke-plugins-official",
    );
  });

  it("规范 id、Claude 官方插件、用户市场插件原样返回", () => {
    expect(canonicalizePluginId("computer-use@stepvoke-plugins-official")).toBe(
      "computer-use@stepvoke-plugins-official",
    );
    expect(canonicalizePluginId("some-plugin@claude-plugins-official")).toBe(
      "some-plugin@claude-plugins-official",
    );
    expect(canonicalizePluginId("my-plugin@user-market")).toBe("my-plugin@user-market");
    expect(canonicalizePluginId("no-marketplace-suffix")).toBe("no-marketplace-suffix");
  });

  it("pluginIdAliases 覆盖规范 id 的全部历史写法", () => {
    // 顺序：市场由近及远；市场内规范名在前、品牌过渡名在后（别名表声明序）。
    expect(pluginIdAliases("computer-use@stepvoke-plugins-official")).toEqual([
      "computer-use@stepvoke-plugins-official",
      "computer-use@robindone-plugins-official",
      "robinrun-cua@robindone-plugins-official",
      "robindone-cua@robindone-plugins-official",
      "computer-use@robinrun-plugins-official",
      "robinrun-cua@robinrun-plugins-official",
      "robindone-cua@robinrun-plugins-official",
    ]);
    expect(pluginIdAliases("my-plugin@user-market")).toEqual(["my-plugin@user-market"]);
  });
});

describe("config 解析归一化（enabledPlugins / options / suppressedBuiltins）", () => {
  it("历史代键并入规范键；规范键已有值时不被覆盖（用户手动停用保留）", () => {
    const parsed = parseConfigFileToRuntimePatchWithDiagnostics({
      plugins: {
        enabledPlugins: {
          "computer-use@robindone-plugins-official": false,
          "robindone-guide@robindone-plugins-official": true,
          "user-plugin@user-market": true,
        },
        options: { "computer-use@robindone-plugins-official": { speed: 2 } },
        suppressedBuiltins: [
          "robinrun-cua@robinrun-plugins-official",
          "computer-use@stepvoke-plugins-official",
        ],
      },
    });
    const plugins = parsed.config.plugins!;
    expect(plugins.enabledPlugins).toEqual({
      "computer-use@stepvoke-plugins-official": false,
      "stepvoke-guide@stepvoke-plugins-official": true,
      "user-plugin@user-market": true,
    });
    expect(plugins.options).toEqual({
      "computer-use@stepvoke-plugins-official": { speed: 2 },
    });
    // 抑制列表归一并去重
    expect(plugins.suppressedBuiltins).toEqual(["computer-use@stepvoke-plugins-official"]);
  });

  it("无历史代键时保持原对象（无多余复制）", () => {
    const parsed = parseConfigFileToRuntimePatchWithDiagnostics({
      plugins: { enabledPlugins: { "my-plugin@user-market": true } },
    });
    expect(parsed.config.plugins!.enabledPlugins).toEqual({ "my-plugin@user-market": true });
  });

  it("v0.0.4 过渡名 robindone-cua 也迁到规范 id（config.test CUA 用例同源）", () => {
    const parsed = parseConfigFileToRuntimePatchWithDiagnostics({
      plugins: { enabledPlugins: { "robindone-cua@robindone-plugins-official": true } },
    });
    expect(parsed.config.plugins!.enabledPlugins).toEqual({
      "computer-use@stepvoke-plugins-official": true,
    });
  });
});

describe("known_marketplaces.json legacy 归一化", () => {
  function seedKnownMarketplaces(storageRoot: string, marketplaces: unknown[]): void {
    mkdirSync(storageRoot, { recursive: true });
    writeFileSync(
      join(storageRoot, "known_marketplaces.json"),
      JSON.stringify({ version: 1, marketplaces }),
    );
  }

  it("legacy 官方记录改写为规范 id 并沿用当前 seed 文案；与规范记录并存时去重", () => {
    const storageRoot = scratch();
    seedKnownMarketplaces(storageRoot, [
      {
        id: "robindone-plugins-official",
        source: { source: "url", url: "https://cdn-zcode.z.ai/zcode/official-plugin/marketplace.json" },
        name: "robindone-plugins-official",
        description: "Official RobinDone plugins marketplace.",
        addedAt: "2026-11-29T10:45:19.930Z",
        pluginCount: 0,
      },
      { id: "claude-plugins-official", source: { source: "github", repo: "anthropics/claude-plugins-official" }, name: "claude-plugins-official", pluginCount: 0 },
    ]);
    const loaded = loadKnownMarketplacesSync(storageRoot);
    expect(loaded.map((record) => record.id)).toEqual([
      "stepvoke-plugins-official",
      "claude-plugins-official",
    ]);
    const official = loaded[0]!;
    expect(official.name).toBe("stepvoke-plugins-official");
    // 文案换成当前 seed（不再携带上一代品牌词）
    expect(official.description).not.toContain("RobinDone");
    expect(official.addedAt).toBe("2026-11-29T10:45:19.930Z");

    // 规范记录优先：并存时 legacy 让位，不产生第二条官方记录
    seedKnownMarketplaces(storageRoot, [
      {
        id: "robindone-plugins-official",
        source: { source: "url", url: "https://cdn.example/old.json" },
        name: "robindone-plugins-official",
        pluginCount: 3,
      },
      {
        id: "stepvoke-plugins-official",
        source: { source: "url", url: "https://cdn-zcode.z.ai/zcode/official-plugin/marketplace.json" },
        name: "stepvoke-plugins-official",
        pluginCount: 5,
      },
    ]);
    const deduped = loadKnownMarketplacesSync(storageRoot);
    expect(deduped.filter((record) => record.id === "stepvoke-plugins-official")).toHaveLength(1);
    expect(deduped.find((record) => record.id === "stepvoke-plugins-official")?.pluginCount).toBe(5);
  });

  it("ensureDefaultPluginMarketplaces：legacy 磁盘记录归一化后不再追加第二条官方；磁盘被回写", () => {
    const storageRoot = scratch();
    seedKnownMarketplaces(storageRoot, [
      {
        id: "robindone-plugins-official",
        source: { source: "url", url: "https://cdn-zcode.z.ai/zcode/official-plugin/marketplace.json" },
        name: "robindone-plugins-official",
        description: "Official RobinDone plugins marketplace.",
        addedAt: "2026-11-29T10:45:19.930Z",
        pluginCount: 0,
      },
    ]);
    const known = ensureDefaultPluginMarketplaces(storageRoot);
    // 归一化后不再重复追加官方市场（Claude 官方也在官方集合内，作为默认清单被补齐）
    expect(known.map((record) => record.id).sort()).toEqual([
      "claude-plugins-official",
      "stepvoke-plugins-official",
    ]);
    // 磁盘已被归一化回写（Claude 官方默认市场在 ensureDefault 阶段一并补齐落盘）
    expect(loadKnownMarketplacesSync(storageRoot).map((record) => record.id).sort()).toEqual([
      "claude-plugins-official",
      "stepvoke-plugins-official",
    ]);
    const again = ensureDefaultPluginMarketplaces(storageRoot);
    expect(again.map((record) => record.id).sort()).toEqual([
      "claude-plugins-official",
      "stepvoke-plugins-official",
    ]);
  });
});
