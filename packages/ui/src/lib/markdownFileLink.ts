import {
  decodeFilePathUriEscapes,
  getContainingDirectoryPath,
  getPathLeaf,
  isAbsoluteFilePath,
  joinFilePath,
} from "@/lib/path.js";
import { stripBalancedAssistantPathQuotes } from "@/lib/assistantPathQuotes.js";

interface ParsedMarkdownFileLink {
  path: string;
  lineNumber: number | null;
  columnNumber: number | null;
}

export interface MarkdownFileLinkResolveOptions {
  /** 当前 workspace Host 报告的用户 Home；Renderer 不自行读取本机 Home。 */
  homePath?: string;
  /**
   * md 源文件绝对路径。提供后，纯文件名与 `./x`、`../x` 相对引用按 md 所在目录解析
   * （CommonMark 语义）；缺席时保持既有 workspace 根拼接行为，聊天消息场景不受影响。
   */
  relativeBasePath?: string;
}

const LINE_AND_COLUMN_SUFFIX_RE = /^(?<path>.+):(?<line>\d+):(?<column>\d+)$/;
const LINE_SUFFIX_RE = /^(?<path>.+):(?<line>\d+)$/;
const HASH_LINE_SUFFIX_RE = /^(?<path>.+)#L(?<line>\d+)(?:-L?\d+)?$/i;
const FILE_URL_PROTOCOL_RE = /^file:\/\//i;
const HARDEN_SAFE_WINDOWS_ABSOLUTE_PATH_RE = /^\/[a-zA-Z]:\//;
const COMMON_UNIX_ABSOLUTE_ROOT_SEGMENTS = new Set([
  "Applications",
  "Library",
  "System",
  "Users",
  "Volumes",
  "bin",
  "boot",
  "dev",
  "etc",
  "home",
  "lib",
  "lib64",
  "media",
  "mnt",
  "opt",
  "private",
  "proc",
  "root",
  "run",
  "sbin",
  "srv",
  "sys",
  "tmp",
  "usr",
  "var",
]);

function isWorkspaceRelativeFileHref(href: string): boolean {
  return href.startsWith("./");
}

function normalizeHomeRelativePath(path: string): string | null {
  if (path.startsWith("./~/") || path.startsWith("./~\\")) {
    return path.slice(2);
  }
  return /^~[\\/]/.test(path) ? path : null;
}

function isHomeRelativeFilePath(path: string): boolean {
  return normalizeHomeRelativePath(path) !== null;
}

function isUnsupportedNamedHomePath(path: string): boolean {
  return /^~[^\\/]+[\\/]/.test(path);
}

function resolveHomeRelativeFilePath(path: string, homePath: string | undefined): string | null {
  const homeRelativePath = normalizeHomeRelativePath(path);
  if (!homeRelativePath || !homePath || !isAbsoluteFilePath(homePath)) {
    return null;
  }

  const separator = homePath.includes("\\") && !homePath.includes("/") ? "\\" : "/";
  return joinFilePath(homePath, homeRelativePath.slice(2).replace(/[\\/]/g, separator));
}

function isBareWorkspaceRelativeFileHref(href: string): boolean {
  if (
    !href ||
    href.startsWith("/") ||
    href.startsWith("#") ||
    href.startsWith("../") ||
    /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(href)
  ) {
    return false;
  }

  return href.includes("/") || href.includes("\\");
}

function isAbsoluteMarkdownFileHref(rawHref: string, normalizedHref: string): boolean {
  return (
    isAbsoluteFilePath(rawHref) ||
    isAbsoluteFilePath(normalizedHref) ||
    normalizedHref.startsWith("//")
  );
}

function isLikelyUnixAbsoluteFilePath(path: string): boolean {
  if (!path.startsWith("/") || path.startsWith("//")) {
    return false;
  }

  const firstSegment = path.slice(1).split("/")[0];
  return Boolean(firstSegment && COMMON_UNIX_ABSOLUTE_ROOT_SEGMENTS.has(firstSegment));
}

function isPathInsideWorkspaceRoot(path: string, workspacePath: string): boolean {
  const normalizedPath = path.replace(/\\/g, "/").replace(/\/$/, "");
  const normalizedWorkspacePath = workspacePath.replace(/\\/g, "/").replace(/\/$/, "");
  return (
    normalizedPath === normalizedWorkspacePath ||
    normalizedPath.startsWith(`${normalizedWorkspacePath}/`)
  );
}

function parseFileUrlPath(path: string): string | null {
  if (!FILE_URL_PROTOCOL_RE.test(path)) {
    return null;
  }

  try {
    const url = new URL(path);
    if (url.protocol !== "file:") {
      return null;
    }

    const decodedPathname = decodeFilePathUriEscapes(url.pathname);
    if (/^\/[a-zA-Z]:\//.test(decodedPathname)) {
      return decodedPathname.slice(1);
    }

    if (url.hostname && url.hostname !== "localhost") {
      return `//${url.hostname}${decodedPathname}`;
    }

    return decodedPathname;
  } catch {
    return null;
  }
}

function normalizeMarkdownFilePath(path: string): string {
  return parseFileUrlPath(path) ?? decodeFilePathUriEscapes(path);
}

export function normalizeWorkspaceRelativeFilePath(relativePath: string): string | null {
  const segments: string[] = [];
  for (const segment of relativePath.replace(/\\/g, "/").split("/")) {
    if (!segment || segment === ".") {
      continue;
    }
    if (segment === "..") {
      if (segments.length === 0) {
        // 只检查路径是否以 ../ 开头是不够的：嵌套回退会在拼接后逃逸 workspace。
        // 这里在 Renderer 发起 stat/checkFilesExist 前做跨平台词法归一，根目录下溢时直接拒绝。
        return null;
      }
      segments.pop();
      continue;
    }
    segments.push(segment);
  }

  return segments.join("/");
}

function resolveContainedWorkspaceRelativePath(
  workspacePath: string,
  relativePath: string,
): string | null {
  const normalizedRelativePath = normalizeWorkspaceRelativeFilePath(relativePath);
  if (normalizedRelativePath === null) return null;

  const separator = workspacePath.includes("\\") && !workspacePath.includes("/") ? "\\" : "/";
  return joinFilePath(workspacePath, normalizedRelativePath.replaceAll("/", separator));
}

/**
 * 以 md 所在目录为基准做词法拼接。与 workspace 模式不同，这里允许 `..` 回退越过
 * md 目录（`../assets/x.png` 是合法引用），只拒绝越过文件系统根的逃逸。
 */
function resolvePathRelativeToBaseDir(baseDir: string, relativePath: string): string | null {
  const trimmedBaseDir = baseDir.trim();
  let rootDepth: number;
  if (/^(\\\\|\/\/)/.test(trimmedBaseDir)) {
    rootDepth = 2;
  } else if (/^[a-zA-Z]:[\\/]/.test(trimmedBaseDir)) {
    rootDepth = 1;
  } else if (trimmedBaseDir.startsWith("/")) {
    rootDepth = 0;
  } else {
    return null;
  }

  const useBackslash = trimmedBaseDir.includes("\\") && !trimmedBaseDir.includes("/");
  const stack = trimmedBaseDir.split(/[\\/]/).filter((segment) => segment.length > 0);
  for (const segment of relativePath.replace(/\\/g, "/").split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (stack.length <= rootDepth) return null;
      stack.pop();
      continue;
    }
    stack.push(segment);
  }

  if (/^(\\\\|\/\/)/.test(trimmedBaseDir)) {
    return useBackslash ? `\\\\${stack.join("\\")}` : `//${stack.join("/")}`;
  }
  if (/^[a-zA-Z]:[\\/]/.test(trimmedBaseDir)) {
    return stack.join(useBackslash ? "\\" : "/");
  }
  return `/${stack.join("/")}`;
}

/**
 * md 目录基准下可解析的相对引用形态：`./x`、`../x`，以及带扩展名的裸文件名。
 * 裸名与 rehype 改写期对裸链接的口径一致（有扩展名才按文件处理），无扩展名裸词
 * 可能是站内锚点等非文件引用，不拦截。
 */
function isBaseRelativeMarkdownHref(path: string): boolean {
  // Home 相对路径（~/x、./~/x）必须留给 home 分支解析，不能被 md 目录截胡。
  if (/^(\.\/)?~/.test(path)) return false;
  if (path.startsWith("./") || path.startsWith("../")) return true;
  if (path.startsWith("/") || path.startsWith("#")) return false;
  if (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(path)) return false;
  return /\.[^./\\]+$/.test(getPathLeaf(path));
}

export function parseMarkdownFileLinkTarget(href: string): ParsedMarkdownFileLink {
  // 只在路径归一化阶段解码一次；入口提前 decode 会让 `%2520` 变成 `%20`，
  // 再由 normalizeMarkdownFilePath 解码成空格，破坏文件名中的字面 percent-escape。
  const normalizedHref = stripBalancedAssistantPathQuotes(href).replace(/\\/g, "/");
  const withHashLineMatch = normalizedHref.match(HASH_LINE_SUFFIX_RE);
  if (withHashLineMatch?.groups) {
    const { path, line } = withHashLineMatch.groups;
    if (path && line) {
      return {
        path: normalizeMarkdownFilePath(path),
        lineNumber: Number.parseInt(line, 10),
        columnNumber: null,
      };
    }
  }

  const withLineAndColumnMatch = normalizedHref.match(LINE_AND_COLUMN_SUFFIX_RE);
  if (withLineAndColumnMatch?.groups) {
    const { path, line, column } = withLineAndColumnMatch.groups;
    if (path && line && column) {
      return {
        path: normalizeMarkdownFilePath(path),
        lineNumber: Number.parseInt(line, 10),
        columnNumber: Number.parseInt(column, 10),
      };
    }
  }

  const withLineMatch = normalizedHref.match(LINE_SUFFIX_RE);
  if (withLineMatch?.groups) {
    const { path, line } = withLineMatch.groups;
    if (path && line) {
      return {
        path: normalizeMarkdownFilePath(path),
        lineNumber: Number.parseInt(line, 10),
        columnNumber: null,
      };
    }
  }

  return {
    path: normalizeMarkdownFilePath(normalizedHref),
    lineNumber: null,
    columnNumber: null,
  };
}

export function resolveMarkdownFileLink(
  workspacePath: string | undefined,
  href: string,
  options: MarkdownFileLinkResolveOptions = {},
): ParsedMarkdownFileLink | null {
  // 聊天消息里的本地文件链接现在既可能是 `./src/app.ts` 这种工作区相对路径，
  // 也可能是 `/abs/path/app.ts:30` 这种绝对路径 + 行号。
  // 只看到前导 `/` 就当成 workspace 子路径会让绝对路径被再拼一次 workspace 前缀，
  // 同时 `:30` 也会混进文件名里。这里先拆掉可选行号，再把“相对路径”和“绝对路径”分开解析。
  const parsedTarget = parseMarkdownFileLinkTarget(href);

  if (isUnsupportedNamedHomePath(parsedTarget.path)) {
    return null;
  }

  const homePath = resolveHomeRelativeFilePath(parsedTarget.path, options.homePath);
  if (isHomeRelativeFilePath(parsedTarget.path)) {
    return homePath
      ? {
          ...parsedTarget,
          path: homePath,
        }
      : null;
  }

  if (HARDEN_SAFE_WINDOWS_ABSOLUTE_PATH_RE.test(parsedTarget.path)) {
    // `/C:/...` 只是在 Windows Markdown 渲染管线中绕过 harden 的内部格式。
    // 旧 guard 只把盘符 workspace 当成 Windows，遗漏统一路径工具已支持的 UNC。
    // Windows workspace 既可能是盘符也可能是反斜杠 UNC；以 `/` 开头的 Unix 路径仍须拒绝。
    if (!workspacePath || workspacePath.startsWith("/") || !isAbsoluteFilePath(workspacePath)) {
      return null;
    }
    return {
      ...parsedTarget,
      path: parsedTarget.path.slice(1),
    };
  }

  const baseDir = options.relativeBasePath
    ? getContainingDirectoryPath(options.relativeBasePath)
    : null;
  const canResolveAgainstBaseDir = Boolean(baseDir && isAbsoluteFilePath(baseDir));
  if (canResolveAgainstBaseDir && baseDir && isBaseRelativeMarkdownHref(parsedTarget.path)) {
    // md 预览场景：同目录图片/链接此前只按 workspace 根拼接，md 不在根目录时整篇
    // 相对引用全部解析错。改为按 md 所在目录解析（CommonMark 语义）；越界逃逸按拒绝处理。
    const relativeHref = parsedTarget.path.replace(/^\.?\//, "");
    const resolvedAgainstBase = resolvePathRelativeToBaseDir(baseDir, relativeHref);
    if (resolvedAgainstBase) {
      return {
        ...parsedTarget,
        path: resolvedAgainstBase,
      };
    }
    return null;
  }

  if (
    isWorkspaceRelativeFileHref(parsedTarget.path) ||
    isBareWorkspaceRelativeFileHref(parsedTarget.path)
  ) {
    if (!workspacePath) {
      return null;
    }

    const relativePath = isWorkspaceRelativeFileHref(parsedTarget.path)
      ? parsedTarget.path.slice(2)
      : parsedTarget.path;
    if (!relativePath) {
      return null;
    }

    const containedPath = resolveContainedWorkspaceRelativePath(workspacePath, relativePath);
    if (!containedPath) return null;

    return {
      ...parsedTarget,
      path: containedPath,
    };
  }

  if (parsedTarget.path.startsWith("/") && !isLikelyUnixAbsoluteFilePath(parsedTarget.path)) {
    // 远程 workspace 常见 `/workspace`、`/repo` 这类非系统根目录。
    // 如果链接已经位于当前 workspace 内，不能再按 Markdown 根相对路径拼接一次。
    if (workspacePath && isPathInsideWorkspaceRoot(parsedTarget.path, workspacePath)) {
      return parsedTarget;
    }
    if (canResolveAgainstBaseDir && baseDir) {
      // Streamdown/rehype-harden 会把 `./flappy.html` 规范化成 `/flappy.html`，md 预览
      // 场景无法再区分 `./x` 与根相对 `/x`；优先按 md 所在目录解析，而不是 workspace 根。
      const resolvedAgainstBase = resolvePathRelativeToBaseDir(baseDir, parsedTarget.path.slice(1));
      if (resolvedAgainstBase) {
        return {
          ...parsedTarget,
          path: resolvedAgainstBase,
        };
      }
      return null;
    }
    if (!workspacePath) {
      // 旧行为：无 workspace 上下文时落到下方绝对路径分支原样返回。
    } else {
      // 这里的前导 `/` 表示 markdown 根相对链接，不是系统根目录；否则会误去 stat `/flappy.html`。
      const containedPath = resolveContainedWorkspaceRelativePath(
        workspacePath,
        parsedTarget.path.slice(1),
      );
      if (!containedPath) return null;
      return {
        ...parsedTarget,
        path: containedPath,
      };
    }
  }

  if (isAbsoluteMarkdownFileHref(href, parsedTarget.path)) {
    return parsedTarget;
  }

  return null;
}
