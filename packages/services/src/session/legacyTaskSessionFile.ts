import type { StepvokeSessionFile, StepvokeTaskMeta } from "@stepvoke/shared";
import {
  stepvokeSessionFileSchema,
  stepvokeTaskMetaSchema,
  stepvokeTaskModeSchema,
} from "@stepvoke/shared";

export type LegacyTaskSessionFile = Omit<StepvokeSessionFile, "meta"> & {
  meta: Omit<StepvokeTaskMeta, "mode"> & { mode?: StepvokeTaskMeta["mode"] };
};

const legacyTaskSessionFileSchema = stepvokeSessionFileSchema.extend({
  // Claude 原生迁移会按清洗路径删除 meta.mode。
  // legacy snapshot 读取/写入仍要校验其它必需字段，但不能再强制把被过滤字段补回文件。
  meta: stepvokeTaskMetaSchema.extend({
    mode: stepvokeTaskModeSchema.optional(),
  }),
});

export function parseLegacyTaskSessionFile(input: unknown): LegacyTaskSessionFile {
  return legacyTaskSessionFileSchema.parse(input);
}

export function safeParseLegacyTaskSessionFile(input: unknown) {
  return legacyTaskSessionFileSchema.safeParse(input);
}
