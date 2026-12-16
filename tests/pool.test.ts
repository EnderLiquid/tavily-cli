import { describe, expect, it } from "vitest";
import { DEFAULTS, keyId } from "../src/core/config.js";
import { remainingOf, selectKey } from "../src/core/pool.js";
import { emptyKeyState, type KeyState, type State } from "../src/core/state.js";

const config = {
  ...DEFAULTS,
  keys: ["a", "b", "c"].map((label) => ({ label, key: `tvly-${label}`, enabled: true })),
};

function stateWith(values: Record<string, Partial<KeyState>>): State {
  const state: State = { version: 1, cursor: null, keys: {} };
  for (const { label, key } of config.keys) {
    state.keys[keyId(key)] = { ...emptyKeyState(label), ...values[label] };
  }
  return state;
}

describe("选号与预留", () => {
  it("按配置顺序轮询，到末尾后回到第一个账号", () => {
    const ready = { baseRemaining: 100 };
    const state = stateWith({ a: ready, b: ready, c: ready });
    const next = () => selectKey(config, state, 1).selection?.entry.label;
    expect(Array.from({ length: 4 }, next)).toEqual(["a", "b", "c", "a"]);
    expect(state.cursor).toBe("a");
  });

  it("余额恰好够用时也能选中，并立即预留避免重复使用", () => {
    const state = stateWith({ a: { baseRemaining: 4 } });
    expect(selectKey(config, state, 4, 1000).selection?.entry.label).toBe("a");
    expect(state.keys[keyId("tvly-a")]).toMatchObject({ pending: 4, pendingAt: 1000 });
    expect(selectKey(config, state, 1, 1001).selection).toBeNull();
  });

  it("跳过禁用、失效、冷却和未校准的账号，不发起后台校准", () => {
    const disabled = { label: "off", key: "tvly-off", enabled: false };
    const state = stateWith({
      a: { baseRemaining: 100, invalid: { reason: "401", at: 1 } },
      b: { baseRemaining: 100, cooldownUntil: 2000 },
    });
    const result = selectKey({ ...config, keys: [disabled, ...config.keys] }, state, 1, 1000);
    expect(result.selection).toBeNull();
    expect(result.skips.map((skip) => skip.reason)).toEqual([
      "disabled",
      "invalid",
      "cooldown",
      "uncalibrated",
    ]);
    expect(result.toSync).toEqual([]);
  });

  it("跳过余额不足的账号并登记后台校准", () => {
    const state = stateWith({ a: { baseRemaining: 2 }, b: { baseRemaining: 100 } });
    const result = selectKey(config, state, 5);
    expect(result.selection?.entry.label).toBe("b");
    expect(result.skips).toEqual([{ label: "a", reason: "insufficient", remaining: 2 }]);
    expect(result.toSync.map((entry) => entry.label)).toEqual(["a"]);
  });

  it("未到最小间隔或租约仍有效时不重复登记校准", () => {
    const state = stateWith({
      a: { baseRemaining: 0, lastSyncAttemptAt: 99_000 },
      b: { baseRemaining: 0, syncingUntil: 200_000 },
      c: { baseRemaining: 100 },
    });
    const result = selectKey(config, state, 5, 100_000);
    expect(result.selection?.entry.label).toBe("c");
    expect(result.toSync).toEqual([]);
  });

  it("无限额账号始终可以承担预估消耗", () => {
    const state = stateWith({ a: { unlimited: true } });
    expect(selectKey(config, state, 999).selection?.entry.label).toBe("a");
  });
});

it("余额扣除已结算、预留和临时扣减，最低为零", () => {
  const key = { ...emptyKeyState("a"), baseRemaining: 100, settled: 5, pending: 3, penalty: 2 };
  expect(remainingOf(key)).toBe(90);
  expect(remainingOf({ ...key, baseRemaining: 9 })).toBe(0);
});
