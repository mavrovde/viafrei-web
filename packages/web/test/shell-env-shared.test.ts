/**
 * Every suite or script that spawns the built shell takes its environment from `shellEnv` (`e2e/server.ts`), so a
 * setting the server requires at start (`WEB_FRAGMENT_KEY`, viafrei-web#287) is named once: the CSP suite kept its own
 * list, lacked the key, its server refused to start and all 24 of its tests skipped on the 0.20.0 branch run.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TEST_FRAGMENT_KEY, shellEnv } from "../e2e/server.js";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");
const SELF = join("test", "shell-env-shared.test.ts");
const files = ["e2e", "scripts", "test"].flatMap((d) => readdirSync(join(PKG, d)).filter((f) => /\.(ts|mjs)$/.test(f)).map((f) => join(d, f)));

describe("the shell's shared environment", () => {
  it("carries the test key, the closed MCP port and the caller's overrides", () => {
    const env = shellEnv(8123, { VIAFREI_API_URL: "http://127.0.0.1:1", GOOGLE_TAG: "G-0" });
    expect(env["WEB_FRAGMENT_KEY"]).toBe(TEST_FRAGMENT_KEY);
    expect(env["PORT"]).toBe("8123");
    expect(env["WEB_MCP_URL"]).toBe("http://127.0.0.1:9/mcp");
    expect(env["VIAFREI_API_URL"]).toBe("http://127.0.0.1:1");
    expect(env["GOOGLE_TAG"]).toBe("G-0");
  });

  it("is the only way a file starts the built entry (no copy of the list)", () => {
    const own = files.filter((f) => {
      if (f === SELF || f === join("e2e", "server.ts")) return false;
      const src = readFileSync(join(PKG, f), "utf8");
      return /\bspawn\(/.test(src) && /entry\.mjs|\bENTRY\b/.test(src) && !/shellEnv\(/.test(src);
    });
    expect(own).toEqual([]);
  });
});
