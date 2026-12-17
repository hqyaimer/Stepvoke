/**
 * multi-user-principal 对外契约（2026-12-11 多用户批 1，specs/multi-user.md §3.1/§5.2）：
 * 人类主体（owner/member）的机制层形状与确定性机主 id。唯一事实源在 index.ts；
 * 本文件按模块约定 re-export 对外可见面——调用方只准从 `@stepvoke/shared` 主入口消费。
 */
export {
  isPrincipalRole,
  PRINCIPAL_ROLES,
  LOCAL_OWNER_PERSON_ID,
  type PersonPrincipal,
  type PrincipalRole,
} from "./index.js";
