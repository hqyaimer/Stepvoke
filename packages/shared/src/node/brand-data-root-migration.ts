/**
 * 品牌改名数据迁移 A1：数据根目录搬迁（正身 specs/rename-stepvoke-migration.md §3.1；
 * 上一代实现与事故记录见 specs/rename-robindone-migration.md §3.1 与 §0.5）。
 *
 * 品牌代际链（由新到旧）：`.stepvoke` ← `.robindone`（v0.0.4 / v0.0.5）← `.robinrun`（≤v0.0.3）。
 * 存量机器可能停在任意一代，所以按「由近及远」逐代找迁移源，而不是只认上一代。
 *
 * 本函数在 desktop main 与独立 CLI 启动的最早时点调用（先于一切数据路径解析消费），规则：
 * 1. 新数据根存在且无任何历史代目录 → 已迁移 / 全新安装（settled / fresh）；
 * 2. 新不存在 → 取**最近**的存在者原子 rename（同盘，migrated）；更早的历史代目录原地保留
 *    （leftoverLegacyRoots，由调用方记日志，不删除）；
 * 3. 新与历史代并存 → **任何情况下都不删除**（2026-11-27 裁决勘误：「不留」仅指文档不含旧名，
 *    数据文件必须保留；当日事故：无关进程抢先创建新目录占位后，删旧分支把用户真实数据根
 *    删掉了）。处理：把「新」改名让路（`.stepvoke.conflict-<ts>`，保留待人工甄别），再把最近的
 *    历史代目录迁移为权威（conflict-old-restored）。
 *
 * 放在 shared/node：desktop 主进程与 CLI 包（不依赖 services）都要调用同一实现，防漂移。
 * 只用 node:fs 同步 API——启动最早时点，尚未进入任何异步服务生命周期。
 */
import { existsSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const BRAND_DATA_DIR_NAME = ".stepvoke";

/**
 * 历史数据根目录名，**由近及远**排列。再改一次名时在队首插入新的一代即可，
 * 迁移逻辑与测试无需改动。
 */
export const LEGACY_BRAND_DATA_DIR_NAMES = [".robindone", ".robinrun"] as const;

/** 最近一代历史目录名（调用方只需关心「上一代」时的便捷别名）。 */
export const LEGACY_BRAND_DATA_DIR_NAME = LEGACY_BRAND_DATA_DIR_NAMES[0];

/** 数据根 base dir 覆盖 env 名，由近及远（见下方 legacy env 兼容说明）。 */
const DATA_BASE_DIR_ENV = "STEPVOKE_DATA_BASE_DIR";
const LEGACY_DATA_BASE_DIR_ENVS = ["ROBINDONE_DATA_BASE_DIR", "ROBINRUN_DATA_BASE_DIR"] as const;

export type BrandDataRootMigrationStatus =
  | "fresh"
  | "migrated"
  | "settled"
  | "conflict-old-restored";

export interface BrandDataRootMigrationResult {
  status: BrandDataRootMigrationStatus;
  /** 迁移后的生效 base dir（供调用方同步自身模块级缓存，见 desktop main 的 setDataBaseDir）。 */
  baseDir: string;
  /** 是否采纳了 legacy env（true 时调用方必须把它写入新 env/setDataBaseDir，否则路径分叉）。 */
  legacyEnvAdopted: boolean;
  /** conflict-old-restored 时：被让路的原「新」目录（含时间戳），保留待人工甄别。 */
  asideRoot?: string;
  /** 实际作为迁移源的历史代目录（migrated / conflict-old-restored 时给出，供启动日志定位代际）。 */
  migratedFrom?: string;
  /** 比迁移源更早、原地保留的历史代目录（不删除，仅提示）。 */
  leftoverLegacyRoots?: string[];
}

export function migrateBrandDataRoot(
  env: NodeJS.ProcessEnv = process.env,
): BrandDataRootMigrationResult {
  const newEnv = env[DATA_BASE_DIR_ENV]?.trim() || null;
  const legacyEnvName = newEnv
    ? undefined
    : LEGACY_DATA_BASE_DIR_ENVS.find((name) => env[name]?.trim());
  const legacyEnv = legacyEnvName ? env[legacyEnvName]!.trim() : null;
  let baseDir = newEnv ?? legacyEnv ?? (env.HOME?.trim() || homedir());
  let legacyEnvAdopted = false;
  if (!newEnv && legacyEnv) {
    // legacy env 兼容：老用户设过 ROBINDONE_DATA_BASE_DIR（或更早的 ROBINRUN_DATA_BASE_DIR）。
    // 改写为新 env 名，让本进程后续派生路径与子进程继承（services/paths.ts 的模块级 env 捕获
    // 发生在更早的 import 时，desktop main 调用方随后用 setDataBaseDir 同步那一层缓存）。
    legacyEnvAdopted = true;
    baseDir = legacyEnv;
    if (env === process.env) process.env[DATA_BASE_DIR_ENV] = legacyEnv;
  }
  const newRoot = join(baseDir, BRAND_DATA_DIR_NAME);
  const newExists = existsSync(newRoot);
  const presentLegacyRoots = LEGACY_BRAND_DATA_DIR_NAMES.map((name) => join(baseDir, name)).filter(
    (root) => existsSync(root),
  );
  if (presentLegacyRoots.length === 0) {
    return { status: newExists ? "settled" : "fresh", baseDir, legacyEnvAdopted };
  }
  // 由近及远：第一个存在者就是迁移源，其余更早的历史代原地保留。
  // length>0 保证解构首元素存在；显式断言收窄 noUncheckedIndexedAccess。
  const [sourceRootAssertion, ...leftoverLegacyRoots] = presentLegacyRoots;
  const sourceRoot = sourceRootAssertion as string;
  if (newExists) {
    // 并存：新目录可能是无关进程抢先创建的空壳，也可能是回滚窗口期旧版本重建的目录，
    // 无法机器判定谁权威——一律不删除，新目录改名让路（保留原盘待人工甄别），历史代目录
    // （改名前的事实权威）迁移为权威。若让路 rename 失败（如被进程占用），源目录保持原样、
    // 抛错硬失败——绝不在归属不明时删任何一方。
    const asideRoot = `${newRoot}.conflict-${Date.now()}`;
    renameSync(newRoot, asideRoot);
    try {
      renameSync(sourceRoot, newRoot);
    } catch (error) {
      // 极端失败（同盘 rename 几乎不会发生）：把让路目录先还原，保持原状再抛错。
      renameSync(asideRoot, newRoot);
      throw error;
    }
    return {
      status: "conflict-old-restored",
      baseDir,
      legacyEnvAdopted,
      asideRoot,
      migratedFrom: sourceRoot,
      leftoverLegacyRoots,
    };
  }
  renameSync(sourceRoot, newRoot);
  return { status: "migrated", baseDir, legacyEnvAdopted, migratedFrom: sourceRoot, leftoverLegacyRoots };
}
