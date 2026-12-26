import type { TraceContext } from "../tracing/tracer.js";

// ============================================================
// Ops Panel Runtime Port - 进度账本的 CLI→Host 反向通道
// ============================================================
// 2026-11-25 进度账本（specs/progress-ledger.md）；2026-12-26 运营面板退役后本端口
// 只承载进度族四方法（specs/requirements-approval-feedback-panel.md §0-A：审核反馈
// 五方法已随面板删除）。账本服务（IOpsPanelService）在桌面宿主 utility 进程，CLI
// 进程无法直接调用——bootstrap 以 CLI→Host 反向请求实现本端口（TriggerRuntimePort/
// agentContactDispatch 同款机制），请求在宿主侧落到账本服务（master 独占在服务层
// assert）。独立 CLI（无 Host）缺席：ManageOpsPanel 报错引导，不静默失败。

/** 调用者身份（权限矩阵载体）：由 handler 按会话身份机制层派生，不采信模型传值。 */
export type OpsPanelPortActor =
  | { role: "agent"; agentId: "master" }
  | { role: "agent"; agentId: `worker:${string}` };

export interface OpsPanelPortRequestBase {
  /** 发起方会话 id（协议反向请求的会话锚点，宿主据此解析工作区信封）。 */
  sessionId: string;
  actor: OpsPanelPortActor;
  trace?: TraceContext;
}

// ---- 进度账本（2026-11-25，specs/progress-ledger.md）：master 独占维护，worker 拒绝 ----

export interface OpsPanelAppendProgressRequest extends OpsPanelPortRequestBase {
  title: string;
  body?: string;
  /** 关联文件路径（≤8 条）：深度进文件，账本一行一里程碑；UI 可点击打开右栏预览。 */
  links?: string[];
}

export interface OpsPanelUpdateProgressRequest extends OpsPanelPortRequestBase {
  entryId: string;
  title?: string;
  body?: string;
  /** 空数组 = 清空链接。 */
  links?: string[];
}

export interface OpsPanelDeleteProgressRequest extends OpsPanelPortRequestBase {
  entryId: string;
}

export interface OpsPanelPortProgressView {
  entries: unknown[];
}

export interface OpsPanelPortProgressEntryResult {
  entry: unknown;
}

export interface OpsPanelPortProgressDeleteResult {
  id: string;
}

export interface OpsPanelRuntimePort {
  getProgressView(request: OpsPanelPortRequestBase): Promise<OpsPanelPortProgressView>;
  appendProgress(request: OpsPanelAppendProgressRequest): Promise<OpsPanelPortProgressEntryResult>;
  updateProgress(request: OpsPanelUpdateProgressRequest): Promise<OpsPanelPortProgressEntryResult>;
  deleteProgress(request: OpsPanelDeleteProgressRequest): Promise<OpsPanelPortProgressDeleteResult>;
}
