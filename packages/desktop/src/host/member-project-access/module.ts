/** 成员项目访问控制（2026-12-12，specs/multi-user.md §5.6）：Project/TaskGroups 通道按人收敛。 */
export const memberProjectAccessScopingModule = {
  id: "member-project-access-scoping",
  requires: ["services", "shared"],
  provides: ["member-project-access-scoping"],
  publicEntrypoints: ["contract.ts"],
} as const;
