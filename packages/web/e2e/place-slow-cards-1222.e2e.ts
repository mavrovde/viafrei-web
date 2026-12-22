/**
 * Owner 2026-12-22 against the REAL built shell: a place page whose card bundle takes 1,300 ms is the WHOLE page, composed
 * by the server in its one answer, exactly as a page whose cards came at once. Before, the page stopped waiting at
 * 1,200 ms and its filler put the cards in later: that page had no first block under the H1, no topic bar, no
 * departures steps, no in-place refresh and no icons, because the page decides all of them from the cards while it
 * renders (three place pages in four ended so on prod that day). Now the page waits for the cards inside its budget
 * (`WEB_PLACE_PAGE_CARDS_MS`), and past it loads itself again once (`place-late-cards-1166.e2e.ts`).
 *
 * Two shells over the same API stand-in: one through a front on loopback that holds the card bundle for 1,300 ms, one
 * straight. The slow page must carry every element id and every script the fast one carries.
 */
import type { ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { all, first } from "@viafrei/design/testing";
import { startShell } from "./server.js";
import { startApiStandIn } from "./api-stand-in.js";

const SLOW_PORT = 9032;
const FAST_PORT = 9033;
/** Late at the 1,200 ms the page waited before; inside the wait it has now. */
const BUNDLE_MS = 1_300;
const CEILING_MS = 2_000;
let slowShell: ChildProcess;
let fastShell: ChildProcess;
let front: Server;
let api: Awaited<ReturnType<typeof startApiStandIn>>;

beforeAll(async () => {
  api = await startApiStandIn();
  front = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "stub:/");
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string" && k !== "host") headers[k] = v;
    const pass = (): void => {
      fetch(`${api.url}${req.url ?? "/"}`, { headers, signal: AbortSignal.timeout(1_500) })
        .then(async (r) => res.writeHead(r.status, { "content-type": r.headers.get("content-type") ?? "application/json" }).end(Buffer.from(await r.arrayBuffer())))
        .catch(() => res.writeHead(502).end());
    };
    if (url.pathname === "/v1/place-cards") setTimeout(pass, BUNDLE_MS);
    else pass();
  });
  await new Promise<void>((r) => front.listen(0, "127.0.0.1", () => r()));
  const slow = `http://127.0.0.1:${String((front.address() as AddressInfo).port)}`;
  [slowShell, fastShell] = await Promise.all([startShell(SLOW_PORT, { VIAFREI_API_URL: slow, WEB_PLACE_TIMEOUT_MS: "" }), startShell(FAST_PORT, { VIAFREI_API_URL: api.url, WEB_PLACE_TIMEOUT_MS: "" })]);
});
afterAll(async () => {
  slowShell?.kill();
  fastShell?.kill();
  await new Promise<void>((r) => (front ? front.close(() => r()) : r()));
  await api?.close();
});

const get = async (port: number, path: string): Promise<{ status: number; ms: number; body: string }> => {
  const t0 = Date.now();
  const res = await fetch(`http://127.0.0.1:${String(port)}${path}`, { headers: { "accept-language": "de", "user-agent": "Mozilla/5.0" }, redirect: "manual", signal: AbortSignal.timeout(CEILING_MS + 500) });
  const body = await res.text();
  return { status: res.status, ms: Date.now() - t0, body };
};
/** Every element id of the document, sorted: what the page is made of. */
const idsOf = (html: string): string[] => all(html, "[id]").map((e) => e.attrs["id"] ?? "").sort();
/** The page's scripts but its structured data, by their length: the same scripts, whatever nonce each carries. */
const scriptsOf = (html: string): number => [...html.matchAll(/<script\b([^>]*)>/g)].filter((m) => !/type="application\/ld\+json"/.test(m[1] ?? "")).length;

describe("a place page whose card bundle takes 1,300 ms is the whole page, in its one answer", () => {
  for (const path of ["/de/place/koeln", "/en/place/koeln"]) {
    it(`${path}: every element id and every script of the page whose cards came at once`, async () => {
      const fast = await get(FAST_PORT, path);
      const slow = await get(SLOW_PORT, path);
      expect([fast.status, slow.status]).toEqual([200, 200]);
      // it waited for the bundle, inside the ceiling
      expect(slow.ms).toBeGreaterThanOrEqual(BUNDLE_MS);
      expect(slow.ms).toBeLessThan(CEILING_MS);
      // the cards are in the document: no late block, nothing for a filler to fetch
      expect(first(slow.body, "#place-late")).toBeNull();
      expect(first(slow.body, "div.place-fill[data-vf-fill]")).toBeNull();
      expect(all(slow.body, "#place-cards article.pcard").length).toBeGreaterThan(3);
      // the first block stands under the H1, lifted out of the cards
      expect(first(slow.body, "#page-first")?.parent?.attrs["class"]).toContain("place-page__head");
      expect(first(slow.body, "#place-cards #page-first")).toBeNull();
      // and the page is made of what the fast one is made of: the floor first, so two empty pages are not "equal"
      const ids = idsOf(fast.body);
      expect(ids.length).toBeGreaterThan(30);
      expect(idsOf(slow.body)).toEqual(ids);
      expect(scriptsOf(fast.body)).toBeGreaterThan(5);
      expect(scriptsOf(slow.body)).toBe(scriptsOf(fast.body));
    });
  }
});
