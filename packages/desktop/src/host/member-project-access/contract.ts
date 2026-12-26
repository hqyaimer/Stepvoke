/** 成员项目访问控制对外契约：web-remote 成员 attachment 的 Project/TaskGroups 收敛面。 */
export {
  createMemberAllowedProjectIdsResolver,
  normalizeProjectPathForAccess,
  scopeProjectServiceForMemberAccess,
  scopeTaskGroupServiceForMemberAccess,
} from "./scoping.js";
export {
  LAN_MEMBER_VISIBLE_AGENT_MASTER,
  resolveMemberVisibleAgentGroupIds,
} from "./visible-agents.js";
