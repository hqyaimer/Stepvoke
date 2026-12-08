// AppSettings 品牌键读兼容回归（specs/rename-stepvoke-migration.md §0.5 #14、§4.9）。
// setting.json 里已落盘的键名是数据、不随代码 sweep：改名把代码键换成 stepvokeProjects 后，
// 存量 robindoneProjects 会被当未知键剥离，项目注册表静默清空（首建页回到「还没有项目」，
// 2026-12-08 真机首验实锤）。锁定：①三代键名双认、当前键优先；②只复制不删除（旧键留在
// 原对象由 zod 剥离，下次全量写盘自然消失）；③完整 schema 与 patch schema 同规。
import { describe, expect, it } from "vitest";
import { appSettingsPatchSchema, appSettingsSchema } from "../src/validationAppSettings.js";

const legacyProjects = [
  {
    id: "02720033-098d-44da-a858-ed39ffa94bef",
    name: "RobinRunOps",
    path: "E:\\Project\\Agent\\RobinRunOps",
    createdAt: 1795791438279,
    lastOpenedAt: 1795920970420,
  },
];

describe("migrate legacy brand app settings keys", () => {
  it("完整 schema：存量 robindoneProjects 迁移为 stepvokeProjects，解析结果不含旧键", () => {
    const parsed = appSettingsSchema.parse({
      robindoneProjects: legacyProjects,
      robindoneInteractionBehavior: "guide",
    });
    expect(parsed.stepvokeProjects).toEqual(legacyProjects);
    expect(parsed.stepvokeInteractionBehavior).toBe("guide");
    expect("robindoneProjects" in parsed).toBe(false);
    expect("robindoneInteractionBehavior" in parsed).toBe(false);
  });

  it("完整 schema：当前键已存在时以当前键为准（旧键被忽略）", () => {
    const currentProjects = [{ ...legacyProjects[0], id: "current-entry" }];
    const parsed = appSettingsSchema.parse({
      robindoneProjects: legacyProjects,
      stepvokeProjects: currentProjects,
    });
    expect(parsed.stepvokeProjects).toEqual(currentProjects);
  });

  it("完整 schema：无旧键时原样通过，默认值仍生效", () => {
    const parsed = appSettingsSchema.parse({});
    expect(parsed.stepvokeProjects).toEqual([]);
  });

  it("完整 schema：旧 endpoint origin 键迁移且仍走消毒链", () => {
    const parsed = appSettingsSchema.parse({
      robindoneEndpointOrigin: "https://robindone.example.com",
    });
    expect(parsed.stepvokeEndpointOrigin).toBe("https://robindone.example.com");
  });

  it("patch schema：旧键同样双认（远端/桌面合并路径共用）", () => {
    const parsed = appSettingsPatchSchema.parse({
      robindoneProjects: legacyProjects,
      robindoneInteractionBehavior: "queue",
    });
    expect(parsed.stepvokeProjects).toEqual(legacyProjects);
    expect(parsed.stepvokeInteractionBehavior).toBe("queue");
  });

  it("patch schema：当前键优先于旧键", () => {
    const parsed = appSettingsPatchSchema.parse({
      robindoneInteractionBehavior: "queue",
      stepvokeInteractionBehavior: "guide",
    });
    expect(parsed.stepvokeInteractionBehavior).toBe("guide");
  });

  it("非对象输入不迁移，交由后续 schema 报错", () => {
    expect(appSettingsPatchSchema.safeParse([1, 2, 3]).success).toBe(false);
    expect(appSettingsSchema.safeParse("not-an-object").success).toBe(false);
  });
});
