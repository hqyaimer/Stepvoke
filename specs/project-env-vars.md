# 项目环境变量表（Project Env Vars）— 触发器依赖声明与加密注入

- 日期：2026-12-03
- 状态：设计定稿，**未实现**（先 spec 后代码）
- 裁决方式：用户需求陈述 + 2026-12-03 五条裁决（见 §2）
- 正身修订关系：本文是项目环境变量表的唯一正身；是 `docs/trigger-system.md` 的补篇（不改写其既有事实），冲突处以本文为准。
- 动机：项目要能打包为模板分发给任意的人——触发器脚本内不得写死密钥与部署相关配置；改配置不得要求重写触发器脚本。

## 1. 背景与定位

现状：脚本触发器进程的 env 只有宿主继承 + 引擎注入的 `STEPVOKE_*` 变量（`script-supervisor.ts` `buildSpawnPlan`），任何 API key、账号、URL 只能写死在脚本代码里——既做不到"改配置不重写脚本"，也做不到"脚本可安全分发"。

本功能引入**项目级环境变量表**：每个项目一张 key-value 表（中央 SQLite 落库、机密值字段级加密），触发器脚本经**依赖声明**（`envKeys`）消费变量；值变更只重启声明了该依赖的常驻脚本；依赖无效时触发器进入派生态「不可用」。首个也是当前唯一的消费方是**触发器脚本进程**。

## 2. 裁决摘要（2026-12-03 五条）

1. **存储 = 中央 SQLite 表 + 字段级加密**：`tasks-index.sqlite` 新表 `project_env_vars`（0013 迁移），机密值用既有 `CredentialCipherProvider`（`enc:v1:`）在值列加密。不以文件形式存储——不落项目目录、不进模板包、不进 git。
2. **机密值前期不设读写限制**：agent 经工具可读可写机密明文（list 返回真实值）；UI 显示侧仍掩码。后期如需收紧再裁决。
3. **依赖声明驱动重启**：脚本触发器创建时由 agent 经 ManageTriggers 声明依赖变量（`envKeys`）；环境变量变更时，只有「依赖集合命中被变更 key」的常驻脚本重启，其余不扰动。
4. **UI 入口 = 项目侧栏运营面板入口下方加一项**（`ProjectSidebarNavigation`）。〔**同日修订（2026-12-03 真机反馈）**：入口点击改**整页主视图**（与运营面板同款导航链：`WorkspaceMainView` 增 `project-env-vars` + taskNav 入栈，不再用弹窗）；页面主体**表格状态优先**——落地即表格（表头 + 数据行 + 底部「添加变量」弱占位行），点占位行/行编辑按钮才进入行内输入态，**不预置常驻表单**。〕
5. **依赖无效 → 触发器「不可用」**（派生态，不新增持久化 status）：UI 触发器行右侧 label 徽章 + 悬浮提示缺失的变量名；引擎侧不拉起/停跑/跳过触发。

设计推论（依据裁决 3/5 派生，实现时可复核）：

- **声明即契约**：`envKeys` 是脚本消费环境变量的唯一通道——只有声明的 key 才被注入脚本进程；未声明 = 不注入、不受变更扰动、不参与可用性判定。声明不要求变量已存在（**先声明、后填值**是标准流，缺配期间触发器呈「不可用」）。
- **scheduled 同样支持 `envKeys`**：到点门检查依赖，无效则跳过本次并记审计（脚本进程同样消费 env，与常驻同语义）。
- **「不可用」是派生态**：`status` 状态机（active/deactivated/error-paused/completed）零改动；不可用 = script 型触发器声明了 `envKeys` 且存在无效依赖（缺行 / 空值 / 停用）。error-paused 与不可用语义独立、可并存（运行故障 vs 配置缺失）。
- ~~**入口用弹窗**：不走 ops-panel 的整页视图链，不新增 `WorkspaceMainView`~~（**已被同日真机反馈修订取代**：整页主视图 + 表格状态优先，见 §2 裁决 4 修订与 §7 修订版）。

## 3. 对象与数据模型

### 3.1 `project_env_vars`（0013 迁移，中央库）

```sql
CREATE TABLE project_env_vars (
  project_id  TEXT    NOT NULL,
  key         TEXT    NOT NULL,
  value       TEXT    NOT NULL DEFAULT '',   -- is_secret=1 时存 enc:v1: 密文
  is_secret   INTEGER NOT NULL DEFAULT 0,
  description TEXT    NOT NULL DEFAULT '',
  enabled     INTEGER NOT NULL DEFAULT 1,
  updated_by  TEXT    NOT NULL DEFAULT 'user', -- 'user' | 'agent:<agentId>'
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (project_id, key)
);
```

- 归属 `session/tasksDatabase/migrations.ts` definitions（下一尾号 **0013_project_env_vars**），SQL 常量独立文件 `packages/services/src/project-env/migration-v13.ts`（同构 `ops-panel/migration-v12.ts` 先例）；只追加、不回改历史项。
- 仓库 `projectEnvRepo`：懒连接镜像 `opsPanelRepo`（`getDatabasePath()` = `getTasksIndexDatabasePath()`）。
- 按 `project_id` 分桶；workspace → projectId 映射复用既有 readTree 匹配先例（`node.ts` `resolveProjectId` 同款），引擎侧 `WorkspaceState.projectId` 已存在可直接用。
- 删除项目清理：`deleteProjectData` 流程（`project-data.ts`）在 `purgeTasks` 同层追加 `DELETE FROM project_env_vars WHERE project_id = ?`。

### 3.2 触发器条目 `envKeys`（可选字段，零迁移）

`triggerEntrySchema` 的 script config 分支（`.strict()` 对象内）新增：

```ts
envKeys?: string[];   // 依赖的项目环境变量名；缺席 = 不消费环境变量
```

- **不升 `TRIGGER_REGISTRY_VERSION`**（version 仍 `z.literal(1)`；加 optional 字段不升版是 shared 既有裁决，升版会让旧读取方 fail-safe 清空注册表）。
- schema 层：`z.array(z.string()).max(32).optional()`；key 归一化与合法性校验在写入侧（见 §9）。
- 三处同步（同构 `runMode` 字段先例）：shared schema → contracts `triggerConfigInputSchema` script 分支（strict，不加字段模型传参会被拒）→ core `normalizeConfig` script 分支（`input.envKeys ?? previous.envKeys` spread 模式；显式 `[]` = 清空声明）。输出 `triggerEntryOutputSchema` 复用同一 schema 自动跟随。

## 4. 注入与可用性语义

### 4.1 声明即契约（注入范围 = 已声明 key）

- `envKeys` 只存在于 script 型 config（webhook/纯定时来源无脚本进程，不消费 env）。
- 注入时按 `envKeys` 取该项目 `enabled=1` 的行：命中的 key → 值（isSecret 解密）注入进程 env；**未声明的 key 一律不注入**（最小授权——机密只进声明了它的脚本）。
- **依赖有效** = 行存在 ∧ `enabled` ∧ `value ≠ ""`；无效情形（缺行 / 空值 / 停用）进入 `missingKeys`。
- 变量 key 与引擎托管变量空间（`STEPVOKE_*`、`PYTHONPATH` 等）经禁用名单（§9）互斥，叠加进 `plan.env` 无覆盖冲突。

### 4.2 「不可用」派生态

- 判定：script 型 ∧ 声明了 `envKeys` ∧ `missingKeys` 非空 → 该触发器**不可用**。
- 常驻：reconcile 不拉起 + 终止在跑实例（见 §6.1）。
- scheduled：到点跳过本次 + 审计（见 §6.2）。
- UI：触发器行右侧徽章 + 悬浮提示缺失 key 列表（见 §7.3）。
- 不新增持久化 status；`status` 仍只表达运行侧状态（active/deactivated/error-paused/completed）。

### 4.3 注入点

`script-supervisor.ts` `startProcess`：`buildSpawnPlan`（含 CDP 补写）之后、`spawn` 之前，调用 `resolveProjectEnv(workspacePath, entry.config.envKeys)`，将返回的键值叠加进 `plan.env`。`missingKeys` 非空时（理论上已被上游门拦住）防御性中止本次 spawn 并记审计。

## 5. 变更传播（改配置不改脚本）

```text
projectEnvService 写成功（set/delete/启停，UI 或工具面）
  └─ onChanged({ projectId, changedKeys })           ← host 内存事件
       ├─ triggerEngine.notifyProjectEnvChanged(projectId, changedKeys)
       │    └─ WorkspaceState.pendingEnvChangeKeys 合并 → 防抖 5s → reconcile(workspace)
       └─ state:triggers 广播（UI 收到即全量刷新快照 → 徽章即时更新）
```

### 5.1 常驻 reconcile 规则

| 条件 | 动作 |
| ---- | ---- |
| 依赖无效（missingKeys 非空） | `initiateStop` 终止在跑实例；不拉起（log + continue） |
| 依赖有效 ∧ `envKeys ∩ pendingEnvChangeKeys ≠ ∅` | 终止在跑实例后按正常流程重新拉起（吃新值） |
| 依赖有效 ∧ 无交集 | 不扰动（这是裁决 3 的核心：只有依赖被改的脚本才重启） |
| 未声明 `envKeys` | 不扰动、不注入、不检查 |

`pendingEnvChangeKeys` 在 reconcile 消费后清空；防抖合并避免连续编辑引发重启风暴。依赖由无效转有效（用户补了值）时脚本本就不在跑，reconcile 拉起侧自然放行。处于 error-paused 的触发器不因 env 变化自动复活（既有语义：重新启用一律显式发 active）。

### 5.2 定时门

`engine.ts` `onScheduleFire` 写前重读的状态守卫之后、fire 审计之前：依赖无效 → `appendAudit({ action: "scheduled-run-skipped", reason: "env-missing", detail: { missingKeys } })` + `rebuildSchedules()` + return；依赖有效 → 正常 fire（spawn 时注入）。

## 6. 引擎回调链（同构 `resolveScriptQuotas` 先例）

- `ScriptSupervisorCallbacks` 新增 `resolveProjectEnv?(workspacePath, envKeys): Promise<{ vars: Record<string, string>; missingKeys: string[] }>`；`TriggerEngineOptions` 透传；host 装配在 `node.ts`（`options?.projectEnvService ? { resolveProjectEnv: ... } : {}`，镜像 `resolveScriptQuotas` 条件 spread）。
- host 侧实现：workspacePath → projectId（readTree 匹配）→ repo 读行 → 按 `envKeys` 过滤 → isSecret 解密 → `{ vars, missingKeys }`。
- `TriggerRuntimeView`（`trigger-engine/contract.ts`）条目新增 `missingEnvKeys?: string[]`：script 型 ∧ 声明了 envKeys ∧ missingKeys 非空时出现；`getSnapshot` 组装时经同一服务计算（env 服务带按 workspace 的缓存，onChanged 时失效）。

- **弹窗设计推论**已废止（2026-12-03 真机反馈修订）：入口不再走弹窗，见 §7 修订版。

## 7. UI（修订版：整页视图 + 表格状态优先）

### 7.1 侧栏入口

`ProjectSidebarNavigation.tsx` 运营面板按钮（`agentPageMode` 分支）下方加「环境变量」ghost 按钮（i18n `workspace.openProjectEnvVars`，双语，带 `projectEnvVarsActive` 激活态）；`project-sidebar/contract.ts` 加 `onOpenProjectEnvVars` / `projectEnvVarsActive` props；导航链与 ops-panel 完全同构——`WorkspaceMainView` 增 `project-env-vars`（app-shell/types.ts）→ taskNav 入栈（history entry / store / useWorkspaceTaskNavigation handler + 前进后退分支）→ App.tsx 主视图切换 handler → `WorkspaceShellLayout` 渲染分支（无面包屑/页头，max-w-5xl 窄边距版式；落地时曾有 `!isWebRemoteControlShell` 守卫，2026-12-08 随远控承载〔§7.4〕与 ops-panel 一同摘除）。

- **「待填写」角标**（2026-12-20 用户裁决）：入口按钮右侧挂 warning 色文字 tag「待填写」（悬浮列出缺失 key），把「模板实例化后要先补值」这件事在入口层就暴露出来。**判定 = 聚合引擎 `missingEnvKeysByTrigger`**（`useTriggerSnapshots` 现成订阅，缺行/空值/停用 = 与触发器行「不可用」徽章 1:1 同源）——首版误用整页「待填写行」的缺行口径，变量行已建但值为空时 tag 不亮，与用户预期不符（同日真机反馈修正）。两口径分工：**整页「待填写行」管缺行**（把不存在的 key 显式摆出来让用户建），**侧栏 tag 管「依赖未就绪」**（引擎口径）。env 写路径的 `project-env-changed` 事件经 `state:triggers` 广播到达即刷新，补值后 tag 即时消隐。桌面/远控/手机共用同一侧栏组件，tag 自动跟随；服务缺席按空处理不渲染。

### 7.2 整页表格（`ProjectEnvVarsPage`）

- 页头：标题「环境变量」+ 一句话描述（用途与生效语义）。
- 主体 = **表格**（圆角边框容器）：表头行（变量名 | 值 | 描述 | 启用 | 操作）+ 数据行 + 底部**「添加变量」弱占位行**。落地即表格状态——**不预置任何表单**（2026-12-03 用户裁决：参照端口转发设置的表格样式）。容器与行分隔线显式 `border-border` 浅色 token（2026-12-04 用户反馈「不要黑边框」：Tailwind v4 下裸 `border` 取 currentColor 渲染近黑）。
- **待填写行**（2026-12-04 用户裁决：触发器声明的依赖默认展示，用户不必手抄变量名）：全工作区脚本触发器 `envKeys` 声明的、表中尚不存在的 key 投影为展示行（排序在数据行之后、添加占位行之前）——值为「待填写」、启用列挂「不可用」warning 徽章（与 §7.3 同款）、描述列注明「由触发器 {names} 声明」、行尾「填写」按钮就地锁定 key 进入输入态补值；保存后并入数据行、侧栏「不可用」徽章随引擎重解析消隐。**纯前端派生不落库**：声明消失（触发器删除/改声明）即消失；key 命中并发收口（agent 已建同名变量 / 声明被删）时收起填写态。声明快照按 ui-implementation-import 纪律做最小本地订阅（挂载拉取 / `state:triggers` 广播 / 30s 轮询）——不复用 `useTriggerSnapshots`（避免 project-env → project-sidebar 依赖成环）。
- 数据行：key（mono）；值列机密掩码（`••••` + 末 4 位）+ 眼睛逐行切换明文；描述截断；启停 Switch 行内直改；行尾编辑/删除图标按钮。
- **机密概念 UI 退役**（2026-12-04 用户裁决：「机密选项用户根本看不懂，先去掉吧，当前只明文存储」）：UI 不再提供机密开关与掩码/眼睛切换，值一律明文展示；行保存显式 `isSecret: false`（存量机密行经 UI 编辑一并归一为明文落库；启停直改走 merge 不动其它字段）。**数据模型与工具面不动**：`isSecret` 列、加密机制、ManageProjectEnv 的 `isSecret` 参数全保留（agent 仍可声明机密行，UI 按明文渲染）——机密读写收紧仍在 §10 后置清单。
- **行内编辑**：点行编辑按钮 → 该行切换为输入态（key 锁定、值/描述输入框、启停 Switch〔带常显文字标签「启用」〕、保存/取消）；点底部「添加变量」占位行 → 占位行变为空输入态（key 自动聚焦）。保存/取消即退出编辑态回到表格。
- 删除：AlertDialog 确认（提示依赖触发器将不可用、不可撤销）。
- 加载/失败/服务缺席：占位或错误文案（服务缺席 = 不可用提示；与触发器文件夹缺席纪律同款）。
- 机密值 UI 掩码是显示层行为；服务面按裁决 2 返回明文。数据经 UI→host 服务通道调用 projectEnvService（list/set/delete）；引擎侧消费变更（防抖重启），触发器徽章经既有 `state:triggers` 广播刷新，本页不做额外联动。

### 7.3 触发器「不可用」徽章

`agent-trigger-section.tsx` 条目右侧 label 槽（`TriggerDispatcherBadge` / `TriggerErrorPausedBadge` 旁）新增 `TriggerEnvUnavailableBadge`：`missingEnvKeys` 非空时渲染（warning 语义色 + 图标），`Tooltip side="right"` 列出缺失 key（沿用同文件既有 Tooltip 模式），i18n 双语。与 error-paused 徽章可并存。数据经既有 `useTriggerSnapshots` 三路刷新（挂载拉取 / `state:triggers` 广播 / 30s 轮询）自然更新。

### 7.4 远控承载（2026-12-08，P3 第三十七批）

- **远控面（Relay V2 云远控与 LAN 远控共用同一 web-remote shell）承载环境变量整页主视图**：侧栏「环境变量」入口在远控模式放开（与运营面板同批裁决，用户拍板「两个都补上」），手机/浏览器远控可查看/添加/编辑/删除/启停变量。
- 服务面前提：host 侧 `web-remote-replayable` attachment 通道白名单（`windowHostAttachmentRpcPolicy.ts`，fail-closed 设计）放行 `project-env` 与 `trigger-engine` 两通道——**「待填写」行的声明投影依赖 `trigger-engine` 的 `getSnapshot`**（远控此前连侧栏触发器文件夹都因该通道缺席而不显示，放行后一并对齐桌面）；`state:triggers` 广播刷新走既有 broadcast 通道（本就在白名单内）。
- **已知取舍**：手机窄屏下表格按 `min-w-[640px]` + `overflow-x-auto` 横向滚动（不重排列）；响应式重排列留后置。

## 8. 工具面：ManageProjectEnv 与 ProjectEnvPort

- contracts `tools/manage-project-env.ts`：`MANAGE_PROJECT_ENV_TOOL_NAME`；动作 `list / set / delete`（strict zod + `toToolJsonSchema()`）：
  - `list` → 条目数组（key/value 明文/isSecret/description/enabled/updatedBy/updatedAt，按 key 排序）——**裁决 2：机密值返回明文**；
  - `set { key, value, isSecret?, description?, enabled? }` → 首次 set 建行；已存在则合并（缺席可选字段保持原值）；`isSecret` 翻转时服务端按新标志重写值列（明文↔密文，值不变）；
  - `delete { key }` → 不存在报 not_found。
- 可用面：任意 agent（worker 建触发器同样要声明/写变量），跟随 ManageTriggers 的注册门控。
- Port 链（同构 ops-panel-port 五件套）：contracts `interfaces/project-env.port.ts`（请求带 sessionId+actor，actor 落 `updated_by`）→ shared `stepvoke-protocol` 三方法（`projectEnv/list|set|delete`）+ Params/Result schemas → bootstrap `stepvoke-protocol/project-env-port.ts`（requireSession → workspace 信封 → requestClient）→ `server-operations.ts` 装配 → core `tool/handlers/manage-project-env.ts`（类型槽注入）+ `handlers/index.ts` 注册 → `node.ts` executor switch → projectEnvService（workspacePath→projectId 在服务侧解析）。
- 提示词契约（工具 description 内）：脚本使用了项目环境变量必须在触发器 `envKeys` 声明；缺配期间触发器呈「不可用」，先声明后让用户填值是标准流。

## 9. 校验、加密与安全边界

- **key 规则**：写入前 trim + 大写归一，须匹配 `^[A-Z_][A-Z0-9_]*$`，不合直接报错（不静默容错）。
- **禁用名**：`STEPVOKE_` 前缀；引擎托管名（`PYTHONPATH` / `VIRTUAL_ENV` / `PYTHONUNBUFFERED` / `PYTHONUTF8` / `ELECTRON_RUN_AS_NODE`）；系统关键名（`PATH` / `HOME` / `TEMP` / `TMP` / `USER` / `USERNAME` / `SYSTEMROOT` / `LD_PRELOAD`）。
- **限额**：单值 ≤ 8KB（UTF-8 字节数）；单项目 ≤ 100 行；单触发器声明 ≤ 32 个 key。
- **加密**：isSecret 值经 `createCredentialCipherProvider()` 字段级加密落列；已知局限与 credentials.json 相同（回退密钥为本机混淆级），未来切 safeStorage 自动受益，不在本批范围。
- **日志红线**：变量值（明文或密文）不得进任何日志 / 审计 / 广播 payload / 快照投影；审计与快照只携带 key 名。变更留痕 = 表内 `updated_by/updated_at` + 引擎侧重启/跳过走既有 `appendAudit`（不另建 env 独立审计文件）。
- **UI 掩码**；工具面按裁决 2 返回明文（显式裁决记录，复核点见 §10）。

## 10. 非目标 / 后置

- 全局（跨项目）变量表 + 项目覆盖（project > global）两层作用域。
- 模板导出/导入的正式对接（导出时从表生成**只含声明**的清单〔key/description/isSecret，值全剥〕、导入引导填值）——待项目导出/模板功能立项时做；本功能先兑现"脚本可分发不漏密、接收方自建同名变量"。
- worker/master 会话进程或其他非触发器消费方的 env 注入。
- `.env` 文件导入导出格式兼容。
- 变量插值进触发器注册表字段（webhook token 等仍走原机制）。
- 机密值 agent 读写收紧（裁决 2 的后期复核项）。

## 11. 验收场景（MVP 真机目验清单）

1. UI 建普通变量与机密变量各一 → 落库生效；DB 内机密值列为 `enc:v1:` 密文，普通值明文。
2. ManageTriggers 建 script 触发器带 `envKeys:["A","B"]`，A 未建 → UI 触发器行出现「不可用」徽章，悬浮提示缺 A/B；补建 A、B 后徽章消失，常驻脚本拉起，脚本进程 env 含 A/B（脚本内打印验证）。
3. 修改 A 的值 → 依赖 A 的触发器常驻脚本防抖重启并读到新值；未声明 A 的其他触发器进程不重启。
4. scheduled 触发器依赖缺失 → 到点跳过且审计出现 `scheduled-run-skipped (env-missing)`；补齐后下一趟正常执行并吃到值。
5. 删除 / 停用 A → 依赖触发器在跑实例被终止、徽章复现；重新启用 A → 恢复。
6. agent 经 ManageProjectEnv `list` 读到机密明文（裁决 2）；agent `set` 机密变量 → UI 掩码显示、`updated_by` 为 agent 身份。
7. 删除项目（purge 流程）→ 该项目变量行全部清除。
8. 未声明 `envKeys` 的存量触发器行为与升级前完全一致（零回归）；0013 迁移对存量库前向兼容。

## 12. 实现落点（实现面已探明）

| 层 | 文件 | 改动 |
| -- | ---- | ---- |
| shared schema | `packages/shared/src/trigger-system/trigger-registry.ts` | script config 加 `envKeys?`（不升 version） |
| 迁移/仓库/服务 | `packages/services/src/project-env/`（新：`migration-v13.ts`、`projectEnvRepo.ts`、`projectEnvService.ts`、`index.ts`）+ `session/tasksDatabase/migrations.ts` | 0013 注册；repo 懒连接；service CRUD + resolveEnv + onChanged |
| 引擎 | `script-supervisor.ts`（callbacks 声明、reconcile 双门、startProcess 注入）、`engine.ts`（options 透传、notifyProjectEnvChanged、scheduled 门、getSnapshot 投影）、`trigger-engine/contract.ts`（`missingEnvKeys`） | §4/§5/§6 |
| host 装配 | `packages/services/src/node.ts` | resolveProjectEnv 组装、onChanged 桥接引擎 + `state:triggers` 广播、projectEnv executor、UI 服务面暴露 |
| purge | `project-storage`（`project-repository.ts` / `project-data.ts` deleteProjectData） | 项目删除清变量行 |
| CLI 工具 | contracts `manage-project-env.ts` + `interfaces/project-env.port.ts`、shared stepvoke-protocol、bootstrap `project-env-port.ts` + `server-operations.ts`、core `handlers/manage-project-env.ts` + 类型槽 + `handlers/index.ts` | §8 |
| contracts 触发器 | `manage-triggers.ts` InputSchema + core `manage-triggers-support.ts` normalizeConfig | `envKeys` 透传与归一化 |
| UI | `ProjectSidebarNavigation.tsx`、`project-sidebar/contract.ts`、`WorkspaceShellLayout.tsx`、`ProjectEnvVarsPage.tsx`（整页表格视图；导航链五件套：app-shell/types.ts `WorkspaceMainView`、taskNavigationHistory、store 切片、useWorkspaceTaskNavigation、App.tsx）、`agent-trigger-section.tsx`（徽章）、i18n 双语 | §7 |
| 测试 | projectEnv repo/service 单测（加密往返、resolve/missing、归一化与禁用名、限额）、trigger-registry schema 用例（envKeys）、manage-project-env 工具用例 | 登记 `scripts/engineering-test-files.json` |
| 文档 | 本 spec、`AGENTS.md` 索引行；实现批次再补 `docs/trigger-system.md` 补篇注记与 `docs/progress.md` 里程碑 | — |

## 13. 与既有机制的边界

- 不改 `status` 状态机与熔断自愈语义；「不可用」是叠加的派生投影，error-paused 照既有条件发生，两徽章并存。
- 不动 webhook / 纯定时（无脚本）型触发的既有字段与行为；`buildSpawnPlan` 既有 `STEPVOKE_*` 注入与浏览器托管链零改动（env 叠加在其后，禁用名单防覆盖）。
- 不升 `TRIGGER_REGISTRY_VERSION`；0013 迁移只追加不回改（checksum 纪律）。
- 不引入服务注册式 purge 机制——扩展现有 `deleteProjectData` 流程（现状就没有通用注册机制，不新发明）。
