/** One module reads the process's environment (`lib/process-env.ts`): what the site is told from outside has one door. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { processEnv } from "../src/lib/process-env.js";

const SRC = join(import.meta.dirname, "../src");
const DOORS: Readonly<Record<string, string>> = {
  "lib/process-env.ts": "the door itself",
  "server/no-autostart.ts": "sets the framework's own variable before the framework is loaded",
};
const code = (text: string): string => text.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gmu, "");

describe("the process's environment", () => {
  it("is read by one module", () => {
    const readers = readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.(?:ts|astro)$/u.test(f))
      .filter((f) => /\bprocess\??\.env\b|import\.meta\.env/u.test(code(readFileSync(join(SRC, f), "utf8")).replace(/\)\.process\?\.env/gu, "process.env")));
    expect(readers.sort((a, b) => a.localeCompare(b)), "take an Env and default to processEnv()").toEqual(Object.keys(DOORS).sort((a, b) => a.localeCompare(b)));
  });

  it("is the live one: a variable set later is seen", () => {
    process.env["VF_PROCESS_ENV_TEST"] = "now";
    try {
      expect(processEnv()["VF_PROCESS_ENV_TEST"]).toBe("now");
    } finally {
      delete process.env["VF_PROCESS_ENV_TEST"];
    }
  });
});
