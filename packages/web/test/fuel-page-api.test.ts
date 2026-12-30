/**
 * A fuel station's page and its price block from viafrei-api: `getFuelStation` by the page's
 * slug (proposed), the whereabouts by `describeLocation`, the fragment contract read by `energyHeadOf`, no price on the
 * page itself, the prices for a person's view only and only under the Tankerkönig ruling's line and note.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { first, text } from "@viafrei/design/testing";
import { expectFrames } from "./object-cards-check.js";
import { createApiCache } from "../src/api/cache.js";
import type { ApiFetch, ApiResponse } from "../src/api/client.js";
import { fuelStationApiRoute, resolveFuelPageFromApi } from "../src/blocks/fuel-page.js";
import { MTSK_NOTE, TANKERKOENIG_CREDIT, TANKERKOENIG_URL } from "../src/blocks/place-fuel.js";
import { setLogSink } from "../src/lib/log.js";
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
function station(o: { slug?: string; ruling?: boolean; point?: boolean; last?: string } = {}): MockReply {
  const ex = exampleOf<Ex>("getFuelStation");
  ex.data["slug"] = o.slug ?? SLUG;
  if (o.point === false) ex.data["location"] = null;
  ex.data["address"] = { street: "Beispielweg", number: "2", postcode: "12345", place: "Namüningen" };
  ex.data["sourceFamily"] = "tankerkoenig";
  const line = (ex.meta["attribution"] as Record<string, unknown>[])[0]!;
  ex.meta["attribution"] = [{ ...line, family: "tankerkoenig", text: TANKERKOENIG_CREDIT, sourceUrl: TANKERKOENIG_URL, termsUrl: TANKERKOENIG_URL }];
  ex.meta["notes"] = { condition: [], purpose: o.ruling === false ? [] : [MTSK_NOTE] };
  if (o.last !== undefined) ex.meta["page"] = { state: "current", slug: o.slug ?? SLUG, lastReportedAt: o.last };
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
    const a = await resolveFuelPageFromApi("de", SLUG, { cache });
    expect(m.calls.map((c) => [c.operationId, c.url.pathname])).toEqual([
      ["getFuelStation", `/v1/fuel-options/${SLUG}`],
      ["describeLocation", "/v1/location"],
      ["listPlaceCards", "/v1/place-cards"],
    ]);
    expect(a.state).toBe("current");
    if (a.state !== "current") return;
    expect(a.head.name).toBe("Belnan Namüningen");
    expect(a.head.street).toBe("Beispielweg 2");
    expect(a.head.postcode).toBe("12345");
    expect(a.head.title).toMatch(/^Belnan Namüningen/u);
    expect(a.head.html).toContain(`data-station="${SLUG}"`);
    expect(a.head.html).not.toMatch(/1[.,]799|undefined|\{[a-z]+\}/u);
    // a reported station: the lead speaks of its prices, their note stands with them and not here
    expect(a).not.toHaveProperty("lastReportedAt");
    expect(first(a.head.html, "p.lead")).not.toBeNull();
    expect(a.head.html).not.toContain(MTSK_NOTE);
  });

  // a crawler's page reads its cards in one bundle: the near list is the bundle's charging card
  const chargingAt = (sites: (row: Record<string, unknown>, family: string) => Record<string, unknown>[]) => {
    const ex = exampleOf<{ data: Record<string, unknown>[]; meta: Record<string, unknown> }>("listChargingOptions");
    const row = ex.data[0]!;
    const family = String(row["sourceFamily"]);
    const line = (ex.meta["attribution"] as Record<string, unknown>[]).find((a) => a["family"] === family);
    expect(line).toBeDefined();
    ex.data = sites(row, family);
    return { reply: (): MockReply => ({ status: 200, body: ex }), credit: String(line!["text"]) };
  };
  const sourcesOf = (html: string): string => /<div class="energypage__sources">[\s\S]*?<\/section>/u.exec(html)?.[0] ?? "";
  const creditCount = (html: string): number => sourcesOf(html).split('<p class="credit"').length - 1;
  it("names the charging sites nearby, as production's page does: each a link to its page, its feed credited once; a far or uncredited one is neither named nor credited", async () => {
    const site = (row: Record<string, unknown>, slug: string, distanceM: number, sourceFamily: string) => ({ ...row, id: `${sourceFamily}:${slug}`, slug, distanceM, sourceFamily, operator: `Op ${slug}` });
    const { reply, credit } = chargingAt((row, family) => [site(row, "near-a", 300, family), site(row, "far-b", 4_000, family), site(row, "odd-c", 200, "no_such_feed")]);
    const { m, cache } = api({ listChargingOptions: reply });
    const a = await resolveFuelPageFromApi("de", SLUG, { cache });
    expect(a.state).toBe("current");
    if (a.state !== "current") return;
    expect(a.head.html).toMatch(/<h2>Ladestationen in der Nähe<\/h2><ul class="energypage__near"><li><a href="\/de\/charging\/near-a"[^>]*>Op near-a/u);
    expect(a.head.html).not.toContain("far-b");
    expect(a.head.html).not.toContain("odd-c");
    // one read for the list and the cards: the page asks exactly the station, its place and the cards
    expect(m.calls.map((c) => c.operationId)).toEqual(["getFuelStation", "describeLocation", "listPlaceCards"]);
    // the sources: near-a's family credited, the excluded odd-c's family adding none, beside the page with no site nearby
    const bare = api({ listChargingOptions: chargingAt(() => []).reply });
    const b = await resolveFuelPageFromApi("de", SLUG, { cache: bare.cache });
    if (b.state !== "current") throw new Error("no bare page");
    expect(sourcesOf(b.head.html)).not.toContain(credit);
    expect(sourcesOf(a.head.html)).toContain(credit);
    expect(sourcesOf(a.head.html)).not.toContain("no_such_feed");
    expect(creditCount(a.head.html)).toBe(creditCount(b.head.html) + 1);
  });

  it("a charging read that fails names no site nearby and credits no charging feed, the page itself served", async () => {
    const failed = api({ listChargingOptions: () => problem(503, "unavailable") });
    const a = await resolveFuelPageFromApi("de", SLUG, { cache: failed.cache });
    const bare = api({ listChargingOptions: chargingAt(() => []).reply });
    const b = await resolveFuelPageFromApi("de", SLUG, { cache: bare.cache });
    if (a.state !== "current" || b.state !== "current") throw new Error("no page");
    expect(a.head.html).not.toContain("energypage__near");
    expect(a.head.html).toContain(`data-station="${SLUG}"`);
    expect(sourcesOf(a.head.html)).toBe(sourcesOf(b.head.html));
  });

  it("a station without a point asks nothing around it: no whereabouts, no cards, no site nearby, no around block", async () => {
    const { m, cache } = api({ getFuelStation: () => station({ point: false }) });
    const a = await resolveFuelPageFromApi("de", SLUG, { cache });
    expect(m.calls.map((c) => c.operationId)).toEqual(["getFuelStation"]);
    if (a.state !== "current") throw new Error("no page");
    expect(a.area).toEqual({ kind: "none" });
    expect(a.head.name).toBe("Belnan Namüningen");
    expect(a.head.html).not.toContain("energypage__near");
    // the sources: the station's own line alone
    expect(creditCount(a.head.html)).toBe(1);
    expect(sourcesOf(a.head.html)).toContain(TANKERKOENIG_CREDIT);
  });

  it("the page asks the station, its place and the cards", async () => {
    const { m, cache } = api();
    expect((await resolveFuelPageFromApi("de", SLUG, { cache })).state).toBe("current");
    expect(m.calls.map((c) => c.operationId)).toEqual(["getFuelStation", "describeLocation", "listPlaceCards"]);
  });

  it("the bundle is asked for the point's Gemeinde (its slug and name) and, when the whereabouts fail, at the point alone; the page served both ways", async () => {
    const inKoeln = (): MockReply => {
      const ex = exampleOf<Ex>("describeLocation");
      ex.data["gemeinde"] = { ...(ex.data["gemeinde"] as object), slug: "koeln", name: "Köln" };
      return { status: 200, body: ex };
    };
    const cardsAsked = async (describeLocation: () => MockReply) => {
      const { m, cache } = api({ describeLocation });
      expect((await resolveFuelPageFromApi("de", SLUG, { cache })).state).toBe("current");
      return m.calls.filter((c) => c.operationId === "listPlaceCards").map((c) => Object.fromEntries(c.url.searchParams));
    };
    const known = await cardsAsked(inKoeln);
    expect(known).toHaveLength(1);
    expect(known[0]).toMatchObject({ place: "koeln", city: "Köln" });
    const failed = await cardsAsked(() => problem(503, "unavailable"));
    expect(failed).toHaveLength(1);
    expect(failed[0]).not.toHaveProperty("place");
    expect(failed[0]).not.toHaveProperty("city");
  });

  it("the station's answer credits its own feed only: another family's line in it is not in the sources", async () => {
    const other = station();
    const body = other.body as Ex;
    const own = (body.meta["attribution"] as Record<string, unknown>[])[0]!;
    body.meta["attribution"] = [own, { ...own, family: "elsewhere", text: "Elsewhere, not this station's" }];
    const { cache } = api({ getFuelStation: () => other });
    const a = await resolveFuelPageFromApi("de", SLUG, { cache });
    if (a.state !== "current") throw new Error("no page");
    expect(sourcesOf(a.head.html)).toContain(TANKERKOENIG_CREDIT);
    expect(sourcesOf(a.head.html)).not.toContain("Elsewhere");
  });

  it("the page's time budget holds for the charging read too: a read that does not answer within it names no site, the page served", async () => {
    const { m } = api();
    // the charging read hangs until its deadline aborts it; every other read is the mock's
    const fetchImpl: ApiFetch = (url, init) =>
      url.includes("/v1/charging") ? new Promise<ApiResponse>((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true })) : m.fetch(url, init);
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl, env: {} });
    const started = Date.now();
    const a = await resolveFuelPageFromApi("de", SLUG, { cache, timeoutMs: 300 });
    expect(Date.now() - started).toBeLessThan(5_000);
    if (a.state !== "current") throw new Error("no page");
    expect(a.head.html).not.toContain("energypage__near");
    expect(a.head.html).toContain(`data-station="${SLUG}"`);
  });

  it("another slug in the answer is a move to it; the API's 410 the gone page, its 404 the 404 page; a malformed slug asks nothing", async () => {
    const old = api({ getFuelStation: () => station({ slug: "belnan-neu-beispielweg-2" }) });
    expect(await resolveFuelPageFromApi("de", SLUG, { cache: old.cache })).toEqual({ state: "moved", to: "/de/fuel/belnan-neu-beispielweg-2" });
    expect(await resolveFuelPageFromApi("de", SLUG, { cache: api({ getFuelStation: () => problem(410, "gone") }).cache })).toEqual({ state: "ended" });
    expect(old.m.calls.map((c) => c.operationId)).toEqual(["getFuelStation"]);
    // the price fragment answers the page's own slug only: an older address is no station of its own
    expect((await fuelStationApiRoute(frag(`station=${SLUG}&lang=de`), { cache: api({ getFuelStation: () => station({ slug: "belnan-neu-beispielweg-2" }) }).cache, timeoutMs: 2_000 })).status).toBe(404);
    // nor is one the API says is closed for good
    expect((await fuelStationApiRoute(frag(`station=${SLUG}&lang=de`), { cache: api({ getFuelStation: () => problem(410, "gone") }).cache, timeoutMs: 2_000 })).status).toBe(404);
    expect(await resolveFuelPageFromApi("de", SLUG, { cache: api({ getFuelStation: () => problem(404, "not-found") }).cache })).toEqual({ state: "unknown" });
    const none = api();
    expect(await resolveFuelPageFromApi("de", "Not A Slug", { cache: none.cache })).toEqual({ state: "unknown" });
    expect(none.m.calls).toEqual([]);
  });
});

describe("a station its source reports no longer (data-steward ruling 2026-12-28)", () => {
  const LAST = "2026-03-20T10:00:00Z";
  const gone = (o: { point?: boolean; ruling?: boolean } = {}) => api({ getFuelStation: () => station({ ...o, last: LAST }) });

  it.each([["with its point", true], ["without one", false]])("the page %s says since when, and holds the source's line and note itself", async (_, point) => {
    const a = await resolveFuelPageFromApi("de", SLUG, { cache: gone({ point }).cache });
    if (a.state !== "current") throw new Error(a.state);
    expect(a.lastReportedAt).toBe(LAST);
    expect(a.area.kind).toBe(point ? "ok" : "none");
    expect([a.head.name, a.head.street, a.head.postcode]).toEqual(["Belnan Namüningen", "Beispielweg 2", "12345"]);
    expect(a.head.description).toBe("Belnan Namüningen Tankstelle, Beispielweg 2, 12345 Namüningen: Nicht mehr gemeldet seit dem 20. März 2026. Gezeigt wird der letzte bekannte Stand.");
    expect(a.head.html).not.toMatch(/energypage__prices|Rund um die Uhr/u);
    // the lead says its address and where it lies, nothing of prices or hours
    expect(text(first(a.head.html, "p.pagelead")!)).toMatch(/^Adresse: Beispielweg 2, 12345 Namüningen\.(?: (?:Lage|Nächster Ort|Nächste Anschlussstelle): [^.]*\.)*$/u);
    expect(a.head.html.split(MTSK_NOTE)).toHaveLength(2);
    expect(a.head.html).toContain(TANKERKOENIG_CREDIT);
  });

  it.each<[string, boolean, boolean, string]>([
    ["note", false, true, "lacks the MTS-K note"],
    ["line", true, false, "lacks the Tankerkoenig line"],
    ["line and note", false, false, "lacks the Tankerkoenig line and the MTS-K note"],
  ])("is never shown without its %s, and one line says what is missing", async (_, note, line, words) => {
    const lines: Record<string, unknown>[] = [];
    const unsink = setLogSink((l) => void lines.push(JSON.parse(l) as Record<string, unknown>));
    try {
      const reply = station({ ruling: note, last: LAST });
      if (!line) ((reply.body as Ex).meta["attribution"] as Record<string, unknown>[])[0]!["text"] = "Tankerkönig";
      expect(await resolveFuelPageFromApi("de", SLUG, { cache: api({ getFuelStation: () => reply }).cache })).toEqual({ state: "untold" });
    } finally {
      unsink();
    }
    const said = lines.filter((l) => l["kind"] === "fuel_ruling_missing");
    expect(said).toHaveLength(1);
    expect(said[0]).toMatchObject({ level: 50, key: "/:lang/fuel/:slug" });
    expect(said[0]!["msg"]).toMatch(new RegExp(`${words}$`, "u"));
  });

  it("its fragment gives a person no price and asks no refresh, which a reported station's does", async () => {
    let refreshes = 0;
    const refreshFetch = () => ((refreshes += 1), Promise.reject(new Error("no refresh here")));
    const ask = async (cache: ReturnType<typeof api>["cache"]): Promise<string> => (await fuelStationApiRoute(frag(`station=${SLUG}&lang=de`), { cache, timeoutMs: 2_000, now: () => NOW, refreshUrl: { url: "http://refresh.test/", key: "k" }, refreshFetch })).text();
    const html = await ask(gone().cache);
    expect(html).toContain("kein aktueller Preis");
    expect(html).not.toMatch(/\d,\d{3}|data-vf-refill/u);
    expect(refreshes).toBe(0);
    expect(await ask(api().cache)).toContain("1,799");
    expect(refreshes).toBe(1);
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

describe("owner 2026-12-21: the fuel station page's cards", () => {
  it("anyone but a verified crawler gets the frames, and the page asks no card read", async () => {
    // the key the frames' query is signed with (viafrei-web#287): without one the document reads its cards
    vi.stubEnv("WEB_FRAGMENT_KEY", "7e57".repeat(16));
    try {
      const { m, cache } = api();
      const a = await resolveFuelPageFromApi("de", SLUG, { cache });
      if (a.state !== "current" || a.area.kind !== "ok") throw new Error(a.state);
      expectFrames(m.calls, a.area.html);
      // the sites nearby are asked beside the whereabouts (2026-12-22: one stage, not after them)
      expect(m.calls.map((c) => c.operationId)).toEqual(["getFuelStation", "listChargingOptions", "describeLocation"]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
