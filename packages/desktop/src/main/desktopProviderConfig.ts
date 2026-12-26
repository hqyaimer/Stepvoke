import { app } from "electron";
import { join } from "node:path";
import { STEPVOKE_ENV } from "@stepvoke/shared";

export function resolveStepvokeBuiltinProviderConfigFilePath(options?: {
  readonly appPath?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly isPackaged?: boolean;
  readonly resourcesPath?: string;
}): string {
  const explicitPath = (options?.env ?? process.env)[
    "STEPVOKE_BUILTIN_PROVIDER_CONFIG_FILE"
  ]?.trim();
  if (explicitPath) return explicitPath;
  if (options?.isPackaged ?? app.isPackaged) {
    return join(
      options?.resourcesPath ?? process.resourcesPath,
      "config/provider/stepvoke-builtin.json",
    );
  }
  // 开发态没有 resources 复制步骤，必须与构建注入的产品环境读取同一份源文件。
  const filename =
    STEPVOKE_ENV === "production" ? "stepvoke-builtin.json" : "stepvoke-builtin.test.json";
  return join(options?.appPath ?? app.getAppPath(), "../../config/provider", filename);
}

export function resolveBuiltinTemplatesRoot(options?: {
  readonly appPath?: string;
  readonly isPackaged?: boolean;
  readonly resourcesPath?: string;
}): string {
  // 生产 = 随包 extraResources <resources>/templates；开发态 electron dist 下没有
  // resources/templates，回仓库源目录（与 provider config 的 appPath 相对定位同一惯用法）。
  if (options?.isPackaged ?? app.isPackaged) {
    return join(options?.resourcesPath ?? process.resourcesPath, "templates");
  }
  return join(options?.appPath ?? app.getAppPath(), "../../resources/templates");
}
