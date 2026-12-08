// 渲染进程 localStorage 品牌键迁移回归（specs/rename-stepvoke-migration.md §4.7）。
// 界面偏好键以品牌词开头（stepvoke-theme / stepvoke:workspace-shell:…），上一代版本写的是
// robindone-* / robinrun-*。迁移规则：只复制不删除、目标已有不覆盖、多代由近及远、异常静默。
import { describe, expect, it } from "vitest";
import {
  migrateLegacyBrandLocalStorageKeys,
  toCurrentBrandLocalStorageKey,
} from "../src/lib/localStorageBrandKeyMigration.js";

class FakeStorage {
  private map = new Map<string, string>();
  constructor(entries: Record<string, string> = {}) {
    for (const [key, value] of Object.entries(entries)) this.map.set(key, value);
  }
  get length(): number {
    return this.map.size;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  snapshot(): Record<string, string> {
    return Object.fromEntries(this.map);
  }
}

describe("toCurrentBrandLocalStorageKey", () => {
  it("历史代品牌前缀换算为当前品牌，前缀以外的部分原样保留", () => {
    expect(toCurrentBrandLocalStorageKey("robindone-theme")).toBe("stepvoke-theme");
    expect(toCurrentBrandLocalStorageKey("robinrun:workspace-shell:sidebar-width-px")).toBe(
      "stepvoke:workspace-shell:sidebar-width-px",
    );
    expect(toCurrentBrandLocalStorageKey("robindone:v4-composer-drafts:v1:task-1")).toBe(
      "stepvoke:v4-composer-drafts:v1:task-1",
    );
  });

  it("当前代与非品牌键返回 null", () => {
    expect(toCurrentBrandLocalStorageKey("stepvoke-theme")).toBeNull();
    expect(toCurrentBrandLocalStorageKey("unrelated-key")).toBeNull();
    // 前缀必须从头匹配：中段含品牌词的键不是品牌键
    expect(toCurrentBrandLocalStorageKey("x-robindone-theme")).toBeNull();
  });
});

describe("migrateLegacyBrandLocalStorageKeys", () => {
  it("历史代键复制到当前代键，旧键保留（只复制不删除）", () => {
    const storage = new FakeStorage({
      "robindone-theme": "zai-dark",
      "robindone-ui-font-size-px": "18",
    });
    const result = migrateLegacyBrandLocalStorageKeys(storage);
    expect(result.copied).toBe(2);
    expect(result.skipped).toBe(0);
    expect(storage.snapshot()).toEqual({
      "robindone-theme": "zai-dark",
      "robindone-ui-font-size-px": "18",
      "stepvoke-theme": "zai-dark",
      "stepvoke-ui-font-size-px": "18",
    });
  });

  it("目标键已存在时不覆盖", () => {
    const storage = new FakeStorage({
      "robindone-theme": "legacy-value",
      "stepvoke-theme": "current-value",
    });
    const result = migrateLegacyBrandLocalStorageKeys(storage);
    expect(result.copied).toBe(0);
    expect(result.skipped).toBe(1);
    expect(storage.getItem("stepvoke-theme")).toBe("current-value");
  });

  it("多代并存：最近的一代胜出（robindone 先复制，robinrun 因目标已存在被跳过）", () => {
    const storage = new FakeStorage({
      "robindone-theme": "robindone-value",
      "robinrun-theme": "robinrun-value",
    });
    const result = migrateLegacyBrandLocalStorageKeys(storage);
    expect(result.copied).toBe(1);
    expect(result.skipped).toBe(1);
    expect(storage.getItem("stepvoke-theme")).toBe("robindone-value");
    // 两个旧键都保留
    expect(storage.getItem("robinrun-theme")).toBe("robinrun-value");
  });

  it("当前代键不受影响；无历史代键时零写入（幂等）", () => {
    const storage = new FakeStorage({ "stepvoke-theme": "zai-light", "other": "1" });
    const before = storage.snapshot();
    const result = migrateLegacyBrandLocalStorageKeys(storage);
    expect(result).toEqual({ copied: 0, skipped: 0 });
    expect(storage.snapshot()).toEqual(before);
  });

  it("storage 不可用（隐私模式抛异常）时静默返回零结果", () => {
    const throwing = {
      get length(): number {
        throw new Error("SecurityError");
      },
      key(): string | null {
        throw new Error("SecurityError");
      },
      getItem(): string | null {
        throw new Error("SecurityError");
      },
      setItem(): void {
        throw new Error("SecurityError");
      },
    };
    expect(migrateLegacyBrandLocalStorageKeys(throwing)).toEqual({ copied: 0, skipped: 0 });
    expect(migrateLegacyBrandLocalStorageKeys(null)).toEqual({ copied: 0, skipped: 0 });
    expect(migrateLegacyBrandLocalStorageKeys(undefined)).toEqual({ copied: 0, skipped: 0 });
  });
});
