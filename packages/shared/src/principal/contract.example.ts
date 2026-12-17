import {
  LOCAL_OWNER_PERSON_ID,
  isPrincipalRole,
  type PersonPrincipal,
} from "./contract.js";

/** multi-user-principal 模块边界示例：角色判定 → 机主确定性 id → 连接主体形状。 */

// 角色词表只有两种（§3.1）：owner 恒存在且唯一，member 由机主创建与吊销。
export const exampleRoleCheck = isPrincipalRole("member"); // true
export const exampleOwner = LOCAL_OWNER_PERSON_ID; // "owner"

// 连接携带的主体身份（host 注入、客户端传值不可信）；成员带白名单（主目录 path）。
export const exampleMemberPrincipal: PersonPrincipal = {
  personId: "m-87ef6ab0",
  role: "member",
  displayName: "成员 A",
  allowedProjectPaths: ["E:\\Project\\Agent\\RobinDoneOps"],
};

export const exampleOwnerPrincipal: PersonPrincipal = {
  personId: LOCAL_OWNER_PERSON_ID,
  role: "owner",
};
