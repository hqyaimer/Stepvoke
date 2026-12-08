// A3：插件存储目录链式改名（specs/rename-stepvoke-migration.md §3.6）。
//
// 背景：插件存储根下有三处目录**按 id 命名**，而 id 随品牌走——
//   cache/<市场id>/<插件名>/<版本>/、marketplaces/<市场id>/<分片>、data/<插件id>/
// 读路径把 id 归一化救不了目录名：新版按 `stepvoke-plugins-official` 找目录，上一代
// （v0.0.4 / v0.0.5）落在 `robindone-plugins-official` 下的 CDN 安装缓存、CDN 目录分片与
// 插件数据目录全部「还在磁盘上但找不到」。本模块只做**改名**（rename），任何情况下不删除、
// 不覆盖；目标已存在即跳过，单项失败只记结果不抛出。
//
// 调用时序：CLI 首次拿到插件存储根、内置插件 seed 之前（bootstrap resolveOfficialPluginRoots）。
// 幂等——没有历史代目录时是一次 readdir 都不发生的 no-op。
import { lstatSync, mkdirSync, readdirSync, renameSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import {
  LEGACY_OFFICIAL_PLUGIN_MARKETPLACE_IDS,
  LEGACY_OFFICIAL_PLUGIN_NAME_ALIASES,
  STEPVOKE_OFFICIAL_PLUGIN_MARKETPLACE,
  canonicalizeOfficialPluginId,
} from "@stepvoke/contracts";
import { sanitizePluginId } from "./helpers.js";

/** 官方市场的 CDN 目录分片：两个分片里只有它不可由应用包重建（内置分片每次启动都重写）。 */
const CDN_PARTITION_FILE = "cdn-marketplace.json";

export interface LegacyPluginStorageMigrationResult {
  /** 已改名的路径（相对插件存储根，posix 分隔符）。 */
  moved: string[];
  /** 目标已存在而跳过的路径（不删除、不覆盖）。 */
  skipped: string[];
  /** 改名失败的路径与原因；只记日志，不阻断启动。 */
  failed: Array<{ path: string; message: string }>;
}

export interface MigrateLegacyPluginStorageOptions {
  /**
   * 当前构建仍内置的官方插件名：它们的旧版本缓存不搬（新版按新名 / 新版本重新 seed，
   * 旧目录原地保留）。brand 别名名下的目录同理不搬，无需调用方列出。
   */
  bundledPluginNames?: ReadonlySet<string>;
}

export function migrateLegacyOfficialPluginStorage(
  storageRoot: string,
  options: MigrateLegacyPluginStorageOptions = {},
): LegacyPluginStorageMigrationResult {
  const result: LegacyPluginStorageMigrationResult = { moved: [], skipped: [], failed: [] };
  // legacy 代由近及远：同一条目标路径先到先得，更早的代因目标已存在而跳过。
  for (const legacyMarketplace of LEGACY_OFFICIAL_PLUGIN_MARKETPLACE_IDS) {
    migrateLegacyCacheRoot(storageRoot, legacyMarketplace, options, result);
    migrateLegacyCdnPartition(storageRoot, legacyMarketplace, result);
  }
  migrateLegacyPluginDataDirs(storageRoot, result);
  return result;
}

function migrateLegacyCacheRoot(
  storageRoot: string,
  legacyMarketplace: string,
  options: MigrateLegacyPluginStorageOptions,
  result: LegacyPluginStorageMigrationResult,
): void {
  const legacyRoot = join(storageRoot, "cache", sanitizePluginId(legacyMarketplace));
  const canonicalRoot = join(storageRoot, "cache", sanitizePluginId(STEPVOKE_OFFICIAL_PLUGIN_MARKETPLACE));
  for (const name of listRealSubdirectories(legacyRoot)) {
    if (LEGACY_OFFICIAL_PLUGIN_NAME_ALIASES[name] !== undefined) continue;
    if (options.bundledPluginNames?.has(name)) continue;
    for (const version of listRealSubdirectories(join(legacyRoot, name))) {
      movePath(
        join(legacyRoot, name, version),
        join(canonicalRoot, name, version),
        storageRoot,
        result,
      );
    }
  }
}

function migrateLegacyCdnPartition(
  storageRoot: string,
  legacyMarketplace: string,
  result: LegacyPluginStorageMigrationResult,
): void {
  const legacyFile = join(
    storageRoot,
    "marketplaces",
    sanitizePluginId(legacyMarketplace),
    CDN_PARTITION_FILE,
  );
  if (!isRegularFile(legacyFile)) return;
  movePath(
    legacyFile,
    join(
      storageRoot,
      "marketplaces",
      sanitizePluginId(STEPVOKE_OFFICIAL_PLUGIN_MARKETPLACE),
      CDN_PARTITION_FILE,
    ),
    storageRoot,
    result,
  );
}

function migrateLegacyPluginDataDirs(
  storageRoot: string,
  result: LegacyPluginStorageMigrationResult,
): void {
  const dataRoot = join(storageRoot, "data");
  for (const entry of listRealSubdirectories(dataRoot)) {
    // 目录名是 sanitizePluginId(<name>@<marketplace>)；官方市场的 id 不含需转义的字符，
    // 可直接当插件 id 归一化。非官方市场（含 Claude 官方市场）的目录原样不动。
    const canonicalId = canonicalizeOfficialPluginId(entry);
    if (canonicalId === entry) continue;
    movePath(join(dataRoot, entry), join(dataRoot, sanitizePluginId(canonicalId)), storageRoot, result);
  }
}

/** 真实子目录名；符号链接 / junction（lstat 不跟随）与非常规条目一律排除。 */
function listRealSubdirectories(path: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(path);
  } catch {
    return [];
  }
  return entries.filter((name) => {
    if (name.startsWith(".")) return false;
    try {
      return lstatSync(join(path, name)).isDirectory();
    } catch {
      return false;
    }
  });
}

function isRegularFile(path: string): boolean {
  try {
    return lstatSync(path).isFile();
  } catch {
    return false;
  }
}

function movePath(
  source: string,
  target: string,
  storageRoot: string,
  result: LegacyPluginStorageMigrationResult,
): void {
  const label = relative(storageRoot, source).split(sep).join("/");
  try {
    lstatSync(target);
    result.skipped.push(label);
    return;
  } catch (error) {
    // 目标存在性探测只有 ENOENT 才说明「不存在」；其他错误（权限等）按失败处理，不冒进。
    if (!isNotFoundError(error)) {
      result.failed.push({ path: label, message: errorMessage(error) });
      return;
    }
  }
  try {
    mkdirSync(dirname(target), { recursive: true });
    renameSync(source, target);
    result.moved.push(label);
  } catch (error) {
    result.failed.push({ path: label, message: errorMessage(error) });
  }
}

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as NodeJS.ErrnoException).code === "ENOENT"
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
