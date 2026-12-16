import { beforeEach, describe, expect, it } from "vitest";
import { cli } from "./cli-helpers.js";
import { useTempHome } from "./temp-dir.js";

beforeEach((test) => useTempHome(test, "cli"));

describe("命令行", () => {
  it("帮助信息写入 stdout，正常退出", async () => {
    const { code, stdout, stderr } = await cli("--help");
    expect(code).toBe(0);
    expect(stdout).toContain("Usage: tavily-cli");
    expect(stderr).toBe("");
  });

  it("添加后可以列出掩码 key，未校准的账号有明确提示", async () => {
    const added = await cli("keys", "add", "main", "tvly-1234567890abcd");
    expect(added.code).toBe(0);
    expect(added.stderr).toContain("added main");
    const listed = await cli("keys", "list", "--json");
    expect(listed.code).toBe(0);
    expect(JSON.parse(listed.stdout).keys).toEqual([
      { label: "main", key: "tvly-…abcd", enabled: true },
    ]);
    const usage = await cli("usage");
    expect(usage.code).toBe(0);
    expect(usage.stdout).toContain("uncalibrated");
  });

  it.each([
    { args: ["search", "hello", "--nope"], error: "unknown option '--nope'" },
    { args: ["usage", "-f"], error: "-f requires --sync" },
  ])("参数错误只写一个输出流：$error", async ({ args, error }) => {
    const text = await cli(...args);
    expect(text.code).toBe(2);
    expect(text.stdout).toBe("");
    expect(text.stderr).toContain(error);
    const json = await cli(...args, "--json");
    expect(json.code).toBe(2);
    expect(json.stderr).toBe("");
    expect(JSON.parse(json.stdout)).toEqual({ error, code: "usage_error" });
  });

  it("缺少必填参数时不污染 stdout", async () => {
    const { code, stdout, stderr } = await cli("extract");
    expect(code).toBe(2);
    expect(stdout).toBe("");
    expect(stderr).toContain("missing required argument");
  });

  it("空号池返回额度错误和添加 key 的提示", async () => {
    const { code, stdout } = await cli("search", "hello", "--json");
    expect(code).toBe(3);
    expect(JSON.parse(stdout)).toEqual({
      error: "no keys configured; run tavily-cli keys add <label>",
      code: "quota_exhausted",
    });
  });

  it("全部跳过时按输出模式报告原因，不重复写入两个流", async () => {
    await cli("keys", "add", "main", "tvly-1234567890abcd");
    const text = await cli("search", "hello");
    expect(text.code).toBe(3);
    expect(text.stdout).toBe("");
    expect(text.stderr).toContain("error: no key with known remaining");
    expect(text.stderr).toContain("  main: uncalibrated");
    const json = await cli("search", "hello", "--json");
    expect(json.code).toBe(3);
    expect(json.stderr).toBe("");
    expect(JSON.parse(json.stdout)).toMatchObject({
      code: "quota_exhausted",
      details: { skips: [{ label: "main", reason: "uncalibrated", remaining: null }] },
    });
  });
});
