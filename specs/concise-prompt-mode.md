# 精简版提示词注入模式 + 无输出超时可配置（0.0.8 批 4；v2 内容集同日二轮裁决）

**状态**：设计定稿 + 实现落地（2026-12-18）。先 spec 后代码；本文件是正身。v1 为纯最小提示词集（~500 tokens、行为裸奔），**同日二轮裁决改版为 v2「冷前缀最小 + 按需知识包」**——尽可能还原标准模式体验，只优化首字。

## 0. 动机与裁决

项目定位是长时多触发（触发器/ContactAgent/自动化高频开轮），token 消耗大；本地模型首字延迟长，KV cache 全量重建代价高。用户裁决（v1，2026-12-18）：

1. **精简版是一套完全独立的提示词**——不在现有提示词上裁剪拼接；导入机制也不同：初始只做最小注入，按需再增加。
2. **全局一份设置；进程级快照生效**（见 §2.2）。
3. **无输出超时可配置**：模型一直没有输出时 CLI 会在等待一阵后重试，但等待时长（缺省 10 分钟）此前没有配置入口。

v2 二轮裁决（同日，2026-12-18）：

4. **尽可能还原标准模式体验**；机制不变（工具/权限/触发器/通知/会话模型/压缩全不动），只优化**首字延迟**——首字只由请求发出时的前缀（system + meta_user + 历史）决定，agent 之后的工具读取不发生在首字之前，因此领域知识可以落盘按需读。
5. **不限制回复风格**——v1 的 "Keep responses short and factual" 风格行删除，回复风格完全交给模型。
6. **AGENTS.md 全文与角色身份文件全文必须内联**（「必须遵守的内容」不能有没读就不守的窗口）；项目 AGENTS.md 过大是内容纪律问题（分而治之 + 索引目录，AGENTS.md 自身维护约定），harness 不做大小防护。
7. **功能地图**：冷前缀带一句系统定位 + 各功能一行「何时用 → 读哪个文件」——模型不知道某能力存在就不会去加载，功能地图是按需加载闭环的前提。

## 1. 背景事实（探索核实，2026-12-18）

- system prompt 拼三条消息（`core/src/context/builder.ts` `assembleSystemMessages`）：cli_prefix / stable body（ephemeral 断点）/ dynamic system（ephemeral 断点）；工具描述不进 system（随请求 tools 字段）——**精简模式不改变工具面**。
- 标准模式各段的来源两类：**盘上文件**（项目 AGENTS.md、master agents.md `.stepvoke/agents/master/agents.md`、worker define.md→agents.md 链、触发器 README）与**代码常量**（多智能体协作段、skills 列表、desktop 渲染协议、dynamic behavior 等）。文件类可直注；代码常量类可渲染成知识包文件——零文案复制，标准/精简同源不漂移。
- **压缩不重写 system 消息**（`runtime/helpers/compact.ts` 前缀原样保留），但压缩后 system 之后全部替换为摘要 + 公告批——KV cache 从 system 边界后必然重建，结构性现象。真正改变 system 字节的因素：AGENTS.md/角色文件编辑、触发器 README sticky、待回复队列动态块、换模型重建。
- 现有 `customSystemPrompt` 只替换 stable body——不是"完全独立提示词集"，故需第四路径。
- 无输出超时：`modelStream.idleTimeoutMs`（contracts ConfigKey，缺省 600000ms，每次重试 +30s）已是完整 ConfigKey，桌面 AppSettings 与 env adapter 暴露后全链复用。

## 2. 精简模式 v2（concise prompt injection mode）

### 2.1 内容集（第四路径，与标准模式共享段装配尾部）

**稳定 system**（harness 常量字节稳定；AGENTS.md/角色文件随文件内容变化——编辑即重建前缀，与标准模式同语义）：

1. **核心节**（`concise-sections.ts`，单节）：身份句 + 操作规则（**无风格限制行**）+ 工作目录 + 角色行（master/worker/partner 最小管理语义）+ **功能地图**（系统一句话 + 何时用 → 读哪个知识包文件 / 自跑 git status）+ `<system-status>` 协议注记（`SYSTEM_STATUS_PROTOCOL_NOTE` 复用既有常量）。
2. **AGENTS.md 全文**：复用 `buildProjectInstructionsSection`（workspace scope → system stable，与标准模式同段同位）。
3. **角色身份文件全文**：master agents.md / worker 注入链（define.md→agents.md→预定义段）/ partner 提示词——复用标准路径的同一批 section push（`masterInstructions`/`workerInstructions`/`partnerInstructions`）。
4. **会话指引**：复用 `buildSessionGuidanceSection`（Skill 斜杠命令一行）。

**动态 system**（复用标准构建器原样注入）：

- Dynamic Behavior（COMMUNICATION/PRONOUNS/ACTION_CAUTION/INTERNAL_IDS——行为正确性护栏，非风格限制）、Context Management（压缩机制说明，长会话必需）。
- 触发器会话段**整段照常**（README + 路由段，复用 `buildTriggerSessionSection`）——README 是触发器描述=会话绑定契约（行为关键），描述契约限一段体积小（数百 chars），不做按需；路由段（dispatcher ~900 chars / fixed 一行）行为关键。
- 脚本运行时提示（条件注入，`scriptRuntimeHint` 在场时）、待回复队列（`pendingReplyRecords` 恢复透传；空记录本就零成本）。

**meta_user**（复用标准构建器）：环境/模型信息（`buildEnvironmentSections`——平台/shell 事实，命令正确性需要）、当前日期（`buildCurrentDateSection`——修复 v1 缺日期偏差）、request user context（user scope 全局规则 + memory 索引，`buildRequestUserContextSection`）。

**排除（→ 知识包，见 §2.4）**：多智能体协作段全文（标准模式最大单块 ~12K chars ≈ 3K tokens）、skills 列表（meta_user，现扫现写进包）、desktop 渲染协议。**排除（无源，地图指引自查）**：git snapshot（开局跑 `git status`）。**排除**：cli_prefix（身份在核心节）、memory system 段（功能已裁剪降级；meta_user 的 memory 索引随 request user context 保留）。

**角色检测**（与 v1 一致）：`workerInstructions` 在场 → worker；`partnerIdentity` 在场 → partner；否则 master/plain。plain（未跑 /init 的事实 master，masterInstructions 缺席）功能地图仍指 collaboration-master 文件——与标准模式一致（协作段按 `workerInstructions` 缺席注入，不依赖 master agents.md 文件存在）。

### 2.2 生效语义（进程级快照）

设置经 host `resolveSpawnEnv` 注入 `STEPVOKE_PROMPT_INJECTION_MODE=concise`（standard 不注入，CLI 缺省 standard）。**快照粒度 = agent 进程**——设置变更在下一次 agent 进程拉起时生效（进程有空闲回收，实际窗口通常很短）。**推论（如实告知用户）**：旧会话在空闲回收后于新进程续聊时会切到精简模式（历史零影响，system 按精简集重建，一次性 KV cache 重建成本）；严格「旧会话永不切换」需会话级快照（协议全链改动），明确不做（2026-12-18 用户裁决「先不改」）。子代理（subagent）不经过第四路径，恒标准模式。

### 2.3 压缩缓解

精简模式压缩时跳过 ToolSearch / agent listing / skills 公告批（skills 在知识包里按需重读；环境/模型重述照常），保留文件恢复与 plan 正确性项（`compact-active.ts` postCompactReminderEntries 的 conciseMode 门控，v1 机制不变）。

### 2.4 知识包（`.stepvoke/docs/prompt/`，按需加载机制）

- **位置**：会话 cwd 下 `.stepvoke/docs/prompt/`——自含相对路径（成员 worktree 各有一份，互不依赖；`.stepvoke/` 属运行时状态，gitignore 天然覆盖）。
- **文件**（按会话角色写入所需子集）：
  - `collaboration-master.md`（master/plain 会话）：总管层引言 + 管理通用层 + 成员环境规程（`MULTI_AGENT_COLLABORATION_PROMPT_MASTER` 渲染，**不含**协议注记——注记已内联 system）
  - `collaboration-partner.md`（partner 会话）：域层引言 + 管理通用层（partner 变体）
  - `trigger-scripting.md`：脚本运行时 python/node 双变体并写（`buildScriptRuntimeSection` 两种 hint 渲染，标注各自适用条件）
  - `skills.md`：技能列表现扫现写（`buildSkillsSection` 内容；无技能写占位行）——每进程启动重写，保证技能集新鲜
  - `desktop-rendering.md`：desktop 渲染协议（`buildDesktopContextSection` 内容，genUi 目录按当前会话解析值）
- **单一事实源**：全部从标准段构建器/常量渲染，零文案复制——标准模式改契约，知识包自动跟随。
- **幂等**：进程级 per-cwd 去重（模块级 Set）——新进程必然重写（代码升级自动刷新），同进程同 cwd 只写一次；无版本戳。
- **时机**：runtime 会话装配时（`promptInjectionMode === "concise"` 且非 subagent），skills 发现完成后、context 构建前。
- **失败语义**：fail-soft——写失败（只读卷等）静默跳过该文件（service 日志记 warn），功能地图仍指向路径，agent 读取失败自然降级；不因知识包失败阻断会话。
- **首字闭环**：包文件的读取发生在首轮回复的工具调用里（首字输出**之后**），不占冷前缀——这是「只优化首字」裁决的机制承载。

**诚实标注的权衡**：首字（流开始）快，但 agent「开始有用地干活」可能多 1-2 次读文件往返；无人盯屏的运营自动化无感，交互式对话可接受。

## 3. 无输出超时可配置

- **AppSettings**：`modelStreamIdleTimeoutMs`（int 1000..3600000，可选；缺席 = CLI 缺省 600000 零迁移）——`validationAppSettings.ts` 双 schema（object + patch，缺一会在合并重解析时被剥离）。
- **注入链**：host `resolveSpawnEnv`（按 spawn 读取）→ `STEPVOKE_MODEL_STREAM_IDLE_TIMEOUT_MS` → CLI env adapter → `config.modelStream.idleTimeoutMs`（既有 ConfigKey/缺省/读取链全复用）。
- **UI**：「常规」分区「模型运行时」组（2026-12-18 用户反馈自模型供应商分区移入）两行：精简提示词注入开关 + 「无输出等待超时（秒）」数值行（1..3600 秒，写秒读毫秒，空输入还原当前值）。

## 4. 验收场景

1. 设置切「精简」→ 新进程新会话 → `context.built` 日志：`concise_system` 节在场（含功能地图），无 `multi_agent_collaboration`/`skills`/`desktop_context`/git snapshot 节；AGENTS.md 与角色文件全文在 system；无风格限制行；`.stepvoke/docs/prompt/` 下出现对应知识包文件且内容与标准段一致。
2. master 会话撞到协作任务 → 主动读 collaboration-master.md → 按 ContactAgent 寻址/派发契约行事（对照标准模式行为）。
3. 冷前缀量级：模板起步项目 master 会话 ~1.2-1.6K tokens（AGENTS.md/角色文件小）；对照标准模式 10-30K。
4. 切回「标准」→ 新进程会话恢复完整注入；旧会话（进程内）不受切换影响。
5. 精简会话压缩 → 公告批跳过（ToolSearch/agent/skills），文件恢复与 plan 保留。
6. 超时设置 60 秒 → 模型无输出 60s 后触发 `model_stream_stalled` 重试（日志核验）；缺省行为不变。
7. 两个设置持久化、重启后保留；非法值（<1s / >3600s）保存被拒。
8. 子代理会话恒标准模式（不受精简开关影响）。

## 5. 工具面 payload 优化（2026-12-19 同日三轮裁决）

背景：真机实测标准模式冷预填充 41.6K tokens，其中工具 schema 是大头；精简模式按裁决「机制不动」不管工具面——但工具面自身的冗余与加载时机是独立优化项。用户裁决：**上游（ZCode 来的提示词与工具文本）完全不动；Stepvoke 文本只去纯冗余（无用描述/口水话/日期注记/重复描述），易错处参照上游风格保留并补简单示例——遵循度优先于 token 极限（小模型场景压太狠舍本逐末）；机制按需加载兜底**。

### 5.1 编辑纪律（AGENTS.md 编码约定同步）

- **模型面文本不写开发史**：日期/批次号/内部引用只在代码注释，不进 description/Schema 描述/modelInstructions。
- **去冗余口径**：删无用描述、口水话、重复表述；**事故防线语义一条不删**（可改短不可删除）；易错处配简例。
- **单一事实源**：Stepvoke 提示词文本两模式共用一份（精简不做额外语义浓缩变体——一份文本，遵循度一致）。

### 5.2 按需加载（机制复用上游 ToolSearch/deferred，零新契约）

- **打标**：Stepvoke 自有低频大工具补 `shouldDefer: true` + `searchHint`（模块关键词聚组——搜模块名一次命中整组）：触发器模块（ManageTriggers/RouteEvents）、多智能体模块（ManageWorkers；ContactAgent/WaitReply/InterruptAgent 上游期已标）、运营面板模块（ManageOpsPanel/ManageAgentFiles/PendingReply）、环境变量模块（ManageProjectEnv）。基础工具（bash/read/edit/write/glob/grep/skill 等）恒加载不打标。
- **默认 `auto`**（`appToolSearchModeSchema` 缺省 off → auto）：auto 解析链 = Anthropic 系协议支持走 native / 有工具调用能力走 local / 无工具调用安全回落 off——比硬指定 local 稳（显式 local 对无工具调用模型每轮抛错）。已有显式设置不受影响。
- **恒载面**：上游基础工具 + ToolSearch/DeferredToolCall 控制面 + 目录条目（名字/别名/一行 hint）。

### 5.3 payload 实测日志

`prepareRuntimeProviderRequest` 处 dump 最终发出工具集（`exposure.tools`）的工具数/字符量/模式，事件 `model_request.tools_payload`——所有压缩估值以它为准（41.6K 观测是铁数，拆解以 dump 收敛）。

### 5.4 预期（以 dump 实测校准）

精简版冷启动 ~10-14K（其中上游基础工具 ~8-12K 是「上游不动」裁决下的地板）；标准版 ~18-23K。注意按需加载是会话内会涨的（加载模块后后续请求带该模块 schema）——冷启动省的是首字。
