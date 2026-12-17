# worktree-env

成员受管 worktree 环境的共享基座：目录布局、路径 resolver 与服务词表的唯一事实源。
设计正身 `specs/multi-user.md` §8（2026-12-15 批 4 七条裁决），AGENTS.md 索引行是其概要投影；
模型对照上游 `reference/ZCode/docs/git/worktree.md`（v4.2.0），实现按需最小自研（裁决 10：
不做子系统移植）。

本模块提供：

- **layout.ts**：受管根解析（`<dataBaseDir>/.stepvoke/worktrees`）、两级布局判定
  （`<bucket 4hex>/<仓库名>`）、确定性 bucket 派生（sha256(personId + 项目主目录)——
  一人一项目一环境的复用锚）、附加目录映射（`mapProjectRootsIntoWorktree`，防「roots 减
  cwd」把源仓库交给 Agent 破坏隔离的上游同款防护）。
- **resolver.ts**：worktree 内路径 → 源仓库路径的唯一 resolver（严格四步校验：`.git`
  文件指针 → gitdir 反链 → commondir → 源 `.git` 目录；任何一步失败返回 null，调用方按
  安全方向退回自身路径）。§8.3 状态归属三分表「源仓库主目录」列（CLI 权限/记忆派生、
  master agents.md、workers.json、触发器、agent memory）都以它为映射基座。
- **contract.ts**：分支命名唯一收口（`stepvoke-u-<personId>`）、条目形状
  `ManagedWorktreeEntry`（用户管理内环境列表消费）、结构化错误码
  （`WorktreeEnvErrorCode`——只按 code 判断不解析错误文本）与 create 入参/出参。

边界：services 侧受管 worktree 服务（`packages/services/src/worktree-env`）是环境生命周期
的唯一执行者（create/remove/list/ensure/resolve，git 全走参数数组）；CLI 侧消费（createSession
独立 cwd、`worktreeCwd` 能力位、状态归属解析点、`session/releaseUnderDirectory`）随后续切片
并入本清单。任何消费方不得绕过 resolver 自行做「路径前缀猜测」式归属判定——worktree 内路径
与源仓库的对应关系只能经严格校验得到，猜测会把成员产物写进主目录或反之。
