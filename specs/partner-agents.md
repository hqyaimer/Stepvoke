# 合伙人制多管理节点（分管合伙人）— 设计正身

> 状态：**2026-12-13 讨论定稿；同日批 5 首阶段实现落地；同日二轮修订（§1.9~11：分管改成员天然身份、正式名「用户代理」、可见智能体勾选、会话过滤切换，§11 有修订注记）**（机制层全链：分管身份/路由、提示词因子化、agent_files 登记表、对账 scheduled 轮、设置页配置；**真机目验待办**）。首阶段未含（随后续切片）：场景 8 越级拦截的服务面执法（当前为提示词契约层）、场景 9 账本分域写（ops-panel actor 扩展）、§3 用户层脚手架的 /init 集成、viaPartner 看板标记。本文件是分管合伙人（用户级智能体）、提示词因子化、共享面文件登记与 master 对账机制的设计正身；动「分管 / 管理节点 / agent_files 登记表 / 对账」相关代码前先读本文件。

## 1. 背景与裁决锚点（2026-12-13 讨论原话）

多用户体系落地后（`specs/multi-user.md` 批 2），成员与项目主智能体直接对话，隐含「所有用户都是项目总管级」的假设。真实团队中用户角色是分管（管自己范围的人员），不是总管。经两轮讨论定稿为**合伙人制而非公司制**：

1. **「分管除了可见 worker 不同，其他行为与主智能体一致。主智能体直接跟 worker 打交道，分管也是。且分管的系统提示词是 master 的提示词 + 用户专属提示词。分管和主智能体之间非必要不沟通，靠文件来共享规则、记忆和进度。有必要时才沟通，不做信息转达。」**——管理节点复数化，每个分管就是一个域内的 master；协调退到文件层。
2. **「master 定期对账……只在多用户项目中自动开启」**——解决多管理节点下的信息不对等。
3. **「不完全信息对等对项目开发影响不大……开发新功能的过程中是会读文件的……一天触发一次完全够了，除非有特别重要的规则更新，那个时候直接手动同步」**——对账定位 = **定期消除盲区**，不是实时同步。
4. **「worker 文档也属于共享面，当然也要进视野」**——推翻初稿「对账仅订阅索引级」的收窄（对账视野 = 登记表全集，含 worker 原始文档；token 成本靠低频周期解决）。
5. **文件登记表**：「数据库表存储所有的规则、进度、知识库文件〔**只存文件相对路径**，不存内容〕，带创建者和修改者」「加个所有修改过的人，这样保证未来修改人也可见此文件，再加个可访问人字段，这样可以手动设置可访问人」「如果文件名或路径发生了变化，也应该更新条目」「提示词契约可以写明，只要没用文件工具进行处理，都需要手动注册」。
6. **「对账周期应该支持设置 cron，自定义时间和周期」**——取代初稿「攒批窗口 + 阈值」方案（定频投递不需要实时监听机器）。
7. **「可见性字段为空时，默认所有修改人都可见」**——可见性回落不 fail-closed。
8. **跳数经济学与「分管不做转发」**为讨论收敛结论：一跳有价值当且仅当中转方做了转发以外的事（拆解/聚合/裁决/持有语境）；任何纯转发的消息都应该绕过中转方。合伙人制从结构上消灭中转层。
9. **（同日二轮修订）「我不需要用户勾选，项目分管是除了机主以外每个用户必有的，不用勾选，真正要编辑勾选的是可见的agents（worker+master），如果给用户勾选了主智能体（通常不会），那么用户就会同时看见主智能体和用户代理。」**——分管不是配置态而是**成员天然身份**；机主可编辑的只有成员的**可见智能体**集合（缺省空 = 只见自己的用户代理）。
10. **（同日二轮修订，三定型）「我觉得创建用户时创建比较好，因为可以一次性完成创建流程更符合高内聚低耦合思想，只不过改为用户首次连接时激活，只有激活后用户、master和其他智能体在智能体列表中可见。」**——用户代理 = 分管的正式名（UI/对话层显示名），身份锚定 personId；**创建成员（含编辑白名单新增项目）时预建用户代理会话**（真会话持久化；未激活态由任务行 meta_json 的 partner 标志承载——CLI 既有 deferred 草稿态不落库、进程重启即失，承载不了跨重启的预建，否）；**首次连接（成员 attachment 建立即）激活**（翻激活标志 + 用户代理组物化）；激活前对用户/master/其他智能体（含机主侧栏）不可见；成员发消息路由**复用既有用户代理会话**（一人一项目恒一个）〔**已被 2026-12-17 用户裁决废止**：「成员行为与主用户完全一致，新建会话就是新建会话」——UA 组新建对话恒新建（specs/multi-user.md §8.2 裁决 4），见下方「路由复用」条目的取代注记〕。
11. **（同日二轮修订）「之前我说过做用户会话过滤，在项目名称右侧加一个切换按钮，切换显示所有会话和与他有关的对话（创建或对话过）……如果按钮放不下就在项目名称下面再加一行，把所有处理会话的按钮放过去」**——成员会话过滤（全部 / 与我相关）落在项目行；放不下则项目名下加一行承载会话操作按钮（正身 `specs/multi-user.md` §6.1，随本修订实现）。

## 2. 概念模型

- **管理节点（management node）**：master 与分管的统称。会话机制与 master 同构（沿用 2026-11-20 worker=master 级并行会话的既有事实：物化/唤醒/冷恢复同构，拥有 Agent/ManageWorkers/ManageTriggers 等管理工具面）。
- **分管合伙人（partner）**：绑定成员 person 的管理节点，UI/对话层正式名「**用户代理**」（2026-12-13 二轮裁决；显示名恒为「用户代理」，机主全量视图可拼成员名区分）。**每个非机主成员天然具有**（§1.9）——凡成员在其白名单项目内即为该项目分管，无需配置；机主可编辑的只有可见智能体集合。**域** = 其名下的 worker 集合；分管在域内行为与 master 完全一致（自主拆解、直派、验收、落账），域外只读共享面。
- **合伙人语义**：域内自治，全局与共享面裁决归 master / owner（项目注册、共享规则修改、跨域仲裁）。分管自我锚定行为「XX 域分管合伙人」，master 恒为「项目总管」（多节点项目下总管层的跨域兜底收窄为：无人认领的域 + 跨域整合 + 例外仲裁）。
- **人的不在场不阻塞组织**：分管是代理不是人类副部长，7×24 在场；master 有跨域事项直接找分管代理处理，只有超出域权限的事项才升级到人。这是合伙人制用在 agent 身上独有的红利（无「层层等批示」成本）。
- **worker 产权**：~~**创建即归属**——哪个管理节点创建的 worker 归哪个节点域；存量 worker 由机主在用户管理中划归~~（**2026-12-17 改判已被取代**：用户裁决「worker 不属于谁名下，不分编制，只有可访问的区别」——产权语义整体退役，`ownerId` 降级为**创建来源记账**〔只服务「自建条目自己可见」与端口缺席 fail-closed 回落，不进任何模型可见文案〕；成员对可访问集〔勾选集 ∪ 自建〕内的 worker 与 master **同权**——派发/管理皆同，见 §5，集外按「未授予」拒绝且拒因不出现产权措辞）。master **不保留**越级直派分管域 worker 的覆盖权（否则公司制从后门回来）；跨域需求走 §8 必要沟通。
- **人事权**：分管的创建/停用/划域在**机主的用户管理**配置（合伙人是老板找的，不是总管任命的）；master 不掌握分管人事。

## 3. 提示词因子化（六层）

按「职责 × 所有权」二维切分，不朴素拼接（master 提示词含「总管兜底一切」锚，纯拼接会让每个分管都以为自己是总管）：

| 层 | 内容 | 所有权 | 载体 |
| --- | --- | --- | --- |
| 机制基座 | 运行时系统提示、工具说明（寻址零耦合、T1/T2、唤醒模型） | 代码 | 运行时自带，所有会话一致，**不参与因子化** |
| 管理通用层 | 管理节点方法论：编制/分工/进度/验收/风险、状态文件纪律、worker 沟通规则、登记契约与对账义务 | 代码（产品契约） | 内置章程，master 与分管**同源加载** |
| 总管层 | 全局规划、跨域兜底、项目注册/共享规则守门、首席合伙人条款（不越级 + 对账义务 + 「清单是视野不是任务清单」） | 代码 | master 专属附则 |
| 域层 | 域边界（worker 清单）、域内自治声明、自我锚定行（「XX 域分管合伙人」）、必要沟通契约、防总管漂移条款（「你不是项目总管，全局与共享面裁决不归你」） | 代码模板 + 参数 | 分管会话装配时按 person 配置实例化 |
| 用户层 | 该用户的习惯/偏好/汇报口径 | 用户 | 项目内文件（`.stepvoke/agents/partners/<id>/user.md` 暂名），persons 条目存指针 |
| 项目惯例层 | 项目业务背景、共享规则内容本体 | 项目 | 项目 AGENTS.md（本就全会话可见，天然属共享面） |

- **加载组合**：master = 基座 + 通用层 + 总管层 + 项目惯例；分管 = 基座 + 通用层 + 域层 + 用户层 + 项目惯例。总管层与域层**互斥加载**，结构上杜绝「人人都是总管」。
- **拼接顺序**沿用 `docs/init-flow.md` 的「个体在前、全局在后」既有纪律；worker 四段拼接（define.md + agents.md + 预定义提示词 + 项目 AGENTS.md）**不动**。
- **单 master 项目**：加载结果与现状等价（通用层 + 总管层），零回归校验点。
- **防漂移双向条款**：分管章程明写不越共享面裁决；master 章程（多节点项目）明写不越域微操——两份条款互为镜像。
- **/init 职责调整**：项目 AGENTS.md 从「master 角色定位载体」改为「**项目章程**」（共享面入口：项目定位、域列表、协作约定、共享规则索引）；master 角色定位移到代码侧章程。**存量读兼容**：AGENTS.md 里已有的 master 定位段落对 master 继续生效（不迁移存量文件），分管不受影响。

## 4. 文件布局与守门人

判据一句话（写进通用层章程）：**「这条信息另一个域明天要用吗？」用 = 共享面；只有自己域消化 = 私有面，但索引必须挂出来。** 「谁写的」不作为划线依据。

```
<项目根>/
  AGENTS.md                    # 共享：项目章程（所有会话可见）
  .stepvoke/
    triggers/                  # 共享：注册表项目级（订阅者=创建者，现规则不动）
    agents/
      workers.json             # 共享：编制唯一事实源；条目 additive 域归属字段
      master/                  # master 状态目录（现状不动）
      partners/<partnerId>/    # 分管状态目录（脚手架与 master 同构：agents.md/plan/knowledge/tmp）
      shared/
        rules.md               # 共享：共享规则（修改需 master/owner 裁决；分管提案、master 落笔）
        coord/                 # 共享：跨域协调文件（请求/决议/对账注记）
        reconcile-state.json   # 对账水位（§7）
      workers/<workerId>/      # worker 状态目录（现状不动；define.md 归属节点独占维护）
```

- **worker 文档属共享面**（用户裁决 §1.4）：全部登记、进对账视野；域隔离不靠面硬划分，靠登记表可见性字段（§6）承担。
- **守门人表**（写权裁决，防各自改飞）：

| 共享面 | 守门人 |
| --- | --- |
| 项目注册、全局设置 | owner / master 独占 |
| 共享规则 rules.md | master 裁决（分管提案、master 落笔） |
| 进度账本 | **分域写**——各管理节点写自己域的节，master 整合（修订 `specs/progress-ledger.md` §3/§5 的「master 独占」裁决，随本 spec 实现落地） |
| workers.json | 各节点按域写自己条目（同一 CLI 进程内串行，无并发问题） |
| 协调文件 | 谁发起谁写，决议双方确认 |

- **诚实边界**：域内文件对其它节点物理可读（同盘），隔离 = 提示词契约 + UI 读面过滤 + 登记表可见性字段（防误触非安全边界，沿 §5.3 语义）；真隔离随未来隔离环境（§6.6）落地。

## 5. 管理节点编制与会话路由

- **分管 = 成员天然身份**（2026-12-13 二轮裁决，取代初稿「persons 条目 additive 角色、编制可选缺省直连」）：凡非机主成员，在其白名单项目内恒为分管（用户代理），无需勾选；owner 恒直连 master（机主零回归底线）。persons 条目不加任何分管字段。
- **用户代理预建与激活**（2026-12-13 三定，取代同日「连接时创建」初稿）：**创建成员/编辑白名单新增项目时**，设置页经伙伴目录服务为每个白名单项目预建该成员的用户代理会话（真会话，partner 身份随行；未激活态 = 任务行 meta_json `partnerActivated=false`，预建即翻 `partnerPersonId` 章——CLI 既有 deferred 草稿态只活在进程内存不落库，承载不了跨重启预建，否）；**首次连接激活**（成员 attachment 装配点：先对白名单逐项目**幂等 ensure** 再 `activateMemberPartners`：翻激活标志 + 确定性任务组 `stepvoke-partner-<projectId>-<personId>` 物化，syncer 首见准入同款镜像）；激活前用户/master/其他智能体（含机主侧栏）都不可见。会话身份锚定 personId，一人一项目恒一个。
  - **连接时收敛（2026-12-13 真机回归修订）**：预建是机主操作路径，注册表**先于本功能存在**的存量成员与预建失败的缺行没有用户代理行，只翻标志的激活对 0 行静默空转（成员侧栏恒「暂无智能体」）。因此成员连接装配点改为 **ensure→激活同连接串行收敛**：ensure 幂等查重（已有即跳过，正常路径零额外代价），缺行才补建（含 projectId 兜底解析——激活分支依赖任务行上的 projectId，预建调用方只带 path，由目录服务按项目树 root 反查补齐带进 createSession；镜像异步落库以行在场轮询〔6s 上限〕收敛后再盖章，超时由 summary.partner 事实补章 + 下次连接兜底）。首连收敛含 CLI 运行时拉起（每缺行白名单项目一次），组在该轮完成后可见。
  - **CLI 会话空态自愈（2026-12-14 真机回归修订）**：CLI 只在**首条用户输入**时落库会话行（`persistSession(input)`，titleSource first_input），预建空会话纯运行时内存——CLI 重启即丢，成员点开报 Session not found。ensure 幂等命中时探测 CLI 会话在场性（两步：显式 sessionIds 只读持久化身份无上限 + 运行时合并视图〔持久库限 50 + 内存态无上限〕），缺席则以同一 taskId 重建内存会话（不带 projectId——prepareSessionCreation 会重分配 id；成员首条消息即持久化，此后不再触发重建）。
  - **创建即持久化（2026-12-14 回归十一修订，用户裁决「跟其他 agent 完全同步、不需要连接时检测」）**：partner 会话在 CLI createSession 时刻**立即落空会话行**（占位空标题 titleSource=default、不发 first_input 标题事件——占位落库跳过标题事件，真实首条消息因 sessionPersisted 短路首发落库，标题此后由后台 LLM title 生成接管）。此后会话实体与其他 agent 同口径：行持久 + 冷恢复即用，CLI 重启不再丢失，**连接时探测退化为毫秒级命中**（保留作自愈/存量兜底，不再有重建延迟）；连接链剩余职责 = 首连激活（三定裁决：未激活全侧栏不可见）+ 幂等收敛。
  - **组成员关系补洞（2026-12-14 回归十二修订）**：任务组准入账本（`task_group_admissions`）的删除事实会 DELETE 成员关系并留 `user_organized` 墓碑（markOrganized），而 placement 只在 `creation_id === null` 时生效——账本已有锚点的确定性伙伴组准入（激活链 `partner-activate:*` / syncer `partner-session:*`）对**成员关系丢失**（删除后恢复、账本/成员关系不一致）无能为力，任务落进"未分组"（成员侧未分组桶还把它当相关会话渲染，机主侧同样错组）。修复 = admit placement 增 `repairMembership` 补洞语义：**仅当任务无组时补挂确定性组**，任务已在任何组（含用户手动移出）时绝不覆盖——伙伴组归属是 meta 派生的系统事实而非用户整理态，补洞不违背「用户移出不回吸」原则；两个 partner 准入点（激活链 + syncer）同批开启。存量受害行（回归十预热误删后手工恢复的「你好」会话）已随修复对线上库一次性补挂。
  - **首发台账 FK 纪律（2026-12-14 真机回归七修订）**：重建的会话 record 自称 `persistence: "immediate"`（CLI createSession 缺省）但库里没有行——`admitInputCommand` 的 session_input 台账插入撞 `session(id)` 外键，成员首发报 `fault.command.executionFailed`。修复 = 台账写入口按 **runtime 真实持久化标志**（`isSessionPersisted()`）判守卫：runtime 在场但未落库（deferred 草稿 / 重建记录）一律先过 `ensureSessionPersistedForExternalActivity` 统一首发持久化边界再写台账；已落库会话零改动。
  - **CLI facts 直落与残行修复（2026-12-14 真机回归修订，取代上行轮询语义）**：草稿预留行的 `provider/cli_created_at` 只随 CLI facts 同步补齐，而 facts 经 sessions-index 订阅流动——成员连接时该订阅不保证活跃，行停留草稿态会被 `readTasks` 的 `provider=? AND cli_created_at IS NOT NULL` 过滤**整个排除**（任务进不了成员侧栏树，组恒空；侧栏数据源 = `project.readTree` 的 `tree.tasks`，即 `readTasks` 投影）。因此 ensure 在 createSession 返回后**直落 CLI facts**（快照在手，映射照 task-facts ingest：mode default + STEPVOKE_AGENT_PROVIDER）；幂等命中时对 facts 缺失的存量残行补齐（时间退化为当前时刻）。同批：applyCliFacts 预留行分支整包替换 meta_json 前保留 host 管理侧 partner 字段、`listPartnerTaskRows` 按 `meta.partnerPersonId` 精判 + `created_at` 升序（修复「新成员 ensure 查到别人的会话误跳过」与「facts 覆盖打掉激活章 → 复制第二个会话」两处真机回归）；成员侧栏过滤按钮补进智能体页头部（此前只有列表页项目行一处，进入项目后头部缺失）。
- **路由复用（已被 2026-12-17 用户裁决废止）**：~~成员发消息不再「每次 createSession 注入身份新建」，连接门面先查该成员在该项目的既有用户代理会话——找到即重定向复用~~。**改判**：UA 组新建对话**恒新建**（目录服务 createMemberPartnerSession：cwd=成员环境 + agentIdentity=partner + 四章同盖〔归属/激活/创建者台账，无 workerId〕；与机主 master 组新建对话同构，「成员行为与主用户完全一致，新建会话就是新建会话」）。复用让新消息静默落旧 UA 会话被用户二次纠正（worker 恒新建同款裁决逻辑）；预建链保留作成员首个 UA 会话，既有 UA 会话点击续聊照常（resolveSendTarget 直投）。
- **可见智能体**（机主人事权落点）：设置页用户管理按成员 × 其可访问项目勾选可见 agents（master + worker 清单；**缺省空 = 只见自己的用户代理**）；勾了 master 的成员同时看见 master 与用户代理。可见性作用于成员侧栏树与会话列表（过滤在 host 投影层，沿 `specs/multi-user.md` §5.6 的包装通道执法）。**机制面传导（2026-12-14 用户裁决「用户代理也该不可见没勾选的 worker……照理说不应该能沟通」）**：勾选集同样约束用户代理的 ContactAgent 派发——member 来源的 worker 目标必须在「勾选集 ∪ 本人自建（ownerId 仅创建来源记账，2026-12-17 去产权改判）」内，ContactAgent dispatch 执行体**寻址前拒绝**（不给未勾选目标建会话；每派发现查设置即时生效，无会话快照陈旧）；显式 sessionId 续聊按目标会话真实身份判定（防错配绕过），其他成员的用户代理会话恒拒；master 恒可达（必要沟通契约）。**拒因不引导改道 master**（同日追加裁决：用户代理本身即管理节点——master 的有效提示词它已具备，无需转 master；且 master 本身也可不被勾选）——只陈述不可达事实。~~提示词域清单仍只列名册自有~~（已随下述改判退役）。**名单裁剪（2026-12-16 用户裁决「那也加吧」→ **2026-12-17 改判「名册改为工具获取」**）**：~~枚举面全面按可见集收敛——`partnerRosterScope` 反向请求注入 CLI，Agent 工具名册投影与提示词域清单双重过滤~~。**改判**：注入式名单整个退役（用户裁决「上下文太冗余，且名册变动会出现认知混乱」——真机实锤：UA 先按注入清单误报编制再改口）——①**Agent 工具名册投影退役**：全部会话（master/分管/worker）的 listing 只含一次性 subagent 类型；②**ManageWorkers 新增 `list` 动作** = 名册唯一读取面（master 全量 active；分管会话按「勾选集 ∪ 自建」裁剪——`partnerRosterScope` 端口反查，端口缺席回落 ownerId 过滤：**枚举面 fail-closed**，基础设施故障宁少给不泄露，比触达面的 fail-open 更严）；③~~提示词域清单保留~~（**同日二次改判退役**：名册一律不注入上下文，`partner-prompt.ts` 域层只承载**可访问集语义**——可访问集 = list 动作返回值 = 勾选集 ∪ 自建，不再列举条目，消除「我的编制 vs master 的编制」二分与快照陈旧）；④触达执法不变（ContactAgent 派发寻址前拒绝）；⑤**写面放宽（2026-12-17 去产权改判）**：ManageWorkers update/set_status 从「仅自建」放宽为**可访问集**——集内与 master 同权（派发/管理皆同），集外按「未授予」拒绝（拒因不出现产权措辞，不引导改道）。master 侧同步：协作段提示词与 ManageWorkers 描述改指 list 动作（不再引用 system-reminder 清单）。**授权面收敛（2026-12-16）**：设置页可见智能体勾选面不再提供 master（职责与用户代理重叠，用户裁决；存量 "master" 哨兵读兼容，编辑弹窗种子过滤——保存即自然清洗）。**批 4 语义升级（2026-12-15）**：勾选可见 = 成员可与该 worker 开**成员私有会话**（cwd=成员环境，同人同 worker 永久复用，`specs/multi-user.md` §8.2 路径 B）；worker 的 owner 侧共享会话成员不可入（会话按用户隔离，`specs/multi-user.md` §3.3——成员对共享会话只读围观）。
- **分管会话**：管理节点级会话，物化/唤醒/冷恢复与 master 同构；成员页对话路由到自己的用户代理会话（成员不接触项目会话拓扑与寻址）。**批 4 增补（2026-12-15）**：用户代理会话 cwd = **成员环境**（受管 worktree，`specs/multi-user.md` §8.2）；存量预建会话（cwd=主目录）在批 4 生效后首连激活时**一律重建**——新空会话（cwd=成员环境）接管路由复用，旧会话只读归档不再接收新消息（0.0.7 未发版、存量皆为测试数据，隔离语义优先；重建挂在既有 ensure→激活收敛链上，CLI 侧持久化/落章语义照旧）。
- **消息归属**：经分管发出的消息 `senderUserId` = 用户 personId + `viaPartner` additive 标记（发起人是人，代理是通道）；看板 user 泳道按 userId 分裂的既有设计不变；工具轮级审计沿用 `requesterUserId` 链。**跨会话投递身份（2026-12-14 回归九修订）**：用户代理经 ContactAgent 派发/联络以 **`senderKind: "partner"`** 身份进接收方 `<system-status>`（senderId = 成员 personId，senderName = 「用户代理-<名>」）——additive 词表（SYSTEM_STATUS_SENDERS / dispatch wire senderKind / originMeta.sender 三处同步），UI 渲染「用户代理」徽章（此前误标 master，worker 侧块头显示「主智能体」失真）；内部回复登记（AgentContactSide.kind）与待回复台账快照同步加宽 partner，回复注入按 master 同构结算（receiver 身份出票）。**草稿预热互斥（2026-12-14 回归十修订）**：成员角色的 composer 草稿预热（useDraftSessionPrewarm）必须关闭——其纯 createSession 会被路由复用重定向到真实用户代理会话，预热钩子的换代清理（deleteSession）会把成员真实对话连历史一起删掉；成员的 createSession 经重定向零延迟，预热本就无价值。
- **worker 读写面校验**：分管只读自己域 + 共享面（读面过滤），只写自己域条目（写面域校验）；owner/master 全量。防误触非安全边界，执法面在服务层。
- **可见树**：成员侧栏 = 自己的用户代理 + 可见智能体（勾选集）+ 会话过滤（`specs/multi-user.md` §6.1：全部 / 与我相关）；机主 = 全量（现状）。**未分组桶对成员恒收敛**（2026-12-14 用户裁决）——未分组是机主组织态残留桶，成员未勾选任何可见智能体时其他人的会话不该出现：组内会话由 host scoping 按可见组收敛，未分组桶只保留本人相关会话（relatedUserIds），空桶不渲染。用户代理组视觉 = 紫色圆 + 人形图标（`groupAvatarIcon`，与主智能体/worker 的机器人图标区分；颜色由 ensurePartnerGroup 幂等同步）。
- **命名（2026-12-14 用户裁决）**：DB 组标题存「用户代理-<成员名>」给机主侧分辨多成员；**成员本人视图覆盖为「用户代理」**（UI 层按观看者 personId 命中组 id 尾部编码判自有，`getTaskGroupDisplayTitle` 统一覆盖侧栏组头 / 吸顶头 / 拖拽浮层 / 对话发起选择器四处）。格式演进（旧「用户代理（名）」）随每次成员连接在 activateMemberPartners 里幂等同步收敛（已激活行也走 ensurePartnerGroup，不再只在首次激活物化一次）。组是身份锚定投影：重命名/改色/解散入口对用户代理组收起（同步会回写，暴露入口只会制造静默回退）。
- **首连空会话（2026-12-14 用户裁决）**：成员首连侧栏的用户代理组是**空组**——预建占位会话（尚无用户输入）不渲染会话行；成员经组头「新建对话」进入会话（2026-12-17 起恒新建：目录服务建新 UA 会话 + 创建者台账章即时可见；预建占位会话仍待其首条输入——若成员先在预建会话发言〔点击既有行〕则以真实标题出现）。机主视图不受影响（预建行照常可见）。
- **成员页草稿不重建 bridge（2026-12-14 回归十二修订）**：远控壳（web-remote-replayable）的草稿意图原本只能在 Root 挂载时消费——成员每点一次侧栏「新建会话」都被迫走 `openProjectDraft` 重建 workspace bridge（新 bridgeSessionId）并整树重挂（Root key = bridgeSessionId），全部服务订阅重建 + 全套通道注册/read 重放（实测一次点击 ~24 次 task-groups.read），侧栏肉眼可见地闪一下。修复两层：①`useRootPlatformEffects` 把 initialTaskDraft 消费从「仅挂载」扩成**增量消费**（同引用跳过，新引用 = 壳层投递，与挂载路径同一 startDraftInWorkspace 归宿）；②web 壳 `openProjectDraft` 对「当前就绪的本地 bridge + 带 projectId 的本地草稿」**复用 bridge 直接再渲染**，草稿意图经增量消费落到已挂载 Root。守卫从紧：跨工作区派发（targetWorkspace）、远程 hostId、bridge 降级/已失效、无 projectId 的独立草稿目录路径一律保持重建路径（手机 Relay V2 流程零改动）。

## 6. 文件登记表（agent_files）

**动机**：①对账的查询面（diff 自带「谁改的」，信息不对等在登记粒度解决）；②未来**用户隔离环境**（分布式/容器化）的分发投影——某用户的环境只拉取「可见人包含该用户」的文件，形成强隔离。**只存相对路径，不存内容**——它是目录（manifest），不是存储；「登记表是目录不是门禁」，将来「只允许下载已授权文件」的强制力在分发服务层，表只负责让这件事可计算。与 `project_env_vars`（0013）同构：中央库、项目键隔离、内容在别处。

```sql
agent_files
─ project_id          项目
─ rel_path            项目根相对路径（AGENTS.md + .stepvoke/** 范围内；不扫全仓库）
─ kind                rules / coord / knowledge / index / status / other
─ domain              归属域（分管 personId；共享面为空）——元数据 + 对账汇总口径
─ creator             创建人（用户 personId + 写入者身份）
─ modifiers           全部历史修改人（子表：file_id + personId + 写入者身份 + 时间）
─ allowed_users       可访问人（手动设置；JSON 数组）
─ created_at / updated_at
─ content_hash / size / mtime   （差量同步准备）
─ status              active / deleted（墓碑，同步时传播删除）
```

**可见性口径**（当前阶段 = 提示词契约与登记口径，单盘世界物理可读不变；未来隔离环境按此投影下载集合）：

> **可见人 = 创建人 ∪ 全部历史修改人 ∪ allowed_users；allowed_users 为空时，默认全部修改人可见**（用户裁决，回落不 fail-closed）。修改人可见性是「保证」（贡献者不因他人后续手动设置而丢失访问）；隔离环境落地时 owner/master 环境的取用口径随该版本裁决（allowed_users 已保留显式授权的扩展余地）。

**登记覆盖三层**（对应「命令创建可能漏登记」）：

1. **工具面自动登记**（主路径）：文件写工具 post-hook 落表，作者来自轮级身份（批 1 的 `requesterUserId` + 会话身份已在 `ToolExecutionContext`，无需提示词自觉）；
2. **提示词契约**（旁路）：**「凡未走文件工具的处理（bash 重定向、mv、脚本写），都必须手动登记/更新条目」**（用户裁决原话）——管理通用层章程承载；配套受管工具 `ManageAgentFiles`（list / register / update-status，实现面概览见 §11）；
3. **对账自愈**（兜底）：对账轮做实际文件 vs 登记表的差 scan，未登记的实际变更补登记 + 记违规注记。

**路径变更**：走文件工具的改名/移动 → hook **原条目更新 `rel_path`**（条目 id 与修改历史不断，用户裁决「文件名或路径发生变化也应更新条目」）；命令行改名漏网 → 对账自愈按 `content_hash` 配对识别为改名（保历史），配不上按「旧墓碑 + 新条目」处理。删除 → 墓碑。

**启用与回填**：登记表随合伙制启用（项目首个分管配置时一次 backfill 扫描登记存量）；单 master 项目不启用，零变化。

## 7. 对账机制（master 定期消除盲区）

**定位**：定期消除盲区（用户裁决 §1.3），不是实时同步；不做信息转达，不产生指令。

> **2026-12-26 追加裁决**（0.0.8 收尾批后）：①**触发器展示名「多用户进度巡检」**——原「对账」
> 用户不可读（用户裁决）；机制名对账轮保留为内部词汇，README / 唤醒正文 / `/sync` 正文 /
> 设置页标签随新名改写，存量合伙制项目靠幂等 name 比对自动重播种改名。②**播种真门控**——
> 本节「单 master 项目不挂，零变化」自本日起为真实现（此前实现为「非合伙制播种无 schedule
> 在册条目」的在册不调度设计，条目只造触发器文件夹噪音）；非合伙制项目经新平台通道
> `removeSystemSubscription` 幂等移除条目（system 条目正常途径删不掉，与退役修剪共用
> removeSystemSubscriptionEntry 实现）；移除不写审计（appendAudit 会重建已删的 `<id>/` 目录，
> 同 trg-ops-panel 教训）。

- **启用条件**：合伙制项目（≥1 非机主成员可访问，2026-12-13 二轮裁决后按成员白名单判定，不再有分管配置表）自动启用；单 master 项目不挂，零变化。
- **周期设置**：项目设置内可调（仅合伙制项目显示该分区），**支持 cron 表达式自定义时间与周期**（触发器引擎 scheduled 模式同款 cron/interval 两形态），默认每日 04:00；可设「仅手动」关闭定时。
- **手动同步**：`/sync` 命令（暂名，/init 同款交互）——机主或任一管理节点会话内立即执行同一套对账例程；覆盖「特别重要的规则更新」场景（用户裁决），master 自己得知规则变更时也可主动跑。
- **对账轮固定流程**（写进总管层章程，防自由发挥）：
  1. 查登记表 `updated_at > 水位` 的 diff（变更清单自带谁改的）；
  2. 自愈扫描：实际文件 vs 登记表，抓漏补登、hash 配对改名（§6）；
  3. master 自主裁量阅读（看清单浅读、重点深读）——**「清单是视野，不是任务清单」：diff 只用来消除盲区与发现冲突（域间矛盾、规则违背、整合风险），不得因看到域内细节就越级指挥**（防微操护栏是这条契约，不是视野范围——worker 文档全量入视野后尤其重要）；
  4. 写对账注记到 `shared/coord/`、更新水位（`reconcile-state.json`：上次对账时间即可，diff 靠登记表 `updated_at` 查询；水位文件损坏直接全量重扫兜底）。
- **实现挂点**：触发器引擎 scheduled 系统订阅（系统特权订阅先例 = ops-panel `review.decided`；scheduled 模式「到点跑一趟即走、不占常驻配额」与本对账低频特征吻合）。唤醒轮是 master 的普通会话轮，T1/T2 压缩照常管；仅被触发时启动的模型不变，无常驻 LLM 成本。
- **后置**：分管侧对账（各节点自持水位）随隔离环境版本再议；v1 仅 master。

## 8. 必要沟通契约（非必要不沟通）

消息是异常通道，文件是常态通道。**必要 = 仅以下四类**（枚举进通用层章程，防漂移成「有事就喊」或「信息隐瞒」两个极端）：

1. 跨域依赖冲突（互相等对方产出、抢同一资源/账号/预算）；
2. 需要项目级裁决（修改共享规则、验收标准争议、对外口径）；
3. 风险/事故影响全局；
4. 整合交付需要对方域产出。

**机制分层**：先写协调文件（异步、留痕、对方空闲时消费）→ 阻塞时才 `ContactAgent` 定向唤醒（定向补答自动销账、待回复台账，现成机制）。master 与分管互为对等协商方，互不下指令（域内事务）；项目级裁决需求提交 master，master 不能裁决的升级 owner。

## 9. 与既有正身的关系

| 正身 | 关系 |
| --- | --- |
| `specs/progress-ledger.md` | 「master 独占」→「分域写 + master 整合视图」（本 spec 落地时修订其 §3/§5；已在该文件加规划注记） |
| `specs/multi-user.md` | §5.7 挂接分管（persons 扩展、路由、归属）；成员体系/白名单/principal 链原样复用 |
| `docs/init-flow.md` | AGENTS.md 项目章程化 + /init 职责调整（该文件已加规划节；存量读兼容见本 spec §3） |
| `specs/message-flow-board.md` | 泳道按 userId 分裂不变；`viaPartner` 标记 additive，派生版本视实现需要再议 |
| 批 3（桌面客户端连接 + 参与者落库） | 参与者落库口径需含分管通道；审核面板按域路由（归属域标注、路由对应成员）随批 3 |
| 批 4（worktree 环境隔离） | **2026-12-15 用户裁决按「按人」落地**（每成员每项目一个 worktree；分管=成员天然身份下按人即按域，无额外配置面）——正身 `specs/multi-user.md` §8.2 七条裁决；用户代理 cwd=成员环境、存量会话首连激活一律重建（本文件 §5）；成员对可见 worker 走成员私有会话（合并面不变，master 仍只收 `stepvoke-u-<personId>` 一条分支） |
| 触发器系统 | scheduled 系统订阅挂 §7；订阅者=创建者规则对分管原样适用 |

## 10. 验收场景（起草，实现时细化）

1. **单 master 零回归**：无分管配置的项目无对账订阅、无登记表写入、master 提示词加载与现状等价。
2. **成员连接与用户代理**：机主创建成员（勾白名单）即预建各项目用户代理（deferred，全侧栏不可见）→ 成员首次连接进入项目 → 激活转正，侧栏出现用户代理组，可直接发消息（路由复用同一会话）；侧栏 = 用户代理 + 可见智能体勾选集（缺省只见用户代理；勾 master 的成员同时见 master）+ 会话过滤（全部 / 与我相关）；owner 页对未激活代理不可见、激活后可见。
3. **对账定时轮**：cron 到点唤醒 master → diff 清单 + 自愈扫描 → 对账注记落 `shared/coord/`、水位推进；周期改动即时生效；「仅手动」关掉定时。
4. **手动同步**：`/sync` 立即执行同一例程；分管域内重要规则变更后 master 手动同步即知。
5. **登记三层覆盖**：文件工具写入自动登记（作者=轮级身份）；bash 写入漏登 → 下一轮对账自愈补登 + 违规注记；命令行改名 → hash 配对保历史。
6. **可见性口径**：allowed_users 空 → 全部修改人可见；设置后按并集扩展；墓碑传播。
7. **必要沟通**：跨域依赖冲突走协调文件；阻塞场景 ContactAgent 定向唤醒；域内事务零消息。
8. **越级拦截**：master 直派分管域 worker 被契约与服务面拒绝（防误触）。
9. **账本分域**：分管落自己域账本节，master 看到整合视图；软删/编号规则不变。

## 11. 实现落点（概览，实现里程碑再拆任务）

> **2026-12-13 批 5 首阶段落地注记**（实现与本节概览的裁决偏差，均为沿既有血泪教训的修正）：
> ①分管配置**不嵌** persons 条目（person schema `.strict()` 会让旧实例拒掉整条人；顶层键旧实例
> 只静默剥离）。首版顶层键 `lanRemoteControlPartners`（presence 即分管）**同日二轮修订作废**
> ——分管改成员天然身份后无「存在性」可配，改用顶层键 `lanRemoteControlMemberVisibleAgents`
> （personId → 项目主目录 path → 可见智能体 id 数组，"master" 哨兵 + worker id；缺省空 = 只见
> 用户代理），批 5 全程未提交无迁移负担；②分管身份不走 workerIdentity 联合 widening——
> 分管会话 workerIdentity 恒缺席（管理节点工具面门天然点亮）+ 平行 `partnerIdentity`
> 字段（会话存储复用 worker_identity 列按 shape 判别，列不动）。

**已落地（2026-12-13，含二轮修订回改）**：
- AppSettings：顶层键 `lanRemoteControlMemberVisibleAgents` + `agentReconcileSchedules`（objectSchema/patchSchema 双声明；设置页用户管理块编辑弹窗改「可见智能体」勾选（成员 × 可访问项目 × master/worker 清单）+ 对账周期分区，onDidUpdate 桥即时重播种）。
- 用户代理预建与激活：创建成员/编辑白名单同批预建（真会话 + 任务行 meta_json partner 标志门控，未激活全侧栏不可见）；首次连接（attachment 装配）激活翻标志 + 确定性组 `stepvoke-partner-<projectId>-<personId>` 物化（repository `ensurePartnerGroup` + syncer `admitPartnerSessionTask` 首见准入，worker 组镜像）；sessions-index additive `partner` 身份（live 投影 + 冷种子）为 meta 章来源；路由改复用（找到既有 partner 会话重定向，不再重复新建）；会话参与台账 = meta_json `relatedUserIds`（scope sendText/createSession 挂钩记账，成员「与我相关」过滤数据面）。路由 `resolvePartnerSessionIdentity` 改按成员身份现查（凡非机主成员即分管，不再查配置表）。
- 中央库：`agent_files` + `agent_file_modifiers`（0015 迁移）+ AgentFilesRepo/AgentFilesService（登记/墓碑/改名 hash 配对/可见性并集读面/对账机械步骤/reconcile-state.json 水位/启用回填）+ purge 清桶挂钩 + migrateApplicationStorage 屏障。
- 协议与工具面：`agentFiles/*` 六方法反向请求族（表驱动分发）+ `ManageAgentFiles` 工具（登记契约入工具描述）+ core handler（actor = requesterUserId 链 + partnerIdentity 域派生）+ 端口转发三处抄写清单 + **文件写 hook（①层主路径已接）**：Write/Edit 落盘成功 fire-and-forget 登记（`agent-files-hook.ts`，范围过滤 + 轮级身份作者，失败静默由对账自愈兜底）。
- 分管会话：`agentIdentity` wire 联合（session/create + v4 createSession payload）→ createRecord partner 分支 → runtimeConfig.partnerIdentity → core config → 冷恢复 resume 分流 → **提示词因子化**（collaboration section 拆层：总管层引言/域层引言互斥 + 管理通用层同源；`partner-prompt.ts` 域层+用户层个体槽位）→ workers.json `ownerId` 创建来源记账（additive 不升版；2026-12-17 去产权改判）+ ManageWorkers 可访问集校验（写面 = 勾选集 ∪ 自建，集外按「未授予」拒绝）。
- 路由：连接门面 `resolvePartnerSessionIdentity`（host 按 AppSettings 现查注入成员连接 createSession；owner 恒不注入）。
- 对账轮：system 型条目 additive `schedule`（不升版）+ `scheduleOf`/`onScheduleFire` system 分支 + `syncAgentReconcileSubscriptions` 播种（合伙制项目幂等播种、周期改动即时生效、启用回填挂钩）+ `systemScheduleFire` 唤醒正文渲染（无 diff 静默跳过）+ `/sync` 内置命令。**投递会话策略改判（2026-12-21 用户裁决「改为每次都是新会话」）**：对账轮不走触发器绑定会话复用——`dispatchSystemSubscriptionWakeup` additive `newSessionPerDelivery`（对账轮传 true：绑定表不读不写、不写回 sessionBindings，每次有 diff 都新建一条 master 会话，一次一议不续聊旧轮次；合成 schedule 事件携带触发时刻摘要供侧栏区分）；面板订阅（approval/review/feedback）不受影响仍绑定复用（触发器文件夹即处理台账）。无 diff 仍静默跳过（连会话都不建）。**周期输入交互（2026-12-21 用户裁决「失去焦点时才保存」）**：`ReconcileScheduleControl` 的 cron/间隔输入框**非受控输入**（终版形态，同分区 PortInput 同规）——失焦/回车校验提交（合法落盘、越界/清空回退已提交值）。演进四步，全部真机/CDP 实盘定位：①初版受控值 + 逐键提交——有效性门丢弃越界中间态（打了不动）、逐键落盘往返回灌吞键、逐键触发订阅重播种；②受控草稿态——回灌 effect 挂上失焦引发的 state 变化，IPC 往返完成前用旧已提交值冲掉草稿（「失焦瞬间变回原值」）；③提交改读 DOM 真值——React 在输入法组字期间抑制 onChange（事件 `isComposing`），草稿落后于输入框真实内容，按草稿提交把旧值写回盘（日志实锤：提交携带旧值）；④**真机截图实锤终局**：用户输入 "2" 未失焦即弹回 "24"——受控值在任何一次父级重渲染都会覆盖「onChange 未触发的输入」（组字/漏发事件）留下的 DOM 内容，受控路线结构性不可修。终版：**uncontrolled + ref**——DOM 即编辑期唯一事实源（重渲染永不触碰输入框）；已提交值变化只在**未聚焦**时同步 DOM（聚焦中绝不打断输入）；失焦/回车提交 `event.currentTarget.value`（回车加 `isComposing` 守卫：组字中的回车是确认组字不是提交）。**间隔下限放开 15→1（同日用户实测实锤：输 240 可以、输 2 不行，四轮「输入 bug」实为 schema `intervalMinutes` 最小 15 的越界回退）**：无 diff 到点静默跳过不唤醒 master，短周期空转零成本，测试期需要分钟级间隔；上限 10080（7 天）不变；非法回退从静默改 **toast 告知**（`reconcile.intervalInvalid`）——静默回退正是四轮误判的根源。**最近同步时间 + 页面拆分（同日用户裁决「设置页项目同步那里要显示最近一次同步时间；用户管理拆出单独一页叫多用户协同，对账周期单独一块」）**：①UI `ReconcileScheduleCard`（agent-files 模块新文件）每合伙制项目一行显示「最近同步：{time} / 从未触发」——数据源 = 触发器注册表 `trg-agent-reconcile.lastFireAt`（引擎到点即写，无 diff 静默跳过同样留痕，让静默对用户可见）；最小订阅（挂载拉取 + state:triggers 广播 + 30s 轮询兜底，同 ProjectEnvVarsPage 先例，不引 project-sidebar 的 useTriggerSnapshots 防 settings→project-sidebar 反向依赖）。②设置页新分区 `multiUserCollab`「多用户协同」（与 LAN 远控同门控：DESKTOP_ONLY + MEMBER_HIDDEN）承载用户管理卡 + 对账周期卡两块；LAN 远控页只剩连接开关/端口/状态；`LanRemoteControlPersonsCard` 摘除对账周期块与相应 props；LAN 未启用时多用户协同页显示前置提示（开关在 LAN 页）。
- 对账订阅门控与更名（2026-12-26 用户裁决，0.0.8 收尾批后）：`syncAgentReconcileSubscriptions`
  改真门控——合伙制项目 ensure 在册、非合伙制项目经新引擎公开方法 `removeSystemSubscription`
  幂等移除（旧「无 schedule 在册条目」设计作废）；触发器名「对账」→「多用户进度巡检」（README/
  唤醒 prompt/`/sync` 正文/设置页 i18n 标签同步）；引擎 `ensureSystemSubscription` 契约补
  `schedule` 字段（原靠结构透传类型面失真）；新增 reconcileScheduler 调度面测试（原无覆盖）。
- 架构：architecture-policy 新模块 `agent-files` 登记。

- 成员侧栏：成员可见树过滤（用户代理 + 可见智能体，host 投影层执法）+ 会话过滤「全部 / 与我相关」（`specs/multi-user.md` §6.1，项目行切换按钮）。

**未落地（随后续切片）**：越级拦截服务面执法（§10 场景 8，当前提示词契约层 + ManageWorkers 域写面已执法）；账本分域写（§9，ops-panel actor 扩展）；`viaPartner` additive 看板标记（§5）；/init 项目章程模板（§3，存量读兼容已在）；用户层提示词指针（§3 用户层——首版 userPromptPath 配置随二轮修订暂缺，域层照常加载，指针待按需恢复）。
