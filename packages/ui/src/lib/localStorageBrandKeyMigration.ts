/**
 * 渲染进程 localStorage 的品牌前缀键迁移（specs/rename-stepvoke-migration.md §4.7）。
 *
 * 背景：界面偏好（主题 / 布局 / 字号 / 草稿 / 最近输入 / MCP 启停 / 侧栏折叠…约 60 个键）都以
 * 品牌词开头落在 localStorage（`stepvoke-theme`、`stepvoke:workspace-shell:…`、`stepvoke.feedback…`）。
 * Electron userData 目录随 A0 整体搬迁，旧键的值都还在，只是键名是上一代品牌词——新版按新键名读，
 * 全部偏好静默回落默认值。
 *
 * 规则：
 * - **只复制不删除**：旧键原样保留（回滚到旧版仍可用），目标键已存在则不覆盖；
 * - 不枚举键名清单：凡是以历史代品牌词开头的键都按「品牌词 → 当前品牌词」换算，新增键自动覆盖；
 * - 多代并存时由近及远，最近的一代先复制，更早的代因目标已存在而跳过；
 * - 一次性且幂等：没有历史代键时是零写入；必须在该渲染进程**第一次读品牌键之前**调用
 *   （主题引导读取发生在 React 挂载之前）。
 * - 任何异常（隐私模式 / 配额 / Storage 不可用）都吞掉：迁移失败只是偏好回落默认值，不能阻断启动。
 *
 * `LEGACY_BRAND_KEY_PREFIXES` 是**冻结区**：被迁移的历史值，不随改名 sweep 改动；再改名时把
 * 上一代品牌词插到队首，并把 CURRENT_BRAND_KEY_PREFIX 换成新名。
 */
const LEGACY_BRAND_KEY_PREFIXES = ["robindone", "robinrun"] as const;
const CURRENT_BRAND_KEY_PREFIX = "stepvoke";

export interface LegacyBrandLocalStorageMigrationResult {
  /** 复制到当前品牌键的条数。 */
  copied: number;
  /** 目标键已存在（或读写失败）而未复制的条数。 */
  skipped: number;
}

function findLegacyBrandPrefix(key: string): string | undefined {
  return LEGACY_BRAND_KEY_PREFIXES.find((prefix) => key.startsWith(prefix));
}

/** 单个键的换算：历史代品牌键 → 当前品牌键；非历史代键返回 null。纯函数，便于测试。 */
export function toCurrentBrandLocalStorageKey(key: string): string | null {
  const legacyPrefix = findLegacyBrandPrefix(key);
  if (!legacyPrefix) return null;
  return `${CURRENT_BRAND_KEY_PREFIX}${key.slice(legacyPrefix.length)}`;
}

export function migrateLegacyBrandLocalStorageKeys(
  storage: Pick<Storage, "length" | "key" | "getItem" | "setItem"> | null | undefined,
): LegacyBrandLocalStorageMigrationResult {
  const result: LegacyBrandLocalStorageMigrationResult = { copied: 0, skipped: 0 };
  if (!storage) return result;

  let legacyKeys: string[];
  try {
    legacyKeys = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key && findLegacyBrandPrefix(key)) legacyKeys.push(key);
    }
  } catch {
    return result;
  }

  // 由近及远排序：同一目标键有多个来源时，最近的一代排在前面先复制。
  const generationRank = (key: string): number =>
    LEGACY_BRAND_KEY_PREFIXES.indexOf(findLegacyBrandPrefix(key) as (typeof LEGACY_BRAND_KEY_PREFIXES)[number]);
  legacyKeys.sort((left, right) => generationRank(left) - generationRank(right));

  for (const legacyKey of legacyKeys) {
    const targetKey = toCurrentBrandLocalStorageKey(legacyKey);
    if (!targetKey) continue;
    try {
      if (storage.getItem(targetKey) !== null) {
        result.skipped += 1;
        continue;
      }
      const value = storage.getItem(legacyKey);
      if (value === null) continue;
      storage.setItem(targetKey, value);
      result.copied += 1;
    } catch {
      result.skipped += 1;
    }
  }
  return result;
}

/** 渲染进程入口调用：读取当前 window 的 localStorage，失败静默。 */
export function migrateLegacyBrandLocalStorageKeysForWindow(): LegacyBrandLocalStorageMigrationResult {
  try {
    return migrateLegacyBrandLocalStorageKeys(
      typeof window === "undefined" ? undefined : window.localStorage,
    );
  } catch {
    return { copied: 0, skipped: 0 };
  }
}
