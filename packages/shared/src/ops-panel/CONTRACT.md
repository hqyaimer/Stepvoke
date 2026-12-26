# ops-panel — 模块契约（项目进度账本）

> 2026-12-26 运营面板退役（specs/requirements-approval-feedback-panel.md §0-A）：审核/反馈
> 词汇表（entries.ts）与串行唤醒队列已删除；本模块现存内容 = 进度账本协议词汇（progress.ts）。
> 历史工作项数据（ops_panel_work_items / ops_panel_entries 旧表）保留磁盘可考古，表无写方。

## 不变量

1. **编号稳定**：进度条目编号 `PRG-0001`（前缀 + 序号），workspace 内递增、软删不释放编号；`formatProgressEntryId` 是唯一编码入口。
2. **调用者身份**：`{role:"user"}` / `{role:"agent", agentId}`。智能体身份由调用会话身份**机制层派生**（不采信模型传值）；服务层 assert master（worker 不读不写）。
3. **无状态机、无事件面**：进度条目是事件事实不是工作项——无状态流转、不进订阅、不唤醒不通知；`append_progress` 仅广播 `state:ops-panel` 供 UI 即时刷新。
4. **原位维护**：update/delete 直改生效（软删只为误删恢复），无修订史无角标，账本只呈现有效最终态；系统锚条目（`createdBy=system`）可编辑不可删。
5. **存储**：`progress_entries` 表（0010 迁移，tasks-index.sqlite），`workspace_key` 隔离，rowid 序 = 时间正序。

## 消费面

- services/ops-panel：进度账本服务（progressLedgerRepo 薄委托 + IOpsPanelService 进度四方法）
- stepvoke-protocol：CLI↔Host 反向端口（opsPanel/* 进度族四方法）
- stepvoke-cli contracts/core：ManageOpsPanel 工具（master 变体，进度四动作）
- packages/ui flow-board：消息流看板进度账本分段分隔（getProgressView + state:ops-panel 广播刷新）
