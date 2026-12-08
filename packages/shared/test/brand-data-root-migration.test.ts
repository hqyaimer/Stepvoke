// 改名迁移 A1 回归（2026-11-27 立，specs/rename-robindone-migration.md §3.1；2026-12-08 扩为品牌
// 代际链，specs/rename-stepvoke-migration.md §3.1）：
// 核心安全语义——双目录并存时**永不删除**（2026-11-27 事故：无关进程抢先创建新目录占位后，
// 旧版「删旧」分支把用户真实数据根删掉了）。裁决勘误后：新目录改名让路、旧目录迁移为权威。
// 代际链：`.stepvoke` ← `.robindone`（v0.0.4 / v0.0.5）← `.robinrun`（≤v0.0.3），存量机器可能
// 停在任意一代，也可能多代并存——由近及远取迁移源，更早的代原地保留。
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BRAND_DATA_DIR_NAME,
  LEGACY_BRAND_DATA_DIR_NAMES,
  migrateBrandDataRoot,
} from "@stepvoke/shared/node";

const [PREVIOUS, OLDEST] = LEGACY_BRAND_DATA_DIR_NAMES;

function makeBase(): { base: string; cleanup: () => void } {
  const base = mkdtempSync(join(tmpdir(), "brand-migration-"));
  return { base, cleanup: () => rmSync(base, { recursive: true, force: true }) };
}

function envFor(base: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  // 自定义 env 对象：HOME 指向临时目录，且不触碰真实 process.env。
  return { HOME: base, ...extra } as NodeJS.ProcessEnv;
}

function seedRoot(base: string, name: string, markerContent: string): string {
  const marker = join(base, name, "v2", "setting.json");
  mkdirSync(join(base, name, "v2"), { recursive: true });
  writeFileSync(marker, markerContent);
  return marker;
}

describe("migrateBrandDataRoot", () => {
  it("代际常量：由近及远，队首是上一代", () => {
    expect(PREVIOUS).toBe(".robindone");
    expect(OLDEST).toBe(".robinrun");
    expect(BRAND_DATA_DIR_NAME).toBe(".stepvoke");
  });

  it("仅上一代存在且新不存在：rename 迁移", () => {
    const { base, cleanup } = makeBase();
    try {
      seedRoot(base, PREVIOUS, "real-data");
      const result = migrateBrandDataRoot(envFor(base));
      expect(result.status).toBe("migrated");
      expect(result.migratedFrom).toBe(join(base, PREVIOUS));
      expect(existsSync(join(base, BRAND_DATA_DIR_NAME, "v2", "setting.json"))).toBe(true);
      expect(existsSync(join(base, PREVIOUS))).toBe(false);
    } finally {
      cleanup();
    }
  });

  it("≤v0.0.3 直升（只有最早一代）：一步到位迁移到当前代", () => {
    const { base, cleanup } = makeBase();
    try {
      seedRoot(base, OLDEST, "old-data");
      const result = migrateBrandDataRoot(envFor(base));
      expect(result.status).toBe("migrated");
      expect(result.migratedFrom).toBe(join(base, OLDEST));
      expect(result.leftoverLegacyRoots).toEqual([]);
      expect(existsSync(join(base, BRAND_DATA_DIR_NAME, "v2", "setting.json"))).toBe(true);
    } finally {
      cleanup();
    }
  });

  it("多代并存且新不存在：最近的一代是迁移源，更早的一代原地保留（不删除）", () => {
    const { base, cleanup } = makeBase();
    try {
      seedRoot(base, OLDEST, "older");
      seedRoot(base, PREVIOUS, "newer");
      const result = migrateBrandDataRoot(envFor(base));
      expect(result.status).toBe("migrated");
      expect(result.migratedFrom).toBe(join(base, PREVIOUS));
      expect(result.leftoverLegacyRoots).toEqual([join(base, OLDEST)]);
      expect(
        readFileSync(join(base, BRAND_DATA_DIR_NAME, "v2", "setting.json"), "utf8"),
      ).toBe("newer");
      expect(existsSync(join(base, OLDEST, "v2", "setting.json"))).toBe(true);
    } finally {
      cleanup();
    }
  });

  it("仅新存在：settled；都不存在：fresh", () => {
    const a = makeBase();
    try {
      mkdirSync(join(a.base, BRAND_DATA_DIR_NAME));
      expect(migrateBrandDataRoot(envFor(a.base)).status).toBe("settled");
    } finally {
      a.cleanup();
    }
    const b = makeBase();
    try {
      const result = migrateBrandDataRoot(envFor(b.base));
      expect(result.status).toBe("fresh");
      expect(result.migratedFrom).toBeUndefined();
    } finally {
      b.cleanup();
    }
  });

  it("双目录并存：绝不删除——新目录改名让路、旧目录迁移为权威", () => {
    const { base, cleanup } = makeBase();
    try {
      // 旧目录 = 用户真实数据；新目录 = 抢先占位的空壳
      seedRoot(base, PREVIOUS, "real-user-data");
      mkdirSync(join(base, BRAND_DATA_DIR_NAME));
      writeFileSync(join(base, BRAND_DATA_DIR_NAME, "junk.txt"), "placeholder");

      const result = migrateBrandDataRoot(envFor(base));
      expect(result.status).toBe("conflict-old-restored");
      expect(result.asideRoot).toBeDefined();
      expect(result.migratedFrom).toBe(join(base, PREVIOUS));

      // 权威 = 旧数据
      expect(
        existsSync(join(base, BRAND_DATA_DIR_NAME, "v2", "setting.json")),
      ).toBe(true);
      // 让路目录保留原内容，且落在 .stepvoke 同级（不删除）
      expect(result.asideRoot && existsSync(result.asideRoot)).toBe(true);
      expect(
        result.asideRoot && existsSync(join(result.asideRoot, "junk.txt")),
      ).toBe(true);
      expect(existsSync(join(base, PREVIOUS))).toBe(false);
    } finally {
      cleanup();
    }
  });

  it("legacy env 采纳：最近的一代优先；不修改调用方传入的 env 对象", () => {
    const onlyOldest = makeBase();
    try {
      const env = envFor(onlyOldest.base, { ROBINRUN_DATA_BASE_DIR: onlyOldest.base });
      const result = migrateBrandDataRoot(env);
      expect(result.legacyEnvAdopted).toBe(true);
      expect(result.baseDir).toBe(onlyOldest.base);
      // 传入的是自定义对象（非 process.env），不得产生写透副作用
      expect(env.STEPVOKE_DATA_BASE_DIR).toBeUndefined();
    } finally {
      onlyOldest.cleanup();
    }
    const both = makeBase();
    try {
      const result = migrateBrandDataRoot(
        envFor(both.base, {
          ROBINRUN_DATA_BASE_DIR: join(both.base, "older"),
          ROBINDONE_DATA_BASE_DIR: join(both.base, "newer"),
        }),
      );
      expect(result.legacyEnvAdopted).toBe(true);
      expect(result.baseDir).toBe(join(both.base, "newer"));
    } finally {
      both.cleanup();
    }
  });

  it("新 env 在场时不读 legacy env（显式覆盖优先）", () => {
    const { base, cleanup } = makeBase();
    try {
      const result = migrateBrandDataRoot(
        envFor(base, {
          ROBINDONE_DATA_BASE_DIR: join(base, "ignored"),
          STEPVOKE_DATA_BASE_DIR: join(base, "explicit"),
        }),
      );
      expect(result.legacyEnvAdopted).toBe(false);
      expect(result.baseDir).toBe(join(base, "explicit"));
    } finally {
      cleanup();
    }
  });

  it("重复执行幂等：迁移后再跑是 settled，目录集合不变", () => {
    const { base, cleanup } = makeBase();
    try {
      seedRoot(base, PREVIOUS, "data");
      expect(migrateBrandDataRoot(envFor(base)).status).toBe("migrated");
      const before = readdirSync(base).sort();
      const again = migrateBrandDataRoot(envFor(base));
      expect(again.status).toBe("settled");
      expect(readdirSync(base).sort()).toEqual(before);
      expect(before).toEqual([BRAND_DATA_DIR_NAME]);
    } finally {
      cleanup();
    }
  });
});
