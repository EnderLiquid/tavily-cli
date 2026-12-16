import { DEFAULTS, type KeyEntry, keyId } from "../src/core/config.js";
import { labelsOf } from "../src/core/pool.js";
import { emptyKeyState, type KeyState, updateState } from "../src/core/state.js";

export const main: KeyEntry = { label: "main", key: "tvly-test-main", enabled: true };
export const backup: KeyEntry = { label: "backup", key: "tvly-test-backup", enabled: true };
export const config = { ...DEFAULTS, keys: [main, backup] };
const labels = labelsOf(config);

export function writeState(primary: Partial<KeyState>, secondary?: Partial<KeyState>) {
  return updateState(labels, (state) => {
    state.keys[keyId(main.key)] = { ...emptyKeyState(main.label), ...primary };
    if (secondary) state.keys[keyId(backup.key)] = { ...emptyKeyState(backup.label), ...secondary };
  });
}

export function readKeyState(entry = main) {
  return updateState(labels, (state) => {
    const value = state.keys[keyId(entry.key)];
    if (!value) throw new Error(`缺少账号状态：${entry.label}`);
    return value;
  });
}

export function usage(
  planUsage: number,
  planLimit: number | null = 1000,
  keyLimit: number | null = null,
  keyUsage = 0,
) {
  return {
    key: { usage: keyUsage, limit: keyLimit },
    account: { plan_usage: planUsage, plan_limit: planLimit },
  };
}
