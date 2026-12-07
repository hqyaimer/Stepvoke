import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CredentialCipherProvider } from "#src/credential/providers/credentialCipherProvider.js";
import { ProjectEnvRepo } from "#src/project-env/projectEnvRepo.js";
import { ProjectEnvService } from "#src/project-env/projectEnvService.js";

// 项目环境变量服务（2026-12-03，specs/project-env-vars.md）：守写入侧校验（key 归一化/
// 禁用名）、机密值的存储层加密、merge 语义（缺席可选字段保持原值）、依赖解析的有效性
// 判定（行存在 ∧ enabled ∧ 值非空；解密失败按缺失收口）与变更事件只携带 key 名。

/** 可逆 fake cipher：断言「存储层加密了」而不依赖真实 AES 语义。enc: 前缀但非本
 * fake 格式的值按校验失败抛错（模拟真实 GCM auth 失败路径）。 */
const fakeCipher: CredentialCipherProvider = {
  encrypt: (value) => `enc:fake:${Buffer.from(value, "utf8").toString("base64")}`,
  decrypt: (value) => {
    if (value.startsWith("enc:fake:")) {
      // "enc:fake:" 长度是 9（e-n-c-:-f-a-k-e-:）。
      return Buffer.from(value.slice("enc:fake:".length), "base64").toString("utf8");
    }
    if (value.startsWith("enc:")) throw new Error("密钥不匹配或密文已损坏");
    return value;
  },
};

describe("ProjectEnvService", () => {
  let dbPath: string;
  let repo: ProjectEnvRepo;
  let service: ProjectEnvService;
  let changeEvents: Array<{ workspacePath: string; changedKeys: string[] }>;

  beforeEach(async () => {
    dbPath = join(await mkdtemp(join(tmpdir(), "robindone-project-env-")), "tasks-index.sqlite");
    repo = new ProjectEnvRepo(dbPath);
    changeEvents = [];
    service = new ProjectEnvService({
      repo,
      cipher: fakeCipher,
      resolveProjectId: async (workspacePath) =>
        workspacePath === "/proj/a" ? "proj-a" : undefined,
      onChanged: (event) => changeEvents.push(event),
      now: () => 1_700_000_000_000,
    });
  });

  afterEach(async () => {
    repo.close();
    await rm(dbPath, { force: true }).catch(() => undefined);
  });

  it("normalizes keys and rejects reserved/illegal names", async () => {
    const saved = await service.setVar({
      workspacePath: "/proj/a",
      key: "  my_api_key ",
      value: "v",
    });
    expect(saved.key).toBe("MY_API_KEY");
    // 归一化先行（trim + 大写）：合法小写输入被归一为合法大写名（specs §9 唯一收口）。
    const normalized = await service.setVar({ workspacePath: "/proj/a", key: "lower", value: "v" });
    expect(normalized.key).toBe("LOWER");
    await expect(
      service.setVar({ workspacePath: "/proj/a", key: "ROBINDONE_TRIGGER_ID", value: "v" }),
    ).rejects.toThrow(/ROBINDONE_/);
    await expect(
      service.setVar({ workspacePath: "/proj/a", key: "PATH", value: "v" }),
    ).rejects.toThrow(/保留名/);
    await expect(
      service.setVar({ workspacePath: "/proj/a", key: "WITH SPACE", value: "v" }),
    ).rejects.toThrow();
  });

  it("encrypts secret values at rest and stores plaintext for non-secret vars", async () => {
    await service.setVar({ workspacePath: "/proj/a", key: "TOKEN", value: "s3cret", isSecret: true });
    await service.setVar({ workspacePath: "/proj/a", key: "BASE_URL", value: "https://example.com" });
    const secretRow = await repo.getRaw("proj-a", "TOKEN");
    const plainRow = await repo.getRaw("proj-a", "BASE_URL");
    expect(secretRow?.isSecret).toBe(true);
    expect(secretRow?.value.startsWith("enc:fake:")).toBe(true);
    expect(secretRow?.value).not.toContain("s3cret");
    expect(plainRow?.isSecret).toBe(false);
    expect(plainRow?.value).toBe("https://example.com");
    // 列表返回明文（裁决 2：机密值 agent/UI 数据面可读，掩码是显示层行为）。
    const list = await service.listVars({ workspacePath: "/proj/a" });
    expect(list.find((entry) => entry.key === "TOKEN")?.value).toBe("s3cret");
  });

  it("merges optional fields on update and re-encrypts on isSecret flip", async () => {
    await service.setVar({
      workspacePath: "/proj/a",
      key: "K",
      value: "v1",
      isSecret: true,
      description: "first",
    });
    // 缺席可选字段保持原值；value 必填（每次携带完整值）。
    const merged = await service.setVar({ workspacePath: "/proj/a", key: "K", value: "v2" });
    expect(merged.value).toBe("v2");
    expect(merged.isSecret).toBe(true);
    expect(merged.description).toBe("first");
    // 翻转 isSecret：值不变，落盘格式切换。
    const flipped = await service.setVar({
      workspacePath: "/proj/a",
      key: "K",
      value: "v2",
      isSecret: false,
    });
    expect(flipped.isSecret).toBe(false);
    expect((await repo.getRaw("proj-a", "K"))?.value).toBe("v2");
    expect(changeEvents).toEqual([
      { workspacePath: "/proj/a", changedKeys: ["K"] },
      { workspacePath: "/proj/a", changedKeys: ["K"] },
      { workspacePath: "/proj/a", changedKeys: ["K"] },
    ]);
  });

  it("resolves declared keys only; absent/empty/disabled count as missing", async () => {
    await service.setVar({ workspacePath: "/proj/a", key: "GOOD", value: "g" });
    await service.setVar({ workspacePath: "/proj/a", key: "EMPTY", value: "" });
    await service.setVar({
      workspacePath: "/proj/a",
      key: "OFF",
      value: "x",
      enabled: false,
    });
    const resolution = await service.resolveEnv({
      workspacePath: "/proj/a",
      envKeys: ["good", "EMPTY", "OFF", "ABSENT"],
    });
    expect(resolution.vars).toEqual({ GOOD: "g" });
    expect(resolution.missingKeys).toEqual(["EMPTY", "OFF", "ABSENT"]);
    // 未归属项目（非项目根 workspace）按全缺失收口——诚实暴露而非静默注入空值。
    const unbound = await service.resolveEnv({ workspacePath: "/other", envKeys: ["GOOD"] });
    expect(unbound).toEqual({ vars: {}, missingKeys: ["GOOD"] });
    // 未归属项目的写入是硬错误（配置不允许落到未知桶）。
    await expect(
      service.setVar({ workspacePath: "/other", key: "GOOD", value: "g" }),
    ).rejects.toThrow();
  });

  it("treats undecryptable secrets as missing in resolveEnv but keeps them in listVars", async () => {
    await service.setVar({ workspacePath: "/proj/a", key: "BROKEN", value: "x", isSecret: true });
    // 模拟密文损坏/密钥更换：enc: 前缀但解不开（真实 cipher 在此抛错）。
    await repo.putRaw({
      projectId: "proj-a",
      key: "BROKEN",
      value: "enc:v1:corrupted",
      isSecret: true,
      description: "",
      enabled: true,
      updatedBy: "user",
      updatedAtMs: 0,
    });
    const resolution = await service.resolveEnv({ workspacePath: "/proj/a", envKeys: ["BROKEN"] });
    expect(resolution.missingKeys).toEqual(["BROKEN"]);
    const list = await service.listVars({ workspacePath: "/proj/a" });
    expect(list.find((entry) => entry.key === "BROKEN")?.value).toBe("");
  });

  it("deletes vars (not-found reported) and purges a whole project", async () => {
    await service.setVar({ workspacePath: "/proj/a", key: "A", value: "1" });
    await service.setVar({ workspacePath: "/proj/a", key: "B", value: "2" });
    await expect(
      service.deleteVar({ workspacePath: "/proj/a", key: "MISSING" }),
    ).rejects.toThrow(/不存在/);
    await service.deleteVar({ workspacePath: "/proj/a", key: "a" });
    expect(await repo.countVars("proj-a")).toBe(1);
    expect(await service.deleteAllForProject("proj-a")).toBe(1);
    expect(await service.listVars({ workspacePath: "/proj/a" })).toEqual([]);
  });
});
