# ops-panel — 模块契约（运营面板：进度/审核/反馈）

## 不变量

1. **编号稳定**：工作项编号 = 类型前缀 + 序号（`REV-0001` / `FBK-0001`），workspace 内按 kind 递增、分配后不复用；`formatOpsEntryId` / `parseOpsEntryKind` 是唯一编解码入口。进度账本独立编号（`PRG-0001`，见 progress.ts）。v1 的 REQ/APP 前缀已随旧表归档退役（0012 迁移），编号不冲突不延续。
2. **作者词表**：`user` / `master` / `worker:<id>`。智能体侧作者一律由调用会话身份**机制层派生**（`opsAuthorForAgent`），模型传值不采信（同 ManageTriggers 归属派生纪律）。
3. **状态机最小集**（v2）：REV `pending_review→approved/partially_rejected/rejected`（聚合状态由逐项判定**派生**，不是用户手选；执行确认走 `acknowledgedAt`，不新增用户可见状态）；FBK `submitted→processed`。审核包 `items` 1..N 项；已判定状态要求全项判定（schema refine 锁定判定完整性）。
4. **队列状态与条目状态分离**：`wakeupState`（none/pending/in_flight/released）只描述串行唤醒队列，不进用户可见状态机；同 workspace 同一时刻至多一条 in_flight（服务层保证）。
5. **作者豁免语义不在本层实现**：本模块只提供词表；唤醒入队判定（author=master 不入队等）收口在 services 层 OpsPanelService。
6. **不依赖 trigger-system**：系统特权订阅（`OPS_PANEL_SYSTEM_TRIGGER_ID`）由引擎侧 ensureSystemSubscription 播种与保护；本模块仅提供常量与事件名（`OPS_PANEL_EVENT_BY_KIND`）。
7. **存储分家（v2，0012 迁移）**：工作项（feedback/review）落 `ops_panel_work_items`；`ops_panel_entries` 旧表（v1 requirement/approval/feedback）整表归档零读零写；进度账本落 `progress_entries`（无状态机无事件面）。

## 消费面

- services/ops-panel：SQLite repo（工作项 + 进度账本薄委托 progressLedgerRepo）+ 串行队列服务 + IOpsPanelService（UI 通道）
- robindone-protocol：CLI↔Host 反向端口（opsPanel/* 方法）
- robindone-cli contracts/core：ManageOpsPanel 工具（master/worker 同名双变体）
- packages/ui/src/ops-panel：用户面板（主视图页；审核弹窗逐项判定）
