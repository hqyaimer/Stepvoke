// 改名读兼容（specs/rename-stepvoke-migration.md §4.2）：markdown 正文里的 artifact 图片引用随消息
// 落盘，历史代品牌写的是旧 scheme；正则与解码都从 artifact-uri.ts 的代际链派生——漏认旧代的
// 后果是存量会话里的图片全部渲染成裂图。
import { ARTIFACT_URI_PREFIXES, isArtifactUri } from "./artifact-uri.js";

const ARTIFACT_IMAGE_RENDER_PREFIX = "/__stepvoke_artifact_image__/";
const FENCE_PATTERN = /^( {0,3})(`{3,}|~{3,})(.*)$/u;
const ARTIFACT_SCHEME_ALTERNATION = ARTIFACT_URI_PREFIXES.map(escapeRegExp).join("|");
const ARTIFACT_IMAGE_PATTERN = new RegExp(
  String.raw`!\[[^\]\n]*\]\(\s*(?:<)?((?:${ARTIFACT_SCHEME_ALTERNATION})[^\s)>]+)(?:>)?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)`,
  "gu",
);

function escapeRegExp(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

function mapOutsideMarkdownFences(markdown: string, transform: (line: string) => string): string {
  let activeMarker: "`" | "~" | null = null;
  let activeLength = 0;
  return markdown
    .split("\n")
    .map((line) => {
      const fence = line.match(FENCE_PATTERN);
      if (fence?.[2]) {
        const run = fence[2];
        const marker = run[0] as "`" | "~";
        const suffix = fence[3] ?? "";
        if (activeMarker === marker && run.length >= activeLength && suffix.trim() === "") {
          activeMarker = null;
          activeLength = 0;
        } else if (!activeMarker && (marker === "~" || !suffix.includes("`"))) {
          activeMarker = marker;
          activeLength = run.length;
        }
        return line;
      }
      return activeMarker ? line : transform(line);
    })
    .join("\n");
}

export function extractMarkdownArtifactImageRefs(markdown: string): string[] {
  const refs = new Set<string>();
  mapOutsideMarkdownFences(markdown, (line) => {
    for (const match of line.matchAll(ARTIFACT_IMAGE_PATTERN)) {
      if (match[1]) refs.add(match[1]);
    }
    return line;
  });
  return [...refs];
}

export function rewriteMarkdownArtifactImageSources(markdown: string): string {
  return mapOutsideMarkdownFences(markdown, (line) =>
    line.replace(ARTIFACT_IMAGE_PATTERN, (image, ref: string) =>
      image.replace(ref, `${ARTIFACT_IMAGE_RENDER_PREFIX}${encodeURIComponent(ref)}`),
    ),
  );
}

export function decodeMarkdownArtifactImageSource(source: string): string | null {
  if (!source.startsWith(ARTIFACT_IMAGE_RENDER_PREFIX)) return null;
  try {
    const ref = decodeURIComponent(source.slice(ARTIFACT_IMAGE_RENDER_PREFIX.length));
    return isArtifactUri(ref) ? ref : null;
  } catch {
    return null;
  }
}
