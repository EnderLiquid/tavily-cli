import { beforeEach, describe, expect, it } from "vitest";
import { addKey, loadConfig, maskKey, removeKey } from "../src/core/config.js";
import { CliError } from "../src/core/errors.js";
import { useTempHome } from "./temp-dir.js";

describe("账号配置", () => {
  beforeEach((test) => useTempHome(test, "config"));

  it("无配置文件时使用空号池和默认值", () => {
    const config = loadConfig();
    expect(config.keys).toEqual([]);
    expect(config.syncEvery).toBe(10);
    expect(config.retries).toBe(1);
    expect(config.drainTimeoutSec).toBe(10);
  });

  it("按添加顺序保存账号", async () => {
    await addKey("one", "tvly-1");
    await addKey("two", "tvly-2");
    expect(loadConfig().keys.map((entry) => entry.label)).toEqual(["one", "two"]);
  });

  it("拒绝重复的标签或 key", async () => {
    await addKey("one", "tvly-1");
    await expect(addKey("one", "tvly-2")).rejects.toBeInstanceOf(CliError);
    await expect(addKey("two", "tvly-1")).rejects.toBeInstanceOf(CliError);
  });

  it("拒绝包含空白的标签", async () => {
    await expect(addKey("two words", "tvly-2")).rejects.toBeInstanceOf(CliError);
  });

  it("移除账号后再次移除应报错", async () => {
    await addKey("one", "tvly-1");
    await removeKey("one");
    expect(loadConfig().keys).toEqual([]);
    await expect(removeKey("one")).rejects.toBeInstanceOf(CliError);
  });
});

it("掩码只保留前缀和末四位，短 key 整体隐藏", () => {
  expect(maskKey("tvly-dev-1234567890abcd")).toBe("tvly-…abcd");
  expect(maskKey("short")).toBe("…");
});
