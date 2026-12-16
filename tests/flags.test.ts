import { beforeEach, describe, expect, it } from "vitest";
import { cli, mockPost } from "./cli-helpers.js";
import { useTempHome } from "./temp-dir.js";

const url = "https://example.com/a";
const urls = [url, "https://example.com/b"];
const inputs = { extract: { urls: [url] }, crawl: { url }, search: { query: url } };

beforeEach((test) => useTempHome(test, "flags"));

describe("页面元数据选项", () => {
  it.each([
    ["extract", "--include-favicon", "include_favicon"],
    ["extract", "--include-published-date", "include_published_date"],
    ["crawl", "--include-favicon", "include_favicon"],
    ["search", "--include-published-date", "include_published_date"],
  ] as const)("%s 只在开启 %s 时发送 %s", async (command, flag, field) => {
    const post = mockPost();
    expect((await cli(command, url, "--json")).code).toBe(0);
    const defaults = { ...inputs[command], include_usage: true };
    expect(post.mock.lastCall?.[2]).toStrictEqual(defaults);
    expect((await cli(command, url, flag, "--json")).code).toBe(0);
    expect(post.mock.lastCall?.[2]).toEqual({ ...defaults, [field]: true });
  });

  it("批量抽取时原样输出图标、日期和 null", async () => {
    const data = {
      results: [
        {
          url,
          favicon: "https://example.com/favicon.ico",
          published_date: "Tue, 01 Dec 2026 00:00:00 GMT",
        },
        { url: urls[1], published_date: null },
      ],
    };
    const post = mockPost(data);
    const flags = ["--include-favicon", "--include-published-date"];
    const result = await cli("extract", ...urls, ...flags, "--json");
    expect(result.code).toBe(0);
    expect(post.mock.lastCall?.[2]).toEqual({
      urls,
      include_usage: true,
      include_favicon: true,
      include_published_date: true,
    });
    expect(JSON.parse(result.stdout)).toEqual(data);
  });

  it.each([
    ["map", "--include-favicon"],
    ["crawl", "--include-published-date"],
  ])("%s 在发请求前拒绝不支持的 %s", async (command, flag) => {
    const post = mockPost();
    const { code, stderr } = await cli(command, url, flag);
    expect(code).toBe(2);
    expect(stderr).toContain("unknown option");
    expect(post).not.toHaveBeenCalled();
  });
});
