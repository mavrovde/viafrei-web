/**
 * #1061 against the REAL built shell and the API stand-in (`api-stand-in.ts`: the contract mock's answers over HTTP) (no database,
 * no network). The card pager itself is gone: the API's cards carry their whole list (the motorway cards fold every
 * row in place, `motorway-layers.ts`), as prod's v0.11.7 rendered them, and 0efe9a4 retired the `/fragment/more` card
 * route; a stop's departures fold is the one pager left (`place-departures-938.e2e.ts`).
 *
 *  - the page-wide sweep (`entry-sweep.ts`): every entry says where, a placed entry carries its map links — over the
 *    motorway pages and the Köln place page, and over a planted page with one where line removed, which it refuses.
 */
import { type ChildProcess } from "node:child_process";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";
import { sweepEntries } from "./entry-sweep.js";

const PORT = 8857;
const BASE = `http://127.0.0.1:${String(PORT)}`;

let browser: Browser;
let shell: ChildProcess;
let api: Awaited<ReturnType<typeof startApiStandIn>>;

beforeAll(async () => {
  // the sweep judges production's heaviest motorway pages: the A1 and the A7 at production scale (#1064)
  api = await startApiStandIn({ scale: "production" });
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url, WEB_TILE_TIMEOUT_MS: "2000" });
  browser = await chromium.launch();
}, 120_000);
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

describe("the page-wide entry sweep (#1061)", () => {
  const get = async (path: string): Promise<string> => (await fetch(`${BASE}${path}`)).text();

  it("every entry of the A1, the A7 and the Köln place page says where; a placed one carries its map links", async () => {
    for (const road of ["a1", "a7"]) {
      const de = sweepEntries(await get(`/de/autobahn/${road}`));
      expect(de.entries, road).toBeGreaterThan(20);
      expect(de.noWhere, `de ${road}`).toBe(0);
      expect(de.placedNoMap, `de ${road}`).toEqual([]);
      for (const lang of ["en", "tr"]) {
        const s = sweepEntries(await get(`/${lang}/autobahn/${road}`));
        expect(s.entries, `${lang} ${road}`).toBe(de.entries);
        // a translated page leaves out only the publisher's German place words the German page quotes
        expect(s.noWhere, `${lang} ${road}`).toBeLessThanOrEqual(de.quoted);
        expect(s.placedNoMap, `${lang} ${road}`).toEqual([]);
      }
    }
    const koeln = sweepEntries(await get("/de/place/koeln"));
    expect(koeln.noWhere).toBe(0);
    expect(koeln.placedNoMap).toEqual([]);
  }, 60_000);

  it("the sweep can say no: a planted entry with its where line removed, a placed one with its map links removed", async () => {
    const html = await get("/de/autobahn/a1");
    const noWhere = html.replace(/<span class="entry__l entry__where">[\s\S]*?<\/span>(?=<span class="entry__l entry__dir">)/u, "");
    expect(sweepEntries(noWhere).noWhere).toBe(1);
    const placed = /<span class="entry__l entry__where">(?:(?!<\/span><span class="entry__l).)*<a [\s\S]*?<span class="entry__l entry__src">[\s\S]*?<\/span>/u.exec(html)?.[0];
    expect(placed, "the page holds a placed entry").toBeDefined();
    const noMap = html.replace(placed!, placed!.replace(/<span class="entry__l entry__src">[\s\S]*?<\/span>$/u, '<span class="entry__l entry__src">x</span>'));
    expect(sweepEntries(noMap).placedNoMap.length).toBeGreaterThan(0);
  }, 30_000);
});
