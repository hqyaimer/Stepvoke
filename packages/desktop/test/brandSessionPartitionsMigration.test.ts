// A0 会话分区链式改名回归（specs/rename-stepvoke-migration.md §3.2）。
// 内置浏览器等持久会话按 `persist:<brand>-<用途>` 分区落盘；分区名带品牌词，不跟着改名就被
// 静默遗弃（本机 robinrun-embedded-browser 即上一次改名的遗弃物）。锁定：
// ①历史代前缀分区改名为当前前缀，多代由近及远；②目标已存在跳过（不删除、不覆盖）；
// ③失败不阻断（计数不抛错）；④无 Partitions 目录 / 无历史代分区时零动作。
// userData 搬迁（migrateBrandElectronUserData）一并对齐 A1 语义：并存让路、多代就近。
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  migrateBrandElectronUserData,
  migrateBrandSessionPartitions,
} from "#src/main/brandDataMigration.js";

const dirs: string[] = [];
function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), "brand-partitions-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function seedPartition(sessionData: string, name: string): string {
  const marker = join(sessionData, "Partitions", name, "Local Storage", "leveldb");
  mkdirSync(marker, { recursive: true });
  writeFileSync(join(marker, "000003.log"), "cookies");
  return marker;
}

describe("migrateBrandSessionPartitions", () => {
  it("上一代分区改名为当前前缀，内容随目录保留", () => {
    const sessionData = scratch();
    seedPartition(sessionData, "robindone-embedded-browser");
    const result = migrateBrandSessionPartitions(sessionData);
    expect(result.renamed).toEqual(["stepvoke-embedded-browser"]);
    expect(result.skipped).toEqual([]);
    expect(result.failed).toBe(0);
    expect(existsSync(join(sessionData, "Partitions", "stepvoke-embedded-browser"))).toBe(true);
    expect(existsSync(join(sessionData, "Partitions", "robindone-embedded-browser"))).toBe(false);
  });

  it("多代并存：最近的一代占到当前前缀，更早的一代原地保留", () => {
    const sessionData = scratch();
    seedPartition(sessionData, "robinrun-embedded-browser");
    seedPartition(sessionData, "robindone-embedded-browser");
    const result = migrateBrandSessionPartitions(sessionData);
    expect(result.renamed).toEqual(["stepvoke-embedded-browser"]);
    expect(result.skipped).toEqual(["robinrun-embedded-browser"]);
    expect(existsSync(join(sessionData, "Partitions", "robinrun-embedded-browser"))).toBe(true);
  });

  it("目标已存在时跳过且不覆盖既有分区", () => {
    const sessionData = scratch();
    seedPartition(sessionData, "stepvoke-embedded-browser");
    seedPartition(sessionData, "robindone-embedded-browser");
    const result = migrateBrandSessionPartitions(sessionData);
    expect(result.renamed).toEqual([]);
    expect(result.skipped).toEqual(["robindone-embedded-browser"]);
    expect(readdirSync(join(sessionData, "Partitions")).sort()).toEqual([
      "robindone-embedded-browser",
      "stepvoke-embedded-browser",
    ]);
  });

  it("非品牌分区与文件不动；无 Partitions 目录 / 无历史代分区时零动作", () => {
    const a = scratch();
    seedPartition(a, "user-custom");
    const result = migrateBrandSessionPartitions(a);
    expect(result).toEqual({ renamed: [], skipped: [], failed: 0 });
    expect(existsSync(join(a, "Partitions", "user-custom"))).toBe(true);

    expect(migrateBrandSessionPartitions(scratch())).toEqual({
      renamed: [],
      skipped: [],
      failed: 0,
    });
  });
});

describe("migrateBrandElectronUserData", () => {
  it("v0.0.5 升级：RobinDone userData 迁移为 Stepvoke，session 分区随迁并改名", () => {
    const appData = scratch();
    mkdirSync(join(appData, "RobinDone", "session", "Partitions", "robindone-embedded-browser"), {
      recursive: true,
    });
    writeFileSync(join(appData, "RobinDone", "session", "Partitions", "robindone-embedded-browser", "cookie"), "x");
    const result = migrateBrandElectronUserData(
      appData,
      "Stepvoke",
      join(appData, "Stepvoke", "session"),
    );
    expect(result.status).toBe("migrated");
    expect(result.migratedFrom).toBe("RobinDone");
    expect(result.partitions.renamed).toEqual(["stepvoke-embedded-browser"]);
    expect(
      existsSync(join(appData, "Stepvoke", "session", "Partitions", "stepvoke-embedded-browser")),
    ).toBe(true);
  });

  it("≤v0.0.3 直升（只有 RobinRun）：一步到位；更早的 RobinDone 并存时原地保留", () => {
    const a = scratch();
    mkdirSync(join(a, "RobinRun"), { recursive: true });
    const result = migrateBrandElectronUserData(a, "Stepvoke");
    expect(result.status).toBe("migrated");
    expect(result.migratedFrom).toBe("RobinRun");
    expect(existsSync(join(a, "Stepvoke"))).toBe(true);

    const b = scratch();
    mkdirSync(join(b, "RobinRun"), { recursive: true });
    mkdirSync(join(b, "RobinDone"), { recursive: true });
    const multi = migrateBrandElectronUserData(b, "Stepvoke");
    expect(multi.status).toBe("migrated");
    expect(multi.migratedFrom).toBe("RobinDone");
    expect(multi.leftoverLegacyNames).toEqual(["RobinRun"]);
    expect(existsSync(join(b, "RobinRun"))).toBe(true);
  });

  it("并存：绝不删除——新目录让路、历史代迁移为权威", () => {
    const appData = scratch();
    mkdirSync(join(appData, "RobinDone", "v2"), { recursive: true });
    writeFileSync(join(appData, "RobinDone", "v2", "setting.json"), "real-data");
    mkdirSync(join(appData, "Stepvoke"));
    writeFileSync(join(appData, "Stepvoke", "placeholder.txt"), "x");
    const result = migrateBrandElectronUserData(appData, "Stepvoke");
    expect(result.status).toBe("conflict-old-restored");
    expect(result.asideDir && existsSync(result.asideDir)).toBe(true);
    expect(result.asideDir && existsSync(join(result.asideDir, "placeholder.txt"))).toBe(true);
    expect(existsSync(join(appData, "Stepvoke", "v2", "setting.json"))).toBe(true);
    expect(existsSync(join(appData, "RobinDone"))).toBe(false);
  });

  it("Dev 变体跟随品牌词；非 Stepvoke 命名（e2e 自定义）零动作", () => {
    const a = scratch();
    mkdirSync(join(a, "RobinDone Dev"), { recursive: true });
    const dev = migrateBrandElectronUserData(a, "Stepvoke Dev");
    expect(dev.status).toBe("migrated");
    expect(dev.migratedFrom).toBe("RobinDone");
    expect(existsSync(join(a, "Stepvoke Dev"))).toBe(true);

    const b = scratch();
    mkdirSync(join(b, "RobinDone"), { recursive: true });
    expect(migrateBrandElectronUserData(b, "e2e-custom-app")).toEqual({
      status: "fresh",
      partitions: { renamed: [], skipped: [], failed: 0 },
    });
    // e2e 目录未被触碰
    expect(existsSync(join(b, "RobinDone"))).toBe(true);
  });
});
