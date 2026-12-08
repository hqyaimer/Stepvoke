/**
 * 品牌改名数据迁移 A2：项目工作区内品牌目录搬迁
 * （正身 specs/rename-stepvoke-migration.md §3.3；上一代实现见
 * specs/rename-robindone-migration.md §3.4）。
 *
 * 品牌代际链（由新到旧）：`.stepvoke` ← `.robindone`（v0.0.4 / v0.0.5）← `.robinrun`（≤v0.0.3）。
 * 各项目根下的历史代目录（触发器注册表、worker 编制与状态目录等）按「由近及远」改名为
 * `.stepvoke/`。调用时序：host 库（tasks-index.sqlite）已就绪之后、initializeServices
 * （触发器引擎扫描注册表）之前——此时项目清单可读，而引擎还没开始按新路径自建。
 *
 * 失败语义（与 A1 不同）：单项目失败软失败——log 后继续（项目根可能已删除/只读盘；
 * 引擎与 roster 对缺失注册表本就是自建空目录的常态容忍）。
 *
 * 【永不删除】并存处理与 A1 / A0 同规（2026-11-27 裁决勘误：数据文件必须保留）：
 * 上一代实现里本模块仍保留「双目录并存→删旧」分支，勘误只改了 A1 / A0，A2 漏了。
 * 那个分支在改名后有真实触发面——无关进程（测试、独立 CLI）抢先在项目里建了
 * `.stepvoke/` 占位后，下次启动会把项目真实的触发器注册表与 worker 编制删掉。
 * 现在：并存时目标目录改名让路（`<新>.conflict-<ts>`，保留待甄别），最近的历史代迁移为权威。
 */
import { DatabaseSync } from "node:sqlite";
import { existsSync, renameSync } from "node:fs";
import { join } from "node:path";
import {
  BRAND_DATA_DIR_NAME,
  LEGACY_BRAND_DATA_DIR_NAMES,
} from "@stepvoke/shared/node";
import { createServiceLogger } from "#src/logger/serviceLogger.js";

const logger = createServiceLogger("brand-project-dirs");

export interface BrandProjectDirsMigrationResult {
  migrated: number;
  /** 目标已存在、历史代目录仍在：目标让路后历史代恢复为权威的次数。 */
  conflicts: number;
  failed: number;
}

export function migrateBrandProjectDirs(tasksIndexPath: string): BrandProjectDirsMigrationResult {
  const result: BrandProjectDirsMigrationResult = { migrated: 0, conflicts: 0, failed: 0 };
  let db: DatabaseSync;
  try {
    // 只读打开：库刚由 prepareHostStorage 关闭（迁移全部应用），这里仅取项目根清单。
    db = new DatabaseSync(tasksIndexPath, { readOnly: true });
  } catch (error) {
    logger.warn("无法打开任务索引读取项目清单，跳过项目目录迁移", { error: String(error) });
    return result;
  }
  let roots: string[];
  try {
    const rows = db
      .prepare(
        `SELECT DISTINCT r.root_path AS rootPath FROM project_roots r
         JOIN projects p ON p.project_id = r.project_id AND p.deleted = 0
         WHERE p.host_id = 'local'`,
      )
      .all() as Array<{ rootPath: string | null }>;
    roots = rows.map((row) => row.rootPath).filter((p): p is string => Boolean(p));
  } catch (error) {
    // 表不存在（全新库）或 schema 尚不可读：无事可迁。
    logger.warn("项目清单查询失败，跳过项目目录迁移", { error: String(error) });
    return result;
  } finally {
    db.close();
  }
  for (const root of roots) {
    const newPath = join(root, BRAND_DATA_DIR_NAME);
    const presentLegacyPaths = LEGACY_BRAND_DATA_DIR_NAMES.map((name) => join(root, name)).filter(
      (path) => existsSync(path),
    );
    if (presentLegacyPaths.length === 0) continue;
    // 由近及远：第一个存在者就是迁移源，更早的历史代原地保留（不删除）。
    // length>0 保证解构首元素存在；显式断言收窄 noUncheckedIndexedAccess。
    const [sourcePathAssertion, ...leftoverLegacyPaths] = presentLegacyPaths;
    const sourcePath = sourcePathAssertion as string;
    try {
      if (existsSync(newPath)) {
        const asidePath = `${newPath}.conflict-${Date.now()}`;
        renameSync(newPath, asidePath);
        try {
          renameSync(sourcePath, newPath);
        } catch (error) {
          // 让路后搬迁失败：先把让路目录还原，保持原状再交给软失败。
          renameSync(asidePath, newPath);
          throw error;
        }
        result.conflicts++;
        logger.warn("项目品牌目录并存：新目录已让路保留，历史代目录恢复为权威", {
          root,
          asidePath,
          source: sourcePath,
          leftoverLegacyPaths,
        });
      } else {
        renameSync(sourcePath, newPath);
        result.migrated++;
        if (leftoverLegacyPaths.length) {
          logger.warn("项目内更早的品牌目录原地保留（不删除）", {
            root,
            leftoverLegacyPaths,
          });
        }
      }
    } catch (error) {
      // 软失败：引擎在新路径自建空注册表，表现为该项目触发器需重建；不阻断启动。
      result.failed++;
      logger.warn("项目品牌目录搬迁失败，触发器/编制将按空目录自建", {
        root,
        error: String(error),
      });
    }
  }
  if (result.migrated || result.conflicts || result.failed) {
    logger.info("项目品牌目录迁移完成", { ...result });
  }
  return result;
}
