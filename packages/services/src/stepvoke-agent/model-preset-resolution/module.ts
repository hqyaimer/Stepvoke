/**
 * model-preset-resolution 模块清单（architecture-governance managed 模块）。
 * 范围：宿主自动创建会话（触发器/ContactAgent 派发等路径）的模型方案缺省解析。
 * 层：app。修改 requires 时同步更新 architecture-policy.yaml（检查器会校验两者一致）。
 */
export const modelPresetResolutionModule = {
  id: "model-preset-resolution",
  // shared：槽位 schema/纯解析（resolvePresetSlot）与 worker 名册 schema；
  // services：复用同包 subagentStorage 的工作区名册根路径解析。
  requires: ["shared", "services"],
  provides: ["model-preset-resolution"],
  publicEntrypoints: ["contract.ts"],
} as const;
