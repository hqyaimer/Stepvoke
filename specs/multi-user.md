# 多用户体系（v0.0.7）— 需求说明（Spec）

- 日期：2026-12-11
- 状态：设计已与用户对齐（本日两轮讨论定稿）；实现未开始
- 关联：`docs/message-origin.md`（`<system-status>` additive 契约）、`specs/message-flow-board.md` §3.1（泳道键结构与多用户前瞻）、`docs/worker-session-model.md`（ContactAgent 派发链）、`docs/web-remote-control/lan-remote-control.md`（局域网远控现状——本 spec 是它的升级正身）、`.agents/skills/session-management/SKILL.md`（会话管理不变量，本文重审 I3/I4）、上游 `docs/git/worktree.md`（v4.2.0，受管 worktree 设计正身——环境模型基座）

---

## 1. 背景与定位

### 1.1 能力分界（2026-12-11 讨论定稿）

多用户的分界**不在权限**。单用户多连接是同一个意图的多个入口；多用户是**多个互不知情的意图**。agent 有 shell，同一系统账号下任何细粒度权限规则都是防误触而非安全边界；唯一硬的边界是入口（谁能连上来）——而这一条单用户多连接也需要，不构成多用户的分界。

**判别法：去掉身份，系统会不会乱。** 会乱的有四样，它们是本 spec 的能力范围：

| 能力 | 不做会怎样 |
| --- | --- |
| **归属** | 两个人在同一会话各说各的，agent 分不清在答谁，master 不知道两条冲突指令听谁的 |
| **环境** | 两个人的 agent 同时改一个目录，半成品互相覆盖 |
| **回路由** | agent 的提问与完成通知广播给所有人，而不是回到发起者 |
| **仲裁** | 意图撞车时由机主说了算（提示词契约承载，非系统机制） |

### 1.2 一句话定位

一台 Stepvoke 桌面端可充当**主机**：局域网内其他人的 Stepvoke 客户端以**独立身份**连接主机，操作主机上被授权的项目；每人的文件操作经**环境**（受管 worktree）隔离，冲突由机主让 master 在主目录合并解决。单机单人使用行为零变化。

## 2. 用户裁决锚点（2026-12-11 讨论原话，避免转述偏离）

1. "多用户功能的能力分界真的大于单用户吗……难道多用户就只是权限管理吗？（但其实权限管理是个伪命题，除非用虚拟机……）我不想过度设计。"——采纳四能力分界（§1.1），工具调用 userId 一度砍掉后经用户裁决恢复。
2. "我觉得需要 worktree……让冲突最后留给 master 解决，这也符合健壮的开发模式，你完全可以重构项目结构，之后走迁移就好了。"——环境模型用受管 worktree；项目/会话数据结构允许重构 + 数据迁移。
3. "走「远程服务器」路径也可以，不过我想加一个将客户端直接作为浏览器访问显示的功能……这样低版本客户端也能用高版本主机功能。"——双连接形态（原生 + 网页）。
4. "每次工具调用带 userId 还是保留，只是加几个字节记录而已，不影响传参和上下文，留着以后用。"——轮级记录，不进模型上下文、不改工具入参。
5. "「我参与的」包含经 master 派发出去的 worker 会话。"
6. "能否非机主账号直接不显示那几个页面+拒绝……也就是说服务端要对不同用户做页面UI区分。如果是机主用web访问还是要支持这些功能，也就是说只对除机主的其他人屏蔽。"——按角色区分 UI，隐藏而非点击报错；机主任何形态全量。
7. "客户端可以添加和存储远程连接……后续还可能让客户端支持一些只有客户端才能做得东西，要考虑。"——保存连接 + 窄桥接扩展点。
8. "局域网访问我们现在本来就有，叫局域网远控在设置页，我认为是一套东西不要分成两个功能，你可以理解为是局域网远控的升级版+用户管理。"——不新增开关；同一开关/端口/设置分区原地升级。
9. "账号形态"：专属链接（用户对我建议的默认未表异议，见 §4）；"非 git 项目"：共享项目必须是 git 仓库（同上）。
10. "哦对了……zcode本身也有worktree机制，你可以参考下它是怎么做的""你可以先拉一下它的最新代码再看"——已核实上游 v4.2.0 `managed-worktree` 主线完整实现，采纳其**模型裁决**为环境模型基座；实现按需最小自研，不做子系统移植（§8，2026-12-11 用户裁决「只需要实现我要的能力」）。

## 3. 概念模型

### 3.1 人（person / principal）

- 主机上的一个身份：`{ personId, displayName, role: "owner" | "member" }`。
- **owner（机主）恒存在且唯一**：主机本地界面的一切操作默认记在 owner 名下。owner 也可以有一条专属链接，从别的设备连回来仍是机主（全量功能，含网页形态）。
- **member 由 owner 创建**：每人一条专属链接；吊销 = 停用该人（旧会话数据保留，归属历史不抹）。
- 单人项目 = 只有 owner，全部机制退化为现状。

### 3.2 连接与形态

一条连接 = 已认证的 principal + 一种形态：

| 形态 | 载体 | 说明 |
| --- | --- | --- |
| **原生** | 客户端桌面 UI，经 server 远程协议（`/api/server-info` + `/api/rpc-host-capability` + `/ws/host`，`desktop-continuous`） | 客户端保存连接，添加一次永久可用；完整桌面体验 |
| **网页** | 客户端内嵌浏览器视图（webview，专用窄 preload）加载主机自托管页 | 低版本客户端可用高版本主机功能；主机页面版本自带 |

- 手机浏览器 0.0.7 仍只认机主链接（现有行为不变）；member 从桌面客户端连接。
- 版本兼容：主机按客户端握手版本判定，默认原生；不兼容自动回落网页模式并提示。主机可配置「强制网页模式」。

### 3.3 环境（environment）

- 环境 = 项目 × 人 → 该人在该项目改文件的工作目录。
- **owner 环境 = 项目主目录本身**（永不建 worktree）；**member 环境 = 受管 worktree**（每人每项目一个，检出 per-person 分支）。
- **会话绑定环境**：创建时一次确定 cwd，之后不变（既有 I2）。**冷恢复与路由键契约（2026-12-16 真机回归）**：恢复把执行 ref 的 `workspacePath` 换回持久化 cwd（成员环境路径）、`workspaceKey` 保持 Host 归属身份（项目主目录）——wire ref 的 `workspaceKey` 是路由身份唯一权威（`resolveWorkspaceRoutingKey` 优先取它），主机 `routeClientMessage` 不得按 `workspacePath` 推导路由键，否则 worktree 路径在路由表查不到归属 → `-32602 not owned by this CLI` → 冷恢复/runtime 偏好全链被拒（`guard.runtimeInitializationFailed` 根因）。**复用转发就绪前置**：成员一步式首发的复用转发（连接门面 `forwardPartnerReuseCreateSession`）目标可能是「已持久化但本轮 CLI 未驻留」的冷会话——转发 sendText 前必须 `ensureSessionReady` 幂等拉起（否则 inbox 按驻留表判 `proto.sessionNotFound`）；CLI `prepareDecision` 不得兜此底（非驻留 child 会话必须保持 sessionNotFound 拒绝语义，SAT27/SAT28；不为 detached 会话物化第二 runtime）。
- 智能体编制、master、触发器、状态文件归**项目**（只有一份，锚定主目录），不随环境分裂——看板、运营面板、会话列表因此无需跨目录聚合。
- 非 git 项目不可共享（共享项目必须是 git 仓库，配置时提示并支持一键 `git init`）。
- **会话按用户隔离（2026-12-15 用户裁决，批 4）**：每个会话至多一个**人类归属人**——同一会话内禁止第二个用户发消息（agent 投递不受限：master 经 ContactAgent 向任何会话送消息照旧）；归属人决定会话 cwd 所在环境，从根上消灭「同会话两个用户、两套环境认知」的上下文混乱。owner 对成员会话**可见但只读围观**（输入禁用；机主管理面/审计保留可见性），干预经 master ContactAgent 投递。**发送面判定标准（2026-12-15 同日四次裁决收敛，终态）**：成员名下会话（meta partnerPersonId 章 = 本人：用户代理 + 名下 worker 私有会话）可交互；**非本人创建的会话一律直接拒绝、无改投**（owner 侧 master/worker 共享会话、他人用户代理、仅有 relatedUserIds 参与记账的会话都不豁免——记账只是「与我相关」过滤数据面，不授予发送权）。静默改投（master → UA / worker → 私有会话）已全部撤除：「在别人会话打字、消息出现在别处」真机两次困惑实锤。**成员跟 worker 对话的正道 = worker 分组「新建对话」**：草稿预热 createSession 随带 targetWorkerId（UI 从 draft 组 stepvoke-worker-<id> 解析），host 连接门面执法开/复用成员私有会话（可见性勾选集 + cwd=成员环境，创建即归属章）——私有会话是成员本人资产（产出进成员分支不碰主线），输入框自然可用。UI 输入门同规（member + 非本人会话输入禁用，草稿放行）。

## 4. 身份与账号

- **形态：专属链接，无密码、无登录页。** owner 在主机的「用户管理」里添加一个人 → 生成 `stepvoke://invite/accept?host=<host>&port=<port>&invite=<随机码>` 形式链接（深链注册表新 host，照搬 `stepvoke://workspace/open` 的外部来源确认框纪律）→ 发给对方。
- 对方客户端识别深链 → 确认框 → 保存连接（`RemoteProjectHost` 目录模式：SQLite 落库、令牌只存凭据服务引用 `remote-server:<id>:token`，不进记录本身）→ 永久免输。
- 凭据链：邀请码一次性交换 → 主机签发该人的长期 token（存客户端凭据服务）→ 之后每条连接 Bearer 携带。重新生成某人的邀请码只使未兑换的链接失效；停用该人使已签发 token 立即失效。
- 现有配对码 `lan-remote-control:pairing-code` = **机主的链接**（语义升级，存储键不变）；LAN 手机页 `?pair=` 链接照旧等价机主身份。
- 速率限制、常数时间比较、失败审计（不记凭据值）沿用现规则，扩展到邀请/token 接口。

## 5. 主机端：局域网远控升级为多用户

### 5.1 开关与设置页（裁决 8：一套东西）

- 设置分区仍是 `lanRemoteControl`（`LanRemoteControlSettingsSection.tsx`），原地升级：现有开关/端口/状态卡保留，新增**用户管理**块（成员列表 + 添加 + 专属链接展示/复制 + 启停）。
- 开关语义扩展：开 = LAN 服务器监听 + 接受机主链接（现状）+ 接受成员连接（新）。
- `LanRemoteControlStatus`（shared protocol）additive 扩展成员维度；状态刷新沿用 5s 轮询（无推送通道的现状不改）。

### 5.2 主机监听（本批最大新工作）

- 现有 LAN mini-relay 只说 ws2 手机协议，**不能**承载桌面客户端。主机端新增对 server 远程协议三端点的暴露（`/api/server-info`、`/api/rpc-host-capability`、`/ws/host`），鉴权从「单一共享令牌」换为「per-person token」。
- 落点：监听代码从 `packages/server/src/http.ts` 抽出可复用工厂，由 **desktop main** 装配（main 拥有 socket 的既有先例：LAN mini-relay、触发器 webhook 在 host 侧 loopback 的先例不适用——本监听需 0.0.0.0 且要给每连接做鉴权，鉴权需要账号事实，账号服务注册在 host；装配在 main、服务面经既有 `AttachServicePort` MessagePort 链注入，见 §5.3）。
- 鉴权通过后，**主机把 principal 注入连接**，客户端永远只是转发者：
  - 注入点 = `AttachServicePort` 消息（`windowHostAttachmentRegistry.attach` 参数）→ `exposeServicesOnMessagePort` 的 `connectionContext`（现只有 `connectionId`/`clientMode`，`host/index.ts:3112`）→ `createStepvokeAgentConnectionScope` 上下文。与 `withTrustedConnection` 同族：**facade 先清掉客户端可伪造字段再写 host 真值**（`stepvokeAgentConnectionScope.ts:94-113`），renderer/mobile 无法伪造 principal。
  - 本机窗口与机主远程连接：principal = owner，注入同一条链（机主链接 = 配对码换取的 token 亦映射到 owner）。

### 5.3 按角色的服务暴露（裁决 6 的服务面）

- `resolveWindowHostServiceExposurePolicy`（现只按 `clientMode` 分支，`windowHostAttachmentRpcPolicy.ts:88-94`）增加按 `principal.role` 分支：**member** 拒绝主机级通道——`Credential`、`ProviderSettings`、`OAuth`、`SourceServerWorkspace`、远程设备管理、局域网访问设置 IPC；**owner** 恒全量（含网页形态）。
- `Setting` 通道 member 按方法裁剪（外观/语言等个人偏好可写；主机级 AppSettings 键拒写）。UI 隐藏是第一道、服务拒绝是兜底（§9）。
- 诚实边界声明：这是防误触不是安全边界。member 的 agent 有 shell，等于能以主机系统账号执行命令；账号只发给可信的人，真正隔离靠系统级沙箱（不属本版）。

### 5.4 用户输入盖印（归属能力的落点）

- `<system-status>` payload **additive** 加 `userId` + `userRole`（`systemStatusPayloadSchema`，`message-origin/system-status.ts`；字段只加不改）。
- 盖印点：基础服务重建 v4 sendText 信封处（`stepvokeAgentService.ts:7317-7326`，`inputOrigin` 旁）与 `exposeServicesOnMessagePort` 的 connectionScope wrapper——**只认 host 注入的 principal，不认客户端传值**。今天真实用户输入不带 systemStatus（靠渲染层兜底 `{sender:"user"}`），本批起带身份的输入显式落 `metadata.systemStatus`。
- 全链保真复用既有机制：systemStatus 是排队/插话/冷恢复唯一保真通道（已修实，无需新链）。`TurnStarted` 投影放开「sender=user 不下发身份字段」的现分支（`turn.ts:538`）。
- ContactAgent/触发器投递已有 sender 身份，additive 带上发起人 userId（仲裁/回路由用，见 §6）。
- **盖印链必须覆盖全部 userInput 行发射点**（2026-12-12 真机修复教训）：忙时排队消息的可见行走 **drain 分支**（product-projection 的 queue/guide 消费行），该分支此前漏并 `senderUserId/senderUserRole`、且 realUser 行不带 originMeta——成员视角把机主/他人消息误判成「自己发的」（右侧气泡无归属块）。修复后 drain 行与 TurnStarted/通知分支同字段同形（sender/senderId/senderLabel/fromSessionId/userId/userRole），带身份的真实用户行也携带 originMeta。改行发射点时逐点核对身份字段，两分支分开写会互相覆盖（§14 同款教训）。
- **wire schema 与 UI schema 必须同批对齐**（2026-12-12 二次真机排查教训，drain 修复「必要但不充分」的两层剥字段点）：①`webRemoteControlWindowBootstrapResultSchema` 批 2 漏 additive `principal`——relay payload 校验把 manager 回填的连接主体剥掉，成员页 Root 走缺省 owner，行带身份也判「本人」；与 AttachServicePort 同形补齐（缺席 = 旧桌面）。②**dev LAN 静态页产物（`packages/desktop/build/remote-frontend`）不随 tsup watch 重建**——产物停在 12/8（批 1 之前）时，旧 bundle 的行 zod schema 在页面侧 parse 剥掉新身份字段，任何 CLI/主进程修复都到不了页面。改页面消费的 schema/渲染，真机验证前必手跑 `build:web-remote-control:lan` 重建产物。通用判别法：两端 zod parse（send/receive）都是「未知键静默剥离」，additive 字段漏了任何一端的 schema 都表现为「字段消失」而非报错——排查时先对两端 schema 差分，再怀疑数据面。
- **旧版本实例并发会剥新键**（2026-12-12 运行事件）：安装版 v0.0.6 与 dev 共用 `setting.json`，旧 schema 全量写回剥掉 `lanRemoteControlPersons` → LAN 成员鉴权 401（服务器按磁盘实时读注册表）。恢复手段：从 dev 写盘日志（`v2/logs/*.log` 的 settings 全量 dump）嫁接回键值。**二次复发（2026-12-18，2026-12-21 排查实锤）**：成员 Test/Test1 及 `lanRemoteControlPersonProjectAccess`/`lanRemoteControlMemberVisibleAgents` 三键全灭——日志时间线：12-17 23:40 dev 最后一次带成员写盘 → 12-18 11:45:58 安装版 v0.0.6（env=prod）启动，11:46:18 起连写 setting.json（写回对象里三个键整体缺席）→ dev 12:54 首次写盘已是空数组（读到的是被剥后的盘面）。同法从 12-17 日志嫁接恢复（成员 token 在 credential 里未受影响，专属链接继续有效；备份 `setting.json.bak-20261221-pre-graft`）。教训固化：settingService `update()` 是磁盘现读-改-写（无内存缓存覆盖），dev 运行中嫁接安全；剥键者只会是「schema 早于该键的旧实例」。
- **根治裁决：写回未知键保护（2026-12-21 用户裁决，当日落地）**：`writeSettingsAt` 写盘前读原文件，把磁盘上存在而 `appSettingsObjectSchema.shape` 不认识的顶层键原样合入写回对象（shared 导出 `appSettingsKnownTopLevelKeys` 集合；`retainUnknownTopLevelSettingsKeys` 助手；settings 来自 schema parse 只含已知键，无键位冲突）。边界三条：①旧实例（v0.0.6/v0.0.7）不带新代码防不了自己——已在外旧版仍需升级/避免与 dev 并发，本保护管住的是「此后所有新版本互不剥键」；②嵌套未知键（如 person 条目新增子键被旧版 strict 拒）不在保护范围（顶层键级，§5.6 的嵌套变体仍靠顶层键 fail-closed 设计规避）；③品牌键双认等 preprocess 旧键名不在已知集合，磁盘若有残留会一并保留（只保不删，与读兼容方向一致）。写盘 dump 日志改记最终落盘对象（保留结果可见，恢复源不断链）；dev 数据根隔离备选被否（用户工作流共享数据）。工程测试 `settingUnknownKeyPreservation.test.ts` 2 用例。
- **旧消息不回填**：读取时一律按 owner 处理（同「老消息不回填 sender」裁决）。
- **识别用户用 id（2026-12-14 用户裁决）**：所有 agent 的 Harness 基座块（core context identity section 的 `buildHarnessBlock`，master / worker / subagent / 用户代理逐字共用）新增常驻规则——分辨用户以 `<system-status>` 区块的稳定 `userId` 为准（`owner` / `m-<8hex>`），显示名是可变的展示标签，不得作为身份锚；**一切落文档**（章程 / 进度账本 / 知识库 / 任务记录 / 对账清单）引用用户一律写 `userId`。机制依据：userId 随盖印链全链保真（本节），改名只动注册表 `displayName`（与「历史值冻结不随 sweep」同款纪律——id 恒定、名可改）。

### 5.5 成员浏览器接入的配对模型（批 2 实现正身，2026-12-11 真机首验修复定稿）

- **一人一条 device 连接**：LAN relay 按 device_sid 配对 terminal↔device（ws2 状态机零改动）。成员专属链接携带按人派生 sid（`lan-u-<personId>`），desktop main 为每个启用成员常驻一条 device ws2 连接（`webRemoteControlManager.syncLanMemberSessions` 对账：名单增改/启停/开关/换端口即重建；吊销 = 停连 + token 已失效 → 页面即时离线）。成员之间、成员与机主手机互不踢线。**事故记录**：首版只有机主一条 device 连接（sid = `lan-<hash>`），成员页面 auth_init 后永远 waiting、超时报「桌面端离线」（2026-12-11 真机暴露，本节即修复后的正身）。
- **成员会话 = 无窗口的远控 runtime**：synthetic 负数 windowId 做 manager map key；host 面调用（attachment/项目准备/renderer 动作/reconnect）按 `hostWindowId` 落到宿主窗口（有 workspace 快照的首个应用窗口）；工作区快照共享宿主窗口条目，列表变化实时推给成员页。成员 runtime 的空启动 workspace 不混进工作区列表。
- **成员不认领 host 终端 owner**：host 终端 owner 是单槽位（`createWindowHostTerminalOwners`），成员认领会回收机主页面的终端 scope。成员只做 runtime 本地 claim（workspace bridge 身份守卫需要），attachment 不带 `terminalOwnerId` → host 按 attachment 生命周期自建/回收成员终端 scope（既有旧客户端路径复用）。已知取舍：成员切换工作区随旧 attachment 释放其终端（机主终端语义零改动）。
- **attachment 释放隔离（disposalKey）**：成员 attachment 挂在宿主窗口 host 上，但释放按成员 runtime id 回收，不与宿主窗口的机主 attachment 混淆。
- **成员状态不上报弹窗**（成员会话没有自己的窗口）；成员连接不是「机主的手机」，手机日志拉取不选中成员会话。
- **鉴权身份链复用批 2 既有落地**：token 接口按人发身份（配对码→owner / 成员 token→成员）→ relay 按 terminal device_sid 登记 principal → bootstrap 响应与 attachment 盖印按成员 sid 反查注入（`getTerminalPrincipal`）。

### 5.6 成员项目访问控制（2026-12-12 用户裁决，批 2 增补）

- **裁决原话**：「主机可以配置用户可访问的项目，只有配置了的项目对应用户才看得到且可操作」。
- **数据模型**：AppSettings 新顶层键 `lanRemoteControlPersonProjectAccess?: Record<personId, string[]>`（值 = 可访问项目的**主目录 path 白名单**）。**白名单值刻意不用项目 id**——项目 id 有两套体系（AppSettings launcher 注册表 `stepvokeProjects` vs 项目库 `projects` 表，**同名项目两处 id 各自独立生成**；2026-12-12 真机首验踩坑：勾选存注册表 id、成员页项目树按项目库 id 过滤，交集为空全滤掉），**path 是勾选 UI/项目库/workspace 快照三层共享的键**；勾选列表数据源 = `projectService.readProjects()`（与成员页项目树同源）。**刻意独立顶层键而非嵌进 `lanRemoteControlPersons` 条目**——person schema 是 `.strict()`，旧实例解析到未知子键会把整条人拒掉（§5.4「旧版本实例并发会剥新键」的嵌套变体）；顶层键在旧实例只会被静默剥离，剥掉后回落 fail-closed 语义（见下），成员只是「暂时什么都看不到」，不会越权。
- **语义（fail-closed）**：成员无条目 / 条目为空数组 / 白名单 path 对应的项目已删除（或 root 迁移）→ 该成员首页工作区列表与侧栏项目树都为空，什么都看不到也操作不了。机主（owner）恒不受本表约束。
- **生效链（principal 随 token 反解一次固化）**：`resolvePrincipalByCredential` → `LanRemoteControlPrincipal`/`PersonPrincipal` additive `allowedProjectPaths`（缺席 = 无任何项目）→ ①manager `getAvailableWorkspaces` 按成员过滤首页工作区列表（workspacePath 落在白名单主目录或其子树内同视为该项目；远端/SSH target 无本地 path 映射，一律隐藏）；②host attachment 装配点（`web-remote-replayable` 且 role=member）包装 `Project`/`TaskGroups` 两通道——白名单 path 在包装内**现查项目库反查 id**（装配函数同步不能预查；TaskGroups 通道注入同一反查器保证两通道 id 口径一致）：读面（readProjects/readTree/task groups read）按白名单过滤（未绑定项目组对成员不可见），写面按 `feature_disabled` 拒绝——项目注册表管理（saveProject/deleteProject/restoreProject/reorderProjects/数据测量与删除）成员一律不可为，跨白名单的项目目标（moveTask/prepareSession/组操作涉及其它组）拒绝。
- **生效时机（2026-12-13 修订：收回即时，授权随重连）**：principal 上的 allowedProjectPaths 仍随连接固化（§5.5 同语义），但 manager 侧维护按人「现查缓存」（main 注入 `loadLanMemberAllowedProjectPaths` 加载器按人读 AppSettings；白名单写盘后调用 `refreshLanMemberProjectAccess` 刷新）：**收回即时生效**——①工作区列表按现查过滤并强制重推（项目立刻从成员侧栏消失）；②进行中 bridge 立即降级（复用 raw-fault：`bridge-degraded` 通知页面 + 释放成员 attachment，页面被踢回工作区列表）；③`rpc-frame` 每帧现查（成员页全部业务流量的收口，窗口期帧也进不去）；④bridge-open 现查显式拒绝；⑤成员会话建立时缓存预热 + 按当前配置重推。**新授权（新增白名单）仍按成员重连/页面刷新生效**——principal 固化语义不变；host 侧 Project/TaskGroups 包装仍用连接时白名单（bridge 已随收回释放，无绕行面）。诚实边界更新：会话级 RPC 的执法点收敛在 main 单点（防误触非安全边界沿 §5.3），真隔离靠批 4。
- **诚实边界（沿 §5.3）**：页面过滤即第一道（白名单外的项目根本不出现在侧栏/首页），服务拒绝是兜底；成员直调白名单项目内**会话级** RPC 不在本批深拦（页面只提供白名单内的入口），真隔离靠批 4 环境模型 + 系统沙箱。
- **UI**：设置页用户管理块每成员行「可访问项目」按钮弹**配置弹窗**（2026-12-12 用户裁决「改为弹窗，不要展开，以后项目多了设置起来太麻烦」：弹窗内搜索过滤 + 滚动清单，勾选即落盘；数据源 = `projectService.readProjects()`，存主目录 path；写面走平台 IPC `setLanRemoteControlPersonProjectAccess`，空数组 = 清空访问）。**存量残留自愈**：打开弹窗与每次勾选保存时，把存量白名单清洗到「能匹配真实项目主目录」的集合——path 语义确立前误存的注册表 id 匹配不到任何项目（成员端本就看不到），留在表里只会让设置页计数虚高，顺手落盘清掉；行描述「可访问 N 个项目」同口径按清洗后的条目计数。**添加成员同改弹窗**（同日用户裁决「一次性设置名字和可访问项目」）：行内输入框退役为「添加成员」按钮，弹窗内填名字 + 勾项目清单（勾选先存草稿不落盘），点「创建」时建人成功即一并落盘白名单（可留空 = fail-closed，之后可再改）；两弹窗共用同一勾选清单组件。**同日再改（用户裁决「可访问项目按钮换成编辑按钮，同时改名和选项目」）**：行按钮升级为「编辑」——弹窗内显示名 + 项目勾选均为草稿，点「保存」一并落盘（改名只在变化时调用；白名单整集落盘防残留借追加复活；打开时残留自愈照旧）。新平台写面 `setLanRemoteControlPersonDisplayName`（shared platform/channels → store `setDisplayName`〔trim + 80 字上限 + 成员存在校验，与 create 同规〕→ controller → main → IPC → preload/renderer/globals 九处接线）。**改名只影响展示**：归属链（消息 userId/看板泳道/工具审计）全按 personId，旧消息 senderName 是发送时刻快照不变；改名生效 = 成员重连/页面刷新（principal 连接时固化）。

### 5.7 分管合伙人（2026-12-13 规划，正身移交 `specs/partner-agents.md`；同日二轮修订）

- **分管 = 成员天然身份**（二轮裁决，取代本节初稿「成员条目 additive 角色、编制可选缺省直连」）：凡非机主成员，在其白名单项目内恒为分管（UI 名「**用户代理**」），无需配置；owner 恒直连 master。persons 条目不加分管字段。
- 用户代理在成员首次连接进入项目时由 host 幂等自建（确定性任务组）；机主可编辑的只有成员的**可见智能体**集合（顶层键 `lanRemoteControlMemberVisibleAgents`）。
- 合伙人制语义：分管 = 域内与 master 同构的管理节点（提示词因子化六层、共享面文件登记表 `agent_files`、master cron 对账 + `/sync` 手动同步、必要沟通四类、master 无越级直派权）——全部裁决与机制细节见 `specs/partner-agents.md`（用户裁决「类似于合伙人制而非公司制」）。
- 消息归属：经分管发出的消息 `senderUserId` = 用户 personId + `viaPartner` additive 标记；看板泳道与审计链不变。
- 分管的人事权（可见智能体勾选、停用成员）在机主用户管理；实现批 5（首阶段 2026-12-13 落地，真机目验待办）；参与者落库口径需含分管通道（随批 3）。

## 6. 回路由与会话筛选

### 6.1 「我参与的」（裁决 5）

- 判定 = 满足任一：① 本会话有本人发言（消息归属）；② 本人发起、经 master ContactAgent 派发出去的会话（master 派发时把发起人 userId 带入投递的 systemStatus，worker 会话按派发链记录参与者）；③ 本人为会话创建者（创建时连接 principal 盖印的归属）。
- 参与者由 host 维护（tasks-index 行 additive 列或 session 元数据），**筛选在 host 侧栏投影层做**，不动 CLI 行集合（I5）。
- UI（2026-12-13 二轮裁决改落点；**2026-12-21 用户裁决改位置**）：**智能体页头部切换按钮**「全部 / 与我相关」（成员/机主可见）——首版放在项目名称行右侧，用户裁决移除（「项目列表也有过滤按钮，这个要去掉；这个按钮是用来过滤会话的」）：过滤对象是会话，项目列表页没有会话可过滤，入口收敛到智能体页头部（`ProjectHeaderActions`）一处；会话行带参与者标识（成员色点/名字，多人时收拢为头像组）。
- **按用户隔离下的语义（2026-12-15 批 4 裁决）**：成员对可见智能体的共享会话保持可见但**只读围观**（输入禁用——每会话至多一个人类归属人，§3.3）；「与我相关」收敛为本人归属会话全集；可见智能体勾选语义升级为「可与该 worker 开**成员私有会话**」（§8.2 路径 B）——`relatedUserIds` 记账机制保留（派发链参与仍是事实），只收紧发送面。
- **机主过滤「只看自己的」（2026-12-18 批 1 增补，用户裁决「机主侧也增加过滤按钮」）**：同一切换按钮对机主是「全部 / 只看自己的」——激活时隐藏**成员归属会话**（判定 = meta 带 `partnerPersonId` 章），master/worker/触发器等机主侧会话保持全量。判定依据：批 4 输入门收口后成员只能在自己名下会话发言，`relatedUserIds` 记账必然伴随归属章，归属章一项即完整判据。状态复用 `sessionFilterStore`（同一布尔，两角色语义各自成立），过滤函数与成员过滤同文件（`grouped/member-task-filter.ts` 的 `filterOwnerOwnTasks`）。
- **非自己会话提醒开关（2026-12-18 批 1 增补，用户裁决「关闭非自己会话的通知」）**：renderer 通知偏好三件套新增 `memberSessionNotificationEnabled`（缺省**关闭**，升级后成员归属会话默认不弹系统通知；机主自己的会话永远提醒，归属人 = 当前主体时豁免）。判据与过滤同源：终态通知按 sessions-index summary 的 `partner` 章（三源查找的 index 源）；阻塞交互通知按 `useSessionOwnershipGate` 的三源归属（index/tree/meta——覆盖成员派发 worker 会话的 meta 章判据）。已知覆盖边角：UA 经 ContactAgent 派发的 worker 会话 meta 带章但 sessions-index summary 不带 `partner` 章（runtime record 只有 workerIdentity），终态通知对这类会话仍会弹——属共享 worker 组的会话，可接受；如需全量收口，走 `sessionWorkerIdentitySchema` seam additive 扩展（该 seam 注释预留的扩展点）。

### 6.2 消息渲染

- 他人（member 或其他用户）的消息渲染为左侧用户块（头像 + 显示名），复用 `ConversationAgentBlock` 的块形态（用户变体）；本人的消息维持右侧气泡。判断依据是连接 principal 的 personId，不依赖显示名。

### 6.3 消息流看板泳道分裂

- 泳道键结构不变：`user` 泳道按 `userId` 分裂为多列（`specs/message-flow-board.md` §3.1 预留的分裂路径，本次兑现）。
- `flowLaneSchema` 的 user lane 加 `id/name`；`FLOW_BOARD_DERIVATION_VERSION` 5→6，走既有迁移链/全量重建兜底（记录是纯派生物，重建永远可行）。
- user 泳道显示名 = 成员 displayName；owner 列显示「机主」。

## 7. 工具调用带 userId（裁决 4）

- **按轮不按会话**：CLI 每 workspace 一进程服务该项目全部会话；会话不属于某个人（worker 会话服务所有联系者）。谁的消息开启了这一轮，这一轮的工具调用就记在谁名下。
- 链路：轮准入从本轮 user entry 的 `metadata.systemStatus` 收集 userId（与 requestId 结算同源，`turn.ts`）→ per-turn state → `executeTools` options → `ToolExecutionContext` 新字段（与 `automationId` 同通道；机制层事实，不来自模型输入）。
- **不进模型上下文、不改工具入参**——落点只在执行记录：结构化日志 `tool.call.started` 与 OTel `ToolExecutionSpanWriter` additive 字段。
- 本版只记录不拦截； ContactAgent 派发轮在 host 投递时把发起人写入投递 systemStatus，worker 侧工具调用自然继承。

## 8. 环境模型（受管 worktree；基座 = 上游 v4.2.0）

### 8.1 采纳上游核心模型（裁决 10）

上游 v4.2.0（`reference/ZCode` 的 `docs/git/worktree.md` + `packages/services/src/git/managed-worktree/`、`managed-worktree-tasks/`，主线已完整实现含 E2E）的核心裁决：

> **worktree 不是一个新的 workspace，它只是会话的 cwd。** workspace key、CLI 进程、标签页、草稿、sessions-index 全部属于原项目。

这取代本 spec 初稿「每 worktree 一个 CLI 进程」的假设（0.0.7 前基线 v3.17.2 无此能力）。采纳的是**模型裁决**，不是上游子系统：

- worktree 会话与主目录会话共用项目 CLI 进程与项目 workspace key——侧栏、草稿、远控、看板全部零聚合改动；
- `tasks.worktree_root` 新列 + 本地任务首次 `root_path ≠ workspace_path`（重审 I1：workspace key 不再等于本地 cwd；I3/I4 的重审方案见 §8.3）；
- 状态归属三分表（§8.3）与「worktree 路径经严格校验映射回源仓库」的 resolver 思路。

**实现策略（2026-12-11 用户裁决修正：不做子系统移植，按需最小自研）。** 上游子系统服务的是「用户手动勾选 worktree 建任务」的产品功能——composer 复选框/分支胶囊、创建记录与进度卡三态机、fork 带未提交改动、异步删除租约与退出阻断、SSH/WSL/Docker 设备路由、设置页带占用统计的清单——均不在本需求内，全部不做。我们只实现「成员环境」单一场景的最小面：

- **host 侧 worktree 服务**（一个新模块，非上游结构）：`create`（`git worktree add --detach` + per-person 分支）、`remove`（同步守卫）、`list`、`resolve`（cwd → 源仓库映射，供状态归属解析）；**源仓库自动初始化（2026-12-15 用户裁决）**——源目录非 git 仓库 / 零提交 unborn HEAD 时自动 `git init` + 预置 .gitignore（`.stepvoke/`，已有文件追加不覆盖）+ 全量首提（内联身份 `-c user.name=Stepvoke -c user.email=stepvoke@localhost`，`--allow-empty` 兜底空目录），成员首连零手工准备；per-repo 互斥防并发双提交，git 二进制缺失抛 `git-missing` 明确指引（内置 Git 打包为后续批，见 progress 同日追记九）；

**Git 运行时依赖与打包（2026-12-15 用户裁决定稿，待实施；正身本节）。** worktree 全链只依赖**机主桌面**的 git（成员浏览器零 git 依赖；机主/单机零成员场景不碰 worktree，有没有 git 都无所谓——现状确认）。上游 ZCode 不打包 git（受众开发者装机率高）且对非 git 目录 fail-closed（`failure("not-repository")`；unborn HEAD 用 mktree 空 root tree + CAS 命名 ref 处理，可作后续精化参考）——Stepvoke 受众为运营人员，Windows 无 git 概率高，策略按平台分叉：

- **Windows：MinGit 随包**（git-for-windows 官方嵌入发行版，VS Code 同款，压缩约 40-50MB）。构建期 release.yml 下载（钉版本 + sha256 校验，与 python 运行时随包同一模式）→ extraResources → 运行时 `getGitBinaryCandidates` 加 bundled 候选（`process.resourcesPath/mingit/cmd/git.exe` 优先，PATH 兜底）；dev 环境跳过（本机有 git 走 PATH）。机制先例：上游 ripgrep 随包（`scripts/download-ripgrep.mjs`）；`STEPVOKE_GIT_BINARY` 环境变量钩子保留（最高优先）。
- **macOS / Linux：系统 git + 平台化弹窗引导**。无官方便携版（mac 需自编译+签名公证，净收益为负；Linux 发行版碎片化），且 macOS 系统自带 git shim（首次调用弹 CLT 安装窗）、Linux 包管理器一条命令。机主侧 `git-missing` 指引按平台给对应命令（mac：`xcode-select --install` / git-scm.com；linux：`apt install git` / `dnf install git`）。
- **机主预检硬拦截（点按钮即拒）**：设置页用户管理**点「添加成员」按钮时**（非保存时——不做无意义劳动）host 预检 `resolveGitBinary`（IWorktreeEnvService 新面，2026-12-16 已实施：repo → service → 渲染契约三层直通，同一 commandProvider 口径恒一致），缺失 → 平台化指引弹窗（userAgent 探测平台给安装命令）+ **拒绝打开配置表单**；安装后重试即可。已有成员的白名单编辑不做拦截（预检只挂新增入口）。成员首连失败的 `git-missing` 错误文案为兜底面（已落地）。

实施清单（后续批，发布工程）：release.yml MinGit 下载步骤（Windows 矩阵）+ electron-builder.config extraResources + `getGitBinaryCandidates` bundled 候选（win only）+ 用户管理添加成员按钮预检弹窗 + `git-missing` 文案平台化（mac/linux）。
- **CLI 侧**：`createSession` 独立 cwd 参数 + `worktreeCwd` 能力位、状态归属解析点（§8.3 表的 ~15 处字面量收口）、`releaseUnderDirectory` 简版（删除前卸载环境内驻留会话）；
- **tasks-index**：`worktree_root` 列 + 迁移（**`0016_task_worktree_root`**，2026-12-15 真机实测收口：PRAGMA 守卫幂等 ALTER + `idx_tasks_worktree` 部分索引，走 tasksDatabase 迁移链——**存量库 schema 变更唯一合法通道是本链新条目**；`addProjectSchema` 只在 `0005_projects` apply 时执行、`TASK_PROJECT_COLUMNS` 是其 checksum 输入冻结面，二者都不能承载加列，2026-12-15 两连踩）；
- **UI**：环境创建期间的简单进度提示（无创建记录机制，失败即报错可重试）、用户管理内的环境列表（无占用统计）；
- `.worktreeinclude` 保留**最小版**：源仓库存在该文件才按清单拷贝被忽略文件（判定 + 拷贝约百行，无写时复制优化）；无该文件不拷贝。
- **reference 已重 vendor 到 v4.2.0（2026-12-15）**：此前 vendored 快照钉在 v3.17.2，本节与 §5 索引引用的 `docs/git/worktree.md`、`packages/services/src/git/managed-worktree/`、`managed-worktree-tasks/`、`packages/shared/src/managed-worktree/`（layout + trust-identity resolver）是悬空引用；当日拉取上游至 v4.2.0（82a618d4）后实物齐备——实现对照直接读上游正身（§7.2 状态划分表、§8.3 删除租约与 `session/releaseUnderDirectory`、§9.3 协议变更、§6.6.3 权限/记忆按源仓库派生全文），resolver/layout 两文件可对抄改造。

### 8.2 多用户特化（在上游模型上加的层）

- **member 环境创建时机**：member 在某项目开始首个会话时，主机创建该人该项目的 worktree（per-person 分支 `stepvoke-u-<personId>`，从项目主目录当前 HEAD 检出；`git worktree add --detach` 后建分支）。同一人同项目复用既有 worktree；创建期间该会话发送显示简单进度提示，失败即报错可重发。
- **owner 恒主目录**：owner 的会话 cwd = 主目录，行为与现状完全一致（回归底线）。
- **合并 = master 职责**（裁决 2）：member 完成工作后由 owner 让 master 在主目录执行合并（拉取成员分支 → 合并 → 验收）。合并是提示词契约 + master 常规 git 能力，不做专门的合并 UI；master 的 dynamic section 增补「合并成员环境」规程（冲突处理、验收、成员分支不删除）。
- member 之间互不可见对方 worktree 目录（文件树/终端按会话 cwd，天然隔离）；成员环境在用户管理内按人列出（无占用统计，无独立设置页分区）。

**2026-12-15 批 4 启动定稿（用户裁决七条，本节以下为正身）：**

1. **环境粒度按人**：每成员每项目一个 worktree（分支 `stepvoke-u-<personId>` 不变）。磁盘布局 `<数据根>/.stepvoke/worktrees/<bucket>/<仓库名>`——上游 v4.2.0 §6.3 两级布局照搬改前缀；bucket = 4 位小写 hex，取「personId + 项目主目录」的确定性 hash（一人一项目一环境可确定性复用，同成员不同项目 bucket 不同不撞名；4 位同时控制 Windows 路径长度）。`specs/partner-agents.md` §9 的「按域」建议就此满足——分管=成员天然身份（一人一域），按人即按域，无额外配置面。
2. **存量用户代理会话一律重建**：批 4 生效后成员首连激活时用户代理会话**换新**（cwd=成员环境），旧会话只读归档、不再路由新消息。0.0.7 未发版、存量皆为测试数据，隔离语义优先（正身 `specs/partner-agents.md` §5）。
3. **master 合并后跟进 = 规程并回**（取代 §12.10「或重建环境，实现期定」）：master 在主目录把成员分支合进 main（收成果）后，执行 `git -C <成员worktree> merge main` 在成员分支上建**合并提交**（父 = 成员原提交 + main HEAD；成员原提交不可变、全可追溯；**禁用 rebase**——rebase 改写成员提交，毁掉可追溯性）。冲突由 master 就地解决（发生在成员环境内，两边内容都可见）；成员工作区有未提交改动且与并回范围重叠时 git 自然拒绝 = 安全阀（配套提交纪律见第 7 条）。所有对成员工作区的改动都发生在成员环境内部，外部只动分支引用、不动工作区——杜绝「成员眼皮底下文件变了」。
4. **成员对可见 worker 的消息路由 = 成员私有会话（路径 B）**：成员对可见 worker 的对话发生在**成员私有会话**（cwd=成员环境；**恒新建，同人同 worker 可并存多个**——2026-12-16 用户裁决「成员跟机主行为一致」，初版永久复用废止）；**用户代理组新建对话同样恒新建**（2026-12-17 用户裁决「成员行为与主用户完全一致，新建会话就是新建会话。只是环境隔离，且有可访问权限限制」——批 5「一人一项目恒一个、路由复用」废止：复用让新消息静默落旧 UA 会话真机被纠正；目录服务恒新建 cwd=成员环境 + agentIdentity=partner + 四章同盖〔无 workerId，保 UA 行判别〕，预建链保留作成员首个 UA 会话）；worker 的 owner 侧共享会话成员不可入（§3.3 会话按用户隔离）。私有会话产出同在成员分支 `stepvoke-u-<personId>`，**合并面不变**（master 仍只收一条分支）；worker 名册/记忆/状态文件经 resolver 恒归主目录（§8.3），成员私有会话与共享会话共享同一份节点状态——worker 不分裂人格，分裂的只有会话。**入口（2026-12-15 四次裁决终态）**：worker 分组「新建对话」——草稿预热 createSession 随带 targetWorkerId（UI 从 draft 组解析），host 门面执法新建（可见性勾选集 + 创建即归属章 + 激活章）；共享会话 sendText 改投入口已撤（§3.3 终态）。**派发面同一规则（2026-12-16 真机缺口修复）**：成员用户代理经 ContactAgent **新建** worker 会话走同一创建核心（cwd=成员环境 + 三章同盖，恒新建）——此前走默认创建落机主主目录且无归属章（真机实锤：worker 回复 pwd=主目录 master、任务行 worktree_root=null；成员派发的 worker 在机主目录读写 = 跨环境泄漏，会话无主反投影进机主 worker 组）。派发执法 = 派发面现查「勾选集 ∪ 名册自有」（宽于 UI 入口的纯勾选集——名册自有 worker 可派发），创建面因此跳过勾选集复查；显式续聊 worker 会话按 UI 发送面同一归属门（非本人名下〔含机主共享无归属章〕拒绝）。**创建者台账章（2026-12-16 二次回归）**：创建核心四章同盖（归属 + 激活 + workerId + `relatedUserIds=[本人]`）——成员 UI 收敛过滤（member-task-filter）对带归属章的行要求台账含本人才渲染（「UA 首言前不渲染」裁决的实现载体），UI 新建会话由成员亲手首发自然入账，**派发会话的首条输入走 agent 投递不经连接记账**，不盖创建者章就永远等不到人声 = 成员找不到自己 UA 代开的会话（真机实锤：库内三章齐、worker 组成员在，侧栏不可见）；UA 预建不盖此章，首言前不渲染裁决不变。
5. **选择性合并 = master 规程契约（零系统机制）**：「未合并的部分保持成员独有」是默认状态而非功能；手段 git 原生三档——文件级（`git checkout stepvoke-u-<成员> -- <路径>` + commit）、提交级（`git cherry-pick`）、块级（`git apply --cached`），全部写进 master 规程提示词。部分合并后同文件在两线分叉，将来全量合并正常出冲突由 master 解决；规程须写明「合了哪些、留哪些、完成后告知用户代理」。
6. **master 成员环境权限三句**：①**读自由**——master 随时读任意成员环境的文件与 git 状态（同盘物理可读，此条把它授权化）；②**写仅限并回合并**——对成员环境的唯一正规写操作是第 3 条的 merge（每次写成为一个可追溯的合并提交，提交者=master）；③**直接改文件 = 例外兜底**（与跨环境直读同款地位：紧急手段，不产生则不产生脏改动）。master 的环境认知**装进系统不靠记性**：`git worktree list` 一条命令枚举全部成员环境（同一仓库的零成本事实）+ 路径规则恒定（第 1 条布局）。
7. **提交纪律与归属**：用户代理汇报完成前先 commit（未提交的半成品不参与合并/并回，写进管理通用层章程）；并回合并提交的提交者=master、成员原提交作者不变——git 历史自带「谁做了什么」的双向审计。

**机主 worker 组新建对话对齐（2026-12-25 追加裁决，用户确认「对齐成员行为」）**：机主在 worker 分组「新建对话」此前只做组织进组（placement），createSession 不带任何身份——落成无身份 master 会话穿 worker 组的马甲，模型按 master 身份作答（真机实锤：内容生产组会话自称项目总管、把目标 worker 说成别人；12-19 起全部机主新建会话无身份）。本批起与成员路径同构：UI worker 分组草稿首发 = 一次性 createSession 随带 `targetWorkerId`（机主分支；预热会话未提升由预热生命周期就地清理），host 门面对 owner 连接经名册校验（存在且 active，fail-closed 未命中拒建 `fault.command.workerNotFound`）翻成 `agentIdentity={kind:"worker"}`，CLI 走既有 workerIdentity 落库链——精简/标准两模式的 worker 注入链自此按会话身份正确解析。与成员的差异：机主无环境隔离（cwd=主目录）、无勾选集/归属章（机主全域直连），仅共享「分组新建 = 真 worker 会话」语义。schema `targetWorkerId` 注释与门面消费同批对齐（§5.4 教训）。

### 8.3 `.stepvoke` 状态归属（Stepvoke 版上游 §7.2 表）

上游用「跟随 cwd / 跟随源仓库（经 resolver） / 跟随 workspace key」三分法定状态归属；`.stepvoke` 逐项映射：

| 状态 | 归属 | 落点 |
| --- | --- | --- |
| 项目 AGENTS.md、skills/commands 扫描根、hook 声明、工作流草稿 | **cwd**（随分支版本） | 上游行为原样：worktree 里读分支自己的版本 |
| master agents.md、workers.json 编制、触发器注册表与脚本状态（`.stepvoke/triggers/<id>/`）、agent memory、`.stepvoke/agents/` 整目录 | **源仓库主目录**（经 managed-worktree resolver 严格映射） | 引入统一解析点替换现有 ~15 处 cwd 字面量（`agent-runtime.ts:416`、`context.ts:314`、`manage-workers.ts:237`、`runtime-command-queue.ts:605,621`、`manage-triggers.ts:98`、`persistent-memory.ts` 等）；映射失败退回 cwd（安全方向退路） |
| 模型选择、运行时偏好、sessions-index、会话组织（侧栏/分组/草稿/远控 key） | **workspace key**（项目） | 上游行为原样 |
| 项目环境变量 | 中央库 `project_id`（0013 已是项目键） | 零改动 |
| 运营面板/进度账本行 | 现按 workspaceKey → **改键到项目** | 数据迁移（用户已允许）；编号序列随迁 |
| 待回复台账、agent-contact 登记表文件 | 现按 `projectIdFromDirectory(cwd)` → **改键 projectId** | 存量文件改名迁移 |
| 触发器引擎 | 只挂**主目录**（每项目一份注册表；脚本执行 cwd = 所在环境） | 引擎按项目寻址注册表、按环境寻址执行 |

- CLI 需感知「项目状态目录」这一新事实（重审 I4：协议 additive 字段由 host 注入，CLI 不推算、不知道「项目」产品概念，只拿到一个目录）；I3 的「配置只按绑定目录链解析」收窄为「**产品状态**按主目录、**配置**按 cwd」（上游 §7.2 同构）。
- 检查点：恢复必须作用于会话所在环境（cwd），不能以 repoRoot 为 cwd 把文件恢复进主目录——实现时核对 `gitCheckpointRepo.restoreBetweenCheckpoints` 的恢复语义（上游 v4.2.0 有对应修正可对照，本仓库基线未含）。

### 8.4 单人回归底线

- 只有 owner 时：不建 worktree、`worktree_root` 全 NULL、状态解析全部落在主目录、一切既有路径不变。验收场景 §12.1。

## 9. UI 按角色区分（裁决 6）

- **principal 提供机制**：`Root.tsx` 新增 `PrincipalContext`（与 `WebRemoteControlFeatureProvider` 同位）；本机窗口 = owner（desktop renderer 恒传）；原生连接与网页形态由连接 bootstrap 注入。
- **隐藏清单（member）**：
  - 设置分区：`modelProvider`、`modelPresets`、`remoteDevices`、`dataSync`、`lanRemoteControl`、`computerUse`、`browser`、`plugin`（商店）、`mcp`、`hooks`、`triggers`、`personalization`、`memory`（落点：`createSettingsPageConfig` 加 role 参数 + `MEMBER_HIDDEN_SETTINGS_SECTIONS` 集合，复用 `HIDDEN_SETTINGS_SECTIONS` 同一过滤链）；
  - 侧栏：插件市场入口、远控触发、设置页中主机级入口（`ProjectSidebarNavigation` / `WorkspaceSidebarFooter` / `quickPickCommands` 读 `usePrincipal()`）。
  - 保留：项目列表、会话、聊天、看板、运营面板、环境变量、触发器文件夹、外观/快捷键/通用设置。
- **owner 任何形态全量**：机主经网页形态访问时同样看到全部入口（服务面对 owner 不裁剪）。
- **网页侧栏跨重挂保持进入项目（2026-12-13 用户反馈）**：网页形态的新建会话/断线恢复/项目切换都会重开 bridge 并整树重建 Root（bridgeSessionId 变化即 React key 变化），侧栏「进入项目」是组件本地状态、重挂即清零，用户被闪回项目列表。修订：进入项目状态在 web 页面生命周期内持久（模块级记忆，仅 web 远控读写；桌面 Root 不重挂不受影响）——任意重挂后已进入项目时直达该项目智能体页；进入的项目不再可见（删除/白名单收回）仍回落项目列表；`"agent-page"` 切换意图补种等目录加载完成后生效（修复重挂瞬间目录未加载导致意图静默失效的存量竞态）。
- **LAN 网页形态隐藏「切换设备」入口（2026-12-13 用户裁决「当前还不涉及多设备切换」）**：侧栏首行的当前电脑行整行即切换设备入口，LAN 只有主机一台电脑、点击只是按原链接重连，无意义——LAN 页（链接带 `pair` 参数，机主配对码与成员 token 同形状）不注入 `deviceNavigation`，整行隐藏；Relay V2 云远控多设备场景保留。
- **成员页 footer 显示成员名（2026-12-14 用户裁决「把用户 web 端左下角 stepvoke 改为用户名」）**：上游账号隐藏后 `WorkspaceSidebarFooter` 的 user 恒缺席、回退品牌名——成员页面改从 `principal` 派生 footer 身份（`Root.tsx`：member + displayName 在场 → 构造 `UserInfo { id: personId, displayName }` 传入侧栏），footer 主行显示成员显示名，头像下拉顺带获得 personId 行与复制按钮（与 §5.4「识别用户用 id」同口径）；机主无 displayName、桌面/机主页保持品牌名回退不变。
- i18n：`zh-CN.ts` / `en-US.ts` 两份平铺文件各加同键。

## 10. 客户端：添加与切换主机

- **项目列表页主机下拉**：`ProjectSidebarListHeader` 的 `projectActions` 槽位（`project-sidebar/index.tsx:320-354`）加「本机 / 已存主机…」切换器；切换 = 按 `hostId` 过滤项目列表（远程项目已平铺、`VirtualProject.hostId` 现成，主机不作为分组——与 2026-10-10 裁决一致，下拉只是视图过滤器）。
- **添加主机**：深链邀请接受（自动填）或手动输入 `http://<LAN-IP>:<port>`；连接测试 → 保存（`RemoteProjectHost` 模式）。启动自动重连沿用 `listStartupReconnectCandidates` 先例。
- **可访问项目自动出现**：主机 `server-info` 已带 `workspaces` 清单；member 的清单由主机按该人可访问项目过滤后下发（不手动逐个添加）。
- **原生/网页形态**：默认原生（`connectServerRemote` 直连，客户端已有路径，摘除 dev-only 门禁 `isLocalDevelopmentRuntime`）；主机版本不兼容 → 自动切网页模式（内嵌 webview 加载 `/remote/v4` 同源静态页的桌面宽度适配版）。
- 0.0.7 范围裁剪：成员不能在主机上新建项目、不能修改主机项目 roots（服务面裁剪）；这些随后续权限管理放开。

## 11. 已知缺口（本版不做，诚实列出）

- 未读状态会话级共享（A 已读 B 的角标也消）——待会话结构重构一并处理。
- 草稿按窗口存不按账号。
- 审核面板判定不记录操作者（operator 记录后置）。
- 局域网明文 `ws://`，密码/token 可被同网段嗅探（与现状同级；HTTPS 后置）。
- master 状态文件（进度账本等）并发写无锁——多人同时驱动 master 会话由提示词契约约束；机制层锁后置。
- member 环境的 `node_modules` 不自动安装（上游同款限制，`.worktreeinclude` 可拷小体积被忽略文件）。
- 手机浏览器 member 连接（0.0.7 桌面客户端 only）。

## 12. 验收场景

1. **单人回归底线**：单人项目全程无 worktree、无成员 UI、消息/看板/审计与现状逐字节一致。
2. **机主本机归属**：机主发送消息 → `metadata.systemStatus` 带 owner 身份 → 他人客户端看板中机主泳道显示「机主」；旧消息按 owner 读取，不回填。
3. **成员链接全链**：owner 添加成员 → 复制专属链接 → 对方客户端接受深链确认 → 保存连接 → 项目列表出现主机可访问项目 → 切换主机下拉显示成员视角项目集。
4. **成员消息归属**：成员在共享项目发消息 → agent 上下文 `<system-status>` 带 userId → UI 左侧用户块带头像名字 → 看板出现成员泳道。
5. **回路由**：成员 A 派发任务给 master/worker → 完成通知回到 A 的「我参与的」筛选与通知，成员 B 的筛选不含（除非 B 参与）。
6. **会话筛选**：切换「全部 / 我参与的」两种视图行集合正确；经 master 派发的 worker 会话在发起人视图可见。
7. **角色 UI 区分**：member 客户端不显示主机级设置分区与入口（不是点击报错）；owner 网页形态看到全部功能；member 直调被裁通道 RPC 返回拒绝（双保险）。
8. **成员环境隔离**：member 在共享项目开首会话 → 自动建 per-person worktree（简单进度提示）→ 会话 cwd = worktree、侧栏仍归项目 → 成员 agent 写文件不落主目录。
9. **状态共用**：成员会话触发 `ManageWorkers`/`ManageTriggers` → 写入主目录注册表（一份编制/触发器）；成员会话权限确认与记忆沿用项目级（resolver 映射）。
10. **master 合并**：owner 让 master 合并成员分支 → 主目录更新 → master 规程并回（§8.2 第 3 条：成员分支上建合并提交、成员原提交可追溯、不出现 rebase）→ 成员环境此后读到的即并回后状态。
11. **版本兼容回落**：老客户端连新主机 → 自动网页模式 → 内嵌页完整可用（含看板/筛选）。
12. **吊销**：owner 停用成员 → 其 token 立即失效、连接断开；重新启用恢复；其历史会话与归属保留。
13. **工具审计**：任一轮的工具调用审计（日志/OTel）携带发起人 userId；模型上下文与工具入参不含该字段。
14. **删除环境**：owner 在用户管理删除成员 worktree → 同步守卫（忙会话/驻留会话拒绝，先卸载再删）→ 删除后该成员在该项目的会话只读保留（重开会话按「工作区目录失效」规则）。
15. **断线重连**：member 客户端重启 → 自动重连保存的主机 → 在途会话恢复（replayable/continuous 既有语义）。
16. **成员项目访问控制（§5.6）**：owner 在用户管理给成员勾选项目白名单 → 成员页首页工作区列表与侧栏树只出现白名单项目且可操作（发消息/组内建会话）；未配置/清空的成员两处为空；白名单外项目直调写面 RPC 被 `feature_disabled` 拒绝；owner 零影响；新授权在成员重连/刷新后生效；**收回即时生效**（2026-12-13：进行中 bridge 被降级踢出〔bridge-degraded〕、侧栏列表即时消失、rpc-frame 每帧现查，发消息被拒）。
17. **会话按用户隔离（§3.3）**：成员不可向任何非本人创建的会话发消息（输入禁用 + 服务拒绝双保险，2026-12-15 四次裁决终态：master/worker 共享会话、他人会话一律直接拒绝，无改投）；owner 打开成员会话为只读围观；master ContactAgent 向成员会话投递照常可达（agent 投递不受限）。
18. **成员私有 worker 会话（§8.2 路径 B）**：成员在 worker 分组「新建对话」→ **恒新建**成员私有会话（cwd=成员环境，草稿 createSession 携带 targetWorkerId；2026-12-16 用户裁决「成员跟机主行为一致，只是由机主配置的权限不同、可访问的 worker 不同且环境隔离」——同人同 worker 可并存多个私有会话，初版「同人同 worker 最早行复用」废止：复用让新消息静默落进旧会话，真机首验被纠正）；**会话创建即对成员可见**（2026-12-16 真机回归：激活章 `partnerActivated` + `workerId` 随创建直落，不等 facts 流——成员树 `dropInactivePartnerTasks` 过滤未激活 partner 行，缺章时行对成员隐形，UI 首发导航 `commitCreatedTask` 等行到达才收敛 = 发送按钮永转、不进对话页；路径 B 会话由已连接成员即时创建，不存在「预建未激活窗口」〔那是机主预建用户代理的语义〕）；`listPartnerTaskRows` 排除带 `workerId` 的行（四个消费方全是 UA 语义，激活遍历不得把私有 worker 会话误挂进用户代理确定性组）；worker 的 owner 侧共享会话不被成员消息触碰；两条会话共享同一份名册/记忆（resolver 映射）；**派发面（2026-12-16 真机缺口修复）**：成员用户代理经 ContactAgent 缺省新建 worker 会话 → cwd=成员环境 + 任务行四章齐（归属/激活/workerId/创建者台账——此前默认创建落主目录 master、worktree_root=null、无归属章——真机实测；台账章缺失时成员收敛过滤不渲染，成员找不到 UA 代开的会话——同日二次回归实锤）；成员显式续聊他人名下 worker 会话（含机主共享无归属章）被拒——与 UI 发送面同一归属门。
19. **选择性合并与并回（§8.2 第 3/5 条）**：master 部分合并（文件级/提交级/块级任一）→ 未合并部分仍在成员环境；并回后成员分支含合并提交、成员原提交哈希不变；成员工作区有未提交改动且与并回范围重叠时并回被 git 拒绝（安全阀可见）。
20. **存量用户代理重建（§8.2 第 2 条）**：批 4 生效后存量成员首连激活 → 用户代理换新（cwd=成员环境）→ 旧会话只读归档不再路由；新消息全部落新会话。
21. **机主 worker 组新建对话（2026-12-25 机主对齐）**：机主在 worker 分组「新建对话」首发 → createSession 随带 targetWorkerId → 名册校验通过后落 `worker_identity`（CLI 库可查）→ 会话按 worker 身份注入提示词（精简模式角色行 = worker、标准模式不注入 master 协作段）→ 模型自称该 worker 而非项目总管；名册未命中（worker 已删除/停用）→ 创建被拒（结构化错误），不产生无身份会话；机主在主智能体组/顶层新建 → 行为不变（master 会话）。

## 13. 批次划分

| 批 | 内容 | 依赖 |
| --- | --- | --- |
| **批 1 身份与归属地基**（✅ 2026-12-11 落地，真机场景 1-2 通过） | owner 账号模型（本机恒 owner）、`systemStatus` additive + 盖印全链（sendText + createSession 首输入）、TurnStarted 放开、行 originMeta/冷恢复同形、看板泳道分裂（v6）+ 列序裁决（机主→其他用户→master→workers）、工具调用 userId 审计链（日志 + OTel）、ContactAgent 派发带发起人。参与者落库挪批 2 | 无 |
| **批 2 用户体系 + 浏览器成员访问**（**2026-12-11 用户裁决提前并改序**：「你不是 web 的形式吗……主机建用户，其他直接用成员 url 登录，客户端也不影响」——成员入口先用浏览器〔主机自托管页 + 成员专属 URL〕，桌面客户端连接顺延批 3；**实现已落地同日**，余项：参与者落库随批 3 筛选 UI 一并落。**同日真机首验修复**：成员 sid 无 device 连接致「等待配对→桌面离线」，配对模型定稿见 §5.5〔manager 成员 device 会话对账 + 宿主窗口路由 + disposalKey 释放隔离 + 成员不认领终端 owner〕） | 主机用户存储（成员注册表 + per-person token，机主=现有配对码）、设置页用户管理（添加/专属链接复制/启停吊销）、LAN 服务器按人鉴权（token 接口按码换身份 + 限速审计 + 吊销即时失效）、main→attachment 链 principal 传递（现硬编码 owner 处改为按连接注入）、web 页「我是谁」bootstrap + Root principal 注入、member UI 裁剪（§9 清单：主机级设置分区/入口不显示）、参与者落库（余项）。验收：成员浏览器发消息 → 盖 member 身份 → 看板成员泳道 + 机主端「他人用户块」；机主全链零影响。**2026-12-12 增补：成员项目访问控制**（§5.6，用户裁决「只有配置了的项目才看得到且可操作」：per-person 项目白名单，manager 工作区列表 + host Project/TaskGroups 通道双过滤，改动成员重连生效） | 批 1 |
| **批 3 桌面客户端连接** | 客户端添加/保存主机 + 项目列表切换下拉 + 可访问项目下发、原生直连（server 协议复用）、内嵌 webview 窄桥接（访客 preload 白名单制）、版本兼容回落 | 批 2 |
| **批 4 环境隔离**（设计定稿 2026-12-15，§8.2 七条裁决；实现未开始） | 最小自研（§8.1 实现策略）：host worktree 服务（create/remove/list/resolve）+ CLI 独立 cwd 与能力位 + 状态归属解析点收口 + `releaseUnderDirectory` 简版 + tasks `worktree_root` 迁移 + `.worktreeinclude` 最小版 + per-person 环境 + master 合并规程 + 运营面板/台账改键迁移 + 用户管理内环境列表；**七条裁决增量**：会话按用户隔离执法（归属判定 + owner 只读围观 + 成员输入禁用）+ 成员私有 worker 会话路由（路径 B）+ 存量用户代理一律重建 + master 成员环境规程（并回 merge / 选择性合并 / 读自由写限合并，写进 dynamic section）+ 提交纪律章程 | 批 2（独立于批 3） |

## 14. 实现落点（概览，实现里程碑再拆任务）

| 层 | 落点 | 说明 |
| --- | --- | --- |
| shared | `message-origin/system-status.ts` | additive `userId`/`userRole`（盖印全链按 §5.4 成对透传教训：排队/插话/冷恢复五处同批） |
| shared | `message-flow/flow-events.ts` | user lane 加 id/name；派生版本 5→6 |
| services | `stepvokeAgentService.ts`（sendText 信封重建）、`host/index.ts`（exposeServicesOnMessagePort connectionContext） | principal 注入 + 盖印 |
| services | `windowHostAttachmentRpcPolicy.ts` | 按 role 的暴露策略分支 |
| desktop main | LAN 控制器/服务器扩展 + server 监听工厂抽出 + 用户存储（AppSettings/凭据） | §5 |
| desktop | 深链 `stepvoke://invite/accept`（`desktopDeepLinkUrl.ts` + 确认框）+ 客户端保存连接（`RemoteProjectHost` 模式） | §4/§10 |
| ui | `Root.tsx` PrincipalContext、设置页 role 过滤、`ProjectSidebarListHeader` 主机下拉、`TaskGroupedView` 筛选、`ConversationAgentBlock` 用户变体、flow-board 泳道 | §6/§9/§10 |
| CLI | `turn.ts`（轮准入收集 userId）→ `turn-tools.ts` → `call-runner.ts` → `tool/types.ts`（ToolExecutionContext additive）；OTel/日志 additive | §7 |
| 环境（批 4） | host 新模块 `services/src/worktree-env/`（create/remove/list/resolve）、shared 路径 resolver、CLI `worktreeCwd` 能力 + 独立 cwd + 状态归属解析点（~15 处 `.stepvoke` 字面量收口）+ `releaseUnderDirectory` 简版、tasks 迁移 `worktree_root`、UI 简单进度 + 用户管理环境列表；**七条裁决增量落点**：connection scope 会话归属执法（发消息按会话归属人判定 + owner 围观只读）、成员私有 worker 会话路由（`stepvokeAgentConnectionScope.ts` 既有成员拦截点扩展）、用户代理重建链（首连激活换新 cwd）、master dynamic section「成员环境规程」 | §8，模型对照上游 `reference/ZCode/docs/git/worktree.md`，实现最小自研 |
| 数据迁移 | tasks-index：`worktree_root` 列 + 运营面板/账本改键；CLI 库：台账/登记表文件改键 | 用户已允许迁移 |

## 15. 后置（明确不在 0.0.7）

- 细粒度权限管理（member 按项目/按动作授权）——本期 member 全项目可操作，仅主机级屏蔽。
- 邮件通知、会议系统、后端（远端管理面）。
- 未读/草稿/审核操作者的按人拆分（待会话结构重构）。
- mDNS 发现、HTTPS、member 手机浏览器连接。
- 模型可调用的 worktree 工具、workflow `isolation: "worktree"`（后置；届时可参考上游同款契约）。
- 多主机聚合视图（一台客户端同时挂多台主机的合并时间线）。
