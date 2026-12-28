/**
 * TEMPORARY — the legacy redirects of #892 (`src/lib/legacy-redirects.ts`),
 * removed with that module by #898 (v2.9.0).
 *
 * Every pre-#892 address answers ONE 301 to the exact new address — never a
 * chain, never a loop — each hit is counted by its rule's name alone (no
 * address, no query value, no client), and a lookup the place catalogue (or,
 * for a stretch, the API's junctions) cannot answer is untold: no guess, no 404.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { clearHeldPlaceIndex } from "../src/lib/place-page.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LEGACY_FIXED, LEGACY_RULES, legacyAnswer, legacyDecision } from "../src/lib/legacy-redirects.js";
import { setLogSink } from "../src/lib/log.js";
import { catalogueOf, placeApi } from "./place-api-fake.js";
import { LIVE_LANGS, PAGES, pageAt, pathFor } from "../src/site/pages.js";
import { isPlaceSlug } from "../src/site/places.js";
import { createApiCache, type ApiCache } from "../src/api/cache.js";
import { API_BASE, exampleOf, problem, type MockReply } from "./api-mock.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..", "src");

/** The lookups read only the API cache; the request's options carry the deadline. */
const opts = (_asked: string[] = []) => ({ baseUrl: "http://unused.test", timeoutMs: 500 });
/** Every Gemeinde's page with its key (Release A `min_population=0`): Köln, Neustadt an der Weinstraße, two Frankfurts. */
const PLACES = [["koeln", "Köln", "05315000"], ["frankfurt-am-main", "Frankfurt am Main", "06412000"], ["frankfurt-oder", "Frankfurt (Oder)", "12053000"], ["neustadt-an-der-weinstrasse", "Neustadt an der Weinstraße", "07316000"]] as const;
const down = (status: number) => (): MockReply => ({ status, body: { type: "about:blank", title: "Unavailable", status } });
/** The API cache over the mock: the place catalogue and the A7's junctions; `status`: both answer that status instead. */
const index = (status?: number): { readonly cache: ApiCache; readonly calls: () => readonly URL[] } => {
  const p = placeApi({ respond: { listCatalogue: status === undefined ? catalogueOf(PLACES) : down(status), listMotorways: a7(status ?? 200) } });
  return { cache: p.cache, calls: () => p.mock.calls.filter((c) => c.operationId === "listCatalogue").map((c) => c.url) };
};
const u = (p: string): URL => new URL(`https://viafrei.de${p}`);
/** The API's A7 junctions in the road's order (each id ending in its location code), or its failure (`status`). */
function a7(status: number): () => MockReply {
  const exits = [
    { id: "58:1:20010", number: "1", name: "AS Nesselwang", kind: "junction", state: "09", lat: 47.6, lon: 10.5, km: 0, order: 1 },
    { id: "58:1:20040", number: "2", name: "AS Kempten", kind: "junction", state: "09", lat: 47.7, lon: 10.3, km: 20.4, order: 2 },
    { id: "58:1:20090", number: "3", name: "AS Würzburg", kind: "junction", state: "09", lat: 49.8, lon: 9.9, km: 280.1, order: 3 },
  ];
  return () => {
    if (status !== 200) return problem(status, "unavailable");
    const ex = exampleOf<{ data: Record<string, unknown>[]; meta: Record<string, unknown> }>("listMotorways");
    ex.data = [{ ...ex.data[0], road: "A7", exits }];
    return { status: 200, body: ex };
  };
}
/** The cache with the A7's junctions answering `status` (the catalogue answering alike). */
const apiOf = (status: number): ApiCache => index(status === 200 ? undefined : status).cache;

let lines: string[] = [];
let restore: () => void = () => undefined;
beforeEach(() => {
  // the place index is held per process: each test starts from a cold one
  clearHeldPlaceIndex();
  lines = [];
  restore = setLogSink((l) => void lines.push(l));
});
afterEach(() => restore());

/** What an address answers when it is no 301: nothing is counted. */
async function told(path: string, cache: ApiCache = index().cache): Promise<unknown> {
  const before = hits();
  const r = await legacyAnswer(u(path), opts(), cache);
  expect(hits(), path).toBe(before);
  return r;
}
const hits = (): number => lines.filter((l) => l.includes('"legacy_redirect"')).length;

/** The 301's target, asserting that exactly one hit was counted under `rule`. */
async function hop(path: string, rule: (typeof LEGACY_RULES)[number], asked: string[] = [], cache: ApiCache = index().cache): Promise<string> {
  const before = lines.length;
  const r = await legacyAnswer(u(path), opts(asked), cache);
  const counted = lines.slice(before).map((l) => JSON.parse(l) as Record<string, unknown>);
  expect(counted, path).toHaveLength(1);
  expect(counted[0]).toMatchObject({ level: 30, kind: "legacy_redirect", key: rule, status: 301 });
  return r?.state === "moved" ? r.to : `${String(r?.state)}, no 301`;
}

/** Whether a target is itself a legacy address — a chain (pure: nothing asked). */
const isLegacy = (to: string): boolean => legacyDecision(u(to)) !== null;

describe("the fixed legacy addresses: the pre-#892 page words, in every language", () => {
  it("four per language, each to the page's English path", () => {
    expect(LEGACY_FIXED).toHaveLength(4 * LIVE_LANGS.length);
    for (const l of LIVE_LANGS) {
      expect(LEGACY_FIXED).toContainEqual({ from: `/${l}/neuigkeiten`, to: `/${l}/news` });
      expect(LEGACY_FIXED).toContainEqual({ from: `/${l}/beispiele`, to: `/${l}/examples` });
      expect(LEGACY_FIXED).toContainEqual({ from: `/${l}/neuigkeiten.xml`, to: `/${l}/news.xml` });
      expect(LEGACY_FIXED).toContainEqual({ from: `/${l}/motorway`, to: `/${l}/autobahn` });
    }
  });
  it("each answers one 301 to a page of the map (or its feed), never a legacy address again", async () => {
    for (const f of LEGACY_FIXED) {
      const to = await hop(f.from, f.from.endsWith("/motorway") ? "motorway" : "page-word");
      expect(to).toBe(f.to);
      expect(isLegacy(to), to).toBe(false);
      if (!to.endsWith(".xml")) expect(pageAt(to), to).not.toBeNull();
    }
  });
  it("no live page is a legacy address (no loop)", () => {
    for (const p of PAGES) for (const l of LIVE_LANGS) expect(legacyDecision(u(pathFor(p.id, l))), pathFor(p.id, l)).toBeNull();
  });
});

describe("the motorway word: /<lang>/motorway/* → /<lang>/autobahn/*", () => {
  it("a road, by any spelling, goes to its canonical page in one hop", async () => {
    expect(await hop("/en/motorway/a7", "motorway")).toBe("/en/autobahn/a7");
    expect(await hop("/de/motorway/A07", "motorway")).toBe("/de/autobahn/a7");
    expect(await hop("/ru/motorway/bab-7", "motorway")).toBe("/ru/autobahn/a7");
  });
  it("the layer choice in the query is kept; an address naming no motorway goes to the index, not via a second 301", async () => {
    expect(await hop("/en/motorway/a7?f=1&layer=events", "motorway")).toBe("/en/autobahn/a7?f=1&layer=events");
    expect(await hop("/en/motorway/koeln", "motorway")).toBe("/en/autobahn");
  });
  it("a part of the road is taken along as it is, unknown or not, whatever the query", async () => {
    expect(await hop("/en/motorway/a7/nesselwang-to-kempten/towards-wuerzburg", "motorway")).toBe("/en/autobahn/a7/nesselwang-to-kempten/towards-wuerzburg");
    expect(await hop("/en/motorway/a7/nowhere?dir=pos", "motorway")).toBe("/en/autobahn/a7/nowhere?dir=pos");
    expect(legacyDecision(u("/en/autobahn/a7/nesselwang-to-kempten?dir=pos"))).toBeNull();
  });
  it("a number no motorway has goes to the list too, never by a 301 to a 404; under the new word it is the route's", async () => {
    for (const p of ["/en/motorway/a999", "/en/motorway/a999?from=1&to=2", "/en/motorway/a999?dir=pos", "/en/motorway/a999/x-to-y"]) expect(await hop(p, "motorway"), p).toBe("/en/autobahn");
    for (const p of ["/en/autobahn/a999?from=1&to=2", "/en/autobahn/koeln?dir=pos"]) expect(await told(p), p).toBeNull();
  });
  it("the new address is no legacy address", () => {
    for (const p of ["/de/autobahn/a7", "/en/autobahn/a7/nesselwang-to-kempten/towards-wuerzburg", "/en/autobahn"]) expect(legacyDecision(u(p)), p).toBeNull();
  });
});

describe("the place pages: /de/ort/* and the AGS addresses → /<lang>/place/<stored slug>", () => {
  it("/de/ort/<name> → /de/place/<name> (a name-only guess of #739 keeps being one)", async () => {
    expect(await hop("/de/ort/koeln", "place-ort")).toBe("/de/place/koeln");
    expect(await hop("/en/ort/muenchen", "place-ort")).toBe("/en/place/muenchen");
  });
  it("a TYPED name (review 2.3.4) is resolved to its page's slug in the same one hop; several or none are told at the old address, with those there are", async () => {
    const to = await hop("/de/ort/K%C3%B6ln", "place-ort");
    expect(to).toBe("/de/place/koeln");
    expect(isLegacy(to)).toBe(false);
    expect(await hop("/en/ort/Frankfurt%20am%20Main", "place-ort")).toBe("/en/place/frankfurt-am-main");
    // an encoded slug is the slug
    expect(await hop("/de/ort/%6Boeln", "place-ort", [], index(500).cache)).toBe("/de/place/koeln");
    expect(await told("/en/ort/Frankfurt")).toEqual({ state: "unknown", near: [{ name: "Frankfurt am Main", path: "/en/place/frankfurt-am-main" }, { name: "Frankfurt (Oder)", path: "/en/place/frankfurt-oder" }] });
    expect(await told("/de/ort/Nirgend%20Wo")).toEqual({ state: "unknown", near: [] });
    // a catalogue that does not answer names no place and denies none
    expect(await told("/de/ort/K%C3%B6ln", index(500).cache)).toEqual({ state: "untold" });
  });
  it("an AGS address, with or without its old name, finds the STORED slug in the place catalogue — one hop, the namesake's qualifier included", async () => {
    const asked: string[] = [];
    const idx = index();
    expect(await hop("/de/ort/05315000-koeln", "place-ags", asked, idx.cache)).toBe("/de/place/koeln");
    expect(await hop("/en/place/05315000-cologne", "place-ags", asked, idx.cache)).toBe("/en/place/koeln");
    expect(await hop("/tr/place/07316000", "place-ags", asked, idx.cache)).toBe("/tr/place/neustadt-an-der-weinstrasse");
    // the catalogue of every Gemeinde (min_population=0), read once and kept; the motorway page never asked
    expect(asked).toEqual([]);
    expect(idx.calls().length).toBeGreaterThan(0);
    for (const c of idx.calls()) expect([c.pathname, c.searchParams.get("min_population")]).toEqual(["/v1/catalogue/places", "0"]);
    for (const to of ["/de/place/koeln", "/tr/place/neustadt-an-der-weinstrasse"]) {
      expect(isLegacy(to), to).toBe(false);
      expect(isPlaceSlug(to.split("/").at(-1)!)).toBe(true);
    }
  });
  it("a Gemeinde the catalogue does not list is unknown; a catalogue that does not answer denies none", async () => {
    for (const word of ["ort", "place"]) {
      expect(await told(`/de/${word}/09999999-x`)).toEqual({ state: "unknown" });
      for (const st of [500, 503]) expect(await told(`/de/${word}/05315000-koeln`, index(st).cache)).toEqual({ state: "untold" });
    }
  });
  it("a path below a name, and a language the site has not, are no legacy address", () => {
    for (const p of ["/de/ort/koeln/altstadt", "/xx/ort/koeln", "/xx/motorway/a7"]) expect(legacyDecision(u(p)), p).toBeNull();
  });
  it("a new place address is no legacy address", () => {
    for (const p of ["/de/place/koeln", "/en/place/frankfurt-am-main", "/de/place/neustadt-an-der-weinstrasse", "/de/place/K%C3%B6ln"]) expect(legacyDecision(u(p)), p).toBeNull();
  });
});

describe("the stretch: ?from=<code>&to=<code>&dir=… → the stretch's path", () => {
  it("the API's junctions name the path the codes' stretch has now; the layers stay the query; one hop from either word", async () => {
    expect(await hop("/de/autobahn/a7?from=20010&to=20040&dir=pos", "stretch-lcl")).toBe("/de/autobahn/a7/nesselwang-to-kempten/towards-wuerzburg");
    expect(await hop("/en/motorway/a7?from=20010&to=20040&f=1&layer=events&layer=bogus", "stretch-lcl")).toBe("/en/autobahn/a7/nesselwang-to-kempten?f=1&layer=events");
    // codes the road no longer holds: the road's page, never a 404 for a link that used to work
    expect(await hop("/de/autobahn/a7?from=1&to=2", "stretch-lcl")).toBe("/de/autobahn/a7");
    expect(isLegacy("/de/autobahn/a7/nesselwang-to-kempten/towards-wuerzburg")).toBe(false);
  });
  it("the form's junction slugs are not legacy (the page answers its 303)", () => {
    expect(legacyDecision(u("/de/autobahn/a7?from=nesselwang&to=kempten&dir=pos"))).toBeNull();
    // the form always sends both ends, blank or not: a form submission is never a legacy direction link
    for (const ends of ["from=&to=", "from=", "to="]) expect(legacyDecision(u(`/de/autobahn/a7?${ends}&dir=pos`)), ends).toBeNull();
    // one code is enough for an old stretch
    for (const end of ["from=20010", "to=20040"]) expect(legacyDecision(u(`/de/autobahn/a7?${end}`)), end).toMatchObject({ rule: "stretch-lcl", road: "A7" });
  });
  it("review 2.3.4: a bare ?dir= is a pre-#892 direction link — one counted 301 from either word, never two hops", async () => {
    expect(await hop("/de/autobahn/a7?dir=pos", "stretch-lcl")).toBe("/de/autobahn/a7/towards-wuerzburg");
    expect(await hop("/en/motorway/a7?dir=pos&f=1&layer=events", "stretch-lcl")).toBe("/en/autobahn/a7/towards-wuerzburg?f=1&layer=events");
    expect(legacyDecision(u("/de/autobahn/a7?dir=up"))).toBeNull();
  });
  it("a road that truly has no junction, the whole register loaded: its page", async () => {
    // as the API writes it (an empty list is left out), with the empty list, and with no row at all
    for (const own of [[{ exits: undefined }], [{ exits: [] }], []]) for (const road of ["A320", "A640"]) {
      const register = (): MockReply => { const r = a7(200)(); const b = r.body as { data: Record<string, unknown>[] }; b.data.push(...own.map((x) => ({ ...b.data[0], road, ...x }))); return r; };
      expect(await hop(`/en/motorway/${road.toLowerCase()}?dir=pos&f=1`, "stretch-lcl", [], placeApi({ respond: { listMotorways: register } }).cache)).toBe(`/en/autobahn/${road.toLowerCase()}?f=1`);
    }
  });
  it("junctions nobody can read, or a register that holds none of the road's, name no path: untold under either word, never a 301 kept for a day", async () => {
    const none = (exits: unknown): ApiCache => placeApi({ respond: { listMotorways: () => { const r = a7(200)(); (r.body as { data: Record<string, unknown>[] }).data[0]!["exits"] = exits; return r; } } }).cache;
    for (const api of [apiOf(500), none([]), none(undefined)]) for (const p of ["/en/motorway/a7?from=20010&to=20040", "/de/autobahn/a7?from=20010&to=20040", "/de/autobahn/a7?dir=pos"]) expect(await told(p, api), p).toEqual({ state: "untold" });
  });
});

describe("the count (#898's evidence)", () => {
  it("one line per hit carrying the rule's name and nothing else — no address, no query value, no client", async () => {
    await hop("/de/ort/05315000-koeln?utm_source=secret-value", "place-ags");
    await hop("/de/autobahn/a7?from=20010&to=20040&dir=pos", "stretch-lcl");
    for (const l of lines) {
      const o = JSON.parse(l) as Record<string, unknown>;
      expect(Object.keys(o).sort()).toEqual(["key", "kind", "level", "msg", "status", "time"]);
      expect(LEGACY_RULES).toContain(o["key"]);
      expect(l).not.toMatch(/koeln|05315000|secret|20010|nesselwang|\/de\/|\d+\.\d+\.\d+\.\d+/);
    }
  });
  it("every rule is reachable and named in the module's header", () => {
    const src = readFileSync(join(SRC, "lib", "legacy-redirects.ts"), "utf8");
    expect(src.split("\n")[1]).toContain("TEMPORARY");
    expect(src).toContain("#898");
    for (const r of LEGACY_RULES) expect(src, r).toMatch(new RegExp(`^ \\*   ${r} `, "m"));
  });
});

describe("wired at ONE place (#892 owner ruling): no legacy handling outside the module and the middleware", () => {
  it("only the middleware imports the module, and no route file names a pre-#892 word", () => {
    const files: string[] = [];
    const walk = (d: string): void => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|astro)$/.test(n)) files.push(p);
      }
    };
    walk(SRC);
    const importers = files.filter((f) => /from "[^"]*legacy-redirects\.js"/.test(readFileSync(f, "utf8"))).map((f) => f.slice(SRC.length + 1));
    expect(importers).toEqual(["middleware.ts"]);
    const pages = files.filter((f) => f.includes(`${join("src", "pages")}`));
    // code, not the comments that say where the old address went
    const code = (f: string): string => readFileSync(f, "utf8").split("\n").filter((l) => !/^\s*(\/\*\*|\*|\/\/)/.test(l)).join("\n");
    for (const f of pages) expect(code(f), f).not.toMatch(/neuigkeiten|beispiele|\/ort\/|"ort"/);
    expect(pages.some((f) => /[/\\](ort|motorway)[/\\]/.test(f) || /(neuigkeiten|beispiele|motorway)\.(astro|xml\.ts)$/.test(f))).toBe(false);
  });
});

describe("#1166: the lookup and the page after it share the request's two seconds", () => {
  afterEach(() => vi.useRealTimers());
  /** A source that never answers, and honours the abort as fetch does. */
  const hang = (_url: string, init: { readonly signal: AbortSignal }): Promise<never> =>
    new Promise<never>((_, reject) =>
      init.signal.addEventListener("abort", () => {
        const e = new Error("aborted");
        e.name = "AbortError";
        reject(e);
      }),
    );
  for (const [rule, path] of [["place-ags", "/de/ort/05315000-koeln"], ["place-ort", "/de/ort/K%C3%B6ln"], ["stretch-lcl", "/de/autobahn/a7?from=20010&to=20040"]] as const) {
    it(`${rule}: a lookup gets only what is left of the request's budget, not a fresh 2 s`, async () => {
      vi.useFakeTimers();
      let answer: unknown;
      void legacyAnswer(u(path), { timeoutMs: 2_000 }, createApiCache({ baseUrl: API_BASE, fetchImpl: hang as never, env: {} }), Date.now() + 300).then((a) => (answer = a));
      await vi.advanceTimersByTimeAsync(300);
      expect(answer).toEqual({ state: "untold" });
    });
  }
  it("the middleware opens the budget first and hands the lookup that one, and the place route reads under it too", () => {
    const mw = readFileSync(join(SRC, "middleware.ts"), "utf8");
    expect(mw).toMatch(/context\.locals\.budgetEndsAt = budgetFrom\(Date\.now\(\), currentAgentClass\(\)\);[\s\S]*legacyAnswer\(context\.url, \{[^}]*\}, sitemapApiCache\(env\.apiUrl\), context\.locals\.budgetEndsAt\)/);
    const place = readFileSync(join(SRC, "pages", "[lang]", "place", "[slug].astro"), "utf8");
    expect(place).toContain("endsAt: Astro.locals.budgetEndsAt");
  });
});
