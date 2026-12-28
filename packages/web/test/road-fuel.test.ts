/**
 * The filling stations of a road page (viafrei-web#358): a person's script gets their names, links and credit from
 * `/fragment/road-fuel`; a verified search engine, a corpus crawler, a declared automation client, a prefetch and a bare
 * request get none of it, and the API is not asked for them. The page's HTML never holds them.
 */
import { all, text } from "@viafrei/design/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { SITE_CACHE_RULES } from "../src/api/cache/site-rules.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { roadFuelRoute, roadFuelSlot } from "../src/blocks/road-fuel.js";
import { FUEL_FRAGMENT_HEADERS } from "../src/lib/fuel-fragment.js";
import { ROAD_FUEL_PATH, roadFuelScript } from "../src/lib/road-fuel.js";
import { ALL, GET } from "../src/pages/fragment/road-fuel.js";
import { FRAGMENT_DISALLOW } from "../src/site/discovery.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { API_BASE, createApiMock, exampleOf, problem, type ApiMock, type MockReply } from "./api-mock.js";

type Json = Record<string, unknown>;
type Ex = { data: Json; meta: Json };
const FETCH = { "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", ...FETCH };
let mocks: ApiMock[] = [];
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const STATION = { id: "fs-1", name: "Tankstelle Mitte", operator: "Musterbrand", town: "Musterstadt", slug: "musterbrand-mitte", lat: 50.94, lon: 6.95, distanceM: 40, sourceFamily: "tankerkoenig_gamma", price: 1.799 };
const answer = (fuel: unknown): MockReply => {
  const ex = exampleOf<Ex>("getRoadFacts");
  return { status: 200, body: { ...ex, data: { ...ex.data, fuel } } };
};
const ask = async (query: string, headers: Record<string, string> = PERSON, reply: MockReply = answer({ total: 7, nearest: [STATION] }), method = "GET") => {
  const m = createApiMock({ respond: { getRoadFacts: () => reply } });
  mocks.push(m);
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES });
  const r = await roadFuelRoute(new Request(`http://site.test${ROAD_FUEL_PATH}?${query}`, { headers, method }), { cache, timeoutMs: 1000 });
  return { m, cache, status: r.status, headers: r.headers, html: await r.text() };
};
const EMPTY = '<div class="road-fuel"></div>';

describe("GET /fragment/road-fuel", () => {
  it("a person gets the names, the links and the credit with its note, no price, and nothing of it is held", async () => {
    const a = await ask("road=b51&lang=de");
    expect(a.status).toBe(200);
    for (const [k, v] of Object.entries(FUEL_FRAGMENT_HEADERS)) expect(a.headers.get(k), k).toBe(v);
    expect(all(a.html, "h2").map((h) => [h.attrs["id"], text(h)])).toEqual([["road-fuel", "Tankstellen an der B 51"]]);
    expect(all(a.html, "li").map((x) => text(x).replace(/\s+/gu, " "))).toEqual(["Tankstelle Mitte · Musterbrand · Musterstadt · Karte"]);
    expect(a.html).toContain('href="/de/fuel/musterbrand-mitte"');
    expect(a.html).toContain("Mindestens: 7. Der Straße am nächsten:");
    expect(text(all(a.html, "footer.roadpage__src")[0]!)).toContain("family gamma");
    expect(a.html).toContain("Nur zur Information von Verbraucherinnen und Verbrauchern");
    expect(a.html).not.toMatch(/1[.,]799/u);
    expect(a.cache.stats().entries).toBe(0);
    expect([...a.m.calls[0]!.url.searchParams.keys()]).not.toContain("state");
  });
  it("the count is left out while another source of such objects is in the answer: it may be counted, and is not credited here", async () => {
    const ex = exampleOf<Ex>("getRoadFacts");
    const other = { ...(ex.meta["attribution"] as Json[])[0], family: "charge_a", domain: "energy", text: "Ladeliste" };
    const body = { ...ex, data: { ...ex.data, fuel: { total: 7, nearest: [STATION] } }, meta: { ...ex.meta, attribution: [...(ex.meta["attribution"] as Json[]), other] } };
    const { html } = await ask("road=b51&lang=de", PERSON, { status: 200, body });
    expect(html).toContain("Tankstelle Mitte");
    expect(html).not.toMatch(/Mindestens|Ladeliste/u);
  });
  it("a Land's road is asked in its Land", async () => {
    const { m } = await ask("road=nw%2Fl249&lang=de");
    expect([m.calls[0]!.url.pathname, m.calls[0]!.url.searchParams.get("state")]).toEqual(["/v1/roads/L249/facts", "05"]);
  });

  it.each([
    ["a verified search engine", { ...PERSON, "x-vf-agent-class": "search" }],
    ["a search engine by its name", { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", ...FETCH }],
    ["a corpus crawler by its class", { ...PERSON, "x-vf-agent-class": "crawler" }],
    ["a corpus crawler by its name", { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)", ...FETCH }],
    ["a declared automation client", { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0 Safari/537.36", ...FETCH }],
    ["a prefetch", { ...PERSON, "sec-purpose": "prefetch" }],
    ["a navigation", { ...PERSON, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }],
    ["no fetch metadata", { "user-agent": PERSON["user-agent"] }],
  ])("%s gets the empty block, and nothing is read", async (_, headers) => {
    const a = await ask("road=b51&lang=de", headers);
    expect([a.status, a.html, a.m.calls.length]).toEqual([200, EMPTY, 0]);
  });

  it("no station, and a road the API knows nothing of: the empty block; not read: 502; malformed: 404 with nothing asked", async () => {
    for (const reply of [answer(null), answer({ total: 0, nearest: [] }), problem(404, "not-found")]) expect(await ask("road=b51&lang=de", PERSON, reply)).toMatchObject({ status: 200, html: EMPTY });
    for (const reply of [problem(503, "unavailable"), { status: 404, body: { status: 404 } }]) expect(await ask("road=b51&lang=de", PERSON, reply)).toMatchObject({ status: 502, html: "" });
    for (const q of ["", "road=b51", "lang=de", "road=B51&lang=de", "road=k12&lang=de", "road=xx%2Fl1&lang=de", "road=b51&lang=xx"]) {
      const a = await ask(q);
      expect([a.status, a.html, a.m.calls.length], q).toEqual([404, "", 0]);
    }
  });

  it("the route asks the API the environment names; any other method is a 405", async () => {
    const m = createApiMock();
    mocks.push(m);
    vi.stubEnv("VIAFREI_API_URL", API_BASE);
    vi.stubGlobal("fetch", m.fetch);
    const ctx = (method: string) => ({ request: new Request(`http://site.test${ROAD_FUEL_PATH}?road=b51&lang=en`, { headers: PERSON, method }) }) as never;
    const r = (await GET(ctx("GET"))) as Response;
    expect(await r.text()).toContain("Autobahn Tankstelle");
    expect(((await ALL(ctx("POST"))) as Response).status).toBe(405);
  });
});

/** The slot of a page, and the script run over it: what it fetched, and what the slot shows after the answer. */
async function run(o: { readonly road?: string | null; readonly reply?: () => Promise<Response>; readonly seen?: boolean; readonly hidden?: boolean }) {
  const out = { innerHTML: "", firstElementChild: null, querySelector: () => null };
  const failed = { hidden: true };
  const slot = { querySelector: (s: string) => ({ ".roadpage__fuelout": out, ".roadpage__fuelfailed": failed })[s] ?? null, getAttribute: () => o.road ?? "b51" };
  const fetched: string[] = [];
  let margin = "";
  class View {
    constructor(private readonly cb: (es: { isIntersecting: boolean }[]) => void, opt: { rootMargin: string }) {
      margin = opt.rootMargin;
    }
    observe(): void {
      this.cb([{ isIntersecting: o.seen ?? true }]);
    }
    disconnect(): void {}
  }
  const document = { hidden: o.hidden ?? false, querySelector: () => (o.road === null ? null : slot), documentElement: { getAttribute: () => "de" }, addEventListener: () => undefined, removeEventListener: () => undefined };
  const args = { document, fetch: (u: string) => (fetched.push(u), (o.reply ?? (() => Promise.resolve(new Response('<div class="road-fuel"><h2>x</h2></div>'))))()), IntersectionObserver: View };
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- running the shipped script is the point
  new Function(...Object.keys(args), roadFuelScript())(...Object.values(args));
  await new Promise((resolve) => setTimeout(resolve, 5));
  return { fetched, html: out.innerHTML, failed: !failed.hidden, margin };
}

describe("the page's slot and script", () => {
  it("the path is one robots.txt keeps every crawler off", () => expect(ROAD_FUEL_PATH.startsWith(FRAGMENT_DISALLOW)).toBe(true));
  it.each(LIVE_LANGS)("%s: the slot names the road alone, its sentence hidden", (lang) => {
    const html = roadFuelSlot(lang, "nw/l249");
    expect(all(html, ".roadpage__fuel").map((x) => x.attrs["data-road"])).toEqual(["nw/l249"]);
    expect(all(html, ".roadpage__fuelfailed").map((x) => ["hidden" in x.attrs, text(x)])).toEqual([[true, BLOCKS_COPY[lang].road.facts.fuelUnread]]);
    expect(BLOCKS_COPY[lang].road.facts.fuelUnread).not.toBe(BLOCKS_COPY[lang].road.facts.unread);
    expect(html).not.toMatch(/undefined|\/fuel\//u);
  });
  it("asks for the slot's road shortly before it is in view, once, and fills the slot", async () => {
    expect(await run({ road: "nw/l249" })).toEqual({ fetched: ["/fragment/road-fuel?road=nw%2Fl249&lang=de"], html: '<div class="road-fuel"><h2>x</h2></div>', failed: false, margin: "400px" });
  });
  it("asks nothing out of view, on a hidden page, without a slot or for no road's id", async () => {
    for (const o of [{ seen: false }, { hidden: true }, { road: null }, { road: "b51?x" }]) expect((await run(o)).fetched, JSON.stringify(o)).toEqual([]);
  });
  it("an answer that failed or is no such block says so in the slot", async () => {
    for (const reply of [() => Promise.resolve(new Response("", { status: 502 })), () => Promise.resolve(new Response("<p>x</p>")), () => Promise.reject(new Error("offline"))]) expect(await run({ reply })).toMatchObject({ html: "", failed: true });
  });
});
