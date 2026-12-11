/**
 * #1153: the header's ONE search suggests the site search's places, motorways, stations, junctions, pages and News
 * entries (#1111, every kind read from viafrei-api) in one list (`lib/header-suggest.ts`), ordered by the best match
 * of each group: "A7" leads with the motorway, "Köln Hbf" with the station, "Köln" with the place. Each credit line
 * is printed once.
 */
import { describe, expect, it } from "vitest";
import { HEADER_SITE_KINDS, HEADER_SUGGEST_TIMEOUT_MS, mergeSuggest, oneCreditEach } from "../src/lib/header-suggest.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE } from "./api-mock.js";
import { suggestRoute } from "../src/lib/fragment-route.js";
import { t } from "../src/i18n/index.js";
import type { Group, Results } from "../src/lib/site-search.js";
import { all } from "@viafrei/design/testing";

const sug = (href: string, name: string, where: string): string =>
  `<li class="place-sug"><a class="place-opt" href="${href}"><span class="place-opt__name" translate="no">${name}</span> <span class="place-opt__where">· ${where}</span></a></li>`;
const GZ = `<p class="place-suggest__credit">Gemeinden: © BKG</p>`;
const STADA = `<p class="place-suggest__credit">Bahnhöfe: DB InfraGO (CC BY 4.0)</p>`;
const group = (kind: Group["kind"], best: number, items: readonly string[]): Group => ({ kind, best, total: items.length, items: items.join("") });
const site = (groups: readonly Group[], credits = "", partial: Results["partial"] = []): Results => ({ groups, partial, credits });

/** The groups of the merged list, in order, by their section class. */
const kinds = (html: string): string[] => [...html.matchAll(/<section class="ss-group ss-group--([a-z]+)"/g)].map((m) => m[1] ?? "");
/** The links of the merged list, in order. */
const hrefs = (html: string): string[] => all(html, "a.place-opt").map((a) => a.attrs.href ?? "");

describe("#1153 the header's merged suggestions", () => {
  it("'A7' leads with the motorway", () => {
    const html = mergeSuggest("de", "A7", site([group("place", 1, [sug("#ags:01001000", "Aabach", "Gemeinde")]), group("motorway", 3, [sug("/de/autobahn/a7", "A7", "Flensburg – Füssen")]), group("exit", 2, [sug("/de/autobahn/a7#ak-kassel", "A7 Kassel-Nord", "Anschluss")])]));
    expect(kinds(html)[0]).toBe("motorway");
    expect(hrefs(html)[0]).toBe("/de/autobahn/a7");
  });
  it("'Köln Hbf' leads with the station page; each credit line once", () => {
    const html = mergeSuggest("de", "Köln Hbf", site([group("place", 1, [sug("#pt:50.94303,6.95871", "Köln Hbf, Köln", "Bahnhof")]), group("station", 3, [sug("/de/station/koeln-hbf", "Köln Hbf", "Köln")])], `${STADA}${STADA}`));
    expect(kinds(html)).toEqual(["station", "place"]);
    expect(hrefs(html)[0]).toBe("/de/station/koeln-hbf");
    expect(html.split("DB InfraGO").length - 1).toBe(1);
  });
  it("'Köln' leads with the place; the places, areas and points of interest are the search's own kinds now", () => {
    expect(HEADER_SITE_KINDS).toEqual(["motorway", "road", "place", "station", "exit", "area", "poi", "page", "news"]);
    const html = mergeSuggest("de", "Köln", site([group("place", 3, [sug("/de/place/koeln", "Köln", "Gemeinde")]), group("station", 2, [sug("/de/station/koeln-hbf", "Köln Hbf", "Köln")]), group("page", 1, [sug("/de/news", "Neuigkeiten zu Köln", "Seite")])]));
    expect(kinds(html)).toEqual(["place", "station", "page"]);
    expect(hrefs(html)[0]).toBe("/de/place/koeln");
  });
  it("nothing found is the empty state; a kind that did not answer, or no answer at all, is said in words (2.5.8)", () => {
    const neither = mergeSuggest("de", "zz", null);
    expect(neither).toMatch(/^<div class="place-suggest site-results ss-none"/);
    expect(neither).toContain(t("de", "search.partial"));
    expect(mergeSuggest("de", "zz", site([]))).not.toContain(t("de", "search.partial"));
    expect(mergeSuggest("de", "zz", site([], "", ["place"]))).toContain(t("de", "search.partial"));
    const some = mergeSuggest("de", "A7", site([group("motorway", 3, [sug("/de/autobahn/a7", "A7", "x")])], "", ["place"]));
    expect(kinds(some)).toEqual(["motorway"]);
    expect(some).toContain(t("de", "search.partial"));
  });
  it("2.5.8 (AC 7): an API that hangs — the route answers 200 within the header's 300 ms, never a 502; a non-question is a 400", async () => {
    expect(HEADER_SUGGEST_TIMEOUT_MS).toBe(300);
    // a hanging API that honours the abort signal, as fetch does
    const hang = (_url: string, init?: { signal?: AbortSignal }): Promise<never> =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
      });
    const a = { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: hang as never, env: {} }) };
    const post = (q: string): Request => new Request("http://shell/fragment/suggest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q, lang: "de" }) });
    const t0 = Date.now();
    const res = await suggestRoute(post("Köln"), a);
    expect(Date.now() - t0).toBeLessThan(600);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(t("de", "search.partial"));
    expect((await suggestRoute(post("K"), a)).status).toBe(400);
  });
  it("#1158 as 0.11.7: a station's line is a plain link in the stations' group, its point a station line of the places'", () => {
    const pt = '<li class="place-sug place-sug--station"><a class="place-opt" href="/de/station/koeln-hbf" data-at="pt:50.94303,6.95873" data-kind="station"><span class="place-opt__name" translate="no">Köln Hbf</span></a></li>';
    const html = mergeSuggest("de", "Köln Hbf", site([group("place", 1, [sug("/de/place/koeln", "Köln", "Gemeinde")]), { kind: "station", best: 3, total: 1, items: pt }]));
    // the station named exactly leads, with its page as an ordinary link (followed, nothing kept)
    expect(kinds(html)).toEqual(["station", "place"]);
    const first = all(html, "a.place-opt")[0];
    expect(first?.attrs.href).toBe("/de/station/koeln-hbf");
    expect(first?.attrs["data-at"]).toBeUndefined();
    // the places' group carries the station's point, which the island keeps as a station with that page
    const kept = all(html, 'a.place-opt[data-kind="station"]');
    expect(kept.map((a) => [a.attrs.href, a.attrs["data-at"]])).toEqual([["/de/station/koeln-hbf", "pt:50.94303,6.95873"]]);
  });

  it("prints each credit line once, in the order first met", () => {
    expect(oneCreditEach(`${GZ}${STADA}`, `${STADA}<p>OSM</p>`)).toBe(`${GZ}${STADA}<p>OSM</p>`);
    expect(oneCreditEach("", "")).toBe("");
  });
});
