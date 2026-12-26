/**
 * #1111: the site search in the shell — the fold and the score the shell's own kinds (pages, News) are matched by,
 * the merge and its order, the box's route (`POST /fragment/search`) and the search page's resolver, on viafrei-api's
 * reads (the kinds' own answers are `site-search-13`'s).
 */
import { Script } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { all, first } from "@viafrei/design/testing";
import { siteSearchRoute, suggestRoute } from "../src/lib/fragment-route.js";
import { resolveSearchPage } from "../src/features/search/page.js";
import { type Group, ranked, type Results } from "../src/features/search/hit.js";
import { SEARCHED_KINDS } from "../src/features/search/kinds.js";
import { fold, pageHits, score } from "../src/features/search/own.js";
import { renderNone, renderResults } from "../src/features/search/print.js";
import { siteSearch } from "../src/features/search/search.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE, createApiMock, problem, type MockReply } from "./api-mock.js";
import { SUGGEST_JS } from "../src/lib/suggest.js";
import { t } from "../src/i18n/index.js";
import { LIVE_LANGS, pathFor } from "../src/site/pages.js";

/** viafrei-api's search reads, every operation answered by `reply` when given (else the recorded answers). */
function api(reply?: (url: URL) => MockReply) {
  const ops = ["listPlaces", "listPois", "listAddresses", "listMotorways", "listCatalogue", "listStations", "listRoads"];
  const m = createApiMock({ fields: "all", ...(reply === undefined ? {} : { respond: Object.fromEntries(ops.map((o) => [o, reply])) }) });
  return { m, a: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) } };
}
const req = (body: unknown, method = "POST"): Request =>
  new Request("http://shell/fragment/search", method === "POST" ? { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { method });

describe("#1111 the fold and the score", () => {
  it("folds case, umlauts both ways, ß, accents, hyphens and spaces alike", () => {
    for (const [a, b] of [["Köln", "Koeln"], ["KÖLN", "koeln"], ["Straße", "strasse"], ["Mühlheim-Kärlich", "muehlheim kaerlich"], ["Görlitz", "goerlitz"], ["Ébène", "ebene"]]) expect(fold(a!), `${a} ~ ${b}`).toBe(fold(b!));
    expect(fold("Köln")).not.toBe(fold("Koln a"));
  });
  it("scores whole 3, a prefix 2, a word or (four letters on) a contained part 1, else 0", () => {
    expect(score("Datenschutz", "datenschutz")).toBe(3);
    expect(score("Datenschutz", "Daten")).toBe(2);
    expect(score("Über ViaFrei", "viafrei")).toBe(1);
    expect(score("Datenschutz", "schutz")).toBe(1);
    expect(score("Datenschutz", "utz")).toBe(0);
    expect(score("Datenschutz", "")).toBe(0);
  });
});

describe("#1111 the site's pages: by the name in the visitor's language, in German, in English and by the address word", () => {
  it("Datenschutz and privacy find the privacy page in both languages; connect finds the connect page", () => {
    for (const lang of ["de", "en"] as const) {
      for (const q of ["Datenschutz", "privacy"]) expect(pageHits(lang, q)[0]?.href, `${lang} ${q}`).toBe(pathFor("datenschutz", lang));
      expect(pageHits(lang, "connect").map((h) => h.href), lang).toContain(pathFor("connect", lang));
    }
    expect(pageHits("de", "zzqx")).toEqual([]);
  });
  it("never the 404 or the start page", () => {
    for (const lang of LIVE_LANGS) for (const h of pageHits(lang, "ViaFrei")) expect([pathFor("404", lang), pathFor("start", lang)], lang).not.toContain(h.href);
  });
});

describe("#1111 the merge's order and words", () => {
  const R: Results = {
    groups: [
      { kind: "motorway", best: 3, total: 1, hits: [{ kind: "motorway", name: "A7", where: [], href: "/de/autobahn/a7", score: 3 }] },
      { kind: "place", best: 2, total: 1, hits: [{ kind: "place", name: "Kevelaer", where: [], href: "/de/place/kevelaer", alt: "/de?at=ags:05154036", score: 2 }] },
    ],
    partial: ["exit"],
    credits: `<p class="credit">BKG</p>`,
  };
  it("ranks best first, the kinds' order breaking a tie", () => {
    const g = (kind: Group["kind"], best: number): Group => ({ kind, best, total: 1, hits: [] });
    expect(ranked([g("page", 2), g("station", 3), g("motorway", 2), g("place", 3)]).map((x) => x.kind)).toEqual(["place", "station", "motorway", "page"]);
  });
  it("renders the groups as plain links, says what is missing", () => {
    for (const lang of LIVE_LANGS) {
      const html = renderResults(lang, "Kev", R, { mode: "suggest" });
      expect(all(html, 'a.ss-alt[href="/de?at=ags:05154036"]').length, lang).toBeGreaterThan(0);
      expect(html, lang).toContain(t(lang, "search.partial"));
      expect(html, lang).toContain(`/${lang}/search?q=Kev`);
      expect(html, lang).not.toMatch(/<script|\sdata-/);
    }
    expect(renderResults("de", "Kev", { ...R, partial: [] }, { mode: "suggest" })).not.toContain(t("de", "search.partial"));
  });
  it("a kind's page: 20 a page, the pager's prev/next on the right pages", () => {
    const many: Results = { groups: [{ kind: "station", best: 2, total: 45, hits: [] }], partial: [], credits: "" };
    const p1 = renderResults("en", "Köln", many, { mode: "page", kind: "station", page: 1 });
    expect(p1).not.toContain('rel="prev"');
    expect(p1).toContain('rel="next"');
    const p3 = renderResults("en", "Köln", many, { mode: "page", kind: "station", page: 3 });
    expect(p3).toContain('rel="prev"');
    expect(p3).not.toContain('rel="next"');
    expect(renderResults("en", "Köln", many, { mode: "page", kind: null, page: 1 })).toContain("kind=station");
  });
  it("the empty state in every language: said in words, the motorway index, the query escaped", () => {
    for (const lang of LIVE_LANGS) {
      const html = renderNone(lang, "<b>x", null);
      expect(html, lang).toContain(`href="${pathFor("motorways", lang)}"`);
      expect(html, lang).not.toContain("<b>x");
    }
  });
});

describe("#1111 the merge", () => {
  it("an API that does not answer: the shell's own groups, the searched kinds said missing", async () => {
    const { a } = api(() => problem(503, "upstream-unavailable"));
    const r = await siteSearch("de", "Datenschutz", { mode: "suggest" }, a);
    expect(r?.groups.map((g) => g.kind)).toEqual(["page"]);
    expect(r?.partial.length).toBeGreaterThan(0);
    for (const k of r?.partial ?? []) expect(SEARCHED_KINDS as readonly string[]).toContain(k);
  });
  it("a kind of the shell's own asks the API nothing", async () => {
    const { m, a } = api();
    const r = await siteSearch("en", "privacy", { mode: "page", kind: "page", page: 1 }, a);
    expect(m.calls).toEqual([]);
    expect(r?.groups.map((g) => g.kind)).toEqual(["page"]);
  });
});

describe("#1111 POST /fragment/search", () => {
  it("answers the merged list, never stored; what was typed reaches the API in the query and no log line", async () => {
    const lines: string[] = [];
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((k) => vi.spyOn(console, k).mockImplementation((...x: unknown[]) => void lines.push(JSON.stringify(x))));
    try {
      const { m, a } = api();
      const res = await siteSearchRoute(req({ q: "Geheimstrasse 42", lang: "de" }), a);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(first(await res.text(), ".place-suggest.site-results")).not.toBeNull();
      expect(m.calls.some((c) => [...c.url.searchParams.values()].some((v) => v.includes("Geheimstrasse")))).toBe(true);
      expect(lines.join("\n")).not.toContain("Geheimstrasse");
    } finally {
      for (const sp of spies) sp.mockRestore();
    }
  });
  for (const method of ["GET", "HEAD"]) {
    it(`${method} is a 405`, async () => {
      const { m, a } = api();
      expect((await siteSearchRoute(req(null, method), a)).status).toBe(405);
      expect(m.calls).toEqual([]);
    });
  }
  for (const body of [{ q: "Köln", lang: "xx" }, { q: 42, lang: "de" }, { q: "K", lang: "de" }, { q: "x".repeat(61), lang: "de" }]) {
    it(`a 400 for ${JSON.stringify(body).slice(0, 40)}`, async () => {
      const { m, a } = api();
      expect((await siteSearchRoute(req(body), a)).status).toBe(400);
      expect(m.calls).toEqual([]);
    });
  }
});

describe("#1111 AC 8 (2.5.8): what was typed reaches no log line on the paths that degrade", () => {
  it("the header box and a results page with the API down", async () => {
    const lines: string[] = [];
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((k) => vi.spyOn(console, k).mockImplementation((...x: unknown[]) => void lines.push(JSON.stringify(x))));
    try {
      const { m, a } = api(() => problem(503, "upstream-unavailable"));
      const box = await suggestRoute(req({ q: "Geheimstrasse 42", lang: "de" }), a);
      expect(box.status).toBe(200);
      // the box's empty state names the query back to the one who typed it (`renderNone`): an answer, never a log
      expect(await box.text()).toContain("ss-none");
      const page = (await resolveSearchPage("de", new URLSearchParams("q=Geheimstrasse+42&full=1"), a)).html;
      expect(page).toContain("ss-none");
      expect(m.calls.length).toBeGreaterThan(0);
      expect(lines.join("\n")).not.toContain("Geheimstrasse");
    } finally {
      for (const sp of spies) sp.mockRestore();
    }
  });
});

describe("#1111 the search page's resolver", () => {
  it("no query: the box alone; a short one: the hint, nothing asked; nothing found: the empty state with the motorway index", async () => {
    const { m, a } = api();
    expect((await resolveSearchPage("de", new URLSearchParams(""), a)).html).toBe("");
    expect((await resolveSearchPage("de", new URLSearchParams("q=A"), a)).html).toContain(t("de", "search.hint"));
    expect(m.calls).toEqual([]);
    const none = (await resolveSearchPage("en", new URLSearchParams("q=zzqxw"), api(() => problem(404, "not-found")).a)).html;
    expect(none).toContain("ss-none");
    expect(none).toContain(`href="${pathFor("motorways", "en")}"`);
  });
});

describe("#1111 the box's script", () => {
  it("knows the site search, asks its route, debounced", () => {
    expect(SUGGEST_JS).toContain('classList.contains("site-search")');
    expect(SUGGEST_JS).toContain('"/fragment/search"');
  });

  // #1112: the position bar is a search form with a combobox too, and its list is the place island's — the shared
  // script answered it as a station field and its empty answer wiped the places (place-head-1088 e2e)
  it("leaves the position bar's field to the place island; the site, station and filter fields stay its own", () => {
    const src = /function kind\(t\) \{[\s\S]*?\n\}/u.exec(SUGGEST_JS)?.[0];
    expect(src).toBeDefined();
    const kind = new Script(`(${src!})`).runInNewContext({}) as (t: unknown) => string | null;
    const field = (classes: string[], role: string | null = "search") => ({
      getAttribute: (a: string) => (a === "role" ? "combobox" : a === "aria-controls" ? "list" : null),
      form: { classList: { contains: (c: string) => classes.includes(c) }, getAttribute: (a: string) => (a === "role" ? role : null) },
    });
    expect(kind(field(["placepos__search"]))).toBeNull();
    expect(kind(field(["site-search"]))).toBe("site");
    expect(kind(field(["stsearch"]))).toBe("stations");
    expect(kind(field(["stlive__filter"], null))).toBe("names");
  });
});
