/**
 * ops-panel 模块契约入口（协议词汇表）。
 *
 * 2026-12-26 运营面板退役（specs/requirements-approval-feedback-panel.md §0-A）：
 * 审核反馈词汇表 entries.ts 已删除，本模块只承载进度账本（progress.ts）；actor
 * 调用者身份词汇随迁 progress.ts。此处按模块惯例做 re-export 收口。
 */
export * from "./progress.js";
