# 运营面板 — 需求说明（Spec）

- 日期：2026-11-24（v1）/ 2026-11-30（v2 重定位）/ **2026-12-26（v3 终局：面板整体退役，本版）**
- 作者：项目总管（产品职能）
- 状态：**v3 面板已退役**；进度账本机制存活（正身 `specs/progress-ledger.md`，展示归消息流看板）
- 版本沿革：v1（2026-11-24）需求/审批/反馈三原语 + MVP=A 刀 + worker 可见性控制；同日两次裁决（对话代录、订阅面修订）；2026-11-25 增补进度 tab（正身 `specs/progress-ledger.md`）；v2（2026-11-30 用户裁决）审批重定位为安全与审核专用 + 需求退役；**v3（2026-12-26 用户裁决）运营面板整体退役**（见下节）。
- 对应开发计划：`docs/plans/2026-11-24-requirements-approval-feedback-panel-plan.md`（v1 A 刀已完成随 v0.0.2 入版；v2 改造已完成随 v0.0.5 入版；v3 退役随 0.0.8 收尾批落地）

---

## 0-A. v3 终局裁决：运营面板整体退役（2026-12-26，用户拍板）

**四条裁决：**

1. **面板整个去掉**：侧栏入口、整页主视图（进度/审核/反馈三 tab）、远控承载全部移除。理由：进度已在消息流看板以「进度账本分段分隔」呈现，面板已无独有信息面。
2. **审核（REV）退役，推荐做法改为「待审核文件 + 会话内沟通」**：master 把待发布的对外内容**整理为待审核文件**（清单化待审项的文件，落项目内），**直接在会话中请用户逐项确认**后再发布。审核与创作分离、媒体人工审核仍是提示词契约（系统不强制）；不再有任何送审面板/事件/工具动作。
3. **反馈（FBK）退役**：反馈不是所有项目都需要；由用户按项目自定规则（写进项目 AGENTS.md/角色文件即可），系统不再提供反馈通道与 `feedback.created` 事件。
4. **进度账本（PRG）机制原样保留**：`progress_entries` 表、写入语义、`ManageOpsPanel` 的进度四动作、`state:ops-panel` 广播全部不动；唯一变化是**展示壳从面板 tab 换成消息流看板的进度账本分段分隔**（正身 `specs/message-flow-board.md`）。

**退役实现边界（v3 落地口径）**：

- 移除：侧栏入口与整页视图（`packages/ui/src/ops-panel/` 目录）、`ManageOpsPanel` 审核反馈六动作与 worker 变体（工具只留进度四动作，工具名按机制层命名不变纪律保留）、`trg-ops-panel` 系统订阅（播种移除 + 引擎挂载时修剪存量条目）、`review.decided`/`feedback.created` 事件与串行唤醒队列、远控白名单 `ops-panel` 通道条目。
- 保留磁盘不动：`ops_panel_work_items`（0012）与归档表 `ops_panel_entries`（0008）——历史审核/反馈数据可考古，表结构进只增基线不再有写方。
- 存量 `trg-ops-panel` 条目：引擎对 `kind="system"` 且 id 为 `trg-ops-panel` 的注册表条目做一次性修剪（条目 + README 目录），其绑定会话不迁移。
- 提示词契约改写：决策分级保留（重大决策走会话阻塞式确认）；对外内容审核改为「整理为待审核文件 + 会话内逐项确认」；worker 上行通道一句移除（worker 诉求一律经 master——既有协作契约已覆盖）。

以下 v1/v2 各节为历史正身，保留可追溯；除 §0-A 点名的保留面（进度账本）外均已被 v3 取代。

---

## 0. v2 重定位裁决（2026-11-30，用户拍板）〔已被 0-A 取代〕

v1 实测暴露审批（APP）定位漂移：master 把本应在会话中让用户确认的决策内容直接放进了审批列表。根因是 v1 的审批 charter（"非阻塞决策项，区别于会话中的阻塞式询问"）是宽口径——没有机制能判别一条事项"该阻塞问还是该挂面板"，只要通道存在，模型必然把该讨论的事倒进去。

**三条裁决：**

1. **审批重定位为"审核"，定位仅为安全与审核**：审核面板只收**对外发布内容的人工签核**（发声文案、图片、视频、音频等内容包）；除此之外的一切事项**不得**进面板，一律在会话中处理（阻塞式询问，用户可追问可改方案）。此定位与 `AGENTS.md` 安全与审核一节的设计要求衔接：**媒体内容必须人工审核**——审核面板即人工审核腿，将来动作台账/发布门禁落地时升级为机制强制的发布闸门。
2. **一次提审 = 内容包，多项清单**：一次提审可包含多个内容项（文字、图像、视频、音频、文件），统一构成一个列表清单；用户点击条目弹窗查看，**逐项**勾选通过/驳回（可附逐项理由），而非 v1 的一条一卡。聚合状态由逐项判定派生。
3. **需求（REQ）退役**：对话代录裁决后 `requirement.created` 已退出订阅面，需求不再有任何事件语义，只剩"把对话里已决定的事再抄一遍"的纯记录；其入口职能由会话承担、结果可见性由进度账本承担、挂账职能由任务系统承担（设计已裁决未实现）。v1 的处置四选一（受理/拒绝/挂起/转审批）随之消亡。

**配套提示词契约（防反向漂移）**：master 的决策分级写进提示词——哪些自决、哪些必须会话里问用户、问了就阻塞等答复；面板只收对外内容送审。名字是 charter 的一部分：类型、事件、UI 文案、工具动作统一从"审批 approval"改为"审核 review"。

---

## 1. 面板模型（v2）

面板 = 数据面，四个信息面各占一个不重叠的语义：

| 面（tab） | 语义 | 方向 | 事件面 |
| --------- | ---- | ---- | ------ |
| 会话（非面板） | 一切决策与问询，唯一的"问用户"通道，阻塞式 | 双向 | — |
| **审核 REV** | 对外发布内容的人工签核（安全与审核专用） | master → 用户 | `review.decided` 唤醒 master |
| **反馈 FBK** | 下情上达、master 分诊 | worker/master → master | `feedback.created` 唤醒 master |
| **进度 PRG** | 结果账本（只读展示） | master → 用户 | 无（正身 `specs/progress-ledger.md`） |

- **会话是唯一问询通道**：任何"要不要做 X / 选 A 还是 B"的确认一律在会话里问（阻塞等答复），禁止投面板。面板的智能体写入面只剩两类：打包送审（review）、记录反馈（feedback）。
- 审核与创作分离的原则不变（AGENTS.md 安全与审核）：MVP 阶段送审打包人 = master（与层级纪律一致，worker 直提等审核智能体落地再放开）；worker 产出内容 → master 打包送审。
- 文本项的发声审核（运营侧审核智能体复核）属后续审核流程里程碑；MVP 的人工签核覆盖整个内容包（比"仅媒体人工审"更严，不冲突）。

## 2. 审核对象与状态机（v2 新模型）

编号：`REV-0001`（类型前缀 + 4 位零填充序号，workspace 内按 kind 递增不复用）。

**一次提审（review entry）= 一个内容包**：

| 字段 | 说明 |
| ---- | ---- |
| `title` | 送审主题（如"XX 平台发帖：双十一图文"） |
| `body` | 送审说明：背景、发布位置、批准与驳回分别意味着什么——用户据此文本独立决策 |
| `items` | 内容项数组（1..N），见下 |

**内容项（review item）**：

| 字段 | 说明 |
| ---- | ---- |
| `index` | 包内序号（1 起，服务端创建时按数组顺序分配；逐项判定的稳定地址） |
| `kind` | `text` / `image` / `video` / `audio` / `file` |
| `text` | kind=text 必填：待审文本本体 |
| `path` | 其余 kind 必填：工作区内文件路径（相对或绝对），不把媒体塞进库 |
| `caption` | 可选说明（媒体项的上下文） |
| `decision` | 逐项判定：`approved` / `rejected`（用户决定后写入） |
| `note` | 逐项备注/驳回理由（可选） |

**状态机**：

```
pending_review（待审）
  → approved（全部项通过）
  → partially_rejected（部分项驳回）
  → rejected（全部项驳回）
```

- 状态由逐项判定**派生**（服务层在写入判定时计算），不是用户手选。
- 执行确认走 `acknowledgedAt`（master ack，队列释放点），不新增用户可见状态（沿 v1 APP 同款设计）。
- **返工路径**：被驳内容不原卡复活——master 修正后**新建一次提审**（`links` 预留字段承载新旧包关联）。保持一次性语义，无 re-open。

**逐项判定（用户，UI 弹窗）**：

- 点击待审条目 → 弹窗展示内容包清单；每项独立给出 通过/驳回 判定（可附备注）；**全部项都有判定才可提交**（半开状态禁止；服务层同样拒绝不完整判定）。
- 一次提交原子写入全部逐项判定 + 聚合状态 + `decidedAt`，然后经串行队列唤醒 master。
- 已决定条目再点击 → 只读弹窗（逐项判定结果 + 备注）。

## 3. 事件与唤醒语义（v2 增删）

- 订阅面：`review.decided`（用户逐项判定完成，master 不在场）+ `feedback.created`（worker 反馈）。`requirement.created` 随需求退役一并从词汇表移除；review 创建**无事件**（master 打包时即在场）。
- 串行队列与"处置即释放"沿 v1：同一时刻只处理一条；`review.decided` 唤醒 master 执行（发布通过项/重做驳回项）后 `acknowledge_review` 释放队列；`resolve_feedback` 释放反馈队列。
- 作者豁免/录入豁免机制不变（`exemptRecordedBy` 读订阅配置）；系统特权订阅（`trg-ops-panel`，不可停用/删除/修改）不变——订阅配置的事件词表更新后靠幂等播种的逐字段比对自动重播种到存量工作区。
- 唤醒投递位置不变：`trigger:trg-ops-panel` 一 key 一绑定会话（标准触发器会话模型），投递正文携带**逐项判定结果数组**。

## 4. 权限矩阵（v2）

| 动作 | 用户（UI） | master（工具） | worker（工具） |
| ---- | ---------- | -------------- | -------------- |
| 打包送审 | ❌ | ✅ create_review（author=master，items 必填） | ❌ |
| 逐项判定 | ✅ decideReview（UI 弹窗） | ❌（服务层拒绝） | ❌ |
| 确认执行（ack） | ❌ | ✅ acknowledge_review | ❌ |
| 提反馈 | ❌（对话转述，master 代录） | ✅ 代录（author=user）或自录 | ✅ 自录 |
| 读审核/反馈 | ✅ 全部 | ✅ 全部 | **仅自己提交的条目** |
| 分诊反馈 | ❌ | ✅ resolve_feedback | ❌ |
| 进度账本 | ✅ 只读 | ✅ 四动作 | ❌（不读不写） |

- 录入与来源拆分（author=来源 / recordedBy=经手人）机制不变，适用于反馈；review 恒 author=master、recordedBy=master。
- worker 可见性在数据/接口层过滤（按 author），不是 UI 隐藏。
- master 起草审核不唤醒自己（录入方在场）；用户判定唤醒 master；worker 反馈唤醒 master。

## 5. 数据模型与存储（v2）

**新表 `ops_panel_work_items`**（0012 迁移，承载 v2 的 feedback + review 两 kind）：

- 列沿 v1 工作项形态（workspace_key, id, kind, seq, title, body, author, recorded_by, status, note, wakeup_state, links, acknowledged_at, decided_at, created_at, updated_at）+ **`items`**（TEXT，JSON 数组——审核内容项与逐项判定；feedback 恒 NULL）。
- kind CHECK 收紧为 `('feedback','review')`；状态约束仍在应用层按 kind 校验（zod schema），SQL 只锁 kind/wakeup_state 词表。
- 编号：kind 前缀（REV/FBK）+ seq，workspace 内按 kind 递增不复用；存量 FBK 行 id 与 seq 原样搬迁（编号连续性，会话里可能引用过）。

**旧表 `ops_panel_entries` 整表归档（退役）**：

- 存量 `kind='requirement'` 与 `kind='approval'` 行**原样保留**（伪删除式可追溯；迁移不做行级改写，两轮发版事故的教训——不碰存量行的代价最小且最诚实）。
- 迁移把**存量 feedback 行**搬入新表（id/seq/时间戳原样；`in_flight` 归位 `pending`——唤醒未完成，升级后重派发），此后旧表零读零写。
- 读路径只查新表；旧表数据如需考古直接查库。旧表将来是否物理删除留待后续（schema 契约的只增基线届时一并审）。

**不选"重建旧表"的原因（备忘）**：`db:schema:check` 的 `assertAdditiveSchema` 拒绝 CHECK 约束变更（kind 词表扩 'review' 必须重建表改 CHECK），会卡只增契约；新表方案纯只增、旧表冻结、避开冻结迁移 SQL 的全部事故面。

- 唤醒队列状态机（none/pending/in_flight/released）与串行纪律沿 v1（同 workspace 至多一条 in_flight，重启挂载恢复 in_flight → pending）。
- 持久化要求不变：队列与条目状态落库（tasks-index.sqlite），重启不丢。

## 6. UI（v2）

- 三 tab：**进度**（置首默认，只读账本）/ **审核** / **反馈**。需求 tab 删除。
- 审核条目行：编号 + 主题 + 聚合状态 + 队列徽标；**点击弹窗**（不再是行内展开）：
  - 待审：内容包清单逐项渲染（text 内联文本；image 内联缩略图〔fileService.readMediaPreview，base64〕；video/audio/file 图标 + 路径 + "在右栏预览"〔复用 onOpenCodeViewer 的 image/media source〕+ caption）；每项 通过/驳回 判定控件 + 可选备注；底部总体备注 + 提交按钮（全部项已判定才可用）。
  - 已决定：只读弹窗（逐项判定结果 + 备注 + 聚合状态）。
- 反馈 tab：沿 v1 行内展开（代录角标、分诊备注只读展示）。
- 面板 UI 的主要使用者是用户（判定审核、看全部）；master/worker 经工具接口操作同一份数据。

### 6.1 远控承载（2026-12-08，P3 第三十七批）

- **远控面（Relay V2 云远控与 LAN 远控共用同一 web-remote shell）承载运营面板整页主视图**：侧栏「运营面板」入口在远控模式放开，手机/浏览器远控可读视图（进度/审核/反馈三 tab）并做审核逐项判定；`state:ops-panel` 广播刷新走既有 broadcast 通道（本就在远控白名单内）。
- 服务面前提：host 侧 `web-remote-replayable` attachment 通道白名单（`windowHostAttachmentRpcPolicy.ts`，fail-closed 设计）放行 `ops-panel` 通道——判定/读取与桌面同 actor 语义（`{role:"user"}`），无权限分叉。
- **已知限制**：审核弹窗媒体预览的非 base64 变体（`local-url` / `host-range-url` 指向桌面本机地址）在手机浏览器不可达，对应媒体项显示为图标 + 路径降级；图片主路径为 base64 内联（`fileService.readMediaPreview`，8 MiB 上限，RPC 可达）不受影响。

## 7. 工具面（v2）

ManageOpsPanel 同名双变体（master/worker 按会话身份二选一）：

- **master 动作面（10）**：`list` / `get` / `create_review` / `create_feedback` / `resolve_feedback` / `acknowledge_review` / `list_progress` / `append_progress` / `update_progress` / `delete_progress`
  - 移除：`create_requirement`、`create_approval`、`decide_requirement`（需求退役 + 审核对 master 无判定权）。
  - `create_review` 必填 title/body/items（items 逐项 kind+text|path+caption）；`acknowledge_review` 语义沿 v1 ack（判定已执行）。
- **worker 动作面（3）**：`list` / `get` / `create_feedback`（不变）。
- 逐项判定（decideReview）**不进工具面**——是用户 UI 专属动作（服务层拒绝 agent actor）。

## 8. 提示词契约（v2 新增，防漂移的软机制）

- **决策分级**（master dynamic section）：对外内容发布前必须送审；其余一切需要用户确认的决策（方向、方案、取舍）在会话里阻塞式询问；小事项自决。禁止把决策项包装成审核包投面板。
- **送审规则**（工具 description）：一次提审 = 一个待发布内容包；body 写清发布位置与批准/驳回的含义；用户可能离开会话数天后才判定，包内信息必须自足。
- **worker 侧**（worker prompt）：审核是 master 职权，worker 一切诉求走反馈入口。

## 9. MVP 验收标准（v2 修订）

1. master 打包一次含 文字 + 图片 的提审 → 审核列表出现该条 → 用户点击弹窗 → 逐项判定（文字通过、图片驳回 + 理由）→ 提交 → 聚合状态"部分驳回" → master 被唤醒，唤醒正文含逐项结果 → master acknowledge_review 释放队列。
2. 全部项通过 → 聚合状态"已通过"；全部驳回 → "已驳回"。
3. **串行性**：判定完成 + worker 反馈同时入队，第一条处置完成前第二条不唤醒 master。
4. **判定完整性**：弹窗未判定完全部项时提交不可用；服务层收到不完整判定集显式拒绝。
5. master 尝试用 create_review 提交非发布内容包（纯决策项）→ 由提示词契约约束（软机制，系统不语义判别——窄白名单 charter + 审计可见）；系统层拒绝的是 worker 的 create_review 与 master 的判定尝试。
6. **worker 可见性**：worker 读取接口只见自己提交的反馈；审核包（author=master）对 worker 不可见。
7. **订阅保护**：master/worker 尝试停用/删除/修改系统订阅被拒；事件词表更新（approval.decided → review.decided）后存量工作区靠幂等播种自动跟进。
8. **存量数据迁移**：升级后需求/审批旧条目不再出现在面板（旧表归档可查）；存量反馈条目与队列义务完整搬迁（含 in_flight 归位重派发）；FBK 编号连续。
9. 重启软件后，队列与全部条目状态持久不丢。

## 10. 非目标（本轮明确不做）

- 升格与追溯链 UI（`links` 字段承载新旧审核包关联的展示留后续）
- 发布门禁（未过审不可发布的机制强制）——待动作台账里程碑
- 运营侧审核智能体（文本 agent 复核腿）——待审核流程里程碑
- worker 直提审核包、审核包模板、批量判定、导出快照
- 与邮件通知、任务系统的打通（重大决策异步触达仍走"待办 + 邮件"设计，系统未实现）

## 11. 与现有系统的关系

- 复用触发器系统（系统特权订阅）、串行唤醒队列、tasks-index.sqlite；0012 迁移新增 `ops_panel_work_items` 表（纯只增，`db:schema:check` 基线随迁移更新）。
- 进度账本（`specs/progress-ledger.md`）不受本次重定位影响（progress_entries 表与四动作原样）。
- `AGENTS.md` 同步：「已知待改」中"重大决策改道审批面板"反转为"重大决策走会话（异步走邮件，未实现）"；安全与审核一节补审核面板落点；「未落地」"审核流程（ops-panel 在途）"措辞更新。
