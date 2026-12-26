// 写回未知键保护（2026-12-21 用户裁决，specs/multi-user.md §5.4）：安装版旧实例与 dev 共用
// setting.json，旧 schema 全量写回剥掉新版本键（lanRemoteControlPersons 两次丢失根因）。
// settings 服务写盘必须把磁盘上 schema 不认识的顶层键原样保留合入写回对象。
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createSettingService } from "#src/setting/settingService.js";

const HOME_ENV_KEY = "STEPVOKE_DESKTOP_HOME_DIR";
const previousHomeEnv = process.env[HOME_ENV_KEY];

describe("settingService 写回未知键保护", () => {
  afterEach(() => {
    if (previousHomeEnv === undefined) {
      delete process.env[HOME_ENV_KEY];
    } else {
      process.env[HOME_ENV_KEY] = previousHomeEnv;
    }
  });

  it("update 写回后 schema 未知的顶层键原样保留，已知键正常更新", async () => {
    const home = mkdtempSync(join(tmpdir(), "stepvoke-setting-preserve-"));
    process.env[HOME_ENV_KEY] = home;
    try {
      const dir = join(home, ".stepvoke", "v2");
      mkdirSync(dir, { recursive: true });
      const file = join(dir, "setting.json");
      // 模拟旧实例留下的盘面：已知键 + 被新版本引入的未知键（未来键）。
      // 已知键（lanRemoteControlPersons）走正常 schema 解析路径存活，未知键走保护路径存活。
      writeFileSync(
        file,
        JSON.stringify({
          locale: "zh-CN",
          lanRemoteControlPersons: [{ personId: "m-1234abcd", displayName: "Test", createdAt: 1 }],
          futureKey: { nested: [1, 2] },
        }),
      );
      const service = createSettingService();
      await service.update({ locale: "en-US" });
      const onDisk = JSON.parse(readFileSync(file, "utf8"));
      expect(onDisk.locale).toBe("en-US");
      expect(onDisk.lanRemoteControlPersons).toEqual([
        { personId: "m-1234abcd", displayName: "Test", createdAt: 1 },
      ]);
      expect(onDisk.futureKey).toEqual({ nested: [1, 2] });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("磁盘无未知键时写回不受影响（回退路径不引入变化）", async () => {
    const home = mkdtempSync(join(tmpdir(), "stepvoke-setting-preserve-"));
    process.env[HOME_ENV_KEY] = home;
    try {
      const dir = join(home, ".stepvoke", "v2");
      mkdirSync(dir, { recursive: true });
      const file = join(dir, "setting.json");
      writeFileSync(file, JSON.stringify({ locale: "zh-CN" }));
      const service = createSettingService();
      await service.update({ locale: "en-US" });
      const onDisk = JSON.parse(readFileSync(file, "utf8"));
      expect(onDisk.locale).toBe("en-US");
      expect(Object.keys(onDisk)).not.toContain("futureKey");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
