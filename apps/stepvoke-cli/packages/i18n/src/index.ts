import type { UiLocale, SupportedLocale } from "@stepvoke/contracts";
import { enUS } from "./locales/en-US.js";
import { zhCN } from "./locales/zh-CN.js";
import {
  DEFAULT_LOCALE,
  detectLocale,
  isSupportedLocale,
  isUiLocale,
  resolveLocale,
  SUPPORTED_LOCALES,
} from "./locale.js";
import type { StepvokeCopy } from "./types.js";

export {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  detectLocale,
  isSupportedLocale,
  isUiLocale,
  resolveLocale,
};
export type { LocaleDetectionInput } from "./locale.js";
export type { CliCopy, TuiCopy, UiLocale, SupportedLocale, StepvokeCopy } from "./types.js";

const CATALOGS: Record<SupportedLocale, StepvokeCopy> = {
  "en-US": enUS,
  "zh-CN": zhCN,
};

export function getStepvokeCopy(locale?: UiLocale | string, detected?: string | null): StepvokeCopy {
  return CATALOGS[resolveLocale(locale, detected)];
}
