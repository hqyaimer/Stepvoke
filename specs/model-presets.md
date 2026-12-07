# 模型方案（Model Presets）— 角色槽位模板与全局解析

- 日期：2026-12-03
- 状态：设计定稿，随 P3 第三十四批实现
- 裁决方式：用户需求陈述 + 2026-12-03 三条追问裁决（见 §2）
- 正身修订关系：本文是模型方案功能的唯一正身；与 `docs/chat/*model-resolution-chain*.md`（上游模型链审计）冲突处**以本文为准**——本文只在该链的"缺省解析"一环前插入一层方案解析，不改写链的其余事实。
- 命名勘误：本文"模型方案（preset）"指**角色槽位模板**，与 `docs/model-provider-presets.md` 的 provider 模板（供应商接入配置）无关。

## 1. 背景与定位

不同模型处理任务特长不同、token 消耗量不同，应在合理的任务上使用合理的模型。现状是"一个会话一个模型"：master/worker/触发器/subagent 全部继承或手选同一个模型，无法按角色分工差异化。

本功能引入**模型方案**：一份"角色槽位 → 模型"的模板，全局可选一份生效。五类槽位：

| 槽位 | 类别名 | 语义 | 缺省消费者 |
| ---- | ------ | ---- | ---------- |
| `general` | 通用模型 | 综合能力最强 | master（必填） |
| `plan` | 计划模型 | 计划能力最强 | 任意 agent 的计划模式（可选） |
| `coding` | 编程模型 | 逻辑/编码任务 | master 创建 worker 时指定（可选） |
| `creation` | 创作模型 | 内容生产 | master 创建 worker 时指定（可选） |
| `subtask` | 子任务模型 | 偏小省 token，只做具体任务 | 一次性 subagent 缺省（可选） |

可选槽位为空时回退 `general` 槽位（`general` 必填）。

## 2. 裁决摘要（用户三条追问裁决，2026-12-03）

1. **单独指定优先**：设置页 Subagents 的单 agent 模型覆盖、worker 名册条目上的显式 `modelSelection`，优先于方案槽位；未单独指定的才走方案。
2. **推理深度 = 方案可选配 + 会话可调**：方案的每个槽位可选配思考档位（留空 = 该模型目录默认档）；对话框推理深度控件保留、只对当前会话当前模型生效，模型一变（切方案/进出计划模式）回到槽位配置值。
3. **全局一份**：所有项目、所有窗口、手机远控共用同一个当前方案；任意处切换即改写全局。

配套既有裁决（沿用）：worker 编制唯一事实源 `workers.json` 由 ManageWorkers 独占写入（AGENTS.md「智能体体系」）；worker 类别是 master 建编制时的编制决策，用户 UI 只读展示，不走侧栏写路径。

## 3. 对象与数据模型

### 3.1 ModelPreset（AppSettings 内嵌，全局）

```ts
type ModelPresetCategory = "general" | "plan" | "coding" | "creation" | "subtask";

interface ModelPreset {
  id: string;            // "preset-<8hex>"，生成后不变（activeModelPresetId 引用锚点）
  name: string;          // 显示名
  slots: {
    general: ModelSelection;                       // 必填
    plan?: ModelSelection;                         // 其余可选，缺失回退 general
    coding?: ModelSelection;
    creation?: ModelSelection;
    subtask?: ModelSelection;
  };
  createdAt: number;
  updatedAt: number;
}
```

`ModelSelection` 复用 `packages/shared/src/model-selection.ts` 既有类型（`providerId + modelId + options.reasoningLevel?`），槽位配置 reasoningLevel 即 §2.2 的"可选配档位"。

AppSettings 新增两个可选键（`packages/shared/src/protocol.ts`，校验同步 `validationAppSettings.ts`）：

- `modelPresets?: ModelPreset[]` —— 方案注册表；缺席/空 = 未使用方案，一切走既有链。
- `activeModelPresetId?: string` —— 当前生效方案 id；必须指向 `modelPresets` 内条目（悬空按未启用处理）。

**零迁移**：两键缺席 = 旧行为完整保留；存量会话/名册不需要任何数据搬迁。

### 3.2 worker 名册 `modelCategory`（可选字段）

`workerEntrySchema`（`packages/shared/src/worker-roster/worker-registry.ts`）新增可选 `modelCategory?: ModelPresetCategory`（缺 `general`、`plan`、`subtask` 之外的 `coding`/`creation` 也合法——master 可按职能建 worker）。**不升 `WORKER_REGISTRY_VERSION`**（version 是 `z.literal(1)`，升版会让旧读取方按 fail-safe 清空名册）；字段缺席 = `general`，无读时改写。

条目解析优先级（worker 会话模型）：名册显式 `modelSelection` > `modelCategory` 槽位 > `general` 槽位 > （无方案）既有链。

ManageWorkers 工具同步：`create` 接受 `modelCategory`，`update` 可改（含改回任一合法值）；输出 `worker` 对象带出该字段（strict schema 双向都要加，否则 handler 落盘后的回读 parse 抛错）。

## 4. 解析优先级（总链）

```text
显式意图（下列任一在场，方案不参与）
├─ 自动化/闲时/cron 配置里已保存的 modelSelection
├─ Subagents 设置的单 agent 覆盖（builtin/custom/plugin，既有机制）
├─ worker 名册条目显式 modelSelection
└─ 已存在会话的持久化 Session Selection（composer 手选过模型的会话）
        │  都不命中 ↓
方案解析层 resolvePresetSlot(preset, category)        ← 本功能唯一新增层
        │  无方案/方案被删/槽位缺失 → 回退既有链（Recent → Host preferred → CLI 缺省）
        ↓
Session Selection（既有持久化机制，不变）
        ↓
Active Model（既有执行机制，不变）
```

各角色取槽位规则：

| 会话类型 | category 来源 | 结果槽位 |
| -------- | ------------- | -------- |
| master 会话（UI 新建/宿主自动） | 固定 `general` | `general` |
| worker 会话（触发器/ContactAgent 物化） | 名册 `modelCategory`（缺席 general） | 对应槽位 → general |
| 一次性 subagent | 固定 `subtask` | `subtask` → general |
| 计划模式提交（任意 agent，UI 面） | 固定 `plan` | `plan` → general |
| UI 侧栏手动新建（含 worker 组内 "+"） | 固定 `general` | `general`（worker 类别只作用于宿主按身份物化的会话；UI 会话不带 agentIdentity） |

## 5. 注入点（全部为缺省解析，不新增第二份模型事实）

| # | 路径 | 落点 | 规则 |
| - | ---- | ---- | ---- |
| 1 | UI 新任务默认模型（派生面） | `useDraftConfigControl` 草稿派生（`resolvePresetDraftEffectiveSelection`） | 有活跃方案且草稿**无显式意图** → 有效选择**实时** = `general` 槽位（不写草稿 intent；提交经 `createComposerSubmissionConfig` 冻结派生结果，与显式选择同一出口）。设置页切方案即时刷新。上游 Recent/preferred 种子在有方案时跳过——否则 Recent 会被当成显式选择压过跟随（2026-12-03 真机勘误配套） |
| 2 | UI 计划模式提交 | 同上派生 | `planEnabled=true` 的提交：有效 `modelSelection` = `plan` 槽位（全局裁决，覆盖显式选择）；关闭回到显式选择/角色槽位。切模型伴随既有的 model_change marker/toast 投影（真实模型变化，非伪装）。工具主动 `EnterPlanMode`（轮内）不换当前轮模型——轮已起跑，下一提交按该轮结束时 planEnabled 走本条。**普通态显式优先**（2026-12-03 真机勘误）：首版实现无条件返回槽位、显式手选被吞掉导致模型切不动，已改为「显式选择 > 方案槽位 > 既有链」 |
| 3 | UI 已绑定会话回跟随方案 | 既有 `switchModelConfig` CAS（SessionPane 链） | 模型菜单「跟随方案」选中 → 对当前会话按派生槽位（planEnabled→plan 槽否则 general 槽，含槽位档位）发一次 CAS；草稿（未绑定）只更新草稿意图。CAS 失败按既有恢复链，不循环 |
| 4 | 宿主自动创建会话 | `robindoneTaskServiceAdapter.createTask`（`resolveAutoSessionDefaultMode` 同构位置） | `params.modelSelection/model` 缺席且 `params.agentIdentity={kind:"worker"}` → 读名册取该 worker 解析槽位；无 agentIdentity（触发器订阅者=master 等）→ `general` 槽位；解析失败 warn 后落空（既有链），不阻断创建 |
| 5 | subagent 缺省 | `subagents/readRuntimeConfig` ready 快照加可选 `presetSubtaskModelSelection`（Host 读设置解析）→ `resolveSubagentSelection` 新增 `defaultSelection` 入参：override > profile 显式 > **方案 subtask** > 父继承 | 快照随每个父轮刷新，方案切换下一父轮生效；无方案字段缺席 = 既有父继承 |
| 6 | worker 会话唤醒续聊 | 触发器/ContactAgent 对已存在会话的投递（resume 路径） | **后置**（见 §9）：MVP 里已存在会话保持其模型；方案切换对 worker 的下一次**物化**（新会话）生效 |

## 6. UI：设置页「模型方案」分区

- 新分区 `modelPresets`（设置导航 + `activeSection` 三元链 + i18n 双语），布局沿用列表 CRUD 模式（参考 LanRemoteControlSettingsSection / 触发器分区的接线方式）。
- 列表：方案名 + 五槽位模型摘要 + 「使用中」标记（`activeModelPresetId`）；操作：新建/编辑/删除/设为当前。
- 编辑表单：名称 + 五个槽位选择器。槽位选择器复用 `ModelConfigSelect`（候选来自目标 Host Model Selection View，既有机制）；`general` 必填（未选禁保存）；可选槽位带「清空（跟随通用）」；每个槽位可选思考档位（该模型 Option Spec 值域，留空 = 模型默认）。
- 槽位显示规则（2026-12-03 真机反馈补）：触发器显示**模型展示名**（候选命中项 name，未命中回退 provider/model）；设置页无 composer 容器查询，`labelVisibilityClassName` 必须显式可见（缺省断点会隐藏标签只剩箭头）。空身份（providerId/modelId 空串）一律按未设置显示，不得渲染成 `/`。槽位控件在 `SettingsRow` wide 控制列（280px）内**右对齐竖排**：模型触发器一行、思考档位（带可见「思考级别」小标）一行——单行并排超出列宽会换行并在右侧留大片空白（第二轮真机反馈）。
- 缺省值（2026-12-03 用户裁决「默认模型默认设置为模型设置里的默认模型」）：**新建方案的通用槽预填模型设置里的默认模型**（目标 Host `ModelSelectionView.preferredSelection`，含档位；与自动化新建固化 preferredSelection 同口径）；不可用时留空由必填校验兜底。可选槽位缺省「跟随通用」（空槽位即缺省语义，触发器直显、菜单底部带同名默认项）；推理档位控件带「思考级别」悬停提示与展示词表（max→「最高」），不外露裸值。
- 删除当前使用中的方案：允许，但需确认；确认后 `activeModelPresetId` 一并清空（回到无方案态）。
- 保存即全局生效（AppSettings 广播链既有机制：`updateSettingsAndRefreshSnapshot` + `APP_RUNTIME_PREFERENCES_CHANGED_BROADCAST_CHANNEL` → 全窗口/手机页 `useSettings` 订阅者刷新）。
- 校验：`general` 槽位 providerId/modelId 非空；槽位至少一个；方案名非空；id 服务端生成不动。

## 7. UI：composer 模型菜单与方案的衔接（2026-12-03 第四轮裁决改定）

> 演进：首版=有方案时替换为方案选择器；同日曾改为"合并悬浮窗"（方案单选区 + 模型菜单）；**最终裁决=两者都冗余，对话框不提供方案选择，模型选择器恒为原样**。

- **composer 恒为既有模型选择器**：有无方案都不改变右下角入口（零增量回归面）。
- **模型菜单底部「跟随方案「{方案名}」」选项**（活跃方案存在时才出现；单选项，`selected` = 当前有效模型 == 方案派生槽位〔planEnabled→plan 槽否则 general 槽〕）：点击 = 会话模型切回方案派生槽位（含槽位档位），走既有 `onSelectModel` 链（草稿更新意图 / 已绑定会话 CAS，注入点 #3）——**一键解除显式覆盖、回到跟随方案态**。
- **所有会话默认跟随方案**（用户裁决）：新会话草稿种子 = 通用槽（注入点 #1）；`planEnabled` 提交面 = 计划槽（注入点 #2）；未显式选过模型的草稿其有效选择实时按派生面计算（设置页切方案即时刷新）。显式选具体模型 = 会话级覆盖（裁决 1，优先于方案）；「跟随方案」是解除覆盖的回程票。思考档位语义不变（§2.2：模型一变回槽位值）。
- **方案的创建/切换/删除只在设置页「模型方案」分区**（§6）；composer 无方案入口。设置页切换方案**不**自动 CAS 当前聚焦会话——聚焦会话保持其模型，用户可用「跟随方案」一键回同步（§8.2）。
- 推理深度控件保留（§2.2）：草稿态对当前有效模型可调；槽位档位是初值，会话内可改；切方案/切计划模式后重置为新槽位值。已绑定会话的档位改动仍走既有 thought CAS。
- 手机远控（`/remote` v4 页）共用 v4 composer 组件链，自动跟随；不单做移动端方案 UI（非目标见 §9）。

## 8. 全局生效语义（明确边界）

切换 `activeModelPresetId` 后：

1. **所有后续创建**（UI 新任务、宿主自动会话、subagent 派生）立即按新方案解析——无需逐 worker 设置，这是本功能的验收核心。
2. **当前聚焦会话**：不自动 CAS（设置页切换无 composer 注入点了）；未显式选过模型的草稿经派生面**实时**吃到新方案（注入点 #1/#2），已绑定会话保持模型，可用模型菜单「跟随方案」一键回同步（注入点 #3）。
3. **其他已存在会话**（含存活 worker/触发器会话）：保持其 Session Selection 直到下一次被本功能解析面触及（新物化/用户在该会话内重选方案）。理由：会话模型是既有持久化契约（跨端恢复/轨迹稳定依赖它），批量改写存量会话需要逐会话 CAS + 忙时裁决，风险大于收益；MVP 后按反馈决定是否追加"唤醒时重解析"（§9）。
4. UI 上不弹"已全局切换"打断；真实发生的模型变化由既有 model_change marker/toast 如实投影。

## 9. 非目标 / 后置（本轮明确不做）

- 已存在会话的批量重解析（§8.3 的追加项）。
- 按项目记忆当前方案（裁决 3 = 全局一份；后续有需求再加 per-project override 层）。
- 手机远控独立的方案管理 UI（共用全局值，切换入口只在桌面设置页）。
- dynamic-workflow actor / terminal 派发的模型方案化（它们有显式 `subagent_model` 配置面，属"显式意图"，本就优先于方案）。
- 侧栏 worker 行的类别徽标与改类别入口（用户改 worker 元数据违反 ManageWorkers 独占写入裁决；如需展示另批裁决）。
- 独立 CLI（headless 无 Host）的方案来源（桌面 fork 场景 Host 常驻；CLI 直启暂不解析方案）。

## 10. 验收场景（MVP）

1. 设置页新建方案（general 必填校验）→ 设为当前 → 新任务草稿种子 = general 槽位模型（触发器显示该模型名）；首发 provider 请求 = general 槽位模型。
2. ManageWorkers 创建 worker 带 `modelCategory:"creation"` → 触发器/ContactAgent 物化该 worker 会话 → 首发请求 = creation 槽位（槽位为空则 general）；名册显式 `modelSelection` 的 worker 仍用显式值。
3. 任一会话开计划模式提交 → 该轮请求 = plan 槽位；关闭计划后下一提交回到角色槽位；model_change marker 如实出现。
4. 一次性 subagent（无 profile 覆盖）派生 → child 请求 = subtask 槽位；在 Subagents 设置给该 agent 显式覆盖后 → 覆盖值胜出。
5. 会话内手动选具体模型 → 该会话用显式模型（优先于方案）；切方案在设置页进行 → 已存在会话模型不变，新任务/新物化走新方案；被覆盖会话点模型菜单「跟随方案」→ 即时 CAS 回派生槽位（含档位）。
6. 删除全部方案 → 模型菜单「跟随方案」选项消失，composer 一切行为与升级前一致（零迁移回归）。
7. 槽位可选配档位：plan 槽位带 reasoningLevel → 计划轮请求带该档位；会话内手动调档 → 该会话该轮用调后档位。

## 11. 实现落点（实现面已探明）

| 层 | 文件 | 改动 |
| -- | ---- | ---- |
| shared 类型 | `packages/shared/src/model-presets.ts`（新） | schema + `resolvePresetSlot` 纯解析 + 类别常量 |
| AppSettings | `packages/shared/src/protocol.ts`、`validationAppSettings.ts` | 两键 + 校验（编译期双向守卫对齐 robindoneProjects 模式） |
| 名册 | `packages/shared/src/worker-roster/worker-registry.ts`、contracts `manage-workers.ts`、core handler | `modelCategory` 字段/工具面/描述 |
| 宿主解析 | `packages/services/src/robindone-agent/robindoneTaskServiceAdapter.ts`（createTask）、新 `model-preset-resolution/` 纯模块 | 注入点 #4（镜像 auto-session-default-mode 结构） |
| subagent | `packages/shared/src/subagent-runtime-config.ts`（快照字段）、`packages/services/src/subagents/*`（Host 组装）、core `subagent-selection.ts` + `methods/subagent.ts` | 注入点 #5 |
| 设置页 | `packages/ui/src/settings/ModelPresetsSection.tsx`（新）+ `SettingsPage.tsx` 接线 + i18n | §6 |
| composer | `packages/ui/src/v4/composer/`（`ModelPresetSelect` 新件 + `useDraftConfigControl` 派生 + `V4ComposerToolbar` 分支） | §7 + 注入点 #1/#2/#3 |
| 测试 | shared `modelPresets.test.ts`、services `modelPresetResolution.test.ts`、core `subagent-effective-selection.test.ts` 扩展、manage-workers 既有用例扩展 | 登记 `scripts/engineering-test-files.json` |
| 文档 | 本 spec、`docs/worker-roster.md`（字段追注）、`docs/progress.md` 第三十四批 | — |

## 12. 与既有机制的边界（不做什么）

- 不改 Session Selection / Active Model / switchModelConfig CAS / model_change 投影等既有机制（上游模型链审计的全部不变量继续成立）。
- 不动闲时任务固定 idle Provider、自动化已保存模型、Subagents 显式覆盖——它们都是"显式意图"，天然优先。
- 不新增 CLI 协议命令：subagent 缺省走既有 readRuntimeConfig 快照的 additive 字段；其余解析都在 Host/UI 既有命令参数内完成。
