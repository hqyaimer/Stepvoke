import { describe, expect, it } from "vitest";
import { resolveDefaultEmbeddedSearchBackend } from "../src/app/embedded-search-backend.js";

describe("resolveDefaultEmbeddedSearchBackend", () => {
  it("uses bundled bfs, ugrep, and ripgrep paths by default", () => {
    expect(
      resolveDefaultEmbeddedSearchBackend({
        env: {
          STEPVOKE_BFS_BINARY: "/opt/stepvoke/tools/bfs/bfs",
          STEPVOKE_RG_BINARY: "/opt/stepvoke/tools/ripgrep/rg",
          STEPVOKE_UGREP_BINARY: "/opt/stepvoke/tools/ugrep/ugrep",
        },
      }),
    ).toEqual({
      kind: "native-binaries",
      findCommand: "/opt/stepvoke/tools/bfs/bfs",
      grepCommand: "/opt/stepvoke/tools/ugrep/ugrep",
      rgCommand: "/opt/stepvoke/tools/ripgrep/rg",
    });
  });

  it("falls back to bfs, ugrep, and rg command names when bundled paths are unavailable", () => {
    expect(resolveDefaultEmbeddedSearchBackend({ env: {} })).toEqual({
      kind: "native-binaries",
      findCommand: "bfs",
      grepCommand: "ugrep",
      rgCommand: "rg",
    });
  });

  it("preserves the explicit internal CLI compatibility override", () => {
    expect(
      resolveDefaultEmbeddedSearchBackend({
        env: { STEPVOKE_EMBEDDED_SEARCH_COMMAND: "/tmp/stepvoke-test" },
      }),
    ).toEqual({
      kind: "internal-cli",
      command: "/tmp/stepvoke-test",
      args: ["__internal-search"],
    });
  });
});
