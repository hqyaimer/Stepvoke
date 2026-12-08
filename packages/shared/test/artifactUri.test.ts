// artifact URI scheme 代际链回归（specs/rename-stepvoke-migration.md §4.2）。
// 会话附件引用存于会话 JSON 与 part 表，不走迁移链，按「读路径双认、只写新值」处理。
// 上一次改名只收口了六个读点：core 七处裸字面量、markdown 图片正则、会话分享防泄漏闸门、
// 附件引用回收扫描的 SQL 预筛都漏了——本文件锁定 shared 单一事实源与 markdown 渲染面的代际行为。
import { describe, expect, it } from "vitest";
import {
  ARTIFACT_URI_PREFIX,
  ARTIFACT_URI_PREFIXES,
  LEGACY_ARTIFACT_URI_PREFIXES,
  artifactUriBelongsToSession,
  isArtifactUri,
  looksLikeArtifactUri,
} from "@stepvoke/shared";
import {
  decodeMarkdownArtifactImageSource,
  extractMarkdownArtifactImageRefs,
  rewriteMarkdownArtifactImageSources,
} from "@stepvoke/shared";

const SESSION = "ses_abc123";
const uri = (prefix: string) => `${prefix}${SESSION}/artifact-1.png`;

describe("artifact URI 代际链（shared 单一事实源）", () => {
  it("当前代是唯一写入前缀；历史代由近及远", () => {
    expect(ARTIFACT_URI_PREFIX).toBe("stepvoke-artifact://");
    expect(LEGACY_ARTIFACT_URI_PREFIXES).toEqual([
      "robindone-artifact://",
      "robinrun-artifact://",
    ]);
    expect(ARTIFACT_URI_PREFIXES).toEqual([
      "stepvoke-artifact://",
      "robindone-artifact://",
      "robinrun-artifact://",
    ]);
  });

  it("isArtifactUri 认全部代际；非 artifact scheme 拒绝", () => {
    for (const prefix of ARTIFACT_URI_PREFIXES) {
      expect(isArtifactUri(uri(prefix))).toBe(true);
    }
    expect(isArtifactUri("https://example.com/x.png")).toBe(false);
    expect(isArtifactUri("file:///tmp/x.png")).toBe(false);
    expect(isArtifactUri("data:image/png;base64,AAAA")).toBe(false);
    expect(isArtifactUri("other-artifact://ses/x")).toBe(false);
  });

  it("artifactUriBelongsToSession 按会话判定且认全部代际", () => {
    for (const prefix of ARTIFACT_URI_PREFIXES) {
      expect(artifactUriBelongsToSession(uri(prefix), SESSION)).toBe(true);
    }
    expect(artifactUriBelongsToSession(uri(ARTIFACT_URI_PREFIX), "ses_other")).toBe(false);
  });

  it("looksLikeArtifactUri：scheme 大小写不敏感（防泄漏闸门语义）", () => {
    expect(looksLikeArtifactUri("STEPVOKE-ARTIFACT://ses/x")).toBe(true);
    expect(looksLikeArtifactUri("RobinDone-Artifact://ses/x")).toBe(true);
    expect(looksLikeArtifactUri("ROBINRUN-ARTIFACT://ses/x")).toBe(true);
    expect(looksLikeArtifactUri("https://stepvoke-artifact://impersonate")).toBe(false);
    expect(looksLikeArtifactUri("plain text")).toBe(false);
  });
});

describe("markdown artifact 图片（读路径代际）", () => {
  it("提取 / 改写认全部代际的图片引用", () => {
    const markdown = [
      "![a](stepvoke-artifact://s1/a.png)",
      "![b](<robindone-artifact://s1/b.png> \"title\")",
      "![c](robinrun-artifact://s1/dir/c.png 't')",
      "![d](https://example.com/d.png)",
      "![e](other-artifact://s1/e.png)",
    ].join("\n");
    expect(extractMarkdownArtifactImageRefs(markdown)).toEqual([
      "stepvoke-artifact://s1/a.png",
      "robindone-artifact://s1/b.png",
      "robinrun-artifact://s1/dir/c.png",
    ]);
    const rewritten = rewriteMarkdownArtifactImageSources(markdown);
    const rewrittenRefs = extractMarkdownArtifactImageRefs(rewritten);
    // 三个 artifact 引用全部被改写为渲染前缀形态；https 与未知 scheme 原样保留
    expect(rewrittenRefs).toEqual([]);
    expect(rewritten).toContain("/__stepvoke_artifact_image__/");
    expect(rewritten).toContain("![d](https://example.com/d.png)");
    expect(rewritten).toContain("![e](other-artifact://s1/e.png)");
  });

  it("代码块内的引用不改写；解码回环认全部代际", () => {
    const markdown = [
      "```",
      "![x](robindone-artifact://s1/fenced.png)",
      "```",
      "![y](robinrun-artifact://s1/live.png)",
    ].join("\n");
    expect(extractMarkdownArtifactImageRefs(markdown)).toEqual([
      "robinrun-artifact://s1/live.png",
    ]);
    for (const prefix of ARTIFACT_URI_PREFIXES) {
      const source = `/__stepvoke_artifact_image__/${encodeURIComponent(uri(prefix))}`;
      expect(decodeMarkdownArtifactImageSource(source)).toBe(uri(prefix));
    }
    expect(decodeMarkdownArtifactImageSource("/__stepvoke_artifact_image__/%2Fetc%2Fpasswd")).toBeNull();
  });
});
