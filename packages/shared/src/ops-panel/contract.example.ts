import {
  formatProgressEntryId,
  opsPanelActorSchema,
  progressEntrySchema,
  progressViewSchema,
  type ProgressEntry,
  type ProgressView,
} from "./contract.js";

/** ops-panel 模块边界示例：进度条目编号 + schema 解析 + 视图投影 + 调用者身份。 */
export const exampleProgressId: string = formatProgressEntryId(1);

export const exampleEntry: ProgressEntry = progressEntrySchema.parse({
  id: exampleProgressId,
  title: "触发器系统一期落地",
  body: "注册表/工具/引擎/投递链核心链路完成。",
  links: ["docs/trigger-system.md"],
  createdBy: "master",
  createdAt: "2026-11-30T00:00:00.000Z",
  updatedAt: "2026-11-30T00:00:00.000Z",
});

export const exampleView: ProgressView = progressViewSchema.parse({
  entries: [exampleEntry],
});

// 调用者身份（CLI 机制层派生随反向端口请求携带；服务层 assert master）。
export const exampleAgentActor = opsPanelActorSchema.parse({
  role: "agent",
  agentId: "master",
});
