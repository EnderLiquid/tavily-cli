import { beforeEach, describe, expect, it } from "vitest";
import { penalize, remainingOf } from "../src/core/pool.js";
import { config, main, readKeyState, writeState } from "./state-fixture.js";
import { useTempHome } from "./temp-dir.js";

describe("额度收紧", () => {
  beforeEach((test) => useTempHome(test, "penalty"));

  it("只退回本次预留，收紧后剩余额度比本次预估少一分", async () => {
    await writeState({ baseRemaining: 100, settled: 5, pending: 7, pendingAt: Date.now() });
    await penalize(config, main, 2);
    const state = await readKeyState();
    expect(state).toMatchObject({ pending: 5, settled: 5, penalty: 89 });
    expect(remainingOf(state)).toBe(1);
  });

  it("重复失败不叠加扣减，也不放宽已有的更严格限制", async () => {
    await writeState({ baseRemaining: 100, penalty: 50 });
    await penalize(config, main, 2);
    expect((await readKeyState()).penalty).toBe(99);
    await penalize(config, main, 2);
    expect((await readKeyState()).penalty).toBe(99);
    await penalize(config, main, 5);
    expect((await readKeyState()).penalty).toBe(99);
  });
});
