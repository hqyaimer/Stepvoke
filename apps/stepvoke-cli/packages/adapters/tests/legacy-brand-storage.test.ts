// A3 插件存储目录链式改名回归（specs/rename-stepvoke-migration.md §3.6）。
// 插件存储根下三处目录按 id 命名（cache/<市场id>/、marketplaces/<市场id>/cdn-marketplace.json、
// data/<插件id>/），读时归一化救不了目录名。锁定：
// ①cache：legacy 市场下的第三方插件缓存搬到规范市场，版本段保留；随品牌改名的内置插件旧目录
//   不搬（新版按新名重新 seed）；bundledPluginNames 里的目录也不搬；
// ②marketplaces：只有 cdn-marketplace.json 搬（内置分片不可由应用包重建的是它）；合并目录不搬；
// ③data：官方市场插件数据目录按 id 归一化搬名；非官方市场不动；
// ④只改名不删除：目标已存在跳过；失败只计数；无 legacy 时零动作（幂等）。
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { migrateLegacyOfficialPluginStorage } from "../src/plugins/legacy-brand-storage.js";

const dirs: string[] = [];
function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), "legacy-plugin-storage-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function seedCache(storageRoot: string, marketplace: string, name: string, version: string): void {
  const dir = join(storageRoot, "cache", marketplace, name, version);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "plugin.json"), "{}");
}

function seedCdnPartition(storageRoot: string, marketplace: string): void {
  const dir = join(storageRoot, "marketplaces", marketplace);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "cdn-marketplace.json"), "{}");
  writeFileSync(join(dir, "marketplace.json"), "{}");
}

function seedData(storageRoot: string, pluginId: string): void {
  const dir = join(storageRoot, "data", pluginId);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "state.json"), "{}");
}

describe("migrateLegacyOfficialPluginStorage", () => {
  it("v0.0.5 升级：cache / cdn 分片 / data 三处目录搬到规范 id", () => {
    const storageRoot = scratch();
    seedCache(storageRoot, "robindone-plugins-official", "my-cdn-plugin", "1.2.3");
    // 随品牌改名的内置插件旧目录（alias 表命中）：原地保留，新版按新名重新 seed
    seedCache(storageRoot, "robindone-plugins-official", "robindone-guide", "0.3.0");
    seedCdnPartition(storageRoot, "robindone-plugins-official");
    seedData(storageRoot, "computer-use@robindone-plugins-official");
    seedData(storageRoot, "robindone-guide@robindone-plugins-official");
    const result = migrateLegacyOfficialPluginStorage(storageRoot);
    expect(result.failed).toEqual([]);
    // cache：第三方 CDN 插件搬过来
    expect(existsSync(join(storageRoot, "cache", "stepvoke-plugins-official", "my-cdn-plugin", "1.2.3", "plugin.json"))).toBe(true);
    // 内置插件旧名（robindone-guide）不搬：新版按新名重新 seed
    expect(existsSync(join(storageRoot, "cache", "robindone-plugins-official", "robindone-guide"))).toBe(true);
    // cdn 分片搬，合并目录原地保留（由 seed 重建）
    expect(existsSync(join(storageRoot, "marketplaces", "stepvoke-plugins-official", "cdn-marketplace.json"))).toBe(true);
    expect(existsSync(join(storageRoot, "marketplaces", "robindone-plugins-official", "marketplace.json"))).toBe(true);
    // data：插件数据目录按 id 归一化搬名（不搬即数据还在但插件找不到）
    expect(existsSync(join(storageRoot, "data", "computer-use@stepvoke-plugins-official", "state.json"))).toBe(true);
    expect(existsSync(join(storageRoot, "data", "stepvoke-guide@stepvoke-plugins-official", "state.json"))).toBe(true);
    expect(existsSync(join(storageRoot, "data", "computer-use@robindone-plugins-official"))).toBe(false);
    expect(result.moved.length).toBe(4);
  });

  it("多代并存：最近一代先到先得，更早一代因目标已存在而跳过（不删除）", () => {
    const storageRoot = scratch();
    seedCache(storageRoot, "robindone-plugins-official", "shared-plugin", "1.0.0");
    seedCache(storageRoot, "robinrun-plugins-official", "shared-plugin", "1.0.0");
    const result = migrateLegacyOfficialPluginStorage(storageRoot);
    expect(result.skipped).toContain("cache/robinrun-plugins-official/shared-plugin/1.0.0");
    expect(existsSync(join(storageRoot, "cache", "robinrun-plugins-official", "shared-plugin", "1.0.0"))).toBe(true);
    expect(existsSync(join(storageRoot, "cache", "stepvoke-plugins-official", "shared-plugin", "1.0.0"))).toBe(true);
  });

  it("bundledPluginNames 中的当前内置插件旧缓存不搬（新版重新 seed）", () => {
    const storageRoot = scratch();
    seedCache(storageRoot, "robindone-plugins-official", "computer-use", "0.6.5");
    const result = migrateLegacyOfficialPluginStorage(storageRoot, {
      bundledPluginNames: new Set(["computer-use", "stepvoke-guide"]),
    });
    expect(existsSync(join(storageRoot, "cache", "robindone-plugins-official", "computer-use", "0.6.5"))).toBe(true);
    expect(result.moved).toEqual([]);
  });

  it("目标已存在：跳过且不覆盖；非官方市场数据目录不动", () => {
    const storageRoot = scratch();
    seedCache(storageRoot, "robindone-plugins-official", "dup-plugin", "2.0.0");
    seedCache(storageRoot, "stepvoke-plugins-official", "dup-plugin", "2.0.0");
    seedData(storageRoot, "claude-skill@claude-plugins-official");
    seedData(storageRoot, "mine@user-market");
    const result = migrateLegacyOfficialPluginStorage(storageRoot);
    expect(result.skipped).toContain("cache/robindone-plugins-official/dup-plugin/2.0.0");
    // 现有规范缓存未被覆盖（两个目录都还在）
    expect(existsSync(join(storageRoot, "cache", "stepvoke-plugins-official", "dup-plugin", "2.0.0", "plugin.json"))).toBe(true);
    expect(existsSync(join(storageRoot, "cache", "robindone-plugins-official", "dup-plugin", "2.0.0", "plugin.json"))).toBe(true);
    // 非官方市场（Claude 官方 / 用户市场）的数据目录原样
    expect(existsSync(join(storageRoot, "data", "claude-skill@claude-plugins-official"))).toBe(true);
    expect(existsSync(join(storageRoot, "data", "mine@user-market"))).toBe(true);
    expect(result.moved).toEqual([]);
  });

  it("幂等：无 legacy 目录时零动作；重复执行结果一致", () => {
    const storageRoot = scratch();
    expect(migrateLegacyOfficialPluginStorage(storageRoot)).toEqual({
      moved: [],
      skipped: [],
      failed: [],
    });
    seedCache(storageRoot, "robindone-plugins-official", "p", "1.0.0");
    const first = migrateLegacyOfficialPluginStorage(storageRoot);
    expect(first.moved).toContain("cache/robindone-plugins-official/p/1.0.0");
    const second = migrateLegacyOfficialPluginStorage(storageRoot);
    expect(second).toEqual({ moved: [], skipped: [], failed: [] });
  });

  it("只处理真实目录：嵌套层级固定 cache/<市场>/<名>/<版本>", () => {
    const storageRoot = scratch();
    // 版本段直接放文件的畸形结构不搬（不符合 <名>/<版本> 形态）
    mkdirSync(join(storageRoot, "cache", "robindone-plugins-official", "weird"), { recursive: true });
    writeFileSync(join(storageRoot, "cache", "robindone-plugins-official", "weird", "loose.txt"), "x");
    const result = migrateLegacyOfficialPluginStorage(storageRoot);
    expect(result.moved).toEqual([]);
    expect(existsSync(join(storageRoot, "cache", "robindone-plugins-official", "weird", "loose.txt"))).toBe(true);
    // 目录集合不变
    expect(readdirSync(join(storageRoot, "cache")).sort()).toEqual([
      "robindone-plugins-official",
    ]);
  });
});
