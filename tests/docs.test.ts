import { readFileSync } from "node:fs";
import { searchParameters } from "@tavily/core/parameters";
import { describe, expect, it } from "vitest";
import { buildProgram } from "../src/cli.js";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const lines = read("../skills/tavily/references/cli.md").split(/\r?\n/);
const program = buildProgram();

/** 只读取本节参数表首列，示例和说明里引用的选项不能代替参数定义。 */
function documentedFlags(title: string): Set<string> {
  const start = lines.indexOf(`## ${title}`);
  expect(start, `缺少命令参考小节：${title}`).toBeGreaterThanOrEqual(0);
  const flags = new Set<string>();
  for (const row of lines.slice(start + 1)) {
    if (row.startsWith("## ")) break;
    if (!row.startsWith("|")) continue;
    const column = row.replaceAll("\\|", "").split("|")[1] ?? "";
    for (const flag of column.match(/--[a-z][a-z0-9-]*/g) ?? []) flags.add(flag);
  }
  return flags;
}

describe("命令参考", () => {
  it("各节参数表与对应命令的可见选项完全一致", () => {
    for (const cmd of [program, ...program.commands]) {
      const title = cmd === program ? "全局选项" : cmd.name();
      const options = cmd.createHelp().visibleOptions(cmd);
      const flags = new Set(options.flatMap((option) => option.long ?? []));
      if (cmd !== program) flags.delete("--help");
      expect(documentedFlags(title), title).toEqual(flags);
    }
  });

  it("search 注册 SDK 的全部公开参数", () => {
    const search = program.commands.find((cmd) => cmd.name() === "search");
    const expected = Object.keys(searchParameters)
      .filter((name) => name !== "query" && name !== "includeUsage")
      .map((name) => (name === "searchDepth" ? "depth" : name));
    expect(search?.options.map((option) => option.attributeName())).toEqual(
      expect.arrayContaining(expected),
    );
  });

  it("项目文档和 Skill 链接到同一份命令参考", () => {
    expect(read("../docs/cli.md")).toContain("(../skills/tavily/references/cli.md)");
    expect(read("../skills/tavily/SKILL.md")).toContain("(references/cli.md)");
  });
});
