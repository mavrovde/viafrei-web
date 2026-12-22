/**
 * #1065: the place card's deferred fuel prices — the motorway page's pattern
 * (#716, steward M14–M22), asked on a person's VIEW of the card (owner
 * 2026-10-25: no click on place pages). The route is driven as a function of
 * the request; the digest and the MCP site door are stubs, nothing reaches a
 * provider.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FUEL_FRAGMENT_HEADERS } from "../src/lib/fuel-fragment.js";
import { type PostLike } from "../src/lib/fuel-refresh.js";
import { FUEL_GRADE_STORE, PLACE_FUEL_FRAGMENT_ON, PLACE_FUEL_PATH, isPlaceFuelFragment, placeFuelQuery, placeFuelScript } from "../src/lib/place-fuel.js";
import { FRAGMENT_DISALLOW, robotsTxt } from "../src/site/discovery.js";
import { AI_CRAWLERS, CORPUS_CRAWLERS, ROBOTS_CRAWLERS } from "../src/site/crawlers.js";
import { CRAWLER, CRAWLER_WORDS, crawlerPattern } from "../src/location/server.js";
import { personAsks } from "../src/lib/fuel-refresh.js";
import { placeFuelApiRoute, placeFuelRefused } from "../src/blocks/place-fuel.js";
import { catalogueOf, placeApi } from "./place-api-fake.js";
import { exampleOf, problem } from "./api-mock.js";
import { PLACE_FRAGMENT_HEADERS, placeRoute } from "../src/lib/fragment-route.js";
import { ALL } from "../src/pages/fragment/place.js";
import { API, apiAnswer, type RefreshOutcome } from "./refresh-api.js";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
const PRICED = '<div class="place-fuel"><p class="pcard__lead">Die nächsten Tankstellen</p><ul class="pcard__list"><li><strong>ARAL</strong> — Super E5 <span class="num">1,689 €/l</span></li></ul></div>';

/** The API: the place's overview (a slug it does not know is its 404), the prices around it as told. */
function api(o: { prices?: "ok" | "down"; place?: "ok" | "down" } = {}) {
  const { mock, cache } = placeApi({
    respond: {
      getPlaceOverview: (u) => (o.place === "down" ? problem(503, "upstream-unavailable") : u.pathname.endsWith("/koeln/overview") ? { status: 200, body: exampleOf("getPlaceOverview") } : problem(404, "not-found")),
      ...(o.prices === "down" ? { listFuelOptions: () => problem(503, "upstream-unavailable") } : {}),
    },
  });
  return { mock, cache, data: () => mock.calls.filter((c) => c.operationId === "listFuelOptions") };
}

/** The MCP site door: records what it is asked, answers as told. */
function mcp(answer: RefreshOutcome) {
  const asked: string[] = [];
  const f: PostLike = (url, init) => {
    asked.push(`${url} ${init.body}`);
    return Promise.resolve(apiAnswer(init, answer));
  };
  return { f, asked };
}

const call = (path: string, headers: Record<string, string>, d = api(), method = "GET", m = mcp({ state: "refreshed", settledAt: 1_761_400_000_000 })) =>
  placeFuelApiRoute(new Request(`https://viafrei.de${path}`, { method, headers }), { cache: d.cache, timeoutMs: 2_000, refreshUrl: API, refreshFetch: m.f }).then((res) => ({ res, d, m }));
const SUBJECT = /^http:\/\/api:8080\/v1\/refreshes \{"source":"fuel-prices-de","subject":\{"at":"pt:-?\d+\.\d{5},-?\d+\.\d{5}","snap":true\}\}$/u;
const REFUSED = placeFuelRefused("de");

const PATH = `${PLACE_FUEL_PATH}?place=koeln&lang=de`;


describe("/fragment/place-fuel (#1065, the motorway page's M16)", () => {
  it("(a) its path is under the /fragment/ prefix robots.txt disallows in every group", () => {
    expect(PLACE_FUEL_PATH).toBe("/fragment/place-fuel");
    expect(PLACE_FUEL_PATH.startsWith(FRAGMENT_DISALLOW)).toBe(true);
  });

  it("(h) the off switch is a constant, on — and the route and the page both consult it", () => {
    expect(PLACE_FUEL_FRAGMENT_ON).toBe(true);
    const lib = readFileSync(join(SRC, "blocks", "place-fuel.ts"), "utf8");
    expect(lib).toContain("const person = PLACE_FUEL_FRAGMENT_ON && personAsks(");
    const block = readFileSync(join(SRC, "components", "PlaceBlock.astro"), "utf8");
    expect(block).toContain("const fuelScript = PLACE_FUEL_FRAGMENT_ON;");
    expect(block).toContain("{fuelScript && <script is:inline set:html={placeFuelScript()} />}");
  });

  it("a person's view: the place's point, then the prices around it, one card", async () => {
    const { res, d } = await call(PATH, PERSON);
    expect(res.status).toBe(200);
    expect(d.mock.calls.map((c) => c.operationId)).toEqual(["getPlaceOverview", "listFuelOptions"]);
    expect(isPlaceFuelFragment(await res.text())).toBe(true);
  });

  it("#712: a person's view asks the site door once, about the place's point (snap); a pending ask is wrapped to be re-read", async () => {
    const { m } = await call(PATH, PERSON);
    expect(m.asked).toHaveLength(1);
    expect(m.asked[0]).toMatch(SUBJECT);
    const pending = await call(PATH, PERSON, api(), "GET", mcp({ state: "pending", settledAt: null, queue: { position: 2, etaMs: 118_000 } }));
    expect(await pending.res.text()).toMatch(/^<div class="place-fuel" data-vf-refill="\d+" data-vf-polls="1" data-vf-head="0">/u);
  });

  it("held=1 (the home's automatic reload): the held prices, and nothing is asked", async () => {
    const { res, m } = await call(`${PATH}&held=1`, PERSON);
    expect(res.status).toBe(200);
    expect(m.asked).toEqual([]);
  });

  // (c) the D4 gate, one case at a time: the sentence, no data read, nothing asked
  const REFUSALS: readonly [string, Record<string, string>, string?][] = [
    ["a crawler's user agent", { ...PERSON, "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)" }],
    ["ClaudeBot", { ...PERSON, "user-agent": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)" }],
    ["no user agent", { ...PERSON, "user-agent": "" }],
    ["a HEAD", PERSON, "HEAD"],
    ["a prefetch", { ...PERSON, "sec-purpose": "prefetch" }],
    ["a prerender", { ...PERSON, "sec-purpose": "prefetch;prerender" }],
    ["a cross-origin fetch", { ...PERSON, "sec-fetch-site": "cross-site" }],
    ["a same-site (not same-origin) fetch", { ...PERSON, "sec-fetch-site": "same-site" }],
    ["a navigation to the fragment", { ...PERSON, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }],
    ["no Fetch Metadata at all (curl)", { "user-agent": PERSON["user-agent"] }],
  ];
  for (const [what, headers, method] of REFUSALS) {
    it(`(c) ${what}: the sentence and no data, nothing asked`, async () => {
      const { res, d, m } = await call(PATH, headers, api(), method ?? "GET");
      expect(res.status).toBe(200);
      for (const [k, v] of Object.entries(FUEL_FRAGMENT_HEADERS)) expect(res.headers.get(k), k).toBe(v);
      expect(await res.text()).toBe(REFUSED);
      expect(d.mock.calls).toEqual([]);
      expect(m.asked).toEqual([]);
    });
  }

  it("(b) every answer carries private, no-store and the full X-Robots-Tag — a person's, a refusal, a 404 and a 502 too", async () => {
    const cases = [
      (await call(PATH, PERSON)).res,
      (await call(PATH, { "user-agent": "Googlebot/2.1" })).res,
      (await call(`${PLACE_FUEL_PATH}?place=nowhere-at-all&lang=de`, PERSON)).res,
      (await call(`${PLACE_FUEL_PATH}?place=Koeln&lang=de`, PERSON)).res,
      (await call(`${PLACE_FUEL_PATH}?place=koeln&lang=xx`, PERSON)).res,
      (await call(PATH, PERSON, api({ prices: "down" }))).res,
      (await call(PATH, PERSON, api({ place: "down" }))).res,
    ];
    expect(cases.map((r) => r.status)).toEqual([200, 200, 404, 404, 404, 502, 503]);
    for (const r of cases) for (const [k, v] of Object.entries(FUEL_FRAGMENT_HEADERS)) expect(r.headers.get(k), k).toBe(v);
  });

  it("(f) HTML of the one shape only — the card's root or the empty root; no JSON, no script, no image", () => {
    expect(isPlaceFuelFragment(PRICED)).toBe(true);
    expect(isPlaceFuelFragment('<div class="place-fuel place-fuel--none"></div>')).toBe(true);
    for (const b of ['{"a":1}', '<div class="place-fuel"><script>x</script></div>', '<div class="place-fuel"><img src=x></div>', '<div class="motorway-fuel"></div>', "<p>x</p>"]) expect(isPlaceFuelFragment(b), b).toBe(false);
    expect(placeFuelQuery(new URL("https://viafrei.de/fragment/place-fuel?place=koeln&lang=de"))).toEqual({ slug: "koeln", lang: "de", held: false, page: "", grade: "", not: "" });
    expect(placeFuelQuery(new URL("https://viafrei.de/fragment/place-fuel?place=ags:05315000&lang=de"))).toBeNull();
  });

  it("(d) the script asks only from the card's view — an IntersectionObserver, a visible and not prerendering page — never a prefetch, a click or analytics", () => {
    const s = placeFuelScript();
    expect(s.match(/fetch\(/g)).toHaveLength(1);
    expect(s).toContain("new IntersectionObserver(");
    expect(s).toContain("document.prerendering!==true");
    expect(s).toContain("document.hidden!==true");
    // the first load waits for `shown()` before anything is fetched
    expect(s.indexOf('await shown();if(l){l.hidden=false;l.style.visibility=""}try{await load(0,0)')).toBeGreaterThan(0);
    expect(s).not.toMatch(/prefetch|prerender(?!ing)|speculationrules|gtag|dataLayer|\.click\(\)|dispatchEvent|DOMContentLoaded|onload/);
    // #1116 AC4: the one click listener is the fuel grade switch's, on the card's own box — never one that starts the first load
    expect(s.match(/addEventListener\("click"/g)).toHaveLength(1);
    expect(s).toContain('o.addEventListener("click",e=>{const b=e.target&&e.target.closest?e.target.closest("button.fuelg__opt"):null;');
    expect(s).toContain(JSON.stringify(PLACE_FUEL_PATH));
    // the place comes from the cards' own page link, never from the visitor's position
    expect(s).toContain('querySelector("a.place__page")');
  });
});

// #1061 the fuel card's pager on this route was the digest's: the API card lists no more than it shows, and a pager's
// request (`from`) is a 404 (`placeFuelApiRoute`)
it("a pager's request is not this route's: 404, nothing read", async () => {
  const { res, d } = await call(`${PATH}&held=1&from=13&v=4242`, PERSON);
  expect(res.status).toBe(404);
  expect(d.mock.calls).toEqual([]);
  expect(placeFuelQuery(new URL(`https://viafrei.de${PATH}&from=-3`))?.page).toBe("&from=1");
});

/**
 * #1065 steward C1 / PF3: the gate knows every crawler robots.txt names. The
 * generic words (`bot`, `crawl`, …) missed `meta-externalagent`, `omgili`,
 * `GoogleOther` and `Webzio-Extended`; the pattern is now derived from the
 * lists. Each token rides in a browser-shaped user agent with no generic word
 * of its own, so only the token can refuse it.
 */
describe("C1: every crawler robots.txt names a group for is refused by the gate", () => {
  const ua = (token: string): string => `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 ${token}/1.0`;
  // #1065 review B3: the tokens are read off the real robots.txt, every `User-agent:` line but `*` — the SEO tools and
  // the paced crawlers included (barkrowler and meta-webindexer carry no generic word and were let through)
  const tokens = robotsTxt()
    .split("\n")
    .filter((l) => l.startsWith("User-agent: "))
    .map((l) => l.slice("User-agent: ".length).trim())
    .filter((t) => t !== "*");
  it("the lists are the ones robots.txt names, and the browser-shaped UA alone is a person", () => {
    expect(AI_CRAWLERS.length).toBeGreaterThanOrEqual(30);
    expect(CORPUS_CRAWLERS).toHaveLength(21); // #1077: MistralAI-Training
    expect(tokens).toEqual(expect.arrayContaining(["barkrowler", "meta-webindexer", "MJ12bot", ...CORPUS_CRAWLERS]));
    expect([...tokens].sort()).toEqual([...ROBOTS_CRAWLERS].sort());
    expect(personAsks({ method: "GET", headers: new Headers({ ...PERSON, "user-agent": ua("").replace(/ \/1\.0$/, "") }) }, "fragment")).toBe(true);
  });
  for (const token of tokens) {
    it(`${token}: the sentence, no data read, nothing asked — on the place card's fragment`, async () => {
      expect(CRAWLER.test(ua(token)), token).toBe(true);
      expect(CRAWLER.test(ua(token.toLowerCase())), `${token}, lower case`).toBe(true);
      const { res, d } = await call(PATH, { ...PERSON, "user-agent": ua(token) });
      expect(await res.text()).toBe(REFUSED);
      expect(d.mock.calls).toEqual([]);
    });
  }
  it("the mutant: a list missing one token lets that crawler through — so the loop above can fail", () => {
    // the tokens only the list catches (no generic word in them): the four the words missed, at least
    const listOnly = tokens.filter((t) => !CRAWLER_WORDS.test(t));
    for (const t of ["meta-externalagent", "omgili", "GoogleOther", "Webzio-Extended", "barkrowler", "meta-webindexer"]) expect(listOnly, t).toContain(t);
    for (const t of listOnly) {
      const mutant = crawlerPattern(ROBOTS_CRAWLERS.filter((x) => x !== t));
      expect(mutant.test(ua(t)), `${t} dropped from the list`).toBe(false);
      expect(CRAWLER.test(ua(t)), t).toBe(true);
    }
  });
});

/** The cards' API for `/fragment/place`: Köln in the place catalogue, every other read its contract example. */
const cardsApi = (o: { place?: "down" } = {}) => {
  const p = placeApi({
    respond: {
      listCatalogue: catalogueOf([["koeln", "Köln", "05315000"]]),
      ...(o.place === "down" ? { getPlaceOverview: () => problem(503, "upstream-unavailable") } : {}),
    },
  });
  return { ...p, cards: () => p.mock.calls.filter((c) => c.operationId === "getPlaceCards" || c.operationId === "getPlaceOverview") };
};

const placeCall = (headers: Record<string, string>, body: Record<string, unknown> = { at: "slug:koeln", lang: "de", how: "page" }, d = cardsApi(), m = mcp({ state: "refreshed", settledAt: 1_761_400_000_000 }), method = "POST") =>
  placeRoute(new Request("https://viafrei.de/fragment/place", { method, headers: { "content-type": "application/json", ...headers }, ...(method === "POST" ? { body: JSON.stringify(body) } : {}) }), { timeoutMs: 500, refreshUrl: API, refreshFetch: m.f }, d.api).then((res) => ({ res, d, m }));

const PLACE_HEADERS = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow, noarchive, nosnippet" };
const expectPlaceHeaders = (res: Response) => {
  expect(res.headers.get("cache-control")).toBe(PLACE_HEADERS["cache-control"]);
  expect(res.headers.get("x-robots-tag")).toBe(PLACE_HEADERS["x-robots-tag"]);
};

describe("C2: /fragment/place shows the fuel card's rows to a person's script only, and carries the fuel fragments' headers", () => {
  it("the headers are the fuel fragments' own private, no-store and the full X-Robots-Tag", () => {
    expect(PLACE_FRAGMENT_HEADERS).toEqual(PLACE_HEADERS);
    expect(FUEL_FRAGMENT_HEADERS).toEqual({ "content-type": "text/html; charset=utf-8", ...PLACE_HEADERS });
  });

  it("a person's POST: the cards and the headers on the 200; the Gemeinde's cards ask no refresh, their fuel slot does", async () => {
    const { res, d, m } = await placeCall(PERSON);
    expect(res.status).toBe(200);
    expectPlaceHeaders(res);
    expect(d.cards().length).toBeGreaterThan(0);
    expect(m.asked).toEqual([]);
  });

  it("the home's held reload from a person: no refresh asked, and the prices still shown (personAsks, not fragmentAsks)", async () => {
    const { res, d, m } = await placeCall(PERSON, { at: "slug:koeln", lang: "de", how: "held" });
    expect(res.status).toBe(200);
    expectPlaceHeaders(res);
    expect(m.asked).toEqual([]);
    expect(d.cards().length).toBeGreaterThan(0);
  });

  const deferred: readonly (readonly [string, Record<string, string>])[] = [
    ["a crawler UA with a same-origin Fetch-Metadata", { ...PERSON, "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)" }],
    ["a corpus crawler token in a browser UA", { ...PERSON, "user-agent": `${PERSON["user-agent"]} meta-externalagent/1.1` }],
    // a cross-site POST is no page of this site: refused with no read (`fragment-ask.test.ts`)
    ["a POST with no Fetch-Metadata", { "user-agent": PERSON["user-agent"] }],
    ["a prefetch", { ...PERSON, "sec-purpose": "prefetch" }],
    ["a prerender", { ...PERSON, "sec-purpose": "prefetch;prerender" }],
    ["an empty UA", { ...PERSON, "user-agent": "" }],
  ];
  for (const [what, headers] of deferred) {
    // `lib/fragment-ask.ts`: only a browser with no fetch metadata is still a page here (the cards, no price); the rest is refused with no read
    // and so is an approved assistant's script (`approvedAgentAsks`)
    const page = what === "a POST with no Fetch-Metadata" || what === "a crawler UA with a same-origin Fetch-Metadata";
    it(`${what}: ${page ? "the cards with no price in them" : "refused, nothing read"}, no refresh asked, the headers on the answer`, async () => {
      const { res, d, m } = await placeCall(headers);
      expect(res.status).toBe(page ? 200 : 403);
      if (!page) expect(d.mock.calls).toEqual([]);
      expectPlaceHeaders(res);
      expect(m.asked).toEqual([]);
      expect(d.mock.calls.map((c) => c.operationId)).not.toContain("listFuelOptions");
    });
  }

  it("a HEAD (and any method but POST): 405 with the headers, nothing read", async () => {
    for (const method of ["HEAD", "GET"]) {
      const { res, d, m } = await placeCall(PERSON, {}, cardsApi(), undefined, method);
      expect(res.status).toBe(405);
      expectPlaceHeaders(res);
      expect(d.mock.calls).toEqual([]);
      expect(m.asked).toEqual([]);
    }
  });

  it("the 4xx and the 5xx carry the headers too: a bad body (400), an unknown slug (404), a place read that failed (503)", async () => {
    const bad = await placeCall(PERSON, { at: "slug:koeln", lang: "xx" });
    expect(bad.res.status).toBe(400);
    expectPlaceHeaders(bad.res);
    const missing = await placeCall(PERSON, { at: "slug:nirgendwo", lang: "de" }, (() => { const d = cardsApi(); return { ...d, api: placeApi({ respond: { getPlaceOverview: () => problem(404, "not-found") } }).api }; })());
    expect(missing.res.status).toBe(404);
    expectPlaceHeaders(missing.res);
    const failed = await placeCall(PERSON, { at: "slug:koeln", lang: "de" }, cardsApi({ place: "down" }));
    expect(failed.res.status).toBe(503);
    expectPlaceHeaders(failed.res);
  });

  it("the page's ALL handler answers its 405 with the headers and Allow: POST", () => {
    const res = (ALL as unknown as () => Response)();
    expect(res.status).toBe(405);
    expectPlaceHeaders(res);
    expect(res.headers.get("allow")).toBe("POST");
  });
});

/**
 * #1116 AC4: the fuel grade switch. The page's script runs here against a stand-in DOM: the first load asks the prices
 * with no grade and writes nothing; a click on a grade keeps it (the one write, click-only) and re-reads the prices in
 * that order, held (no refresh asked); the next view asks with the kept grade. The route forwards the grade by its
 * shape only.
 */
describe("the fuel grade switch (#1116 AC4)", () => {
  type Listener = (e: { target: unknown }) => void;
  const page = (stored: string | null) => {
    const fetched: string[] = [];
    const writes: [string, string][] = [];
    const clicks: Listener[] = [];
    const node = (extra: Record<string, unknown> = {}) => ({ hidden: true, style: { visibility: "" }, ...extra });
    const out = {
      innerHTML: "",
      firstElementChild: null as unknown,
      isConnected: true,
      querySelector: () => null,
      addEventListener: (type: string, f: Listener) => {
        if (type === "click") clicks.push(f);
      },
    };
    const card = node();
    const slot = {
      querySelector: (sel: string) => (sel === ".pcard__fuelout" ? out : node()),
      closest: (sel: string) => (sel === ".place" ? { querySelector: () => ({ getAttribute: () => "/de/place/koeln" }) } : card),
    };
    const document = { hidden: false, prerendering: false, querySelectorAll: () => [slot], addEventListener: () => undefined, removeEventListener: () => undefined };
    const fetchStub = (u: string) => {
      fetched.push(u);
      return Promise.resolve({ ok: true, text: () => Promise.resolve('<div class="place-fuel">x</div>') });
    };
    const storage = { getItem: (k: string) => (k === FUEL_GRADE_STORE ? stored : null), setItem: (k: string, v: string) => void writes.push([k, v]) };
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- running the shipped script is the point
    const run = new Function("document", "fetch", "localStorage", "location", "IntersectionObserver", "setTimeout", placeFuelScript()) as (...a: unknown[]) => void;
    run(document, fetchStub, storage, { search: "" }, undefined, () => 0);
    const settle = () => new Promise((r) => setTimeout(r, 0));
    const click = async (value: string) => {
      for (const f of clicks) f({ target: { closest: (sel: string) => (sel === "button.fuelg__opt" ? { value } : null) } });
      await settle();
    };
    return { fetched, writes, click, settle, clicks };
  };

  it("the first view asks with no grade and keeps nothing; a click keeps the grade and re-reads the prices in its order, held", async () => {
    const p = page(null);
    await p.settle();
    expect(p.fetched).toHaveLength(1);
    expect(p.fetched[0]).not.toContain("grade=");
    expect(p.fetched[0]).not.toContain("held=1");
    expect(p.writes).toEqual([]);
    await p.click("diesel");
    expect(p.writes).toEqual([[FUEL_GRADE_STORE, "diesel"]]);
    expect(p.fetched).toHaveLength(2);
    expect(p.fetched[1]).toContain("grade=diesel");
    expect(p.fetched[1]).toContain("held=1");
  });

  it("a kept grade is asked on the next view, without a write; a value that is not a grade code is no click at all", async () => {
    const p = page("e10");
    await p.settle();
    expect(p.fetched[0]).toContain("grade=e10");
    expect(p.writes).toEqual([]);
    await p.click("e10\"><x");
    expect(p.writes).toEqual([]);
    expect(p.fetched).toHaveLength(1);
  });

  it("the route takes the grade by its shape, and drops anything else", () => {
    expect(placeFuelQuery(new URL(`https://viafrei.de${PATH}&grade=e10`))?.grade).toBe("&grade=e10");
    expect(placeFuelQuery(new URL(`https://viafrei.de${PATH}&grade=E10%3Cx`))?.grade).toBe("");
    expect(placeFuelQuery(new URL(`https://viafrei.de${PATH}&grade=diesel&held=1&from=13&v=4`))).toMatchObject({ grade: "&grade=diesel", page: "&from=13&v=4" });
  });
});

/**
 * #1222: what `/fragment/place-fuel` answers, one meaning per status — the table in `src/lib/place-fuel.ts`'s header.
 * The edge's own answers (a 429 from `vf_auto` or the per-address zone) never reach this route, so they are asserted
 * on the edge configuration, which is the private ops repository's (skipped here); a 403 is answered by nobody since the interim hand
 * edit of 2026-11-08 was retired.
 */
describe("#1222: one meaning per answer of /fragment/place-fuel", () => {
  it("an incomplete request (no place, no language, a slug of the wrong shape) is 404, final: nothing is read, nothing asked", async () => {
    for (const path of [PLACE_FUEL_PATH, `${PLACE_FUEL_PATH}?lang=de`, `${PLACE_FUEL_PATH}?place=koeln`, `${PLACE_FUEL_PATH}?place=K%C3%B6ln&lang=de`]) {
      const { res, d } = await call(path, PERSON);
      expect(res.status, path).toBe(404);
      expect(await res.text(), path).toBe("");
      expect(d.mock.calls, path).toEqual([]);
    }
  });

  it("a well-formed slug that is no place is 404 too, after one place read and no price read", async () => {
    const { res, d } = await call(`${PLACE_FUEL_PATH}?place=nowhere-at-all&lang=de`, PERSON);
    expect(res.status).toBe(404);
    expect(d.data()).toEqual([]);
  });

  it("a declared automation agent that got past the edge's limit is 200 with the sentence: no prices, nothing asked", async () => {
    const { res, d } = await call(PATH, { ...PERSON, "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Lightpanda/1.0" });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(REFUSED);
    expect(d.mock.calls).toEqual([]);
  });

  it("no code path of the route answers 403", () => {
    for (const f of ["lib/place-fuel.ts", "blocks/place-fuel.ts", "lib/fuel-fragment.ts", "pages/fragment/place-fuel.ts"]) expect(readFileSync(join(SRC, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""), f).not.toMatch(/\b403\b/);
  });
  // cross-repo(ops): the edge's configuration is the private ops repository's
  it.skip("the edge answers no 403 on the route: a refusal there is a 429 with its zone in the error log", () => {});
});
