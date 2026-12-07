import { describe, expect, it } from "vitest";
import {
  normalizeProjectEnvKey,
  projectEnvVarSchema,
  validateProjectEnvKey,
} from "../src/project-env/index.js";

// 项目环境变量协议词表（2026-12-03，specs/project-env-vars.md §9）：key 归一化与禁用名
// 是写入侧唯一收口（服务/工具面共用），条目 schema 的缺省值供 UI/工具面直接消费。

describe("validateProjectEnvKey", () => {
  it("normalizes trim + uppercase and accepts legal UPPER_SNAKE_CASE", () => {
    expect(normalizeProjectEnvKey("  my_api_key ")).toBe("MY_API_KEY");
    expect(validateProjectEnvKey(" my_api_key ")).toEqual({ ok: true, key: "MY_API_KEY" });
    expect(validateProjectEnvKey("_LEADING")).toEqual({ ok: true, key: "_LEADING" });
    expect(validateProjectEnvKey("A1_B2")).toEqual({ ok: true, key: "A1_B2" });
  });

  it("rejects empty, illegal charset and overlong names", () => {
    expect(validateProjectEnvKey("   ").ok).toBe(false);
    // 合法词法的小写输入先归一化再校验（normalize 用例覆盖）；这里守非法词法。
    expect(validateProjectEnvKey("WITH SPACE").ok).toBe(false);
    expect(validateProjectEnvKey("DASH-NAME").ok).toBe(false);
    expect(validateProjectEnvKey("9START").ok).toBe(false);
    expect(validateProjectEnvKey("A".repeat(129)).ok).toBe(false);
  });

  it("rejects the engine namespace prefix and reserved names", () => {
    expect(validateProjectEnvKey("ROBINDONE_TRIGGER_ID").ok).toBe(false);
    for (const reserved of ["PATH", "HOME", "PYTHONPATH", "VIRTUAL_ENV", "ELECTRON_RUN_AS_NODE"]) {
      expect(validateProjectEnvKey(reserved).ok).toBe(false);
    }
    // 大小写归一后再查保留名（path → PATH 同样拒绝）。
    expect(validateProjectEnvKey("path").ok).toBe(false);
  });
});

describe("projectEnvVarSchema", () => {
  it("applies defaults for isSecret/description/enabled/updatedBy", () => {
    const parsed = projectEnvVarSchema.parse({
      key: "MY_KEY",
      value: "v",
      updatedAt: "2026-12-03T00:00:00.000Z",
    });
    expect(parsed.isSecret).toBe(false);
    expect(parsed.description).toBe("");
    expect(parsed.enabled).toBe(true);
    expect(parsed.updatedBy).toBe("user");
  });

  it("is strict and bounds the value length", () => {
    expect(
      projectEnvVarSchema.safeParse({
        key: "MY_KEY",
        value: "a".repeat(8_193),
        updatedAt: "2026-12-03T00:00:00.000Z",
      }).success,
    ).toBe(false);
    expect(
      projectEnvVarSchema.safeParse({
        key: "MY_KEY",
        value: "v",
        updatedAt: "2026-12-03T00:00:00.000Z",
        extra: true,
      }).success,
    ).toBe(false);
  });
});
