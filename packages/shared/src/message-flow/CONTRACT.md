# message-flow

消息流看板流事件协议：项目级多智能体协作时序图的投影 schema 唯一事实源。设计正身
`specs/message-flow-board.md`（P3 第三十八批，2026-12-09 落地），AGENTS.md 索引行是其概要投影。

看板数据是**首开全量构建落库的派生记录**（2026-12-09 记录式改判，spec §4 取代同日
"实时派生无独立存储"裁决）：CLI 侧聚合查询扫描会话库（message/part 表 + 待回复台账）
派生流事件写入 flow_board 三表（0027 迁移），后续读板 + 水位增量同步（5 分钟重叠窗）；
版本迁移链 / 全量重建兜底。**事件是投影不是事实**——事实源永远是会话记录，记录可随时
整段重建；字段缺失一律 optional + 读宽容（旧行不伪造归属）。

本模块提供：泳道键 schema（kind + 可选 id，与 `systemStatus.sender/senderId` 同源；
user 恒一列、master 一列、每个 wkr-\* 一列）与六类流事件 zod schema（`agent_input`
跨会话投递行〔含 `replyToRequestId` 回注锚 / `synthesized` 合成回复标记 / 分发器途经〕、
`user_message` 真实用户输入、`contact_request` 请求连线起点、`interrupt` 打断、
`turn_span` 轮执行条〔summary = 轮内最后一条有正文 assistant 行开头文字〕、
`pending_reply` 待回复台账投影）、会话标识快照与 keyset 分页查询结果。

边界：adapters 仓储只读扫描 + 落库，bootstrap 派生 handler（`server-operations.ts`
queryFlowEvents）与 `replyToRequestId` 契约改动落在既有模块文件内，ui 整页看板
（`packages/ui/src/flow-board`）只消费本模块 schema；任何消费方不得绕过仓储直查
flow_board 表、不得把投影事件回写为会话事实，或在新事件类型外私扩 kind（改 schema
须同步 spec §4 与版本迁移链）。
