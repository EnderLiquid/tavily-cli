import { onTestFinished, vi } from "vitest";
import { runCli } from "../src/cli.js";
import * as runner from "../src/core/runner.js";

/** 每次调用单独捕获两个输出流，避免连续执行的命令相互污染。 */
export async function cli(...args: string[]) {
  const out = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const err = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  try {
    const code = await runCli(["node", "tavily-cli", ...args]);
    return {
      code,
      stdout: out.mock.calls.map(([chunk]) => chunk).join(""),
      stderr: err.mock.calls.map(([chunk]) => chunk).join(""),
    };
  } finally {
    out.mockRestore();
    err.mockRestore();
  }
}

/** 命令层测试只关心请求参数和输出，不触发选号。 */
export function mockPost(data: Record<string, unknown> = {}) {
  const post = vi.spyOn(runner, "postWithPool").mockResolvedValue({ data, label: "main" });
  onTestFinished(() => post.mockRestore());
  return post;
}
