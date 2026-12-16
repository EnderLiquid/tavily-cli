import { TavilyRequestError } from "@tavily/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApi } from "../src/core/client.js";
import { addKey } from "../src/core/config.js";
import { remainingOf } from "../src/core/pool.js";
import { drain, pendingCount } from "../src/core/queue.js";
import { cli } from "./cli-helpers.js";
import { backup, config, main, readKeyState, usage, writeState } from "./state-fixture.js";
import { useTempHome } from "./temp-dir.js";

// 只替换网络边界，选号、锁事务、结算和退出前的后台校准都走真实路径。
vi.mock("../src/core/client.js", () => ({ createApi: vi.fn() }));

const post = vi.fn<(key: string) => Promise<unknown>>();
const getUsage = vi.fn<(key: string) => Promise<unknown>>();
const active = { baseRemaining: 100, planUsage: 900, settled: 5 };

function request(...args: string[]) {
  return cli("search", "hello", "--depth", "advanced", "--json", ...args);
}

function httpError(status: number) {
  return new TavilyRequestError({ status, message: `HTTP ${status}`, body: {} });
}

beforeEach(async (test) => {
  useTempHome(test, "runner");
  post.mockReset().mockResolvedValue({ usage: { credits: 1 } });
  getUsage.mockReset().mockResolvedValue(usage(900));
  vi.mocked(createApi).mockImplementation((_, key) => ({
    post: () => post(key),
    getUsage: () => getUsage(key),
  }));
  for (const { label, key } of config.keys) await addKey(label, key);
});

// 即使用例中途失败，也不能让后台任务跨越临时 HOME 的生命周期。
afterEach(() => drain(config.drainTimeoutSec * 1000));

describe("请求结算与校准", () => {
  it.each([
    { reply: { usage: { credits: 1 } }, charge: 1 },
    { reply: { usage: { credits: 0 } }, charge: 0 },
    { reply: {}, charge: 2 },
  ])("预留两分，按响应 $reply 结算 $charge 分，不动其他预留", async ({ reply, charge }) => {
    await writeState({ ...active, pending: 3, pendingAt: Date.now() });
    let inFlight = 0;
    post.mockImplementationOnce(async () => {
      inFlight = (await readKeyState()).pending;
      return reply;
    });
    expect((await request()).code).toBe(0);
    expect(inFlight).toBe(5);
    expect(await readKeyState()).toMatchObject({
      pending: 3,
      settled: 5 + charge,
      callsSinceSync: 1,
    });
    expect(getUsage).not.toHaveBeenCalled();
  });

  it("达到调用阈值后，命令退出前完成周期校准", async () => {
    await writeState({ ...active, callsSinceSync: config.syncEvery - 1 });
    getUsage.mockResolvedValueOnce(usage(901));
    expect((await request()).code).toBe(0);
    expect(pendingCount()).toBe(0);
    expect(getUsage.mock.calls).toEqual([[main.key]]);
    expect(await readKeyState()).toMatchObject({ baseRemaining: 99, callsSinceSync: 0 });
  });

  it("全部跳过时等待余额校准，重新选号后再请求", async () => {
    await writeState({ baseRemaining: 0, planUsage: 1000 });
    getUsage.mockResolvedValueOnce(usage(0));
    expect((await request()).code).toBe(0);
    expect(getUsage.mock.calls).toEqual([[main.key]]);
    expect(post.mock.calls).toEqual([[main.key]]);
    expect(await readKeyState()).toMatchObject({ baseRemaining: 1000, settled: 1, pending: 0 });
  });
});

describe("请求失败与换号", () => {
  beforeEach(async () => {
    await writeState({ ...active, lastSyncAttemptAt: Date.now() }, active);
  });

  async function failOver(status: number) {
    post.mockRejectedValueOnce(httpError(status));
    expect((await request()).code).toBe(0);
    expect(post.mock.calls).toEqual([[main.key], [backup.key]]);
    expect(await readKeyState(backup)).toMatchObject({ pending: 0, settled: 6 });
    const failed = await readKeyState();
    expect(failed).toMatchObject({ pending: 0, settled: 5 });
    return failed;
  }

  it.each([401, 403])("%i 标记账号失效并换号", async (status) => {
    const failed = await failOver(status);
    expect(failed.invalid?.reason).toBe(`HTTP ${status}`);
    expect(getUsage).not.toHaveBeenCalled();
  });

  it("429 冷却一分钟并换号，不标记失效", async () => {
    const start = Date.now();
    const failed = await failOver(429);
    expect(failed.cooldownUntil).toBeGreaterThanOrEqual(start + 60_000);
    expect(failed.cooldownUntil).toBeLessThanOrEqual(Date.now() + 60_000);
    expect(failed.invalid).toBeNull();
  });

  it.each([432, 433])("%i 收紧余额，跳过最小间隔强制校准并换号", async (status) => {
    const failed = await failOver(status);
    expect(getUsage.mock.calls).toEqual([[main.key]]);
    expect(remainingOf(failed)).toBe(1);
  });

  it("禁止重试时不换号，失败退出前仍完成额度校准", async () => {
    post.mockRejectedValueOnce(httpError(432));
    getUsage.mockResolvedValueOnce(usage(1000));
    const { code, stdout } = await request("--retries", "0");
    expect(code).toBe(3);
    expect(JSON.parse(stdout).code).toBe("quota_exhausted");
    expect(pendingCount()).toBe(0);
    expect(post.mock.calls).toEqual([[main.key]]);
    expect(await readKeyState()).toMatchObject({ baseRemaining: 0, pending: 0, penalty: 0 });
  });

  it.each([
    { error: new Error("timeout"), expected: "network_error" },
    { error: httpError(434), expected: "api_error" },
    { error: httpError(503), expected: "api_error" },
  ])("$error.message 退回预留并直接失败，不重试", async ({ error, expected }) => {
    post.mockRejectedValueOnce(error);
    const { code, stdout } = await request();
    expect(code).toBe(4);
    expect(JSON.parse(stdout).code).toBe(expected);
    expect(post.mock.calls).toEqual([[main.key]]);
    expect(await readKeyState()).toMatchObject({
      pending: 0,
      settled: 5,
      penalty: 0,
      invalid: null,
    });
  });
});
