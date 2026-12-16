import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { crawlSlug } from "../src/ui/artifact.js";
import { cli, mockPost } from "./cli-helpers.js";
import { createTempDir, useTempHome } from "./temp-dir.js";

const site = "https://example.com";
const page = "https://example.com/docs/page?x=1";
const failed = { url: "https://example.com/bad", error: "timeout" };
const fixture = {
  base_url: site,
  results: [
    { url: page, raw_content: "正文一" },
    { url: page, raw_content: "正文二" },
    { url: "https://example.com/empty", raw_content: "" },
  ],
  failed_results: [failed],
};

describe("crawl 输出", () => {
  let dir: string;
  let file: string;
  const files = ["example.com_docs_page_x_1.md", "example.com_docs_page_x_1-2.md"];

  beforeEach((test) => {
    useTempHome(test, "crawl");
    const workspace = createTempDir(test, "crawl-out");
    dir = path.join(workspace, "pages");
    file = path.join(workspace, "crawl.json");
  });

  it("逐页写入正文，同名时加序号，跳过空页并单独报告失败", async () => {
    mockPost(fixture);
    const result = await cli("crawl", site, "--output-dir", dir, "--format", "text");
    const { code, stdout, stderr } = result;
    expect(code).toBe(0);
    expect(readdirSync(dir).sort()).toEqual([...files].sort());
    expect(stdout.trim().split(/\r?\n/)).toEqual(files.map((name) => path.join(dir, name)));
    expect(files.map((name) => readFileSync(path.join(dir, name), "utf8"))).toEqual([
      `# ${page}\n\n正文一\n`,
      `# ${page}\n\n正文二\n`,
    ]);
    expect(stderr).toContain(`Saved 2 pages to ${dir}${path.sep}`);
    expect(stderr).toContain("Failed 1 page:");
    expect(stderr).toContain(`${failed.url}: timeout`);
  });

  it("--output-dir 与 --json 并用时仍写入页面，失败信息只进 JSON", async () => {
    mockPost(fixture);
    const { code, stdout, stderr } = await cli("crawl", site, "--output-dir", dir, "--json");
    expect(code).toBe(0);
    expect(JSON.parse(stdout)).toEqual(fixture);
    expect(readdirSync(dir).sort()).toEqual([...files].sort());
    expect(stderr).toContain(`Saved 2 pages to ${dir}${path.sep}`);
    expect(stderr).not.toContain("Failed");
  });

  async function saveJson(...args: string[]) {
    mockPost(fixture);
    const result = await cli("crawl", site, ...args, "-o", file);
    expect(result.code).toBe(0);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(fixture);
    expect(result.stderr).toContain(`saved to ${file}`);
    return result;
  }

  it("-o 与 --output-dir 并用时 stdout 仍是文件路径", async () => {
    const { stdout } = await saveJson("--output-dir", dir);
    expect(stdout.trim().split(/\r?\n/)).toEqual(files.map((name) => path.join(dir, name)));
  });

  it("单独使用 -o 时仍输出正文并报告失败", async () => {
    const { stdout, stderr } = await saveJson();
    expect(stdout).toContain(`# ${page}`);
    expect(stdout).toContain("正文一");
    expect(stderr).toContain("Failed 1 page:");
  });

  it("-o 与 --json 并用时 stdout 仍是完整响应", async () => {
    const { stdout } = await saveJson("--json");
    expect(JSON.parse(stdout)).toEqual(fixture);
  });

  it("发请求前拒绝空的输出目录名", async () => {
    const post = mockPost();
    const { code, stdout, stderr } = await cli("crawl", site, "--output-dir", "");
    expect(code).toBe(2);
    expect(stdout).toBe("");
    expect(stderr).toContain("--output-dir must not be empty");
    expect(post).not.toHaveBeenCalled();
  });

  it("零结果时仍创建目录，stdout 不输出路径", async () => {
    mockPost({ results: [], failed_results: [] });
    const { code, stdout, stderr } = await cli("crawl", site, "--output-dir", dir);
    expect(code).toBe(0);
    expect(existsSync(dir)).toBe(true);
    expect(stdout).toBe("");
    expect(stderr).toContain(`Saved 0 pages to ${dir}${path.sep}`);
  });
});

it("extract 部分失败时正文和诊断分流", async (test) => {
  useTempHome(test, "extract");
  mockPost({ results: [{ url: page, raw_content: "成功" }], failed_results: [failed] });
  const { code, stdout, stderr } = await cli("extract", page, failed.url);
  expect(code).toBe(0);
  expect(stdout).toContain(`# ${page}`);
  expect(stdout).not.toContain("Failed");
  expect(stderr).toContain("Failed 1 page:");
  expect(stderr).toContain(`${failed.url}: timeout`);
});

describe("抓取页面的文件名", () => {
  it("按 URL 层级生成并替换特殊字符", () => {
    expect(crawlSlug(page)).toBe("example.com_docs_page_x_1");
    expect(crawlSlug("https://example.com/")).toBe("example.com");
  });

  it("避开 Windows 设备名和末尾的点", () => {
    expect(crawlSlug("https://con.example/x")).toBe("_con.example_x");
    expect(crawlSlug("https://example.com/path.")).toBe("example.com_path");
  });

  it("截断长文件名时保留稳定后缀，区分相同前缀的 URL", () => {
    const prefix = `${site}/${"a".repeat(300)}`;
    const slug = crawlSlug(`${prefix}1`);
    expect([...slug]).toHaveLength(120);
    expect(slug).toMatch(/-[0-9a-f]{8}$/);
    expect(crawlSlug(`${prefix}1`)).toBe(slug);
    expect(crawlSlug(`${prefix}2`)).not.toBe(slug);
  });
});
