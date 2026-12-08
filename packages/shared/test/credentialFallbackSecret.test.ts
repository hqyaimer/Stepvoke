// 凭据兜底密钥派生串冻结回归（specs/rename-stepvoke-migration.md §3.5、§2.1）。
// 派生串参与生成落盘密文（模型 API key / 登录态 / 项目环境变量机密值 / LAN 配对码）：
// sweep 曾把它改成新品牌词，所有存量 enc:v1: 密文立即解密失败——上一次改名的真实事故类别。
// 锁定：①前缀保持上一代品牌词（robindone-credential-fallback）；②env 回退链由近及远；
// ③trim 语义由调用方决定（CLI trim / 桌面不 trim），本模块不擅自统一。
import { describe, expect, it } from "vitest";
import {
  CREDENTIAL_FALLBACK_SECRET_PREFIX,
  CREDENTIAL_SECRET_ENV_KEY,
  LEGACY_CREDENTIAL_SECRET_ENV_KEYS,
  buildCredentialFallbackSecret,
  resolveConfiguredCredentialSecret,
} from "@stepvoke/shared";

describe("credential fallback secret (冻结区)", () => {
  it("派生串前缀保持上一代品牌词，公式为 前缀:平台:home:用户", () => {
    expect(CREDENTIAL_FALLBACK_SECRET_PREFIX).toBe("robindone-credential-fallback");
    expect(
      buildCredentialFallbackSecret({
        platform: "win32",
        homedir: "C:\\Users\\dev",
        username: "dev",
      }),
    ).toBe("robindone-credential-fallback:win32:C:\\Users\\dev:dev");
  });

  it("历史代 env 名由近及远且不含当前代", () => {
    expect(LEGACY_CREDENTIAL_SECRET_ENV_KEYS).toEqual([
      "ROBINDONE_CREDENTIAL_SECRET",
      "ROBINRUN_CREDENTIAL_SECRET",
    ]);
    expect(CREDENTIAL_SECRET_ENV_KEY).toBe("STEPVOKE_CREDENTIAL_SECRET");
  });

  it("env 回退链：当前代优先，缺席依次回退历史代；都没有返回 undefined", () => {
    const trim = { trim: true } as const;
    expect(
      resolveConfiguredCredentialSecret(
        {
          STEPVOKE_CREDENTIAL_SECRET: "current",
          ROBINDONE_CREDENTIAL_SECRET: "prev",
          ROBINRUN_CREDENTIAL_SECRET: "oldest",
        },
        trim,
      ),
    ).toBe("current");
    expect(
      resolveConfiguredCredentialSecret(
        { ROBINDONE_CREDENTIAL_SECRET: "prev", ROBINRUN_CREDENTIAL_SECRET: "oldest" },
        trim,
      ),
    ).toBe("prev");
    expect(
      resolveConfiguredCredentialSecret({ ROBINRUN_CREDENTIAL_SECRET: "oldest" }, trim),
    ).toBe("oldest");
    expect(resolveConfiguredCredentialSecret({}, trim)).toBeUndefined();
  });

  it("空串 env 视为未配置（不阻断回退链）", () => {
    expect(
      resolveConfiguredCredentialSecret({ STEPVOKE_CREDENTIAL_SECRET: "  " }, { trim: true }),
    ).toBeUndefined();
    expect(
      resolveConfiguredCredentialSecret({ STEPVOKE_CREDENTIAL_SECRET: "" }, { trim: false }),
    ).toBeUndefined();
  });

  it("trim 语义由调用方决定：CLI 侧 trim、桌面侧原样（两者历来不同，保持既有密钥）", () => {
    const env = { STEPVOKE_CREDENTIAL_SECRET: "  secret  " };
    expect(resolveConfiguredCredentialSecret(env, { trim: true })).toBe("secret");
    expect(resolveConfiguredCredentialSecret(env, { trim: false })).toBe("  secret  ");
  });
});
