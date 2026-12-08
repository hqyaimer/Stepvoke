/**
 * 沙箱页面 API 的历史代品牌别名（specs/rename-stepvoke-migration.md §4.8）。
 *
 * 背景：gen-UI / 插件沙箱暴露给页面脚本的 API 与事件带品牌名——`window.stepvoke.*`、
 * `stepvoke:set_globals`、`stepvoke:error`。**存量会话里的 gen-UI 产物**是上一代版本按当时的页面
 * API 说明书生成的（片段脚本随会话落盘）：调用 `window.robindone.*`、监听 `robindone:set_globals`
 * （更早一代是 robinrun）。运行时不提供别名的话，旧卡片能显示但交互全部抛 TypeError
 * （追问 / 保存状态 / 外链），保存的状态也读不回来。
 *
 * 约束：别名指向**同一个**运行时对象，事件复用同一个 detail——不新增任何能力、不绕过任何门禁；
 * 页面自带同名对象时不覆盖。`LEGACY_BRAND_PAGE_API_NAMES` 是冻结区（被迁移的历史值，不随
 * 改名 sweep 改动）；再改名时把上一代插到队首。
 */
export const LEGACY_BRAND_PAGE_API_NAMES = ["robindone", "robinrun"] as const;

const CURRENT_BRAND_PAGE_API_NAME = "stepvoke";

/** 把 `window.<历史代品牌>` 也指到当前页面 API（已存在则不覆盖）。 */
export function defineLegacyBrandPageApiAliases(target: object, api: object): void {
  for (const name of LEGACY_BRAND_PAGE_API_NAMES) {
    if (name in target) continue;
    Object.defineProperty(target, name, {
      value: api,
      writable: false,
      configurable: false,
      enumerable: true,
    });
  }
}

/** 单个事件名的历史代写法：`stepvoke:set_globals` → `robindone:set_globals` / `robinrun:set_globals`。纯函数。 */
export function toLegacyBrandPageEventNames(currentName: string): string[] {
  if (!currentName.startsWith(`${CURRENT_BRAND_PAGE_API_NAME}:`)) return [];
  return LEGACY_BRAND_PAGE_API_NAMES.map(
    (name) => `${name}${currentName.slice(CURRENT_BRAND_PAGE_API_NAME.length)}`,
  );
}

/** 派发当前品牌事件，并以历史代事件名各派发一份（同一 detail）。 */
export function dispatchBrandPageEvent(
  target: Pick<EventTarget, "dispatchEvent">,
  currentName: string,
  detail?: unknown,
): void {
  target.dispatchEvent(new CustomEvent(currentName, detail === undefined ? undefined : { detail }));
  for (const legacyName of toLegacyBrandPageEventNames(currentName)) {
    target.dispatchEvent(new CustomEvent(legacyName, detail === undefined ? undefined : { detail }));
  }
}
