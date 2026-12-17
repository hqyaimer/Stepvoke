/**
 * 人类主体（principal，2026-12-11，specs/multi-user.md §3.1/§5）。
 *
 * 多用户身份的最小机制层形状：一台主机上的「人」= personId + 显示名 + 角色。
 * 角色只有两种：owner（机主，恒存在且唯一）/ member（成员，由机主创建与吊销）。
 *
 * 纪律（与 message-origin 同源的「字段值全部系统可控」原则一致）：
 * - principal 只能由 **host** 按连接注入（AttachServicePort → connectionContext →
 *   连接门面 withTrustedConnection 清写），客户端传入的同名字段一律被清除，不可伪造；
 * - 本机窗口与机主远程连接恒为 owner（LOCAL_OWNER_PERSON_ID）；
 * - 显示名是显示层事实：机制层可不带（UI 回退按角色/文案），进 <system-status> 前经
 *   sanitizeSystemStatusName 清洗。
 */

export const PRINCIPAL_ROLES = ["owner", "member"] as const;
export type PrincipalRole = (typeof PRINCIPAL_ROLES)[number];

/** 机主的确定性 personId（单机唯一 owner；成员 id 由主机侧注册表分配，批 2 落地）。 */
export const LOCAL_OWNER_PERSON_ID = "owner";

export function isPrincipalRole(value: unknown): value is PrincipalRole {
  return value === "owner" || value === "member";
}

/** 连接携带的主体身份；displayName 缺席 = UI 按角色回退显示。 */
export interface PersonPrincipal {
  personId: string;
  role: PrincipalRole;
  displayName?: string;
  /**
   * 成员可访问项目白名单（2026-12-12，specs/multi-user.md §5.6）：**项目主目录 path**
   * 列表（primaryRoot）。刻意不用项目 id——id 有两套体系（AppSettings launcher 注册表
   * vs 项目库 projects 表，同名不同 id），path 是勾选 UI/项目库/workspace 快照三层共享
   * 的键；host 装配点按 path 反查项目库 id 再过滤。缺席/空 = 该成员看不到任何项目
   * （fail-closed）；owner 不消费本字段。随 principal 在连接建立时固化，改配置在成员
   * 重连/刷新后生效。与 principal 同纪律：只能由 host 按连接注入，客户端传值不可信。
   */
  allowedProjectPaths?: string[];
}
