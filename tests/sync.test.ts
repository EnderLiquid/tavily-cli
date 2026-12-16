import { beforeEach, describe, expect, it, vi } from "vitest";
import { syncKey, usageTruth } from "../src/core/sync.js";
import { config, main, readKeyState, usage, writeState } from "./state-fixture.js";
import { useTempHome } from "./temp-dir.js";

describe("额度真值", () => {
  it("账号和 key 都有限额时取剩余额度较小的一方", () => {
    expect(usageTruth(usage(990, 1000, 100, 80)).baseRemaining).toBe(10);
    expect(usageTruth(usage(950, 1000, 100, 80)).baseRemaining).toBe(20);
  });

  it("只受有上限的一方约束，两者都不限额时才标记为无限", () => {
    expect(usageTruth(usage(169)).baseRemaining).toBe(831);
    expect(usageTruth(usage(0, null, 100, 80)).baseRemaining).toBe(20);
    expect(usageTruth(usage(0, null, null)).unlimited).toBe(true);
  });

  it("拒绝缺少账号信息的响应", () => {
    expect(() => usageTruth({ key: {} })).toThrow("missing account");
  });
});

describe("额度校准", () => {
  beforeEach((test) => useTempHome(test, "sync"));

  const fakeApi = (planUsage: number) => ({
    post: vi.fn(),
    getUsage: vi.fn().mockResolvedValue(usage(planUsage)),
  });

  it("只扣除服务器已计入的消耗，清除临时扣减并重置调用计数", async () => {
    await writeState({
      baseRemaining: 900,
      planUsage: 100,
      settled: 10,
      penalty: 7,
      callsSinceSync: 10,
    });
    const outcome = await syncKey(config, main, { api: fakeApi(103) });
    expect(outcome.ok).toBe(true);
    expect(await readKeyState()).toMatchObject({
      baseRemaining: 897,
      planUsage: 103,
      settled: 7,
      penalty: 0,
      callsSinceSync: 0,
      syncingUntil: null,
    });
  });

  it.each([
    { settled: 5, penalty: 7 },
    { settled: 0, penalty: 0 },
  ])("计数不变时保留消耗 $settled，扣减为 $penalty", async ({ settled, penalty }) => {
    await writeState({ baseRemaining: 100, planUsage: 900, settled, penalty: 7 });
    expect((await syncKey(config, main, { api: fakeApi(900) })).ok).toBe(true);
    expect(await readKeyState()).toMatchObject({ baseRemaining: 100, settled, penalty });
  });

  it("计费周期翻转时清零已结算和临时扣减", async () => {
    await writeState({ baseRemaining: 5, planUsage: 995, settled: 3, penalty: 4 });
    await syncKey(config, main, { api: fakeApi(0) });
    expect(await readKeyState()).toMatchObject({ baseRemaining: 1000, settled: 0, penalty: 0 });
  });

  it("失败时记录原因并释放租约，保留原余额", async () => {
    await writeState({ baseRemaining: 100, planUsage: 900 });
    const client = fakeApi(900);
    client.getUsage.mockRejectedValue(new Error("boom"));
    expect((await syncKey(config, main, { api: client })).ok).toBe(false);
    expect(await readKeyState()).toMatchObject({
      syncingUntil: null,
      lastError: "boom",
      baseRemaining: 100,
    });
  });

  it("强制校准可以跳过最小间隔，不能抢占未过期的租约", async () => {
    const now = Date.now();
    const client = fakeApi(900);
    await writeState({ lastSyncAttemptAt: now, syncingUntil: now + 5000 });
    const options = { api: client, now, force: true };
    expect((await syncKey(config, main, options)).skipped).toBe(true);
    expect((await syncKey(config, main, { api: client, now: now + 5001 })).skipped).toBe(true);
    expect(client.getUsage).not.toHaveBeenCalled();
    expect((await syncKey(config, main, { ...options, now: now + 5001 })).ok).toBe(true);
    expect(client.getUsage).toHaveBeenCalledOnce();
  });
});
