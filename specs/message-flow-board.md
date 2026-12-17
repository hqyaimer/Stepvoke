# 消息流看板（Message Flow Board）— 需求说明（Spec）

- 日期：2026-12-08~09
- 状态：**设计已与用户对齐并实现落地（P3 第三十八批）；2026-12-09 真机反馈后数据策略由实时派生改判为记录式存储（见 §2 裁决 9 与 §4，§4 原实时派生裁决已被取代）**
- 关联：`docs/message-origin.md`（`<system-status>` 与 originMeta 投影）、`docs/worker-session-model.md`（ContactAgent 请求-响应模型）、`specs/pending-reply-queue.md`（待回复台账）、`specs/trigger-dispatcher-routing.md`（分发器路由）、`specs/requirements-approval-feedback-panel.md` §6.1 与 `specs/project-env-vars.md`（整页主视图导航链先例）、`docs/task/task-sqlite-index.md`（读视图先例）

---

## 1. 背景与定位

会话列表只能看到**每个智能体名下有哪些会话**，看不到**消息流跨会话传递的全过程**：master 派给 worker 的请求有没有人回、回复答的是哪条请求、哪一环被用户接管打断、触发器事件经分发器路由到了哪里——出问题时只能逐个会话翻找。

本功能是一个**项目级只读可视化**：多智能体协作的时序图。竖向时间线 + 参与者泳道，节点 = 关键消息与轮，连线 = 跨会话消息传递。核心目的：**快速找到出问题的环节**。

定位边界：看板是观察面，不是操作面——打断、补答、销账等动作一律回会话里做（看板只提供跳转）。

## 2. 用户裁决锚点（2026-12-08~09 讨论原话，避免转述偏离）

1. "泳道不应该只按智能体建，因为还有用户消息，且以后我要引入多用户机制，没有用户消息的话不知道会话是如何触发的。"
2. "我打算不用右侧面板了，直接作为一个单独的页，跟'运营面板'、'环境变量'一样，作为项目级的一项，点开就看。"
3. "触发器事件不该是单独的列，因为触发器都是属于智能体的，直接在智能体列下面打一个触发器的标识就行了。"
4. ~~数据策略采实时派生、无独立存储~~（**已被裁决 9 取代**，2026-12-09）。
5. 范围：**默认最近 24 小时 + 可调时间窗**（可扩全量）。
6. subagent（一次性）**不画**。
7. 节点**按轮折叠**（跨会话消息单独成节点，轮内执行折叠成执行条）。
8. 异常态清单"先这些吧，以后遇到了再加"（见 §3.4）。
9. **（2026-12-09 真机反馈后改判）数据策略改为记录式存储**："我发现实时构建太慢了，还是改用记录的形式，首次打开构建记录写入数据库，后续就不实时构建了直接读数据+订阅更新，不过要加入迁移版本机制，如果后续有机制变化，要求数据能够迁移适应新机制。"——首开一次全量构建落库，此后打开直接读记录 + 水位增量同步；派生机制演进走**版本号 + 迁移链**，迁移不可表达时全量重建兜底（源数据=会话库本身，重建永远可行）。见 §4。
10. **（2026-12-10 连线语义与样式系列裁决）**：直角线、"连接点是消息块最左侧中间（接受）和最右侧中间（发送）——左侧为接受，右侧为发送"；基础浅 + 悬停消息块加重其连线；"回报也应该从右侧触发，连到下一条左侧"；"不需要把回报跟来源反向连接，看着太乱"；"把浅线用颜色来表现浅色，不要用透明度，否则叠加还是会加深"；"不想线从消息块中过，如果要走线的位置间距拉大"。见 §3.3 / §6.2。

## 3. 看板模型

### 3.1 泳道（参与者列）

泳道键 = **发送方类型 + 发送方 id**（与 `systemStatus.sender/senderId` 同源）：

| 泳道 | 键 | 组色/名称 |
| --- | --- | --- |
| 用户 | `user` | 中性用户图标；当前恒为一列（真实用户输入现无身份字段） |
| 主智能体 | `master` | 主智能体组色（`stepvoke-main-agent-<projectId>`） |
| 工作者 | `wkr-*` | 该 worker 任务组色（`stepvoke-worker-<workerId>`）+ 注册表显示名 |

- **只给时间窗内实际出现的参与者建列**（避免空列占宽）；列序（2026-12-11 用户裁决修订，随 0.0.7 多用户批 1 落地）：**主用户（机主）→ 其他用户（按首现）→ 主智能体 → workers（按首现）→ system/unknown**。
- **多用户已兑现**（2026-12-11，specs/multi-user.md §6.3）：`<system-status>` additive `userId` 落地后，`user` 泳道按身份分裂为多列（键 `user:<personId>`；旧数据/未盖印输入按 owner 落）——泳道键结构不变，看板数据结构零改动。当前 bot 渠道（飞书/Telegram）的第三方身份止步于适配层、不进 `systemStatus`，届时再裁是否算"用户"分列。
- **subagent 不建泳道**（裁决 6）。

### 3.2 节点

两类节点：

- **消息节点**（跨泳道/跨会话的消息与事件）：ContactAgent 请求（发送方 ContactAgent 工具行）、请求投递/输入行、无等待者回注回复、通知投递（needReply=false）、合成回复、打断、触发器事件投递、用户消息。**发送方工具行画在发送方泳道；投递/输入行画在接收会话所属泳道**（2026-12-10 改判，取代原"消息节点画在发送方泳道"——消息在哪个会话落地就在哪列出现；旧语义下投递行与发送方的请求节点同列同文本，看板出现"两条一样"，且请求线落点要靠 ±2 行吸附补偿，真机取证）。
- **轮节点（执行条）**：会话的每个轮折叠成一根横条（裁决 7），异常轮标红、其余中性；条上标轮时长。**点执行条 = 跳到该会话**（一期打开会话不滚动定位，"滚动到对应轮"后置 §10）。执行条结果判定**读宽容**：assistant 终行 `finish=error` → error；其余/无法判定（含被打断轮）→ 中性，不伪造终态。

节点归属：每节点带 `sessionId`；同一泳道穿插多会话（ContactAgent 缺省寻址必然新建会话，一个 worker 名下多会话是常态）时，节点以**会话色点/标题缩写**区分（标题取自 sessions-index summary）。

**用户消息**：画在用户泳道，连线指向目标会话所属智能体泳道——回答"这个会话是怎么被触发的"。

**触发器事件**（裁决 3）：不设泳道，画在**接收会话所属智能体泳道**内的输入节点 + 触发器徽章（`triggerId` + 触发器名）。分发器路由（`routing: "dispatcher"`）画法：事件节点落在分发器会话（创建者泳道），从分发器节点**连线**到被路由到的处理会话节点——途经链用 `systemStatus.viaDispatcherSessionId` 还原。

### 3.3 连线

| 连线 | 画法 | 数据锚 |
| --- | --- | --- |
| ContactAgent 请求（needReply=true/false 同形） | 实线箭头 | `requestId`：发送端 ContactAgent 工具行 ↔ 接收端投递行/其处理轮执行条（同文本投递行折叠进处理轮，§4.5）；旧数据无锚时退化推断（§4.5，虚线弱化） |
| ~~回复回投（轮终态自动捕获）~~ | **已移除**（2026-12-10 用户裁决："不需要把回报跟来源反向连接，看着太乱"；真机取证另有结构不可区分的错配实例——master 请求的投递行被回复推断误配成 worker 报告的回复） | ~~同 `requestId`：接收端轮 ↔ 发送端回注输入行 `replyToRequestId`（§5 新增）或 WaitReply 工具行~~（§5 契约保留，仅连线不再使用） |
| 通知投递（needReply=false） | 实线箭头（与请求同形，都走 requestId 锚定/推断） | 发送端工具行 + `fromSessionId` |
| ~~合成回复（接管/轮次失败/会话关闭/重启中断）连线~~ | **边已移除**（同上裁决）；节点保留红色异常态 + synthesized 标记，进"只看异常" | `synthesized=true` + reason |
| 打断（InterruptAgent） | 红色虚线 | 工具行 `sessionId` + 目标会话打断注记 |
| 触发器直投 | 点线（自输入节点起，无对端连线） | `triggerId` |
| 分发器路由 | 分发器节点 → 处理会话节点连线 | `viaDispatcherSessionId` |
| 用户消息 → 其开启的轮执行条 | 实线（user-turn，2026-12-10 用户裁决"非 contact 关系也要连线"） | 派生同源 `(sessionId, at)` 精确相等 |

**连线方向总则（2026-12-10 用户裁决）**：连线只沿时间向下（请求 → 投递/处理轮 → 下一条）；一切"回报/回复连回来源"的反向线移除。一条消息跨会话传递 = 发送方请求节点 + 一根线，落点为接收方投递行或（同文本投递行折叠后）其处理轮执行条。

WaitReply 工具调用不单独画节点（轮内折叠）。

### 3.4 异常态（"只看异常"筛选的范围）

| 异常态 | 来源 |
| --- | --- |
| 欠回复（pending） | 待回复台账记录（requestId 关联） |
| 合成回复（takeover / turn_failed / restart） | `synthesized=true` |
| 投递失败 | dispatch `status=failed` |
| 触发器熔断暂停 | 触发器状态 |
| 轮次 error | 轮终态 |

裁决 8：清单先这些，遇到再加。WaitReply `timeout` **标黄不算异常**（超时不销毁请求，请求仍 open）。

### 3.5 时间轴

**顺序轴**（每个事件等高），不做真实时间比例——一个 worker 跑 18 分钟不该把图拉出几屏空白。相邻事件间隔超过阈值时插入"间隔 X 分钟"标记；轮时长写在执行条上。

## 4. 数据策略（2026-12-09 改判：记录式派生存储 + 版本迁移）

**看板数据 = 首开全量构建落库的派生记录；后续打开直接读记录，打开期间做水位增量同步。** 状态所有者：会话记录归 CLI（唯一事实源）；**看板记录是纯派生物**，存 CLI 会话库自有表，任何时刻可整段删除重建而不损数据；看板 UI 状态（时间窗/筛选/选中）归渲染进程、随导航历史携带。

改判理由（真机实测）：实时派生每次查询全量扫会话库（LIKE 预筛后单段扫描 ~23ms，但三段扫描 + 全量行派生 + 每窗口重算在真机上仍构成可感知延迟），且打开期间的 10s 轮询重复同样的全量劳动。记录式把成本一次性付清：首开构建（秒级、带进度提示），此后打开毫秒级读表，轮询只做增量同步（扫水位之后的少量新行）。原"实时派生"裁决对一致性/迁移税的顾虑由**派生记录可随时整段重建**兜底——看板不复制事实源语义，只缓存派生结果（与原裁决的"缓存层"后置项同构，只是提前落地并加了版本机制）。

### 4.1 存储模型（CLI 会话库，迁移 0027）

三张表（`apps/stepvoke-cli/.../session-store/migrations.ts` 0027_flow_board_records；schema.baseline 随 `db:schema:update` 重生）：

- **`flow_board_workspace`**：每 workspace 一行派生账目——`directory_key`（路径正斜杠归一化键）、`derivation_version`（派生机制版本）、`watermark_ms`（已同步源行最大 time_created）、`built_at_ms`。斜杠互换的路径形态在键上归一，读写同键。
- **`flow_board_session`**：会话 → 泳道快照（`session_id`、`title`、`lane_json`、`deleted`），按 workspace 键分组。
- **`flow_board_event`**：派生流事件（`event_id` 幂等键、`kind`、`session_id`、`at_ms`、`payload_json` 完整事件），按 workspace 键分组 + `(directory_key, at_ms)` 索引。

事件幂等键约定：user 行 `ev:m:<messageId>`、工具 part `ev:cp/itp:<partId>`、轮执行条 `ev:span:<sessionId>:<startedAt>`。**待回复台账不入库**（每次查询直读 `pending-replies/<projectId>.json`，台账本身即实时态——spec 原裁决保留）。

### 4.2 查询流（build → sync → read）

`flowEvents/query` handler 编排（派生逻辑留在 bootstrap，store 只做数据面）：

1. **读账目**：`readFlowBoardMeta(directory)`。无账目 / 版本低于当前（§4.3）/ 版本高于当前（降级运行）→ 走**全量构建**。
2. **全量构建**：`scanFlowEvents`（无时间窗，全历史三段扫描）→ 派生（§4.2 派生规则，原实时派生逻辑原样保留）→ `writeFlowBoardSnapshot({rebuild:true})`（事务内清旧插新 + 写账目）→ 读板返回。**扫描零会话不落账目**（目录形态落空或新项目两种情况不可区分——宁可每次重扫也不把空结果缓存死，防投毒；原 scan_empty 探针保留）。
3. **增量同步**：`scanFlowEvents({fromMs: watermark - OVERLAP_MS})`（OVERLAP_MS = 5 分钟，覆盖迟到落库行与时钟偏差；事件幂等键使重叠重扫无害）→ 触及会话（新行所属 session 并集）整体重扫（`sessionIds` 过滤，全历史）重算轮执行条 → 合并去重后派生 → `writeFlowBoardSnapshot({rebuild:false})` 幂等 upsert → 水位单调前推（`max(旧水位, 扫描行最大 at)`）。
4. **读板**：`readFlowBoardSnapshot({directory, fromMs, toMs})`（窗口在 SQL 过滤）→ 过滤软删除会话的事件 → 合并台账 pending_reply → 排序 + `limit` 截断（`hasMore` 语义不变，§4.1 原分页裁决保留）。

**实时性**：打开期间 10s 轮询保留（每轮 = 增量同步 + 读板，廉价）；关页即断，不驻留连接。

### 4.3 版本与迁移（裁决 9 的迁移机制）

- 常量 `FLOW_BOARD_DERIVATION_VERSION`（bootstrap）。**语义**：源行 → 流事件的派生规则版本（泳道归属映射、事件字段形状、span 归并规则）。UI 侧连线/布局派生（`buildFlowBoardLayout`）不在版本内——读板后每渲染重算，永远是当前代码。
- 打开时账目版本 < 当前 → 跑**迁移链** `FLOW_BOARD_DERIVATION_MIGRATIONS`（`{from, migrate}` 有序数组；可对存量事件行做增量改写）；链不可表达（跳版/无迁移函数）→ **全量重建兜底**。版本 > 当前（新数据 + 旧代码）→ 直接全量重建。**重建永远可行**：源数据是会话库本身，这是"数据能够迁移适应新机制"的保底答案——迁移函数是优化项，不是正确性前提。
- 记录随版本重建整段失效，不存在跨版本脏读。

### 4.4 删除与清理挂钩（一致性维护）

派生记录的维护挂钩只挂**删除面**（新增面靠增量同步，无需挂钩——这是相对"写入链路各处挂钩"原担忧的根本收窄）：

- `softDeleteSession` → 标记 `flow_board_session.deleted = 1`（读板过滤其事件；会话记录保留语义对齐）。
- `purgeSessions` → 删除对应 `flow_board_session` + `flow_board_event` 行（连带附属后代）。
- `clearSessionMessages` → 删除该会话的事件行（清空会话后看板不留鬼影；会话泳道快照保留，后续新轮照常入板）。

**已知边界（诚实列出，非静默缺口）**：rewind/编辑重发移除的旧分支消息行暂不回收（`removeMessage` 不挂钩）——看板可能留鬼影节点；随下次版本重建清理。后续可在 removeMessage 挂钩或周期对账收口（§10）。

### 4.5 读宽容纪律（兼容旧数据）

- 老消息无 `metadata.systemStatus` → 画"未知来源输入"灰色节点，**不伪造归属**（同 `docs/message-origin.md`"老消息不回填 sender"裁决）；归属所在会话泳道，不自成一列（2026-12-09 真机首验修复：106 条旧行曾独立成"?"列）。
- 旧数据无 `replyToRequestId`（§5 新字段）→ 回注回复连线退化推断，UI 虚线弱化（inferred）标示"推断非精确"。（2026-12-10 真机修正：回复推断在**发起方**会话找 `fromSessionId=目标会话` 的行——旧实现搜错会话，找到的是后续投递而非回复。**同日再改判：回复/合成反向线整体移除（§3.3），本条推断机制仅存于旧版记录。**）
- **请求线落点推断**（2026-12-10）：锚定（`requestId`）→ 目标会话投递行；无锚退化「同文本投递行」（前缀 24 字符相等、时间在后）；投递行缺席（忙时合并投递、被用户代发取代等）→ 目标会话下一个处理轮执行条。不能泛配"之后的最早节点"——会误配到发送方自己的下一条请求节点或别的消息的投递行（真机取证：报告的线落到 master 的验收请求节点上）。
- **同文本投递行折叠进处理轮**（2026-12-10 用户裁决"回报的结束那一条消息不要展示回报的内容（完全相等），应该展示回报后输出的内容"）：投递行与发送方的请求节点同源同文本，再画一遍就是重复。当投递行恰好开启了一个处理轮（轮开始行与投递行**精确同刻**——真机取证 master 会话 05:07:56 / 05:08:52 / 05:09:47 三例皆此形态），投递行不渲染、请求线直接落到该轮执行条，执行条摘要即投递后接收方输出的内容；**忙时并入在跑轮的投递（无同刻轮）保留投递行**（落回在跑轮会画出时间倒挂的线，且同刻守卫防行号塌缩丢消息）。
- **旧版 ContactAgent 纯文本 output**（2026-12-10 真库取证：11-29 全部交换皆此形态）：`Request <requestId> delivered to session <targetSessionId>. ...`——JSON 解析失败时按该形态正则提取双锚点，旧交换的请求连线才有落点。
- **锚定配对排除同会话行**（2026-12-10 取证）：发起方自己会话里的工具调用消息行带同 requestId，会抢走锚定配对使请求线连到发送者自己的行——锚定只认**目标会话**里的投递行。
- **工具调用消息行去重**（派生 v5，2026-12-10）：工具调用伴随的可见文本消息行与 `contact_request` 同 `(requestId, sessionId)` → 去重不落节点（"两条一样的信息"其中一类；记录库数据面，走 §4.3 版本迁移/重建）。
- **连线落点 = 接收会话所属泳道**（2026-12-10）：投递行 2026-12-10 改判后即渲染在接收泳道（§3.2），两端各在自己的泳道，线从发送列右缘跨到接收列左缘，无需吸附补偿。
- 重启 batch 合成通知（多条请求聚合成一条自由文本，`agentContactRestartInterruptedBatchReply`）→ 结构化锚点仅台账有，连线按时间推断降级，不改通知格式。
- 记录存储下读宽容纪律同样成立：构建时按当版派生规则落库，旧行的降级样式（inferred 边等）固化在记录里，机制演进走 §4.3 版本迁移。
- **注入注解行去噪**（2026-12-10 真机反馈）：`metadata.source` 属已知运行时注入集合（environment/model/agent_listing_delta/skills_listing/date/todo_reminder/silent_turn_reminder/background_task/read_truncation_notice/interrupt_marker）的 user 行是会话装配与提醒注入，不是跨会话消息——**不成节点也不开轮**（denylist 取自真库全集；未知 source 可能是真实输入，宁可多画不误删）。
- **执行条摘要**（2026-12-10 真机反馈"显示的应该是最后一条有内容消息的开头文字"）：span 摘要 = 轮范围内最后一条有正文 assistant 行的开头（assistant 行扫描带末条 text part），执行条显示 `时长 · 摘要`；无 endedAt 且无摘要且超过 1 小时的陈旧条是中断/死会话轮的派生残影，**不渲染**（近期未收尾 = 执行中，保留"…"；终态精确判定仍属 §10 后置）。**已结束但无摘要的轮**（纯工具调用轮，2026-12-10 真机"光有时间的消息"取证）标注"无文本输出"自解释。
- **user-turn 连线**（2026-12-10 用户裁决"非 contact 消息之间也有连接线"）：用户消息 → 它开启的轮执行条（执行条即该轮回复的折叠形态，线指向回复）。配对锚 = 派生同源性（span 与 user 行出自同一源行，`(sessionId, at)` 精确相等）；span 被陈旧隐藏时不画悬空线。
- **连线行号先行**（2026-12-10 真机"横穿顶部的怪线"根因）：行号分配必须先于连线配对——旧实现配边时全部节点还是占位 row=0，整板连线塌缩成顶部横线（历轮"看不见连线"的真正元凶，与锚点缺失叠加）。
- **合成回复分类**（2026-12-10 真机取证：接管/轮次失败/会话关闭/重启中断的解除通知伪装 sender=worker 且无 source 标记；旧注入甚至不带 systemStatus、曾冒充 user_message 落在用户泳道）：按 agent-contact.port 固定模板前缀（`The counterpart (` / `The counterpart's session (` / `The application restarted while`）识别为 `synthesized`，进"只看异常"。**色调改判（同日用户裁决「接管改为黄色，异常才是红色」）**：用户接管通知（模板子串 `has been taken over by the user`）= **warning 黄**（用户动作不是异常）；轮次失败/会话关闭/重启中断 = destructive 红。**synthetic 连线已随反向线移除（同日用户裁决，§3.3）。**

## 5. 数据契约改动：`replyToRequestId`（additive）

**缺口**：无等待者回注的回复（`waitFor=false` 缺省路径，即最常见的"发完不等"路径）注入发起方会话时**不带 `requestId`**（`core/src/subagent/agent-contact.ts` 两处 dispatch 调用），同目标会话多条在途请求时回复无法钉死到请求。

**补法**：`<system-status>` payload **additive 加字段 `replyToRequestId`**（回复注入投递专用）：

- 语义区分：`requestId` = 这条输入**携带的请求**（接收方轮终态结算锚点，现义不变）；`replyToRequestId` = 这条输入**是对该请求的回复**（发起方连线锚点，新增）。结算逻辑扫的是 `requestId`，新字段零干扰。
- **进 `systemStatus` 而非 UI-only originMeta 的理由**：回复注入同样可能撞上发起方忙时排队，`systemStatus` 是唯一全链保真通道（排队/插话全链透传已修实）；区块进模型上下文对该模型有信息价值（知道这是对哪条请求的回复），与"锚点不进区块"的 senderTurnId 先例不冲突——senderTurnId 是纯 UI 寻址，本字段是消息来源语义的一部分。
- 改动链（全链成对透传，同 2026-11-29 排队提升修复的教训）：core 两处回注 dispatch 加字段 → `AgentSessionDispatchRequest` 加字段（contracts）→ bootstrap 端口转发 → host sendPrompt 组 `systemStatus` → live 投影（product-projection）与冷恢复（transcript-hydration / event-normalizer）投到行 `originMeta.replyToRequestId`（与 `inputSender` 同批）→ shared `systemStatusPayloadSchema` 与行 schema 双处加字段。

## 6. UI 设计

### 6.1 入口

- **主入口**：项目侧栏运营面板入口同区新增"消息流看板"按钮 → `WorkspaceMainView` 新值 `message-flow-board`，导航链与 ops-panel / project-env-vars 完全同构：union 加值 → `taskNavPush` 历史项 → App.tsx setter → WorkspaceShellLayout 两处 render branch 成对更新（桌面 + 远控 shell）。
- **会话项入口**：分组视图悬停按钮区（moveToTop / close 旁，`grouped/task-row.tsx` `shouldMountHoverActions`）+ 右键菜单各加一项——点开同一项目级看板（不预设会话过滤；"聚焦该会话"后置）。
- **看板状态随导航历史携带**（时间窗/筛选/选中作为历史项参数，同 `openAutomationId` 模式）——点节点跳去会话后导航返回，看板不重置。

### 6.2 版式与交互

- **顶部工具条**：时间窗选择器（**默认"全部"**，2026-12-10 用户裁决「点进来默认全部 tab，置底显示最新的进度」——进入/换窗后自动滚到底部，最新消息与最新进度分隔都在底部；只看异常开关、泳道过多时横向滚动）。置底只在首载与换窗触发，10s 轮询不重复拽底。
- **主体**：竖向顺序轴 + 参与者泳道列；节点/执行条/连线用 SVG+DOM 手排（参照 `WorkflowRunSpineParts` 纵向 spine 的手算布局先例；不引入新依赖，`@xyflow/react` 虽在库但不匹配顺序轴形态）。
- **点击行为**：点消息节点/执行条 → 导航回 chat 主视图 + 打开对应会话 + 滚动到对应轮（复用 mailbox 跳转锚点机制 `senderTurnId`/turnId 同款）。
- **样式纪律**（`reference/ZCode/DESIGN.md`）：`text-ui-*` 字号轴；泳道头像用任务组色（`taskGroupService` 同一份色映射）；异常线用语义 destructive 色；低动效。
- **连线为直角折线**（2026-12-10 用户裁决，取代贝塞尔弧线）：锚点语义固定——**接收块一律左缘中点入线、发送块一律右缘中点出线**（裁决"左侧为接受，右侧为发送"）；上游回报线同样从发送块右缘出线 → 右沟槽垂直 → 行间空隙横穿 → 接收块左沟槽 → 左缘入线（取代同日早前"两端左缘"的草图方案）。请求线落点 ±1 行近邻吸附到接收泳道的块中心；±2 行内仍无节点则删线（指向空气的线比没有线更误导）。
- **走线空隙扩宽**（2026-12-10 用户裁决"要走线的位置间距拉大"）：水平段要横穿泳道时（上游线走两端行号中点的空隙；分发器路由/打断等同行跨多列的线走该行下方空隙），对应行间空隙按需扩高（+16px，共用边界只扩一次），线从空隙中线穿过——**永不压过消息块**。
- **进度分段分隔**（2026-12-10 用户裁决「基于运营面板进度账本分段，中间加灰色文字分隔，要有上下边距」）：每个进度账本条目（`specs/progress-ledger.md`，`opsPanelService.getProgressView` 只读投影 + `state:ops-panel` 广播刷新）在其 **createdAt（落账时刻 = 相关消息之后）之后的首个节点前**插入一条**全宽灰线分隔 + 居中灰色条目标题**（不真正分段断轴，只做视觉分隔；带高 +36px 提供上下边距，与走线扩宽同界时叠加）。**整带垫背景色**（同日裁决「给这整个线的覆盖范围都加背景色」）：渲染分两层——带（背景 + 贯穿灰线）垫在连线**之下**遮泳道列线，走线可从带上跨过；标题文字垫在连线**之上**遮穿行的走线。首节点之前无界可挂（系统锚「项目初始化」早于一切消息）跳过；同界多条目合并标题。
- **泳道列头显示名**（2026-12-10 用户裁决）：master 列显示「主智能体」、user 列显示「用户」（i18n，展示层替换——模型层 laneLabel 保持键语义）；worker 列沿用 worker 名。
- **连线深浅用实色表达**（2026-12-10 用户裁决，取代透明度方案）：基础 = `--color-flow-edge` 浅灰实色；**推断线与精确线同色**（同日裁决"虚线的颜色要跟实线一致"——dim 色虚线在浅主题里浅到读成"空槽"，线型/虚线是唯一区分）；悬停命中 = 前景色加重加粗置顶、其余压暗一档换 dim 色。**不用透明度**——平行/重叠段透明度叠加会越画越深（真机"黑粗线"取证：同一事件的重复渲染 bug 叠加半透明线）；实色重叠不加深。token 四主题块各配（浅色 neutral-300/200、深色 neutral-600/700），workflow token 族先例（10% 会积成灰雾）。**悬停聚焦**（同日用户裁决）：悬停消息块时其关联连线加重置顶，其余压暗——线多时不追着辨认。

## 7. 边界（不做什么）

- **subagent 不画**（裁决 6；后置可加"派生了 N 个子任务"折叠标记）。
- **消息级展开不做**（一期执行条点击即跳会话）。
- **多用户身份不实现**（列键前瞻兼容，等会话结构重构 / 多用户机制落地）。
- **零操作能力**（纯只读观察面；打断/补答/销账在会话内做）。
- **看板记录是派生物不是事实源**（§4）：不入会话删除/清空之外的写挂钩，不一致面收敛到已列边界（§4.4）。
- WaitReply 工具调用不单独成节点。
- 手机远控端不做（整页主视图远控回落清单默认不含本页；后置随远控承载批次再裁）。

## 8. 验收场景

1. master ContactAgent（needReply，缺省 waitFor=false）→ worker 新会话：看板上 master 泳道请求节点连线 worker 泳道投递行（→ 处理轮执行条）。（原"回复回注 master 泳道 + 回复线精确关联"已被 2026-12-10 反向线移除裁决取代，§3.3。）
2. 忙时排队：请求投递时目标会话忙 → 事件照画、接收节点显示排队中，提升起轮后状态更新。
3. 用户接管：worker 轮被用户接管 → 发起方泳道出现**黄色**接管通知节点（2026-12-10 改判：接管=用户动作非异常）；轮次失败/会话关闭/重启中断的通知节点保持红色；台账 pending 记录同步映到"欠回复"异常态。
4. 打断：master InterruptAgent(worker) → 红色闪电线 + worker 泳道打断注记节点。
5. 触发器直投：事件落在订阅者智能体泳道，带触发器徽章；分发器路由时呈现"分发器会话节点 → 处理会话节点"连线（`viaDispatcherSessionId`）。
6. 多会话穿插：同一 worker 泳道多个会话的节点以色点/标题区分，不混淆。
7. "只看异常"筛选：只留 §3.4 清单内的节点/线，其余变暗。
8. 点节点跳转：跳到对应会话并滚动到对应轮；导航返回后看板时间窗/筛选状态保持。
9. 时间窗：默认最近 24 小时；调整窗口/扩全量后节点集正确增减。
10. 读宽容：改名/升级前的老会话消息（无 systemStatus）呈灰色未知来源节点，不伪造归属；旧数据回注回复呈"疑似回复"样式。
11. 实时性：看板打开期间新投递/新回复自动追加（10s 增量同步）；关页后无驻留连接。
12. 项目隔离：只呈现当前项目 workspace 的会话与事件。
13. 记录式存储：同 workspace 二次打开直接读板（无全量重扫）；会话删除/清空后看板同步不留鬼影；目录斜杠形态互换不产生重复构建。
14. 版本迁移：派生版本升版后首开触发迁移或重建，看板数据适应新机制；空目录扫描不落账目（防投毒）。
15. 一对请求一根线（2026-12-10）：任一条跨会话消息 = 发送方泳道一个请求节点 + 一根连线，落点为接收方投递行或其处理轮执行条（执行条摘要 = 投递后输出的内容）；无同泳道同文本重复节点、无汇聚到同一目标的重合线、无反向线；重叠段实色不加深；横穿段从扩宽的行间空隙中线穿过、不压消息块。

## 9. 实现落点（概览，实现里程碑再拆任务）

| 层 | 文件 | 改动 |
| --- | --- | --- |
| shared | `message-origin/system-status.ts` | payload schema additive 加 `replyToRequestId` |
| shared | `stepvoke-protocol-v4/rows.ts` | `originMeta` 加 `replyToRequestId`；看板流事件 schema（新模块 `message-flow/`） |
| CLI contracts | `interfaces/agent-contact.port.ts` | `AgentSessionDispatchRequest` 加 `replyToRequestId?` |
| CLI core | `subagent/agent-contact.ts` | 两处回注 dispatch 带锚点 |
| CLI bootstrap | 端口转发 + 新只读查询命令 | `replyToRequestId` 透传；流事件聚合查询（SQLite 扫描 + 游标） |
| CLI contracts | `interfaces/session-store.port.ts` | 扫描行类型 + 看板存储端口（`readFlowBoardMeta` / `readFlowBoardSnapshot` / `writeFlowBoardSnapshot`；2026-12-09 记录式改判） |
| CLI adapters | `session-store/migrations.ts` + `repositories/flow-board.ts` | 0027 建 flow_board 三表；派生记录仓储 + 删除清理挂钩（§4.4） |
| host | `agentContact/dispatch` 链 | systemStatus 组装加字段；查询命令透传 |
| 投影 | `product-projection.ts` / `transcript-hydration.ts` / `event-normalizer.ts` | 行 `originMeta.replyToRequestId`（live + 冷恢复同形） |
| ui | `app-shell/types.ts` + App.tsx + WorkspaceShellLayout | `WorkspaceMainView` 加 `message-flow-board` + 两处 render branch |
| ui | `project-sidebar/grouped/task-row.tsx` + TaskActionMenuContent | 会话项按钮 + 菜单项 |
| ui | 新 `flow-board/`（Page + 泳道/节点/连线渲染 + 派生 store） | 看板主体 |
| ui | `useWorkspaceTaskNavigation.ts` + i18n 两 locale | 导航历史项 + 文案 |

## 10. 后置（明确不在一期）

- 点击节点后"滚动到对应轮"（一期打开会话即可；锚点机制复用 mailbox 跳转待接线）。
- 游标 keyset 续读（一期截断 + 缩窗引导）。
- 执行条的 interrupted / running 终态精确判定（读宽容不伪造，待持久事实补强）。
- "聚焦该会话"过滤（从会话项进入时预设）。
- subagent 折叠标记。
- 执行条消息级展开。
- restart batch 合成通知的结构化锚点（改通知格式需另裁决）。
- rewind/编辑重发旧分支行的看板回收（§4.4 已知边界：removeMessage 挂钩或周期对账）。
- 手机远控端承载。
- 多用户泳道分裂（等 `systemStatus` 用户身份字段）。
