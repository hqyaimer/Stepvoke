import { describe, expect, it } from "vitest";
import { resourcePath } from "./routes.ts";

const SITE = "1978123456789012480";
const DEP = "1978123456789012481";

describe("resourcePath", () => {
  it.each([
    ["stepvoke-site://usage", "/api/v1/sites/usage"],
    ["stepvoke-site://plans", "/api/v1/sites/plans"],
    ["stepvoke-site://sites", "/api/v1/sites"],
    ["stepvoke-site://sites?cursor=", "/api/v1/sites"],
    ["stepvoke-site://sites?cursor=a%2Fb&limit=20", "/api/v1/sites?cursor=a%2Fb&limit=20"],
    [`stepvoke-site://sites/${SITE}`, `/api/v1/sites/${SITE}`],
    [
      `stepvoke-site://sites/${SITE}/deployments?cursor=x`,
      `/api/v1/sites/${SITE}/deployments?cursor=x`,
    ],
    [`stepvoke-site://sites/${SITE}/deployments/${DEP}`, `/api/v1/sites/${SITE}/deployments/${DEP}`],
    [`stepvoke-site://sites/${SITE}/cover`, `/api/v1/sites/${SITE}/cover`],
    [
      `stepvoke-site://sites/${SITE}/deployments/${DEP}/logs?offset=12`,
      `/api/v1/sites/${SITE}/deployments/${DEP}/logs?offset=12`,
    ],
  ])("maps %s", (uri, path) => {
    expect(resourcePath(uri)).toBe(path);
  });

  it.each([
    "stepvoke-site://other",
    "https://sites/1",
    "stepvoke-site://usage?cursor=1",
    "stepvoke-site://plans?limit=1",
    "stepvoke-site://plans/free",
    "stepvoke-site://sites/abc",
    "stepvoke-site://sites/0123",
    "stepvoke-site://sites/1/deployments/2/logs/extra",
    "stepvoke-site://sites/1/cover/2",
    "stepvoke-site://sites/1/cover?offset=1",
    "stepvoke-site://sites/1/settings",
    "stepvoke-site://sites/1/deployments/2/logs?offset=-1",
    "stepvoke-site://sites?limit=1e3",
    "stepvoke-site://sites?cursor=a&cursor=b",
    "stepvoke-site://sites/1/deployments/2?offset=1",
    "stepvoke-site://user@sites",
    "stepvoke-site://sites/..%2Fusage",
    "not a uri",
  ])("rejects %s", (uri) => {
    expect(resourcePath(uri)).toBeUndefined();
  });
});
