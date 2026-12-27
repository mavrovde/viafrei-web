/**
 * The home's "motorways most affected" and "stations now" blocks from viafrei-api (viafrei-web#13): written from the
 * RECORDED production answers of GET /v1/motorways and GET /v1/affected-stations, with the proposed row fields'
 * marked SYNTHETIC examples (`api-proposed.json`, `x-proposed-fields` … `x-example`) and the proposed
 * GET /v1/catalogue/{kind}'s example; every outcome, the credits from `meta.attribution`, and the 22 languages' words.
 */
import { readFileSync } from "node:fs";

import { PAGE_ROWS } from "../src/lib/card-rows.js";
import { afterEach, describe, expect, it } from "vitest";
import { first } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { BLOCKS_COPY, fill, plural } from "../src/blocks/copy.js";
import { berlinWhen, readBlock, sourcesFoot, type BlockRead } from "../src/blocks/common.js";
import { MOTORWAYS_PATH, fetchMotorwayTopFromApi, motorwayTopRows, renderMotorwayTop, topChips, worstFirst } from "../src/blocks/motorway-top.js";
import { AFFECTED_PATH, fetchStationTopFromApi, renderStationTop, stationTopRows } from "../src/features/station/top.js";
import { stationTopError } from "../src/features/station/top-search.js";
import { MOTORWAY_STAND_FAMILY, standOf } from "../src/shared/answer-meta.js";
import { LIVE_LANGS as LANGS, pathFor, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, problem, snapshotOf, withAddedFields, type ApiMock, type MockReply } from "./api-mock.js";

const holes = (x: string): string[] => [...x.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] ?? "").sort();

describe("the blocks' words", () => {
  it.each([...LANGS])("%s holds every German key with its placeholders, none empty, every count with its 'other' form", (lang: Lang) => {
    const de = BLOCKS_COPY.de;
    const c = BLOCKS_COPY[lang];
    for (const part of ["motorwayTop", "stationTop", "sources"] as const) {
      expect(Object.keys(c[part]).sort(), `${lang} ${part}`).toEqual(Object.keys(de[part]).sort());
      for (const [k, v] of Object.entries(de[part])) {
        const own = (c[part] as Readonly<Record<string, string>>)[k] ?? "";
        expect(own.trim(), `${lang} ${part}.${k}`).not.toBe("");
        expect(holes(own), `${lang} ${part}.${k}`).toEqual(holes(v));
      }
    }
    expect(Object.keys(c.counts).sort()).toEqual(Object.keys(de.counts).sort());
    for (const [k, w] of Object.entries(c.counts)) for (const form of Object.values(w)) expect(holes(form), `${lang} counts.${k}`).toEqual(["n"]);
  });

  it("chooses the language's plural form and refuses a hole left unfilled", () => {
    expect(plural("en", BLOCKS_COPY.en.counts.jams, 1)).toBe("1 jam");
    expect(plural("en", BLOCKS_COPY.en.counts.jams, 2)).toBe("2 jams");
    expect(plural("pl", BLOCKS_COPY.pl.counts.jams, 5)).not.toBe(plural("pl", BLOCKS_COPY.pl.counts.jams, 2).replace("2", "5"));
    expect(() => fill("{t}", {})).toThrow();
  });
});

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const cacheOf = (o: Parameters<typeof createApiMock>[0] = {}) => {
  const m = createApiMock(o);
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const rowsOf = (html: string, cls: string): string[] => [...html.matchAll(new RegExp(`<li(?: class="pcard__rest")?><(?:a|span) class="${cls}"[^>]*>`, "gu"))].map((m) => m[0]);

describe("the motorway block", () => {
  it("lists the motorways with a closure or a jam, worst first, from the recorded answer with the proposed counts", async () => {
    const { m, cache } = cacheOf({ fields: "all" });
    const b = await fetchMotorwayTopFromApi("de", cache);
    expect(b.state).toBe("ok");
    expect(m.calls.map((c) => c.url.href)).toEqual([`${API_BASE}/v1/motorways?lang=de`]);
    // A7 and A3 both have 13 closures and jams; A7's longer delay puts it first. A2 has roadworks only: not listed.
    expect([...b.html.matchAll(/href="\/de\/autobahn\/(a\d+)"/gu)].map((x) => x[1])).toEqual(["a7", "a3", "a1", "a100", "a81"]);
    expect(b.html).toContain('<span class="mwcard__r" translate="no">Füssen – Flensburg/Harrislee</span>');
    expect(b.html).toContain('<span class="mwc mwc--jam">1 Stau +18 min</span>');
    expect(b.html).not.toMatch(/>0 /u);
    expect(b.html).not.toContain("Planned short-duration roadworks are planned at short notice and often changed</span>,");
    expect(b.html).toContain('aria-labelledby="motorway-top-t"');
    // every attribution of the answer stands in the footer, the notes too
    const snap = snapshotOf<{ meta: { attribution: { text: string }[]; notes: { condition: string[] } } }>("listMotorways");
    for (const a of snap?.meta.attribution ?? []) expect(b.html).toContain(a.text.replace(/&/gu, "&amp;").slice(0, 30));
    expect(b.html).toContain("credit__note");
    expect(b.html).toContain("motorway__foot");
  });

  it("renders the five worst motorways on every screen, no hidden rows; the directory link carries the rest (web#123 § 4)", () => {
    const body = withAddedFields("listMotorways", snapshotOf("listMotorways"));
    const data = (body as { data: Record<string, unknown>[] }).data;
    data.forEach((r, i) => (r["counts"] = { closures: i < 12 ? 1 : 0, jams: 0, warnings: 0, roadworks: 0 }));
    const r = renderMotorwayTop("en", blockOf(body));
    expect(rowsOf(r.html, "mwcard")).toHaveLength(5);
    expect(r.html).not.toContain("pcard__rest");
    expect(first(r.html, "p.motorway-top__cta a")!.attrs["href"]).toBe(pathFor("motorways", "en"));
  });

  it("says today's API holds no counts (the field is only proposed): the error note and the link, never a ranking", async () => {
    const { cache } = cacheOf();
    const b = await fetchMotorwayTopFromApi("en", cache);
    expect(b.state).toBe("unavailable");
    expect(b.html).toContain(BLOCKS_COPY.en.motorwayTop.liveError);
    expect(b.html).not.toContain("mwcard");
    expect(b.html).toContain('href="/en/autobahn"');
  });

  it("says an answer that failed (no kept copy)", async () => {
    const { cache } = cacheOf({ respond: { listMotorways: () => problem(503, "unavailable") } });
    const b = await fetchMotorwayTopFromApi("en", cache);
    expect(b.state).toBe("error");
    expect(b.html).toContain(BLOCKS_COPY.en.motorwayTop.liveError);
    expect(b.html).not.toContain("credit");
  });

  it("says nothing is reported, with its time and its sources, when no motorway has a closure or a jam", () => {
    const body = withAddedFields("listMotorways", snapshotOf("listMotorways"));
    for (const r of (body as { data: Record<string, unknown>[] }).data) r["counts"] = { closures: 0, jams: 0, warnings: 0, roadworks: 3 };
    const r = renderMotorwayTop("en", blockOf(body));
    expect(r.state).toBe("empty");
    expect(r.html).toContain("motorway__none");
    expect(r.html).toContain("credit");
  });

  it("says a kept answer past its life is not current, with its time, and lists nothing", () => {
    const b = blockOf(withAddedFields("listMotorways", snapshotOf("listMotorways")), true);
    const r = renderMotorwayTop("en", b);
    expect(r.state).toBe("stale");
    expect(r.html).toContain(fill(BLOCKS_COPY.en.motorwayTop.stale, { t: berlinWhen("en", new Date(standOf(b.meta, MOTORWAY_STAND_FAMILY)?.at ?? ""), new Date(b.meta.generatedAt)) }));
    expect(r.html).not.toContain("mwcard");
  });

  it("reads only the rows that carry a road and their counts; no list, or no such row, is no ranking", () => {
    const counts = { closures: 1, jams: 0, warnings: 0, roadworks: 0 };
    expect(motorwayTopRows({ road: "A1" })).toBeNull();
    expect(motorwayTopRows([null, "A1", { road: 1, counts }, { road: "A2" }, { road: "A3", counts: { ...counts, jams: -1 } }])).toBeNull();
    expect(motorwayTopRows([null, { road: "A1", counts, worstDelayS: -5, ends: { from: "", to: "B" } }])).toEqual([{ road: "A1", counts, worstDelayS: null, ends: null }]);
  });

  it("the order of both motorway lists: the most affected first, equal ones by number, a row without counts last", () => {
    const row = (road: string, jams: number | null, worstDelayS: number | null = null) => ({ road, worstDelayS, counts: jams === null ? null : { closures: 0, jams, warnings: 0, roadworks: 0 } });
    const rows = [row("A9", null), row("A10", 0), row("A2", 0), row("A7", 2, 60), row("A8", 2, 600)];
    expect(rows.sort(worstFirst).map((r) => r.road)).toEqual(["A8", "A7", "A2", "A10", "A9"]);
  });

  it("says an answer without its time is not current: the error note, no ranking", () => {
    const b = blockOf(withAddedFields("listMotorways", snapshotOf("listMotorways")));
    const r = renderMotorwayTop("en", { ...b, meta: { ...b.meta, asOf: null, freshness: [] } });
    expect(r.state).toBe("unavailable");
    expect(r.html).toContain(BLOCKS_COPY.en.motorwayTop.liveError);
    expect(r.html).not.toContain("mwcard");
  });

  it("writes a delay under a minute as nothing", () => {
    expect(topChips("en", { closures: 0, jams: 2, warnings: 0, roadworks: 0 }, 59)).toBe('<span class="mwc mwc--jam">2 jams</span>');
    // the pill's own style: a class of its own, a colour for a closure and a jam, and no label is kept on one line it does not fit
    const css = readFileSync(new URL("../src/styles/site.css", import.meta.url), "utf8");
    const pill = /^\.mwc \{([^}]*)\}/mu.exec(css)?.[1] ?? "";
    expect(pill).toContain("border-radius: var(--r-pill)");
    expect(pill).not.toContain("nowrap");
    expect(css).toMatch(/^\.mwc--closure \{ color: var\(--error\); background: var\(--error-bg\)/mu);
    expect(css).toMatch(/^\.mwc--jam \{ color: var\(--stale\); background: var\(--stale-bg\)/mu);
  });
});

/** A block read straight from a body (the cache's frame checks are `readBlock`'s, tested through the fetch tests). */
function blockOf(body: unknown, stale = false): BlockRead {
  const e = body as { data: unknown; meta: BlockRead["meta"] };
  return { data: e.data, meta: { ...e.meta, notesByFamily: {} }, heldMs: 0, stale };
}

describe("the station block", () => {
  it("lists the stations with their chips, linked by the proposed slug and named by the proposed display name, the count from the catalogue", async () => {
    const { m, cache } = cacheOf({ fields: "all" });
    const b = await fetchStationTopFromApi("de", cache);
    expect(b.state).toBe("ok");
    expect(m.calls.map((c) => c.url.href).sort()).toEqual([`${API_BASE}/v1/affected-stations?limit=10&lang=de`, `${API_BASE}/v1/catalogue/stations?limit=1&lang=de`]);
    expect(b.html).toContain('<a class="sttop" href="/de/station/berlin-friedrichstrasse"><span class="sttop__n" translate="no">Berlin Friedrichstraße</span>');
    expect(b.html).toContain('<span class="sttop__chip" data-kind="lifts">Aufzüge/Rolltreppen außer Betrieb: 20</span>');
    // the example names no slug for the last row: named as recorded, not linked
    expect(b.html).toContain('<span class="sttop"><span class="sttop__n" translate="no">Wuppertal Zoolog. Garten Bf</span>');
    expect(b.html).toContain("Alle Bahnhöfe (8.488) →");
    expect(rowsOf(b.html, "sttop")).toHaveLength(10);
    expect(b.html.match(/class="pcard__rest"/gu)).toHaveLength(10 - PAGE_ROWS);
    expect(b.html).toContain('aria-controls="station-top-list">alle 10 anzeigen</summary>');
    const snap = snapshotOf<{ meta: { attribution: { text: string }[] } }>("listAffectedStations");
    for (const a of snap?.meta.attribution ?? []) expect(b.html).toContain(a.text.slice(0, 20));
    expect(b.html).toContain('id="station-top-q"');
  });

  it("names every station as recorded and links none on the recorded rows, the catalogue's count on the link", async () => {
    const { cache } = cacheOf();
    const b = await fetchStationTopFromApi("en", cache);
    expect(b.state).toBe("ok");
    expect(rowsOf(b.html, "sttop").filter((x) => x.includes("<a "))).toEqual([]);
    expect(b.html).toContain("S+U Friedrichstr. Bhf (Berlin)");
    expect(b.html).toContain("All stations (8,488) →");
  });

  it("the catalogue link without a count when the catalogue gives none", async () => {
    const { cache } = cacheOf({ respond: { listCatalogue: () => problem(503, "unavailable") } });
    const b = await fetchStationTopFromApi("en", cache);
    expect(b.state).toBe("ok");
    expect(b.html).toMatch(/<p class="station-top__cta"><a class="btn btn--primary" href="\/en\/station">[^(<]+ →<\/a><\/p>/u);
  });

  it("is the site's error state when the stations' answer failed", async () => {
    const { cache } = cacheOf({ respond: { listAffectedStations: () => problem(500, "internal") } });
    const b = await fetchStationTopFromApi("en", cache);
    expect(b).toEqual({ html: stationTopError("en"), state: "error" });
  });

  it("heads a list only lifts put there as the lifts', and says when nothing is counted", async () => {
    const lifts = snapshotOf<{ data: Record<string, unknown>[] }>("listAffectedStations");
    for (const r of lifts?.data ?? []) Object.assign(r, { cancelled: 0, late: 0, alerts: 0 });
    const a = await fetchStationTopFromApi("en", cacheOf({ respond: { listAffectedStations: () => ok(lifts) } }).cache);
    expect(a.html).toContain(BLOCKS_COPY.en.stationTop.headLifts);
    expect(a.html).toContain(BLOCKS_COPY.en.stationTop.listLabelLifts);
    const none = snapshotOf<{ data: unknown[] }>("listAffectedStations");
    if (none !== undefined) none.data = [];
    const b = await fetchStationTopFromApi("en", cacheOf({ respond: { listAffectedStations: () => ok(none) } }).cache);
    expect(b.state).toBe("empty");
    // the recorded answer carries its stand: the feeds are live, so the quiet words name it
    expect(b.html).toContain(BLOCKS_COPY.en.stationTop.none.split("{t}")[0]);
  });

  it("reads only the rows with a name, the display name first; a count that is no count is zero", () => {
    expect(stationTopRows({ name: "X" })).toEqual([]);
    expect(stationTopRows([null, [], { name: " " }, { displayName: "Köln Hbf", name: "Koeln", slug: "", cancelled: 2, late: -1, alerts: 1.5 }])).toEqual([{ name: "Köln Hbf", slug: null, cancelled: 2, late: 0, alerts: 0, liftsOut: 0 }]);
  });

  // whether the feeds are live is the answer's stand, never its rows: a quiet hour is still live (no data instant in
  // `meta.freshness` here, so `meta.asOf` stands; the freshest-source rule is stand-freshest.test.ts)
  const C = BLOCKS_COPY.en.stationTop;
  const bodyOf = (rows: (r: Record<string, unknown>) => Record<string, unknown> | null, asOf: string | null) => {
    const b = snapshotOf<{ data: Record<string, unknown>[]; meta: Record<string, unknown> }>("listAffectedStations");
    if (b === undefined) throw new Error("no snapshot");
    return { ...b, data: b.data.flatMap((r) => rows(r) ?? []), meta: { ...b.meta, asOf, freshness: [] } };
  };
  const ASOF = "2026-12-01T18:24:52.908Z";
  const T = berlinWhen("en", new Date(ASOF), new Date(snapshotOf<{ meta: { generatedAt: string } }>("listAffectedStations")?.meta.generatedAt ?? ""));
  const leadOf = (html: string, cls: string): string => (new RegExp(`<p class="station-top__${cls}">([^<]*)</p>`, "u").exec(html) ?? [])[1] ?? "";
  const unesc = (x: string): string => x.replaceAll("&amp;", "&").replaceAll("&#39;", "'").replaceAll("&quot;", '"');

  it("the four leads: departures counted and live; alerts only and live; neither live; and nothing counted, live or not", () => {
    const live = renderStationTop("en", blockOf(bodyOf((r) => r, ASOF)), null);
    expect(unesc(leadOf(live.html, "lead"))).toBe(fill(C.lead, { t: T }));
    const alertsLive = renderStationTop("en", blockOf(bodyOf((r) => ({ ...r, cancelled: 0, late: 0, alerts: 1 }), ASOF)), null);
    expect(unesc(leadOf(alertsLive.html, "lead"))).toBe(fill(C.lead, { t: T }));
    const alertsDead = renderStationTop("en", blockOf(bodyOf((r) => ({ ...r, cancelled: 0, late: 0, alerts: 1 }), null)), null);
    expect(unesc(leadOf(alertsDead.html, "lead"))).toBe(C.leadAlerts);
    const quietLive = renderStationTop("en", blockOf(bodyOf(() => null, ASOF)), null);
    expect(quietLive.state).toBe("empty");
    expect(unesc(leadOf(quietLive.html, "none"))).toBe(fill(C.none, { t: T }));
    const quietDead = renderStationTop("en", blockOf(bodyOf(() => null, null)), null);
    expect(unesc(leadOf(quietDead.html, "none"))).toBe(C.noneNoLive);
    // An unparseable stand is no stand: the block says so instead of failing on the date.
    const quietBad = renderStationTop("en", blockOf(bodyOf(() => null, "not a date")), null);
    expect(unesc(leadOf(quietBad.html, "none"))).toBe(C.noneNoLive);
    const alertsBad = renderStationTop("en", blockOf(bodyOf((r) => ({ ...r, cancelled: 0, late: 0, alerts: 1 }), "not a date")), null);
    expect(unesc(leadOf(alertsBad.html, "lead"))).toBe(C.leadAlerts);
  });

  it("a list only lifts put there: its stand when live, the no-live words when not", () => {
    const lifts = (r: Record<string, unknown>) => ({ ...r, cancelled: 0, late: 0, alerts: 0, liftsOut: 2 });
    expect(unesc(leadOf(renderStationTop("en", blockOf(bodyOf(lifts, ASOF)), null).html, "lead"))).toBe(fill(C.liftsOnly, { t: T }));
    expect(unesc(leadOf(renderStationTop("en", blockOf(bodyOf(lifts, null)), null).html, "lead"))).toBe(C.noLive);
  });

  it("an answer kept past its life is the block's stale state, with rows or without", () => {
    expect(renderStationTop("en", blockOf(bodyOf((r) => r, ASOF), true), null).state).toBe("stale");
    expect(renderStationTop("en", blockOf(bodyOf(() => null, ASOF), true), null).state).toBe("stale");
  });
});

describe("the sources' foot", () => {
  it("leaves credits as they are when there is no block to fold, or text stands outside the blocks", () => {
    expect(sourcesFoot("en", "")).toBe("");
    expect(sourcesFoot("en", "Quelle: Beispiel")).toBe("Quelle: Beispiel");
    const loose = '<p class="credit">Beispiel</p> und mehr';
    expect(sourcesFoot("en", loose)).toBe(loose);
  });
});

describe("the frame of a block's read", () => {
  it("is null for an answer without its meta", async () => {
    const { cache } = cacheOf({ respond: { listMotorways: () => ok({ data: [] }) } });
    expect(await readBlock(cache, "en", MOTORWAYS_PATH, undefined)).toBeNull();
    const second = cacheOf({ respond: { listAffectedStations: () => ok({ data: [], meta: { generatedAt: "not a date" } }) } });
    expect(await readBlock(second.cache, "en", AFFECTED_PATH, { limit: 10 })).toBeNull();
  });
});

describe("the golden: both blocks in every language, from the proposals' examples", () => {
  it("matches", async () => {
    const lines: string[] = [];
    for (const lang of LANGS) {
      const { cache } = cacheOf({ fields: "all" });
      lines.push(`${lang}\tmotorway-top\t${(await fetchMotorwayTopFromApi(lang, cache)).html}`);
      lines.push(`${lang}\tstation-top\t${(await fetchStationTopFromApi(lang, cache)).html}`);
    }
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("./__golden__/home-blocks-13.tsv");
  });
});
