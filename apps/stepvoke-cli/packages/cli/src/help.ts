import { getStepvokeCopy, type SupportedLocale, type UiLocale } from "@stepvoke/i18n";

export function formatCliHelp(
  version: string,
  locale?: UiLocale,
  detectedLocale?: SupportedLocale,
): string {
  return getStepvokeCopy(locale, detectedLocale).cli.help(version);
}
