import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/core/runner.js", () => ({ postWithPool: vi.fn() }));

import { runCli } from "../src/cli.js";
import { postWithPool } from "../src/core/runner.js";
import { useTempHome } from "./temp-dir.js";

let stdout = "";
let stderr = "";

const fixture: Record<string, unknown> = {
  results: [
    {
      url: "https://example.com/docs",
      raw_content: "Body",
      favicon: "https://example.com/favicon.ico",
    },
  ],
  failed_results: [],
};

function args(...rest: string[]): string[] {
  return ["node", "tavily-cli", ...rest];
}

/** 最近一次请求传给 postWithPool 的请求体。 */
function lastBody(): Record<string, unknown> | undefined {
  const calls = vi.mocked(postWithPool).mock.calls;
  return calls.at(-1)?.[2];
}

beforeEach((test) => {
  useTempHome(test, "favicon");
  stdout = "";
  stderr = "";
  vi.mocked(postWithPool).mockReset();
  vi.mocked(postWithPool).mockResolvedValue({ data: fixture, label: "main" });
  vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
    stdout += String(chunk);
    return true;
  });
  vi.spyOn(process.stderr, "write").mockImplementation((chunk: unknown) => {
    stderr += String(chunk);
    return true;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("extract --include-favicon", () => {
  it("在开关开启时发送 include_favicon: true", async () => {
    const code = await runCli(
      args("extract", "https://example.com/docs", "--include-favicon", "--json"),
    );
    expect(code).toBe(0);
    expect(lastBody()).toMatchObject({
      urls: ["https://example.com/docs"],
      include_favicon: true,
    });
  });

  it("默认不发送 include_favicon", async () => {
    const code = await runCli(args("extract", "https://example.com/docs", "--json"));
    expect(code).toBe(0);
    expect(lastBody()).not.toHaveProperty("include_favicon");
  });

  it("在 help 中列出开关", async () => {
    expect(await runCli(args("extract", "--help"))).toBe(0);
    expect(stdout).toContain("--include-favicon");
  });

  it("响应中的 favicon 通过 --json 原样输出", async () => {
    const code = await runCli(
      args("extract", "https://example.com/docs", "--include-favicon", "--json"),
    );
    expect(code).toBe(0);
    expect(JSON.parse(stdout)).toEqual(fixture);
  });
});

describe("crawl --include-favicon", () => {
  it("在开关开启时发送 include_favicon: true", async () => {
    const code = await runCli(args("crawl", "https://example.com", "--include-favicon", "--json"));
    expect(code).toBe(0);
    expect(lastBody()).toMatchObject({ url: "https://example.com", include_favicon: true });
  });

  it("默认不发送 include_favicon", async () => {
    const code = await runCli(args("crawl", "https://example.com", "--json"));
    expect(code).toBe(0);
    expect(lastBody()).not.toHaveProperty("include_favicon");
  });

  it("在 help 中列出开关", async () => {
    expect(await runCli(args("crawl", "--help"))).toBe(0);
    expect(stdout).toContain("--include-favicon");
  });
});

describe("map 不支持 --include-favicon", () => {
  it("help 中不出现开关", async () => {
    expect(await runCli(args("map", "--help"))).toBe(0);
    expect(stdout).not.toContain("--include-favicon");
  });

  it("传入开关按参数错误处理", async () => {
    const code = await runCli(args("map", "https://example.com", "--include-favicon"));
    expect(code).toBe(2);
    expect(stderr).toContain("unknown option");
    expect(postWithPool).not.toHaveBeenCalled();
  });
});
