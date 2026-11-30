import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TestContext } from "vitest";
import { DATA_DIR_ENV } from "../src/core/paths.js";

export function createTempDir(test: TestContext, name: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), `tavily-cli-${name}-`));
  test.onTestFinished(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

export function useTempHome(test: TestContext, name: string): void {
  const previous = process.env[DATA_DIR_ENV];
  process.env[DATA_DIR_ENV] = createTempDir(test, name);
  test.onTestFinished(() => {
    if (previous === undefined) delete process.env[DATA_DIR_ENV];
    else process.env[DATA_DIR_ENV] = previous;
  });
}
