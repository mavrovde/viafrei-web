/**
 * #864: on a München place page, the parking card's live answer never says "no car park has free spaces" when the
 * city publishes no occupancy at all. Against the REAL built shell, an API stand-in (`api-stand-in.ts`) and the
 * MCP stub (`test/mcp-stub.ts`). Read from the browser, in German and in English.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startShell } from "./server.js";
import { startApiStandIn } from "./api-stand-in.js";
import { startMcpStub } from "../test/mcp-stub.js";

const PORT = 8833;
const BASE = `http://127.0.0.1:${String(PORT)}`;
/** A person's browser: the headless one's own user agent reads as a crawler, and a crawler is asked nothing. */
const PERSON_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
let browser: Browser;
let shell: ChildProcess;
let digest: Awaited<ReturnType<typeof startApiStandIn>>;
let mcp: Awaited<ReturnType<typeof startMcpStub>>;

beforeAll(async () => {
  digest = await startApiStandIn();
  mcp = await startMcpStub();
  shell = await startShell(PORT, { VIAFREI_API_URL: digest.url, WEB_MCP_URL: mcp.url, WEB_TILE_TIMEOUT_MS: "2000" });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await digest?.close();
  await mcp?.close();
});

describe("the München parking answer says the occupancy is not published (#864)", () => {
  for (const [path, want, never] of [
    ["/de/place/muenchen", "veröffentlicht der Betreiber keine Live-Belegung", "kein Parkhaus in der Nähe freie Plätze"],
    ["/en/place/muenchen", "publish no live occupancy", "No car park nearby reports free spaces"],
  ] as const) {
    it(path, async () => {
      const ctx = await browser.newContext({ userAgent: PERSON_UA });
      const page = await ctx.newPage();
      const r = await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      expect(r?.status(), path).toBeLessThan(400);
      await page.waitForSelector("#pcard-parking");
      const answer = (await page.locator("#pcard-parking .qa-answer__text").first().textContent()) ?? "";
      expect(answer, path).toContain(want);
      expect(await page.locator("#pcard-parking").textContent(), path).not.toContain(never);
      await ctx.close();
    });
  }
});
