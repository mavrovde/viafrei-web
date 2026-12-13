/**
 * #1198: the first load of /en asked POST /fragment/place twice and was answered 404 twice — the digest's read of a
 * place nobody had asked for yet missed the shell's deadline (on prod ≈ 2.3 s; the next ask answered in 1.6 s), and
 * `placeRoute` answered every answer but the cards with a 404, which the island and the filler (`lib/fill.ts`) take as
 * final. Only "no such place" is the 404 now; a read that did not arrive is the placeholder the filler fills again after
 * its floor (the #1184 shape), and an answer that is no fragment is a 503 the island and the filler ask again (#1224).
 */
import { describe, expect, it } from "vitest";
import { placeLateRefillMs, placeRoute } from "../src/lib/fragment-route.js";
import type { MockReply } from "./api-mock.js";
import { placeApi } from "./place-api-fake.js";

const SCRIPT = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };

type Cards = "500" | "503" | "malformed" | "missing";
const problem = (status: number): MockReply => ({ status, body: { type: "about:blank", title: "x", status } });
/** The API's overview of the place answering as `cards` says. */
const overview = (cards: Cards) => (): MockReply => (cards === "malformed" ? { status: 200, body: { data: "not the overview" } } : problem(Number(cards === "missing" ? 404 : cards)));
const post = (extra: Record<string, unknown> = {}): Request =>
  new Request("http://shell/fragment/place", { method: "POST", headers: { "content-type": "application/json", ...SCRIPT }, body: JSON.stringify({ at: "slug:koeln", lang: "en", how: "saved", ...extra }) });
const ask = (cards: Cards, extra: Record<string, unknown> = {}): Promise<Response> =>
  placeRoute(post(extra), { timeoutMs: 200, refreshFetch: () => Promise.reject(new Error("no refresh here")) }, placeApi({ respond: { getPlaceOverview: overview(cards) } }).api);

describe("#1198: a place's cards are a 404 only when there is no such place", () => {
  // #1224: a read that did not arrive (an error, a refusal, an answer that is no overview) is a 503, private and
  // no-store, which the island and the filler (`lib/fragment-retry.ts`) ask again
  for (const cards of ["500", "503", "malformed"] as const) {
    it(`a read that did not arrive (${cards}) is a 503, private and no-store, asked again`, async () => {
      const r = await ask(cards);
      expect(r.status).toBe(503);
      expect(r.headers.get("cache-control")).toBe("private, no-store");
      expect(await r.text()).toBe("");
    });
  }

  it("the back-off is 2 s doubling per miss and never above the filler's 30 s retry", () => {
    expect([0, 1, 2, 3, 4, 5, 99].map(placeLateRefillMs)).toEqual([2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000]);
  });

  it("no such place (the API's own 404) is the 404 — and the only 404 (#1224: every other kind is no 404)", async () => {
    expect((await ask("missing")).status).toBe(404);
    for (const k of ["500", "503", "malformed"] as const) expect((await ask(k)).status, k).not.toBe(404);
  });
});
