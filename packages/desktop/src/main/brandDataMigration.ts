/**
 * 品牌改名数据迁移 A0：Electron userData / sessionData 搬迁 + 会话分区目录链式改名
 * （正身 specs/rename-stepvoke-migration.md §3.2；上一代实现见
 * specs/rename-robindone-migration.md §3.5）。
 *
 * runtimeUserDataPath = join(appData, runtimeApplicationName)（desktopRuntimeEnv.ts）——userData
 * 跟随应用名派生，productName 改名必然换址。应用名代际链（由新到旧）：
 * Stepvoke[ Dev| Preview] ← RobinDone[...]（v0.0.4 / v0.0.5）← RobinRun[...]（≤v0.0.3）。
 * 规则与 A1 同构：新在且无历史代→skip；新不在→取最近的历史代 rename；并存→**不删除**，
 * 新目录改名让路后迁移历史代（2026-11-27 裁决勘误：数据一律保留，事故教训见
 * shared/brand-data-root-migration.ts）。
 *
 * 会话分区（Stepvoke 改名新增）：内置浏览器等持久会话用 `persist:<brand>-<用途>` 分区，
 * 落盘在 `<sessionData>/Partitions/<分区名>/`（Cookie、localStorage、登录态都在里面）。
 * 分区名带品牌词，改名后代码按新分区名取会话，旧分区若不跟着改名就被静默遗弃——
 * 本机 `robinrun-embedded-browser` 就是上一次改名留下的遗弃物。userData 就位后、任何
 * session.fromPartition 之前，把历史代前缀的分区目录链式改名到当前前缀；目标已存在则跳过
 * （不删除、不覆盖）。e2e 显式隔离模式（Chromedriver 临时 userData）不调用本函数。
 */
import { existsSync, readdirSync, renameSync } from "node:fs";
import { join } from "node:path";

/** 应用名里的当前品牌词；历史代由近及远，用于 1:1 还原旧应用名。 */
const CURRENT_BRAND = "Stepvoke";
const LEGACY_BRANDS = ["RobinDone", "RobinRun"] as const;

/** 会话分区目录名前缀代际（由近及远）与当前前缀。再改一次名时各在队首 / 当前值更新。 */
const CURRENT_PARTITION_PREFIX = "stepvoke-";
const LEGACY_PARTITION_PREFIXES = ["robindone-", "robinrun-"] as const;
const PARTITIONS_DIR_NAME = "Partitions";

export type BrandUserDataMigrationStatus = "fresh" | "migrated" | "settled" | "conflict-old-restored";

export interface BrandSessionPartitionMigrationResult {
  /** 改名后的分区目录名。 */
  renamed: string[];
  /** 目标分区已存在而跳过的历史代分区（原地保留，不删除）。 */
  skipped: string[];
  failed: number;
}

export interface BrandUserDataMigrationResult {
  status: BrandUserDataMigrationStatus;
  /** conflict-old-restored 时：被让路的原「新」目录（含时间戳），保留待人工甄别。 */
  asideDir?: string;
  /** 实际作为迁移源的历史代应用名（供启动日志定位代际）。 */
  migratedFrom?: string;
  /** 比迁移源更早、原地保留的历史代 userData 目录名。 */
  leftoverLegacyNames?: string[];
  /** 会话分区目录改名结果（仅迁移到 userData 或目标已就位时执行）。 */
  partitions: BrandSessionPartitionMigrationResult;
}

const NO_PARTITIONS: BrandSessionPartitionMigrationResult = { renamed: [], skipped: [], failed: 0 };

export function migrateBrandElectronUserData(
  appDataDir: string,
  currentAppName: string,
  sessionDataDir?: string,
): BrandUserDataMigrationResult {
  // 历史应用名只按 1:1 品牌词替换（Stepvoke Dev ← RobinDone Dev ← RobinRun Dev），
  // 避免把用户另装的发行版 userData 误当本变体残留。非 Stepvoke 命名（e2e 自定义名）无历史名对应。
  if (!currentAppName.includes(CURRENT_BRAND)) return { status: "fresh", partitions: NO_PARTITIONS };
  const currentDir = join(appDataDir, currentAppName);
  const currentExists = existsSync(currentDir);
  const presentLegacyNames = LEGACY_BRANDS.filter((brand) =>
    existsSync(join(appDataDir, currentAppName.replace(CURRENT_BRAND, brand))),
  );
  // 由近及远：第一个存在者就是迁移源，更早的历史代原地保留（不删除）。
  const [sourceBrand, ...leftoverBrands] = presentLegacyNames;
  let status: BrandUserDataMigrationStatus;
  let asideDir: string | undefined;
  let migratedFrom: string | undefined;
  if (currentExists && sourceBrand) {
    // 并存：归属不明不删除——新目录改名让路，历史代迁移为权威（同 A1，见 shared 模块注释）。
    const legacyDir = join(appDataDir, currentAppName.replace(CURRENT_BRAND, sourceBrand));
    asideDir = `${currentDir}.conflict-${Date.now()}`;
    renameSync(currentDir, asideDir);
    try {
      renameSync(legacyDir, currentDir);
    } catch (error) {
      renameSync(asideDir, currentDir);
      throw error;
    }
    status = "conflict-old-restored";
    migratedFrom = sourceBrand;
  } else if (!currentExists && sourceBrand) {
    const legacyDir = join(appDataDir, currentAppName.replace(CURRENT_BRAND, sourceBrand));
    // sessionData（<userData>/session）随父目录一并搬走，分区目录随后单独改名。
    renameSync(legacyDir, currentDir);
    status = "migrated";
    migratedFrom = sourceBrand;
  } else {
    status = currentExists ? "settled" : "fresh";
  }
  // 分区改名对「本次搬入」与「早已就位」两种情况都要执行：
  // ≤v0.0.3 直升的机器只迁了 robinrun-*，上一次改名遗留的并存分区也可能还没处理。
  const partitions = sessionDataDir
    ? migrateBrandSessionPartitions(sessionDataDir)
    : NO_PARTITIONS;
  return {
    status,
    ...(asideDir ? { asideDir } : {}),
    ...(migratedFrom ? { migratedFrom } : {}),
    ...(leftoverBrands.length ? { leftoverLegacyNames: leftoverBrands } : {}),
    partitions,
  };
}

/** 把 `<sessionData>/Partitions/` 下历史代前缀的分区目录链式改名到当前前缀。 */
export function migrateBrandSessionPartitions(
  sessionDataDir: string,
): BrandSessionPartitionMigrationResult {
  const result: BrandSessionPartitionMigrationResult = { renamed: [], skipped: [], failed: 0 };
  const partitionsDir = join(sessionDataDir, PARTITIONS_DIR_NAME);
  if (!existsSync(partitionsDir)) return result;
  let entries;
  try {
    entries = readdirSync(partitionsDir, { withFileTypes: true });
  } catch {
    return result;
  }
  // 按代际由近及远处理：最近的一代先占到当前前缀，更早的同名分区因目标已存在而原地保留。
  for (const prefix of LEGACY_PARTITION_PREFIXES) {
    for (const entry of entries) {
      if (!entry.isDirectory() || !entry.name.startsWith(prefix)) continue;
      const targetName = `${CURRENT_PARTITION_PREFIX}${entry.name.slice(prefix.length)}`;
      const targetPath = join(partitionsDir, targetName);
      if (existsSync(targetPath)) {
        result.skipped.push(entry.name);
        continue;
      }
      try {
        renameSync(join(partitionsDir, entry.name), targetPath);
        result.renamed.push(targetName);
      } catch {
        // 分区改名失败不阻断启动：该分区按新名是空会话，旧分区原地保留可人工找回。
        result.failed++;
      }
    }
  }
  return result;
}
