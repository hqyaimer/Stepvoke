# 成员项目访问控制

按连接 principal 的 `allowedProjectPaths`（**项目主目录 path 白名单**）包装 web-remote
成员 attachment 的 `Project` / `TaskGroups` 两通道（2026-12-12，specs/multi-user.md §5.6）。

- 白名单值是 path 不是项目 id：项目 id 有两套体系（AppSettings launcher 注册表
  `stepvokeProjects` vs 项目库 `projects` 表，同名不同 id），path 是勾选 UI/项目库/
  workspace 快照三层共享键。装配函数是同步的，path → id 反查在读面/写面内现查
  （`createMemberAllowedProjectIdsResolver` 供 TaskGroups 通道注入同一口径）。
- 读面按白名单收敛：项目列表、项目树（任务按项目归属过滤、未归类任务不可见）、
  会话组投影（组/成员/顺序自洽收敛，未绑定项目组对成员不可见）；空白名单 = 全空。
- 写面按 `feature_disabled` 拒绝：项目注册表管理（saveProject/deleteProject/
  restoreProject/reorderProjects/数据测量与删除）成员一律不可为；跨白名单目标
  （moveTask/prepareSession）与涉及其它组/未绑定组的组操作拒绝。
- 白名单随 principal 在连接建立时固化；机主改配置在成员重连/页面刷新后生效。
- 边界声明（specs/multi-user.md §5.3/§5.6）：防误触非安全边界——页面过滤是第一道，
  服务拒绝是兜底；白名单项目内的会话级 RPC 不在本模块深拦。
- 依赖：services（IProjectService/ITaskGroupService 类型）、shared（resolveWorkspaceKey）。
