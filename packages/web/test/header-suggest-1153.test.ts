/**
 * #1153: the header's ONE search suggests the site search's places, motorways, stations, junctions, pages and News
 * entries (#1111, every kind read from viafrei-api) in one list (`features/search/header.ts`), ordered by the best match
 * of each group: "A7" leads with the motorway, "Köln Hbf" with the station, "Köln" with the place. Each credit line
 * is printed once.
 */
import { describe, expect, it } from "vitest";
import { oneCreditEach } from "../src/features/search/credits.js";
import { headerHtml, withStationPoints } from "../src/features/search/header.js";
import type { Group, Hit, Results } from "../src/features/search/hit.js";
import type { Kind } from "../src/features/search/kinds.js";
import { HEADER_SUGGEST_TIMEOUT_MS } from "../src/features/search/limits.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE } from "./api-mock.js";
import { suggestRoute } from "../src/lib/fragment-route.js";
import { t } from "../src/i18n/index.js";
import { all } from "@viafrei/design/testing";

const sug = (href: string, name: string, where: string): Omit<Hit, "kind" | "score"> => ({ href, name, where: [where] });
const GZ = `<p class="place-suggest__credit">Gemeinden: © BKG</p>`;
const STADA = `<p class="place-suggest__credit">Bahnhöfe: DB InfraGO (CC BY 4.0)</p>`;
const group = (kind: Kind, best: number, hits: readonly Omit<Hit, "kind" | "score">[]): Group => ({ kind, best, total: hits.length, hits: hits.map((h) => ({ ...h, kind, score: best })) });
const site = (groups: readonly Group[], credits = "", partial: Results["partial"] = []): Results => ({ groups, partial, credits });

/** The groups of the merged list, in order, by their section class. */
const kinds = (html: string): string[] => [...html.matchAll(/<section class="ss-group ss-group--([a-z]+)"/g)].map((m) => m[1] ?? "");
/** The links of the merged list, in order. */
const hrefs = (html: string): string[] => all(html, "a.place-opt").map((a) => a.attrs.href ?? "");

describe("#1153 the header's merged suggestions", () => {
  it("'A7' leads with the motorway", () => {
    const html = headerHtml("de", "A7", site([group("place", 1, [sug("#ags:01001000", "Aabach", "Gemeinde")]), group("motorway", 3, [sug("/de/autobahn/a7", "A7", "Flensburg – Füssen")]), group("exit", 2, [sug("/de/autobahn/a7#ak-kassel", "A7 Kassel-Nord", "Anschluss")])]));
    expect(kinds(html)[0]).toBe("motorway");
    expect(hrefs(html)[0]).toBe("/de/autobahn/a7");
  });
  it("'Köln Hbf' leads with the station page; each credit line once", () => {
    const html = headerHtml("de", "Köln Hbf", site([group("place", 1, [sug("#pt:50.94303,6.95871", "Köln Hbf, Köln", "Bahnhof")]), group("station", 3, [sug("/de/station/koeln-hbf", "Köln Hbf", "Köln")])], `${STADA}${STADA}`));
    expect(kinds(html)).toEqual(["station", "place"]);
    expect(hrefs(html)[0]).toBe("/de/station/koeln-hbf");
    expect(html.split("DB InfraGO").length - 1).toBe(1);
  });
  it("'Köln' leads with the place", () => {
    const html = headerHtml("de", "Köln", site([group("place", 3, [sug("/de/place/koeln", "Köln", "Gemeinde")]), group("station", 2, [sug("/de/station/koeln-hbf", "Köln Hbf", "Köln")]), group("page", 1, [sug("/de/news", "Neuigkeiten zu Köln", "Seite")])]));
    expect(kinds(html)).toEqual(["place", "station", "page"]);
    expect(hrefs(html)[0]).toBe("/de/place/koeln");
  });
  it("nothing found is the empty state; a kind that did not answer is said in words (2.5.8), and with every kind out the search is", () => {
    const neither = headerHtml("de", "zz", null);
    expect(neither).toMatch(/^<div class="place-suggest site-results ss-none"/);
    expect(neither).toContain(t("de", "search.none", { q: "zz" }));
    const down = headerHtml("de", "zz", site([], "", ["motorway", "road", "place", "station", "exit", "area", "poi"]));
    expect(down).toContain(t("de", "search.unavailable"));
    for (const claim of [t("de", "search.none", { q: "zz" }), t("de", "search.partial")]) expect(down).not.toContain(claim);
    expect(headerHtml("de", "zz", site([]))).not.toContain(t("de", "search.partial"));
    expect(headerHtml("de", "zz", site([], "", ["place"]))).toContain(t("de", "search.partial"));
    const some = headerHtml("de", "A7", site([group("motorway", 3, [sug("/de/autobahn/a7", "A7", "x")])], "", ["place"]));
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
    const pt = { href: "/de/station/koeln-hbf", name: "Köln Hbf", where: [], at: "pt:50.94303,6.95873" };
    const html = headerHtml("de", "Köln Hbf", site([group("place", 1, [sug("/de/place/koeln", "Köln", "Gemeinde")]), group("station", 3, [pt])]));
    // the station named exactly leads, with its page as an ordinary link (followed, nothing kept)
    expect(kinds(html)).toEqual(["station", "place"]);
    const first = all(html, "a.place-opt")[0];
    expect(first?.attrs.href).toBe("/de/station/koeln-hbf");
    expect(first?.attrs["data-at"]).toBeUndefined();
    // the places' group carries the station's point, which the island keeps as a station with that page
    const kept = all(html, 'a.place-opt[data-kind="station"]');
    expect(kept.map((a) => [a.attrs.href, a.attrs["data-at"]])).toEqual([["/de/station/koeln-hbf", "pt:50.94303,6.95873"]]);
  });

  it("the points go into the places' group, made last where no place was found; without a point the groups stay", () => {
    const st = group("station", 3, [{ href: "/de/station/a", name: "A", where: [], at: "pt:50.1,6.1" }, { href: "/de/station/b", name: "B", where: [] }]);
    const poi = group("poi", 1, [sug("/de?at=poi:1", "A", "X")]);
    expect(withStationPoints([st, poi]).map((g) => [g.kind, g.best, g.total, g.hits.map((h) => h.at ?? null)])).toEqual([["station", 3, 2, [null, null]], ["poi", 1, 1, [null]], ["place", 0, 1, ["pt:50.1,6.1"]]]);
    expect(withStationPoints([poi])).toEqual([poi]);
  });

  it("prints each credit line once, in the order first met", () => {
    expect(oneCreditEach(`${GZ}${STADA}${STADA}<p>OSM</p>`)).toBe(`${GZ}${STADA}<p>OSM</p>`);
    expect(oneCreditEach("")).toBe("");
  });
});
