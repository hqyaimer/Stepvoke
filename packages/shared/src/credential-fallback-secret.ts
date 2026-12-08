/**
 * 凭据兜底密钥派生串——单一事实源。
 *
 * 产品里有两套同款 AES-256-GCM 凭据加密实现（CLI adapters 的 auth/credential-cipher.ts 与
 * 桌面 services 的 credential/providers/credentialCipherProvider.ts），e2e 的 live profile
 * 辅助还会为「另一个 home」复算同一密钥。三处过去各抄一份公式，改名 sweep 把它们一并改成
 * 新品牌词——那会让所有存量 enc:v1: 密文（设置页配置的模型 API key、登录态、项目环境变量
 * 机密值、LAN 配对码）永久无法解密。故收口到 shared，任何消费方不得另抄公式。
 *
 * 【冻结区，勿随改名 sweep 改动】未配置 env 时 AES 密钥 =
 * sha256(本串 + 平台 + home + 用户名)。派生串是参与生成**落盘密文**的输入，与冻结迁移 SQL
 * 同类：RobinDone→Stepvoke 改名（2026-12-07，specs/rename-stepvoke-migration.md §3.5）有意
 * 保留上一代品牌词。将来若要轮换，必须新增「旧密钥试解 + 新密钥重加密」的迁移，不能直接改串。
 */
export const CREDENTIAL_FALLBACK_SECRET_PREFIX = "robindone-credential-fallback";

/** 当前代 env 名。 */
export const CREDENTIAL_SECRET_ENV_KEY = "STEPVOKE_CREDENTIAL_SECRET";

/** 历史代 env 名（由近及远）：新 env 缺席时依次回退。 */
export const LEGACY_CREDENTIAL_SECRET_ENV_KEYS = [
  "ROBINDONE_CREDENTIAL_SECRET",
  "ROBINRUN_CREDENTIAL_SECRET",
] as const;

export interface CredentialFallbackIdentity {
  platform: string;
  homedir: string;
  username: string;
}

/** 兜底密钥派生串（公式只在这里；取值未做 trim，必须与写入存量密文时逐字节一致）。 */
export function buildCredentialFallbackSecret(identity: CredentialFallbackIdentity): string {
  return `${CREDENTIAL_FALLBACK_SECRET_PREFIX}:${identity.platform}:${identity.homedir}:${identity.username}`;
}

/**
 * 按「当前 env → 历史代 env（由近及远）」取配置的密钥；都没有返回 undefined，由调用方走兜底派生。
 * `trim` 是否生效由调用方决定：两个实现在这点上历来不同（CLI 侧 trim，桌面侧不 trim），
 * 保持各自原行为以免改变既有密钥。
 */
export function resolveConfiguredCredentialSecret(
  env: Record<string, string | undefined>,
  options: { trim: boolean },
): string | undefined {
  const pick = (value: string | undefined): string | undefined =>
    options.trim ? value?.trim() || undefined : value || undefined;
  return (
    pick(env[CREDENTIAL_SECRET_ENV_KEY]) ??
    LEGACY_CREDENTIAL_SECRET_ENV_KEYS.map((key) => pick(env[key])).find(Boolean)
  );
}
