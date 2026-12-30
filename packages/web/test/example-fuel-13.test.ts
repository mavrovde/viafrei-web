/**
 * The public fuel example cards, LIVE (owner decision 2026-12-02, viafrei-web#13): the home's fuel request and the
 * connect page's fuel cards ask viafrei-api's area-bounded `listFuelOptions` when a person looks, under data-steward's
 * Tankerkönig ruling (one point, 10 km, at most 10 stations, nearest first). The answer names its own time; a 503, a
 * refusal, a deadline or a stale copy shows the plain sentence and no figure; a price stands only with the Tankerkönig
 * line and the MTS-K note the answer carries. Nothing of it is in a document.
 *
 * Every fuel row here is SYNTHETIC (invented names, round points, made-up prices); the frame is the recorded
 * `listFuelOptions` answer's, whose own Tankerkönig rows are synthetic too (fixtures NOTICE).
 */
import { all, text } from "@viafrei/design/testing";
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache, LIMITER_MIN_START_MS } from "../src/api/cache.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import {
  EXAMPLE_FUEL,
  EXAMPLE_FUEL_LIMIT,
  EXAMPLE_FUEL_PATH,
  EXAMPLE_FUEL_RADIUS_M,
  EXAMPLE_FUEL_ROOT,
  exampleFuelQuery,
  exampleFuelRoute,
  exampleFuelScript,
  exampleFuelSlot,
  isExampleFuelKey,
  pickOf,
  readExampleFuel,
  renderExampleFuel,
  type ExampleFuelOptions,
} from "../src/blocks/example-fuel.js";
import { fuelAnswer } from "../src/lib/fuel-fragment.js";
import { pageRewriter } from "../src/lib/html-stream.js";
import { MTSK_NOTE, TANKERKOENIG_CREDIT, stationOf, type FuelStation } from "../src/blocks/place-fuel.js";
import { withNonce } from "../src/security/csp.js";
import { robotsTxt } from "../src/site/discovery.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { API_BASE, createApiMock, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Body = { data: Record<string, unknown>[]; meta: { generatedAt: string; attribution: Record<string, unknown>[] } & Record<string, unknown> } & Record<string, unknown>;
const frame = (): Body => {
  const s = snapshotOf<Body>("listFuelOptions");
  if (s === undefined) throw new Error("no recorded listFuelOptions");
  return structuredClone(s);
};

const GENERATED = "2026-12-02T13:05:00Z"; // 14:05 in Berlin
const NOW = new Date("2026-12-02T13:05:20Z");

/** A SYNTHETIC station: invented id and name, a round point, the prices given. */
const station = (n: number, o: { brand: string; distanceM: number; open?: "open" | "closed"; prices: [string, number, boolean][]; address?: Record<string, string | null> }): Record<string, unknown> => ({
  ...frame().data[0],
  id: `00000000-0000-4000-8000-00000000009${String(n)}`,
  name: `Beispiel-Tankstelle ${String(n)}`,
  brand: o.brand,
  location: { lat: 50.9 + n / 100, lon: 6.9 + n / 100 },
  distanceM: o.distanceM,
  openingState: o.open ?? "open",
  prices: o.prices.map(([fuel, priceEur, current]) => ({ fuel, priceEur, reportedAt: "2026-12-02T12:58:00Z", reportedAtLocal: "2026-12-02T13:58:00+01:00", current })),
  ...(o.address === undefined ? {} : { address: o.address }),
});
const body = (data: Record<string, unknown>[], meta: Partial<Body["meta"]> = {}): Body => {
  const f = frame();
  return { ...f, data, meta: { ...f.meta, generatedAt: GENERATED, ...meta } };
};

const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
const CRAWLER = { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" };

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const ok = (b: unknown): MockReply => ({ status: 200, body: b });
const setup = (reply: (url: URL) => MockReply, o: { fields?: "all"; now?: () => number } = {}) => {
  const m = createApiMock({ ...(o.fields === undefined ? {} : { fields: o.fields }), respond: { listFuelOptions: reply } });
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, ...(o.now === undefined ? {} : { now: o.now }) }) };
};
const call = async (reply: (url: URL) => MockReply, o: { ex?: string; lang?: string; headers?: Record<string, string>; method?: string; fields?: "all" } = {}) => {
  const { m, cache } = setup(reply, o.fields === undefined ? {} : { fields: o.fields });
  const url = `http://site.test${EXAMPLE_FUEL_PATH}?ex=${o.ex ?? "goerlitz"}&lang=${o.lang ?? "de"}`;
  const res = await exampleFuelRoute(new Request(url, { method: o.method ?? "GET", headers: o.headers ?? PERSON }), { cache, timeoutMs: 2_000, now: () => NOW });
  return { m, res, html: await res.text() };
};
const fuelCalls = (m: ApiMock) => m.calls.filter((c) => c.operationId === "listFuelOptions");
/** The proper names an answer renders `translate="no"`. */
const names = (html: string): string[] => all(html, 'span[translate="no"]').map((e) => text(e));
/** A price as the cards print it, in any of the seven languages' decimal marks. */
const FIGURE = /\d[,.]\d{3}/u;

const DIESEL = [
  station(1, { brand: "Beispiel Nord", distanceM: 800, prices: [["diesel", 1.659, true], ["e10", 1.709, true]] }),
  station(2, { brand: "Beispiel Süd", distanceM: 1500, open: "closed", prices: [["diesel", 1.599, true]] }),
  station(3, { brand: "Beispiel Ost", distanceM: 2400, prices: [["diesel", 1.619, false]] }),
];

describe("the live fuel example: one bounded read of listFuelOptions per person's view (owner 2026-12-02)", () => {
  it("no open station sells the asked grade: the grade said as having no price, no figure; a row of another shape is the error sentence", async () => {
    const { html } = await call(() => ok(body([station(1, { brand: "Beispiel Nord", distanceM: 800, prices: [["e10", 1.709, true]] }), station(2, { brand: "Beispiel Süd", distanceM: 900, open: "closed", prices: [["diesel", 1.599, true]] })])));
    expect(html).toContain(`${BLOCKS_COPY.de.fuel.grades.diesel}: ${BLOCKS_COPY.de.fuel.noGrade}`);
    expect(html).not.toMatch(FIGURE);
    const bad = await call(() => ok(body([...DIESEL, { id: 7 }])));
    expect(bad.html).toContain(BLOCKS_COPY.de.fuel.error);
    expect(bad.html).not.toMatch(FIGURE);
  });

  it("asks the ruling's area at the question's own point and grade: 10 km, at most 10 stations, nearest first", async () => {
    const { m, res } = await call(() => ok(body(DIESEL)));
    expect(res.status).toBe(200);
    const [c] = fuelCalls(m);
    expect(fuelCalls(m)).toHaveLength(1);
    const q = c!.url.searchParams;
    expect([q.get("at"), q.get("radius_m"), q.get("fuel"), q.get("limit"), q.get("sort")]).toEqual([EXAMPLE_FUEL.goerlitz.at, "10000", "diesel", "10", "distance"]);
    expect(EXAMPLE_FUEL_RADIUS_M).toBeLessThanOrEqual(10_000);
    expect(EXAMPLE_FUEL_LIMIT).toBeLessThanOrEqual(25);
  });

  it("every example asks its own point; the seven keys and nothing else", () => {
    expect(new Set(Object.values(EXAMPLE_FUEL).map((e) => e.at)).size).toBe(Object.keys(EXAMPLE_FUEL).length);
    expect(isExampleFuelKey("goerlitz")).toBe(true);
    expect(isExampleFuelKey("toString")).toBe(false);
  });

  it("names the cheapest current price at an open station, the answer's own time, the Tankerkönig line and the MTS-K note", async () => {
    const { res, html } = await call(() => ok(body(DIESEL)));
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-robots-tag")).toMatch(/noindex/);
    expect(html.startsWith('<div class="fuelex">')).toBe(true);
    expect(html).toContain("14:05"); // the answer's generatedAt, in Berlin
    expect(html).toContain("1,659 €/l");
    expect(names(html)).toContain("Beispiel Nord");
    // the closed station's lower price and the older one are not the answer
    expect(html).not.toContain("1,599");
    expect(html).not.toContain("1,619");
    expect(html).toContain(TANKERKOENIG_CREDIT);
    expect(html).toContain(MTSK_NOTE);
    // no address in the answer: how far the station is, never a made-up place
    expect(html).toMatch(/800\s?m/u);
  });

  it("the part the slot is filled with names Tankerkönig and its purpose in view, in no fold, beside the closed line", async () => {
    const { html } = await call(() => ok(body(DIESEL)));
    const page = pageRewriter({ before: (x) => x, after: (x) => x });
    const part = page.push(html) + page.end();
    expect(part.startsWith('<div class="fuelex">')).toBe(true);
    expect(all(part, ".sources__view").map((x) => text(x))).toEqual([`Tankerkönig.de (MTS-K), ${BLOCKS_COPY.de.sources.caution.consumer_only}`]);
    expect(all(part, "details").flatMap((d) => all(d, ".sources__view"))).toEqual([]);
    expect(all(part, "details.sources p.credit").map((x) => text(x)).join(" ")).toContain(MTSK_NOTE);
  });

  it("prints the address the answer carries (proposed FuelStation.address)", async () => {
    const withAddress = [station(1, { brand: "Beispiel Nord", distanceM: 800, prices: [["diesel", 1.659, true]], address: { street: "Beispielweg", number: "9", postcode: "50000", place: "Beispielstadt" } })];
    const { html } = await call(() => ok(body(withAddress)), { fields: "all" });
    expect(names(html)).toContain("Beispielweg 9, 50000 Beispielstadt");
  });

  it("no price of the grade is current: the last known one, with the time it was refreshed, and that it may have changed", async () => {
    const { html } = await call(() => ok(body([DIESEL[2]!])));
    expect(html).toMatch(/<time class="refreshed" datetime="[^"]+" title="[^"]+" aria-live="off">aktualisiert am [^<]+<\/time>\. /u);
    expect(html).toContain(BLOCKS_COPY.de.refreshed.older);
    expect(html).not.toContain(BLOCKS_COPY.de.fuel.noPrice);
    expect(html).toContain("1,619");
    expect(html).not.toContain("fragt gerade neu ab");
  });

  for (const [what, reply] of [
    ["a 503", () => problem(503, "Service Unavailable")],
    ["a refusal (403)", () => problem(403, "Forbidden")],
  ] as const) {
    it(`shows the plain sentence and no figure on ${what}`, async () => {
      const { html } = await call(reply as (url: URL) => MockReply);
      expect(html).toBe(`<div class="fuelex"><p class="pcard__note">${BLOCKS_COPY.de.fuel.error}</p></div>`);
      expect(html).not.toMatch(FIGURE);
    });
  }

  it("never shows a stale copy: once the fresh window has passed and the API fails, the plain sentence", async () => {
    let t = NOW.getTime();
    let n = 0;
    const { m, cache } = setup(() => (++n === 1 ? ok(body(DIESEL)) : problem(503, "Service Unavailable")), { now: () => t });
    const ask = async () => (await exampleFuelRoute(new Request(`http://site.test${EXAMPLE_FUEL_PATH}?ex=goerlitz&lang=de`, { headers: PERSON }), { cache, timeoutMs: 2_000, now: () => new Date(t) })).text();
    expect(await ask()).toContain("1,659");
    t += 60_000;
    const later = await ask();
    expect(fuelCalls(m).length).toBe(2);
    expect(later).not.toMatch(FIGURE);
    expect(later).toContain(BLOCKS_COPY.de.fuel.error);
  });

  it("shows no price when the answer lacks the Tankerkönig line", async () => {
    const f = frame();
    const { html } = await call(() => ok(body(DIESEL, { attribution: f.meta.attribution.filter((a) => a["family"] !== "tankerkoenig") })));
    expect(html).not.toMatch(FIGURE);
    expect(html).toContain(BLOCKS_COPY.de.fuel.error);
  });

  it("answers a crawler, a HEAD and an automation agent with the one sentence and asks the API nothing", async () => {
    for (const o of [{ headers: CRAWLER }, { method: "HEAD" }, { headers: { ...PERSON, "sec-purpose": "prefetch" } }]) {
      const { m, res, html } = await call(() => ok(body(DIESEL)), o);
      expect(fuelCalls(m), JSON.stringify(o)).toHaveLength(0);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      if (o.method !== "HEAD") expect(html).toBe(`<div class="fuelex"><p class="pcard__note">${BLOCKS_COPY.de.fuel.viewOnly}</p></div>`);
    }
  });

  it("answers a declared automation agent (HeadlessChrome) with the one sentence and asks the API nothing", async () => {
    const headless = { ...PERSON, "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0 Safari/537.36" };
    const { m, res, html } = await call(() => ok(body(DIESEL)), { headers: headless });
    expect(fuelCalls(m)).toHaveLength(0);
    expect(res.status).toBe(200);
    expect(html).toBe(`<div class="fuelex"><p class="pcard__note">${BLOCKS_COPY.de.fuel.viewOnly}</p></div>`);
  });

  it("an API that misses its deadline: the plain sentence and no figure, within the deadline", async () => {
    let asked = 0;
    const hang: Parameters<typeof createApiCache>[0]["fetchImpl"] = (_url, init) => {
      asked += 1;
      return new Promise((_ok, fail) => {
        init.signal.addEventListener("abort", () => {
          fail(new Error("aborted"));
        });
      });
    };
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: hang, env: {} });
    const started = Date.now();
    // a deadline the read is started under (more than LIMITER_MIN_START_MS; the card's own is WEB_PLACE_TIMEOUT_MS,
    // two seconds by default), so it is the API that misses it, not the limiter that refuses it
    const res = await exampleFuelRoute(new Request(`http://site.test${EXAMPLE_FUEL_PATH}?ex=goerlitz&lang=de`, { headers: PERSON }), { cache, timeoutMs: LIMITER_MIN_START_MS + 100, now: () => NOW });
    const html = await res.text();
    expect(asked).toBe(1);
    expect(Date.now() - started).toBeLessThan(1_500);
    expect(res.status).toBe(200);
    expect(html).toBe(`<div class="fuelex"><p class="pcard__note">${BLOCKS_COPY.de.fuel.error}</p></div>`);
    expect(html).not.toMatch(FIGURE);
  });

  /** A person's view fills the cache; a crawler 10 s later, inside the 30 s fresh window, asks the same card. */
  const crawlerAfterPerson = async (route: (req: Request, o: ExampleFuelOptions) => Promise<Response>) => {
    const t = NOW.getTime();
    let clock = t;
    const { m, cache } = setup(() => ok(body(DIESEL)), { now: () => clock });
    const ask = async (headers: Record<string, string>) => (await route(new Request(`http://site.test${EXAMPLE_FUEL_PATH}?ex=goerlitz&lang=de`, { headers }), { cache, timeoutMs: 2_000, now: () => new Date(clock) })).text();
    const person = await ask(PERSON);
    clock = t + 10_000;
    const crawler = await ask(CRAWLER);
    return { person, crawler, calls: fuelCalls(m).length };
  };

  it("a crawler right after a person's view gets the one sentence, no figure and no API call, though the cache holds the answer", async () => {
    const { person, crawler, calls } = await crawlerAfterPerson(exampleFuelRoute);
    expect(person).toContain("1,659");
    expect(calls).toBe(1);
    expect(crawler).toBe(`<div class="fuelex"><p class="pcard__note">${BLOCKS_COPY.de.fuel.viewOnly}</p></div>`);
    expect(crawler).not.toMatch(FIGURE);
  });

  it("the check can say no: a route serving the held copy before the person gate shows the crawler the price (mutant, run inline)", async () => {
    const heldFirst = async (req: Request, o: ExampleFuelOptions): Promise<Response> => {
      const q = exampleFuelQuery(new URL(req.url));
      const r = q === null || o.cache === null ? null : await readExampleFuel(o.cache, q.lang, q.key, { timeoutMs: o.timeoutMs });
      return q !== null && r !== null ? fuelAnswer(200, renderExampleFuel(q.lang, q.key, r, o.now?.() ?? new Date())) : exampleFuelRoute(req, o);
    };
    const { crawler, calls } = await crawlerAfterPerson(heldFirst);
    // the same one API call: the mutant's crawler answer came from the held copy, and it carries the figure
    expect(calls).toBe(1);
    expect(crawler).toMatch(FIGURE);
  });

  it("404 for a request of another shape: an unknown example or language", async () => {
    for (const o of [{ ex: "koeln" }, { ex: "toString" }, { lang: "xx" }, { ex: "" }]) {
      const { m, res } = await call(() => ok(body(DIESEL)), o);
      expect(res.status, JSON.stringify(o)).toBe(404);
      expect(fuelCalls(m)).toHaveLength(0);
    }
  });

  it("answers in every live language, each with its own decimal mark and the German-marked lines", async () => {
    for (const lang of LIVE_LANGS) {
      const { html } = await call(() => ok(body(DIESEL)), { lang });
      expect(html, lang).toMatch(/1[,.]659/u);
      expect(html, lang).toContain(MTSK_NOTE);
    }
  });
});

describe("the slot the page prints: no figure in the document", () => {
  it("holds the sentence a reader without the script sees, the loading and failure lines, and no price", () => {
    for (const lang of LIVE_LANGS) {
      const s = exampleFuelSlot(lang, "fuelcity");
      expect(s.startsWith(`<div class="fuelex-slot" data-ex="fuelcity" data-lang="${lang}">`)).toBe(true);
      expect(s).toContain(BLOCKS_COPY[lang].fuel.viewOnly);
      expect(s).not.toMatch(FIGURE);
      expect(s).not.toMatch(/Tankerk|MTS-K/u);
    }
  });

  it("the script asks this origin's fragment path only, once a slot is in view, and takes only the fragment's root", () => {
    const js = exampleFuelScript();
    expect(js).toContain(JSON.stringify(EXAMPLE_FUEL_PATH));
    expect(js).toContain("IntersectionObserver");
    // the fragment's own root, and nothing that could run
    expect(js).toContain(`t.startsWith('<div class="${EXAMPLE_FUEL_ROOT}">')`);
    expect(js).not.toMatch(/https?:\/\//u);
  });

  it("the script holds no <script or <style text, so the page's nonce pass leaves it as written and its shape check refuses a bare tag", () => {
    const js = exampleFuelScript();
    expect(js).not.toMatch(/<script|<style/iu);
    expect(withNonce(js, "abcdefghijklmnop0123")).toBe(js);
    const check = /\/(<\(\?:script\|style\|iframe\|img\|svg\|object\|embed\)\\b\|javascript:\|\[\\s\/\]on\[a-z\]\+\\s\*=)\/i\.test\(t\)/u.exec(js)?.[1];
    expect(check).toBeDefined();
    const refuses = new RegExp(check!, "iu");
    for (const bad of ["<script>x</script>", "<SCRIPT src=a>", "<style>a{}</style>", "<img src=a>", "<iframe>", "javascript:x"]) expect(refuses.test(bad), bad).toBe(true);
    // review N3: no SVG, object or embed tag, and no event-handler attribute, in any case or spacing
    for (const bad of ["<svg onload=x>", "<SVG><a/></SVG>", '<object data="a">', "<embed src=a>", '<p onclick="x">', "<a href=\"#\" ONMOUSEOVER = x>", "<div\nonfocus=x>", "<div/onclick=x>", "<p/onmouseover=x>"]) expect(refuses.test(bad), bad).toBe(true);
    expect(refuses.test('<p class="credit">Tankerkönig</p>')).toBe(false);
    expect(refuses.test('<p class="credit credit--note" lang="de"><a href="https://creativecommons.tankerkoenig.de" rel="license noopener noreferrer">Tankerkönig.de</a></p>'), "the credit's own attributes").toBe(false);
  });

  it("the slots are wired once the document is parsed, and the reader's sentence stays until a slot is asked", () => {
    const js = exampleFuelScript();
    expect(js).toContain('document.addEventListener("DOMContentLoaded",all,{once:true})');
    expect(js).toMatch(/const go=async\(\)=>\{await shown\(\);if\(j\)j\.hidden=true;/u);
  });

  it("the fragment path is under /fragment/, which robots.txt disallows", () => {
    expect(EXAMPLE_FUEL_PATH.startsWith("/fragment/")).toBe(true);
    expect(robotsTxt()).toMatch(/Disallow: \/fragment\//u);
  });
});

describe("pickOf: as find_cheapest_fuel picks", () => {
  const st = (rows: Record<string, unknown>[]): FuelStation[] => rows.map((r) => stationOf(r) as FuelStation);
  it("the cheapest current price at a station not closed; a tie goes to the nearer", () => {
    const tie = st([station(1, { brand: "A", distanceM: 900, prices: [["e10", 1.7, true]] }), station(2, { brand: "B", distanceM: 300, prices: [["e10", 1.7, true]] })]);
    expect(pickOf(tie, "e10")?.s.brand).toBe("B");
    expect(pickOf(st(DIESEL), "diesel")).toMatchObject({ eur: 1.659, current: true });
  });
  it("the lowest last-known price when none is current; null when the grade is absent", () => {
    expect(pickOf(st([DIESEL[2]!]), "diesel")).toMatchObject({ eur: 1.619, current: false });
    expect(pickOf(st(DIESEL), "e5")).toBeNull();
  });
});
