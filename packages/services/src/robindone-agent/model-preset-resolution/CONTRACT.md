# model-preset-resolution

宿主自动创建的会话（触发器投递、ContactAgent 派发、自动化、bots 等不经过 UI 草稿的路径）在 `createTask` 的 `modelSelection` 缺席时，此前直接落 CLI 缺省模型。本模块是任务门面（`robindoneTaskServiceAdapter.createTask`）在模型缺省时的**单点方案解析**（正身 `specs/model-presets.md` §5 注入点 4）。

不变量：

- **显式意图优先**：`params.modelSelection` / `params.model` 在场（自动化已存模型、off-peak idle 选择等）时调用方短路，不经过本解析——用户裁决（2026-12-03）：单独指定优先于方案。
- 解析顺序：无方案（`modelPresets`/`activeModelPresetId` 缺席或悬空）→ `undefined`（既有链，零迁移）；worker 身份（`agentIdentity.kind="worker"`）→ 名册条目显式 `modelSelection` > `modelCategory` 槽位 > `general` 槽位；其余（触发器订阅者 = master 等）→ `general` 槽位。
- 名册纪律沿用编制裁决：`workers.json` 缺失/损坏按空编制 fail-safe（worker 视作未登记 → general 槽位），不做文件夹扫描兜底。
- 只解析，不写入：本模块不产生第二份模型事实；解析结果走既有 `createSession.config` / `model` 参数链，Session Selection / Active Model 机制不变。
- 任何异常按 `undefined` 处理，不阻断会话创建（与 auto-session-default-mode 同一容错纪律）。
