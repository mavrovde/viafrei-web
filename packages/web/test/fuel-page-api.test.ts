/**
 * A fuel station's page and its price block from viafrei-api: `getFuelStation` by the page's
 * slug (proposed), the whereabouts by `describeLocation`, the fragment contract read by `energyHeadOf`, no price on the
 * page itself, the prices for a person's view only and only under the Tankerkönig ruling's line and note.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { fuelStationApiRoute, resolveFuelPageFromApi } from "../src/blocks/fuel-page.js";
import { MTSK_NOTE, TANKERKOENIG_CREDIT, TANKERKOENIG_URL } from "../src/blocks/place-fuel.js";
import { API_BASE, createApiMock, exampleOf, problem, type ApiMock, type MockReply } from "./api-mock.js";

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const SLUG = "belnan-namueningen-beispielweg-2";
const NOW = new Date("2026-03-30T01:00:00Z");
type Ex = { data: Record<string, unknown>; meta: Record<string, unknown> };
/** The released example as the API answers it once it takes the slug: the page's slug, a street, the ruling's line and note. */
function station(o: { slug?: string; ruling?: boolean } = {}): MockReply {
  const ex = exampleOf<Ex>("getFuelStation");
  ex.data["slug"] = o.slug ?? SLUG;
  ex.data["address"] = { street: "Beispielweg", number: "2", postcode: "12345", place: "Namüningen" };
  ex.data["sourceFamily"] = "tankerkoenig";
  const line = (ex.meta["attribution"] as Record<string, unknown>[])[0]!;
  ex.meta["attribution"] = [{ ...line, family: "tankerkoenig", text: TANKERKOENIG_CREDIT, sourceUrl: TANKERKOENIG_URL, termsUrl: TANKERKOENIG_URL }];
  ex.meta["notes"] = { condition: [], purpose: o.ruling === false ? [] : [MTSK_NOTE] };
  return { status: 200, body: ex };
}
const api = (respond: Record<string, (url: URL) => MockReply> = {}) => {
  const m = createApiMock({ respond: { getFuelStation: () => station(), ...respond } });
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
};
const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" };
const frag = (q: string, headers: Record<string, string> = PERSON): Request => new Request(`http://site.test/fragment/fuel-station?${q}`, { headers });

describe("the fuel station page from the API", () => {
  it("asks the station by its slug, the place at its point and the cards around it in one read (#1188); writes the head and no price", async () => {
    const { m, cache } = api();
    const a = await resolveFuelPageFromApi("de", SLUG, { cache, cardsBundle: true });
    expect(m.calls.map((c) => [c.operationId, c.url.pathname])).toEqual([
      ["getFuelStation", `/v1/fuel-options/${SLUG}`],
      ["describeLocation", "/v1/location"],
      ["listPlaceCards", "/v1/place-cards"],
    ]);
    expect(a.kind).toBe("page");
    if (a.kind !== "page") return;
    expect(a.head.name).toBe("Belnan Namüningen");
    expect(a.head.street).toBe("Beispielweg 2");
    expect(a.head.postcode).toBe("12345");
    expect(a.head.title).toMatch(/^Belnan Namüningen/u);
    expect(a.head.html).toContain(`data-station="${SLUG}"`);
    expect(a.head.html).not.toMatch(/1[.,]799|undefined|\{[a-z]+\}/u);
  });

  it("names the charging sites nearby, as production's page does: each a link to its page, its feed credited; a far or uncredited one is not named", async () => {
    const ex = exampleOf<{ data: Record<string, unknown>[]; meta: Record<string, unknown> }>("listChargingOptions");
    const row = ex.data[0]!;
    const family = String(row["sourceFamily"]);
    expect((ex.meta["attribution"] as Record<string, unknown>[]).some((a) => a["family"] === family)).toBe(true);
    const site = (slug: string, distanceM: number, sourceFamily = family) => ({ ...row, id: `${sourceFamily}:${slug}`, slug, distanceM, sourceFamily, operator: `Op ${slug}` });
    ex.data = [site("near-a", 300), site("far-b", 4_000), site("odd-c", 200, "no_such_feed")];
    const { m, cache } = api({ listChargingOptions: () => ({ status: 200, body: ex }) });
    const a = await resolveFuelPageFromApi("de", SLUG, { cache, cardsBundle: false });
    expect(a.kind).toBe("page");
    if (a.kind !== "page") return;
    expect(a.head.html).toMatch(/<h2>Ladestationen in der Nähe<\/h2><ul class="energypage__near"><li><a href="\/de\/charging\/near-a"[^>]*>Op near-a/u);
    expect(a.head.html).not.toContain("far-b");
    expect(a.head.html).not.toContain("odd-c");
    // the card's own read, asked once for both
    expect(m.calls.filter((c) => c.operationId === "listChargingOptions")).toHaveLength(1);
  });

  it("another slug in the answer is the 404 page, never a 301; the API's 404 the 404 page; a malformed slug asks nothing", async () => {
    expect(await resolveFuelPageFromApi("de", SLUG, { cache: api({ getFuelStation: () => station({ slug: "belnan-neu-beispielweg-2" }) }).cache })).toEqual({ kind: "missing" });
    expect(await resolveFuelPageFromApi("de", SLUG, { cache: api({ getFuelStation: () => problem(404, "not-found") }).cache })).toEqual({ kind: "missing" });
    const none = api();
    expect(await resolveFuelPageFromApi("de", "Not A Slug", { cache: none.cache })).toEqual({ kind: "missing" });
    expect(none.m.calls).toEqual([]);
  });
});

describe("the price block from the API", () => {
  it("a person's view: every grade with its price and time, under the ruling's line and note", async () => {
    const { cache } = api();
    const r = await fuelStationApiRoute(frag(`station=${SLUG}&lang=de`), { cache, timeoutMs: 2_000, now: () => NOW });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("no-store");
    const html = await r.text();
    expect(html.startsWith('<div class="fuel-station">')).toBe(true);
    expect(html).toContain("1,799");
    expect(html).toContain("Tankerkönig");
    expect(html).toContain("MTS-K");
  });

  it("not a person's view: the sentence and no read; no ruling line: 502; a malformed query: 404", async () => {
    const { m, cache } = api();
    const bot = await fuelStationApiRoute(frag(`station=${SLUG}&lang=de`, { "user-agent": "Googlebot/2.1" }), { cache, timeoutMs: 2_000 });
    expect(bot.status).toBe(200);
    expect(await bot.text()).not.toMatch(/\d,\d{3}/u);
    expect(m.calls).toEqual([]);
    const bare = api({ getFuelStation: () => station({ ruling: false }) });
    expect((await fuelStationApiRoute(frag(`station=${SLUG}&lang=de`), { cache: bare.cache, timeoutMs: 2_000 })).status).toBe(502);
    expect((await fuelStationApiRoute(frag("station=x y&lang=de"), { cache, timeoutMs: 2_000 })).status).toBe(404);
  });
});
