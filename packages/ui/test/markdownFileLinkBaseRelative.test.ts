import { describe, expect, it } from "vitest";
import { resolveMarkdownFileLink } from "@/lib/markdownFileLink.js";

describe("resolveMarkdownFileLink relativeBasePath（md 同目录相对引用）", () => {
  it("纯文件名按 md 所在目录解析，不再拼到 workspace 根", () => {
    const link = resolveMarkdownFileLink("/Users/u/proj", "P-AI-02.png", {
      relativeBasePath: "/Users/u/proj/docs/需求/产品交付文档.md",
    });
    expect(link?.path).toBe("/Users/u/proj/docs/需求/P-AI-02.png");
  });

  it("./ 与 harden 归一后的 / 前缀同目录引用都按 md 目录解析", () => {
    for (const href of ["./P-AI-02.png", "/P-AI-02.png"]) {
      const link = resolveMarkdownFileLink("/Users/u/proj", href, {
        relativeBasePath: "/Users/u/proj/docs/产品交付文档.md",
      });
      expect(link?.path, href).toBe("/Users/u/proj/docs/P-AI-02.png");
    }
  });

  it("../ 合法回退到兄弟目录，不因相对段以 .. 开头被拒绝", () => {
    const link = resolveMarkdownFileLink("/Users/u/proj", "../assets/x.png", {
      relativeBasePath: "/Users/u/proj/docs/产品交付文档.md",
    });
    expect(link?.path).toBe("/Users/u/proj/assets/x.png");
  });

  it("Windows 基准目录与盘符路径保持原有分隔符", () => {
    const link = resolveMarkdownFileLink("E:\\ws", "./img\\x.png", {
      relativeBasePath: "E:\\ws\\docs\\文档.md",
    });
    expect(link?.path).toBe("E:\\ws\\docs\\img\\x.png");
  });

  it(".. 越过文件系统根按拒绝处理；恰好退到根的合法词法路径正常解析", () => {
    // /Users/u/proj/docs 上退 4 级恰好到文件系统根，/etc/x.png 是合法解析结果。
    const exactRoot = resolveMarkdownFileLink("/Users/u/proj", "../../../../etc/x.png", {
      relativeBasePath: "/Users/u/proj/docs/文档.md",
    });
    expect(exactRoot?.path).toBe("/etc/x.png");
    // 再多退一级就越过根了，按拒绝处理。
    const overflow = resolveMarkdownFileLink("/Users/u/proj", "../../../../../etc/x.png", {
      relativeBasePath: "/Users/u/proj/docs/文档.md",
    });
    expect(overflow).toBeNull();
  });

  it("远程 workspace 的真绝对路径（workspace 内）保持原语义原样返回", () => {
    const link = resolveMarkdownFileLink("/workspace/repo", "/workspace/repo/assets/x.png", {
      relativeBasePath: "/workspace/repo/docs/文档.md",
    });
    expect(link?.path).toBe("/workspace/repo/assets/x.png");
  });

  it("Home 相对路径仍走 home 分支，不被 md 目录截胡", () => {
    const link = resolveMarkdownFileLink("/Users/u/proj", "~/notes/x.png", {
      homePath: "/Users/u",
      relativeBasePath: "/Users/u/proj/docs/文档.md",
    });
    expect(link?.path).toBe("/Users/u/notes/x.png");
  });

  it("无扩展名裸词不按文件处理，保持既有拒绝行为", () => {
    const link = resolveMarkdownFileLink("/Users/u/proj", "section", {
      relativeBasePath: "/Users/u/proj/docs/文档.md",
    });
    expect(link).toBeNull();
  });

  it("缺省 relativeBasePath 时保持旧行为：纯文件名不解析，./x 按 workspace 根拼接", () => {
    expect(resolveMarkdownFileLink("/Users/u/proj", "P-AI-02.png")).toBeNull();
    const link = resolveMarkdownFileLink("/Users/u/proj", "./P-AI-02.png");
    expect(link?.path).toBe("/Users/u/proj/P-AI-02.png");
  });
});
