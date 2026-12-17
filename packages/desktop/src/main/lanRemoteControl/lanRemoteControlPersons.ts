import { randomBytes, timingSafeEqual } from "node:crypto";
import type { LanRemoteControlPerson } from "@stepvoke/shared";

/** 成员存储所需的最小读写面（main 进程 setting service + credential service 的子集）。 */
interface LanRemoteControlPersonsDeps {
  loadSettings: () => Promise<{
    lanRemoteControlPersons?: LanRemoteControlPerson[];
    /**
     * 项目访问白名单（2026-12-12，specs/multi-user.md §5.6）：personId → 项目主目录
     * path 列表（跨层共享键，不用项目 id——两套 id 体系脱节）。
     */
    lanRemoteControlPersonProjectAccess?: Record<string, string[]>;
  }>;
  patchSettings: (patch: {
    lanRemoteControlPersons?: LanRemoteControlPerson[];
    lanRemoteControlPersonProjectAccess?: Record<string, string[]>;
  }) => Promise<void>;
  loadCredential(key: string): Promise<string | null>;
  saveCredential(key: string, value: string): Promise<void>;
}

/**
 * LAN 多用户成员存储（2026-12-11 批 2，specs/multi-user.md §4/§5.1）。
 *
 * 注册表（personId/显示名/启停）落 AppSettings `lanRemoteControlPersons`；成员 token
 * 存 main credential service（加密本地 JSON，与机主配对码同纪律）——不进日志、不进
 * 状态广播。机主不在注册表：恒 LOCAL_OWNER_PERSON_ID，凭据就是现有配对码
 * （`lan-remote-control:pairing-code`），链接形状与成员一致（?sid=&pair=）。
 */

const PERSON_CREDENTIAL_KEY_PREFIX = "lan-remote-control:person:";

function personCredentialKey(personId: string): string {
  return `${PERSON_CREDENTIAL_KEY_PREFIX}${personId}`;
}

export interface LanRemoteControlPersonWithToken extends LanRemoteControlPerson {
  /** 专属链接凭据（22 字符 Base64URL）；只在创建/轮换时返回一次，列表查询不带。 */
  token: string;
}

export interface ResolvedLanRemotePrincipal {
  personId: string;
  role: "owner" | "member";
  displayName?: string;
  /**
   * 项目访问白名单（2026-12-12，specs/multi-user.md §5.6）：**项目主目录 path** 列表
   * （AppSettings `lanRemoteControlPersonProjectAccess` 原值），随 token 反解固化进连接；
   * host 装配点按 path 反查项目库 id 过滤。
   */
  allowedProjectPaths?: string[];
}

export interface LanRemoteControlPersonsStore {
  /** 列出成员（不含 token）。 */
  list(): Promise<LanRemoteControlPerson[]>;
  /** 创建成员：生成 personId + token（返回一次，用于拼专属链接）。 */
  create(displayName: string): Promise<LanRemoteControlPersonWithToken>;
  /** 启停（吊销）：停用后已签发 token 立即失效；重新启用恢复。 */
  setDisabled(personId: string, disabled: boolean): Promise<void>;
  /**
   * 写成员项目访问白名单（2026-12-12，specs/multi-user.md §5.6）：空数组 = 清空访问
   * （该成员看不到任何项目，fail-closed）。生效时机 = 成员下次连接/页面刷新。
   */
  setProjectAccess(personId: string, projectIds: string[]): Promise<void>;
  /** 改显示名（2026-12-12「编辑成员」弹窗）：归属链全按 personId，只动展示面。 */
  setDisplayName(personId: string, displayName: string): Promise<void>;
  /** 读成员项目访问白名单（设置页列表行展示用）。 */
  getProjectAccess(): Promise<Record<string, string[]>>;
  /** 轮换成员 token：旧链接立即失效，返回新 token。 */
  rotateToken(personId: string): Promise<string>;
  /** 读已存 token（列表行「复制链接」用；不新鲜也没关系——链接随 token 生命周期）。 */
  getPersonToken(personId: string): Promise<string | undefined>;
  /**
   * 按凭据反解连接主体（LAN 服务器 token 接口调用）：机主配对码 → owner；成员 token →
   * 该成员（disabled 拒绝）。不匹配返回 undefined（调用方按 401 收口 + 审计）。
   * 常数时间比较；读取失败的成员跳过（fail-closed）。
   */
  resolvePrincipalByCredential(credential: string): Promise<ResolvedLanRemotePrincipal | undefined>;
}

function membersMatchCredential(credential: string, token: string): boolean {
  const bufferA = Buffer.from(credential, "utf-8");
  const bufferB = Buffer.from(token, "utf-8");
  if (bufferA.length !== bufferB.length) return false;
  return timingSafeEqual(bufferA, bufferB);
}

export function createLanRemoteControlPersonsStore(
  deps: LanRemoteControlPersonsDeps,
): LanRemoteControlPersonsStore {
  async function readMembers(): Promise<LanRemoteControlPerson[]> {
    const settings = await deps.loadSettings();
    return Array.isArray(settings.lanRemoteControlPersons) ? settings.lanRemoteControlPersons : [];
  }

  async function readProjectAccess(): Promise<Record<string, string[]>> {
    const settings = await deps.loadSettings();
    return settings.lanRemoteControlPersonProjectAccess ?? {};
  }

  async function writeMembers(members: LanRemoteControlPerson[]): Promise<void> {
    await deps.patchSettings({ lanRemoteControlPersons: members });
  }

  return {
    async list() {
      return readMembers();
    },
    async create(displayName) {
      const cleaned = displayName.trim();
      if (!cleaned) throw new Error("person display name is required");
      const members = await readMembers();
      const person: LanRemoteControlPerson = {
        personId: `m-${randomBytes(4).toString("hex")}`,
        displayName: cleaned.slice(0, 80),
        createdAt: Date.now(),
      };
      const token = randomBytes(16).toString("base64url");
      await deps.saveCredential(personCredentialKey(person.personId), token);
      await writeMembers([...members, person]);
      return { ...person, token };
    },
    async setDisabled(personId, disabled) {
      const members = await readMembers();
      const next = members.map((member) =>
        member.personId === personId ? { ...member, ...(disabled ? { disabled: true } : { disabled: undefined }) } : member,
      );
      await writeMembers(next);
    },
    async setDisplayName(personId, displayName) {
      // 与 create 同规：trim + 80 字上限；成员不存在拒绝。
      const cleaned = displayName.trim().slice(0, 80);
      if (!cleaned) throw new Error("person display name is required");
      const members = await readMembers();
      if (!members.some((member) => member.personId === personId)) {
        throw new Error("person not found");
      }
      await writeMembers(
        members.map((member) =>
          member.personId === personId ? { ...member, displayName: cleaned } : member,
        ),
      );
    },
    async setProjectAccess(personId, projectIds) {
      // 白名单值归一：去重 + 去空串；空数组 = 显式清空（fail-closed 语义见接口注释）。
      const cleaned = [...new Set(projectIds.map((id) => id.trim()).filter((id) => id.length > 0))];
      const access = await readProjectAccess();
      await deps.patchSettings({
        lanRemoteControlPersonProjectAccess: { ...access, [personId]: cleaned },
      });
    },
    async getProjectAccess() {
      return readProjectAccess();
    },
    async rotateToken(personId) {
      const members = await readMembers();
      if (!members.some((member) => member.personId === personId)) {
        throw new Error("person not found");
      }
      const token = randomBytes(16).toString("base64url");
      await deps.saveCredential(personCredentialKey(personId), token);
      return token;
    },
    async getPersonToken(personId) {
      const token = await deps.loadCredential(personCredentialKey(personId));
      return token ?? undefined;
    },
    async resolvePrincipalByCredential(credential) {
      if (!credential) return undefined;
      // 机主：现有配对码（由调用方注入 owner 凭据解析；这里只解成员）。
      const members = await readMembers();
      const projectAccess = await readProjectAccess();
      for (const member of members) {
        if (member.disabled) continue;
        const token = await deps.loadCredential(personCredentialKey(member.personId));
        if (!token) continue;
        if (membersMatchCredential(credential, token)) {
          // 项目访问白名单随主体固化（specs/multi-user.md §5.6）：排序副本防外部可变引用
          // 偷改；缺席/空 = 该成员看不到任何项目（fail-closed，用户裁决 2026-12-12）。
          // 值 = 项目主目录 path（两套项目 id 体系脱节，path 才是跨层共享键）。
          const allowedProjectPaths = projectAccess[member.personId];
          return {
            personId: member.personId,
            role: "member",
            displayName: member.displayName,
            ...(Array.isArray(allowedProjectPaths) && allowedProjectPaths.length > 0
              ? { allowedProjectPaths: [...allowedProjectPaths].sort() }
              : {}),
          };
        }
      }
      return undefined;
    },
  };
}

/** 成员专属链接的确定性 sid（与机主 `lan-<sha256(mid)[:12]>` 同款，避免两人同 sid 互踢）。 */
export function buildLanRemoteControlPersonSid(personId: string): string {
  return `lan-u-${personId}`;
}

/** 成员专属链接（机主链接同形状）；urlBase = `http://<LAN-IP>:<port>`。 */
export function buildLanRemoteControlPersonUrl(
  urlBase: string | undefined,
  token: string,
  personId: string,
): string | undefined {
  if (!urlBase) return undefined;
  const sid = buildLanRemoteControlPersonSid(personId);
  return `${urlBase}/remote/v4?sid=${encodeURIComponent(sid)}&pair=${encodeURIComponent(token)}`;
}
