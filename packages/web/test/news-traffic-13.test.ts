/**
 * The News page's long closures from viafrei-api (viafrei-web#13, `WEB_API_SOURCES=news`): the released
 * `listStateRoadConditions` for all of Germany (`state=de`, closures) with `min_duration_h` ("News long closures",
 * served since group 1). The answer is the recorded one's frame and its recorded attribution lines (Autobahn GmbH's from the
 * Land answer, the NMS's and the Cologne events' from the national summary); its situations are a FIXTURE, said so
 * where they are built: the recording held no long closure of those publishers. Every outcome: the list, the none
 * line, a kept answer whose closure has ended since (stale), no answer, an answer the frame refuses (error), an API before
 * group 1 refusing the parameter, several pages; the main app's rule (stated end, a day long, not 2099, one event
 * once, the longest first, eight at most); the words in all 22 languages; no fuel anywhere.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text, type El } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { ANNOUNCE_LIMIT, announcementId, announcementsOf, closuresOf, newsTrafficFromApi, readNewsTraffic, renderNewsTraffic, whatOf } from "../src/blocks/news-traffic.js";
import { API_SOURCE_GROUPS, readEnv } from "../src/lib/env.js";
import { LIVE_LANGS as LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Env = { data: Record<string, unknown>; meta: Record<string, unknown> & { generatedAt: string; attribution: { family: string }[] } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const NOW = new Date(snap("listStateRoadConditions").meta.generatedAt); // 2026-12-01T18:45:16Z
const H = 3_600_000;
const iso = (ms: number): string => new Date(NOW.getTime() + ms).toISOString();
/** Every Tankerkönig marker a page could carry: the name, the domain, the credit, and the price card's own classes. */
const FUEL = /tankerk(?:ö|oe)nig|MTS-K|creativecommons\.tankerkoenig|fuel-price|fuelst|place-fuel--|\be10\b|diesel|super e5/iu;

type Sit = Record<string, unknown>;
const closure = (id: string, road: string | null, family: string, headline: string, from: string | null, until: string | null, lat = 50.76, lon = 6.82): Sit => ({
  id, kind: "closure", severity: "road_closed", road, roadType: road === null ? "other" : "motorway", direction: "unknown", directionText: null, location: { lat, lon },
  validity: { from, fromLocal: from, until, untilLocal: until }, lanes: null, delayMin: null, lengthM: null, headline, description: null, textLanguage: "de", subtitle: null,
  blocked: true, closureScope: "carriageway", updatedAt: iso(-H), updatedAtLocal: iso(-H), position: null, sourceFamily: family,
});
/** FIXTURE: the long closures of all of Germany as the proposed filter answers them, and four it must not keep. */
const SITUATIONS: readonly Sit[] = [
  closure("autobahn:a1-beispiel", "A1", "autobahn", "A1 | Beispielort 5 - Musterort 5", iso(-6 * 24 * H), iso(21 * 24 * H)),
  // the NMS's copy of the A1 closure: the same road, a start four minutes off, 300 m away: one entry, Autobahn GmbH's, the NMS's line beside it
  closure("nms:a1-weilerswist", "A1", "nms_events", "Vollsperrung zwischen Weilerswist-West und Erftstadt", iso(-6 * 24 * H + 4 * 60_000), iso(21 * 24 * H), 50.7627, 6.8209),
  closure("autobahn:a3-leverkusen", "A3", "autobahn", "A3 | Leverkusen - Köln-Mülheim", iso(-24 * H), iso(4 * 24 * H)),
  closure("bast:a45-talbruecke", "A45", "roadworks_bast", "A45 Vollsperrung Talbrücke Rahmede", iso(-5 * 24 * H), iso(20 * 24 * H), 51.2493, 7.6328),
  // a future one: a day long from now
  closure("autobahn:a4-future", "A4", "autobahn", "A4 | Kreuz Köln-Süd - Köln-Klettenberg", iso(3 * 24 * H), iso(5 * 24 * H)),
  // not kept: a city feed's closure (the national reading admits no city or Land feed, viafrei-web#87), no end, the 2099 sentinel, half a day, an end already passed
  closure("koeln:advent", null, "traffic_koeln_events", "Straßensperrung Adventverkehr", iso(-5 * 24 * H), iso(20 * 24 * H), 50.93628, 6.962561),
  closure("autobahn:a57-open", "A57", "autobahn", "A57 | Krefeld - Moers", iso(-2 * 24 * H), null),
  closure("autobahn:a61-sentinel", "A61", "autobahn", "A61 | Bergheim - Kerpen", iso(-2 * 24 * H), "2099-12-31T23:00:00Z"),
  closure("autobahn:a40-night", "A40", "autobahn", "A40 | Essen - Bochum", iso(-2 * H), iso(10 * H)),
  closure("autobahn:a2-ended", "A2", "autobahn", "A2 | Bielefeld - Herford", iso(-5 * 24 * H), iso(-H)),
];
/** The answer: the recorded Land answer's frame for Germany, the recorded lines of the three publishers. */
const answerOf = (situations: readonly Sit[] = SITUATIONS, page: Record<string, unknown> = { limit: 100, hasMore: false, nextCursor: null }): Env => {
  const s = snap("listStateRoadConditions");
  const national = snap("getNationalSummary").meta.attribution;
  s.data = { ...s.data, state: "de", situations: [...situations] };
  s.meta.attribution = [...s.meta.attribution.filter((a) => a.family === "autobahn"), ...national.filter((a) => a.family === "nms_events" || a.family === "roadworks_bast" || a.family === "traffic_koeln_events")];
  s.meta.page = page;
  return s;
};
const ok = (body: unknown): MockReply => ({ status: 200, body });

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const apiOf = (respond: (url: URL) => MockReply = () => ok(answerOf()), now: () => number = Date.now) => {
  const m = createApiMock({ respond: { listStateRoadConditions: respond } });
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, now }) };
};
const fragment = async (lang: Lang, respond?: (url: URL) => MockReply) => {
  const { m, cache } = apiOf(respond);
  return { m, html: await newsTrafficFromApi(lang, { cache, now: () => NOW }) };
};
/** The text of the first match, or null when none. */
const tx = (n: string | El, sel: string): string | null => {
  const e = first(n, sel);
  return e === null ? null : text(e);
};
const read = (body: Env, stale = false): BlockRead => ({ data: body.data, meta: { ...(body.meta as unknown as BlockRead["meta"]), notesByFamily: {} }, heldMs: 0, stale });

describe("the long closures from the API", () => {
  it("asks all of Germany's closures a day long, once, and writes the main app's fragment", async () => {
    const { m, html } = await fragment("de");
    expect(m.calls.map((c) => `${c.url.pathname}?${c.url.searchParams.toString()}`)).toEqual(["/v1/states/de/road-conditions?kinds=closure&limit=100&min_duration_h=24&lang=de"]);
    expect(html.startsWith('<ul class="news-list news-traffic">')).toBe(true);
    const rows = all(html, "li.news-entry--traffic");
    // the longest first: the A1 (27 days, folded), the A45 (BASt, 25 days), the A3 (5), the A4 (5 days from now, 2 long); none of the four refused
    expect(rows.map((r) => tx(r, ".news-entry__title"))).toEqual(["A1 Sperrung", "A45 Sperrung", "A3 Sperrung", "A4 Sperrung"]);
    expect(rows.map((r) => r.attrs["id"])).toEqual(["autobahn:a1-beispiel", "bast:a45-talbruecke", "autobahn:a3-leverkusen", "autobahn:a4-future"].map(announcementId));
    const a1 = rows[0]!;
    expect(tx(a1, ".news-entry__when")).toBe("bis 22. Dezember 2026, 19:45 Uhr · seit Mittwoch, 19:45 Uhr");
    expect(first(a1, ".news-entry__text")).toBeNull(); // "A1 | stretch" says nothing beyond the road and the stretch
    expect(tx(a1, ".news-entry__ask")).toBe("Fragen Sie Ihren Assistenten: Ist die A1 gerade gesperrt? ViaFrei verbinden");
    expect(first(a1, ".news-entry__ask a")?.attrs["href"]).toBe("/de/connect");
    expect(first(a1, "a.shield")?.attrs["href"]).toBe("/de/autobahn/a1");
    // its own line and the NMS's (the folded copy), from the answer's attribution
    const lines = all(a1, ".news-entry__foot p.credit").map((p) => text(p));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/Autobahn GmbH/u);
    const a45 = rows[1]!;
    expect(tx(a45, ".news-entry__text")).toBe("Vollsperrung Talbrücke Rahmede");
    expect(tx(a45, ".news-entry__ask q")).toBe("Ist die A45 gerade gesperrt?");
    expect(first(a45, "a.shield")?.attrs["href"]).toBe("/de/autobahn/a45");
  });

  it("en: the publisher's words stay on the German page, the note says so", async () => {
    const { m, html } = await fragment("en");
    expect(m.calls[0]?.url.searchParams.get("lang")).toBe("en");
    const a45 = all(html, "li.news-entry--traffic")[1]!;
    expect(first(a45, ".news-entry__text")).toBeNull();
    expect(tx(a45, ".news-entry__note")).toBe("The publisher's description is on the German page.");
    expect(tx(html, ".news-entry__title")).toBe("A1 Closure");
  });

  it("none: the none line when no closure is long, has an end or is still to come", async () => {
    const { html } = await fragment("de", () => ok(answerOf(SITUATIONS.slice(5))));
    expect(html).toBe('<p class="news-traffic news-traffic--none">Zurzeit führen wir keine lange Sperrung mit angegebenem Ende.</p>');
    expect((await fragment("en", () => ok(answerOf([])))).html).toBe(`<p class="news-traffic news-traffic--none">${BLOCKS_COPY.en.news.none}</p>`);
  });

  it("stale: a kept answer is judged with the render's clock, a closure ended since is not printed", async () => {
    let t = 0;
    let down = false;
    const { cache, m } = apiOf(() => (down ? problem(503, "unavailable") : ok(answerOf())), () => t);
    const at = (ms: number) => () => new Date(NOW.getTime() + ms);
    expect(all(await newsTrafficFromApi("de", { cache, now: at(0) }), "li")).toHaveLength(4);
    down = true;
    t = 60_000; // the cache's copy past its life: the API fails, the kept answer is served (stale)
    const later = await newsTrafficFromApi("de", { cache, now: at(4 * 24 * H + 1) });
    expect(m.calls).toHaveLength(2);
    // the A3 ended at four days: gone; the A4's end (five days) still to come
    expect(all(later, "li").map((r) => r.attrs["id"])).toEqual(["autobahn:a1-beispiel", "bast:a45-talbruecke", "autobahn:a4-future"].map(announcementId));
  });

  it("unavailable and error: the could-not-be-read line, never the none line", async () => {
    const unread = `<p class="news-traffic news-traffic--error">${BLOCKS_COPY.de.news.unavailable}</p>`;
    expect((await fragment("de", () => problem(503, "unavailable"))).html).toBe(unread);
    expect((await fragment("de", () => problem(500, "error"))).html).toBe(unread);
    // an answer whose frame does not hold (no attribution list)
    expect((await fragment("de", () => ok({ ...answerOf(), meta: { generatedAt: NOW.toISOString() } }))).html).toBe(unread);
    // an API before group 1: the parameter refused with 400
    const before = await fragment("de", () => problem(400, "bad-request"));
    expect(before.html).toBe(unread);
    expect(before.m.calls).toHaveLength(1);
  });

  it("withheld: a closure whose publisher's line the answer does not carry is not printed", () => {
    const body = answerOf();
    body.meta.attribution = body.meta.attribution.filter((a) => a.family !== "roadworks_bast");
    const html = renderNewsTraffic("de", { pages: [read(body)] }, NOW);
    expect(all(html, "li").map((r) => r.attrs["id"])).toEqual(["autobahn:a1-beispiel", "autobahn:a3-leverkusen", "autobahn:a4-future"].map(announcementId));
  });

  it("anchors an entry by the platform's event key where the answer carries one (its eventKey): the main app's #traffic-… links keep landing", () => {
    const keyed = SITUATIONS.map((x) => (x["id"] === "autobahn:a3-leverkusen" ? { ...x, eventKey: "autobahn:A3-closure#beispiel-3" } : x));
    const html = renderNewsTraffic("de", { pages: [read(answerOf(keyed))] }, NOW);
    const ids = all(html, "li.news-entry--traffic").map((r) => r.attrs["id"]);
    expect(ids).toEqual([announcementId("autobahn:a1-beispiel"), announcementId("bast:a45-talbruecke"), announcementId("autobahn:A3-closure#beispiel-3"), announcementId("autobahn:a4-future")]);
    expect(announcementId("autobahn:A3-closure#beispiel-3")).toMatch(/^traffic-[0-9a-f]{12}$/u);
  });

  it("reads the further pages the API states, at most three", async () => {
    const pageOf = (url: URL): MockReply => {
      const c = Number(url.searchParams.get("cursor") ?? "0");
      return ok(answerOf(SITUATIONS.slice(c, c + 2), { limit: 2, hasMore: true, nextCursor: String(c + 2) }));
    };
    const { m, cache } = apiOf(pageOf);
    const reads = await readNewsTraffic(cache, "de");
    expect(m.calls.map((c) => c.url.searchParams.get("cursor"))).toEqual([null, "2", "4"]);
    expect(reads.pages).toHaveLength(3);
    // a later page not given leaves the pages read
    const { cache: c2 } = apiOf((url) => (url.searchParams.get("cursor") === null ? pageOf(url) : problem(503, "unavailable")));
    expect((await readNewsTraffic(c2, "de")).pages).toHaveLength(1);
  });
});

describe("the main app's rule", () => {
  it("keeps only the national reading's closures: a city or Land feed's closure is never an entry (viafrei-web#87)", () => {
    const city = (family: string) => closuresOf({ situations: [closure("c", null, family, "Straßensperrung", iso(-5 * 24 * H), iso(20 * 24 * H))] });
    for (const f of ["traffic_koeln_events", "traffic_berlin", "traffic_bw", "viz_berlin", "roadworks_nrw_lvz"]) expect(city(f)).toEqual([]);
    for (const f of ["autobahn", "roadworks_bast", "ald_14d", "nms_events", "bab_messages"]) expect(city(f)).toHaveLength(1);
    expect(closuresOf(answerOf().data).map((c) => c.id)).not.toContain("koeln:advent");
  });

  it("keeps a closure with a stated end, a day long from the earlier of its start and now, still to come, not 2099", () => {
    const kept = announcementsOf(closuresOf(answerOf().data), NOW).map((a) => a.id);
    expect(kept).toEqual(["autobahn:a1-beispiel", "bast:a45-talbruecke", "autobahn:a3-leverkusen", "autobahn:a4-future"]);
    // exactly a day from now is long, a minute less is not
    const edge = (h: number) => announcementsOf(closuresOf({ situations: [closure("x", "A1", "autobahn", "A1 | a - b", null, iso(h))] }), NOW).length;
    expect(edge(24 * H)).toBe(1);
    expect(edge(24 * H - 60_000)).toBe(0);
  });

  it("one event once: the publisher of precedence kept, the copies' families beside it; within one publisher two texts are two", () => {
    const [a1] = announcementsOf(closuresOf(answerOf().data), NOW);
    expect(a1).toMatchObject({ id: "autobahn:a1-beispiel", family: "autobahn", also: ["nms_events"] });
    const twoTexts = closuresOf({ situations: [closure("a", "A1", "autobahn", "A1 | a - b", iso(-48 * H), iso(48 * H)), closure("b", "A1", "autobahn", "A1 | c - d", iso(-48 * H), iso(48 * H), 50.7601, 6.8201)] });
    expect(announcementsOf(twoTexts, NOW)).toHaveLength(2);
    // two publishers' copies with the same words are one event, wherever their points
    const sameWords = closuresOf({ situations: [closure("a", "A1", "autobahn", "A1 | a - b", iso(-48 * H), iso(48 * H)), closure("b", "A1", "nms_events", " a1 |  A - B ", iso(-48 * H), iso(48 * H), 52.5, 13.4)] });
    expect(announcementsOf(sameWords, NOW).map((x) => x.also)).toEqual([["nms_events"]]);
    // the lower publisher first: the newcomer of precedence takes its place, the kept one's family beside it
    const lowerFirst = closuresOf({ situations: [closure("b", "A1", "nms_events", " a1 |  A - B ", iso(-48 * H), iso(48 * H), 52.5, 13.4), closure("a", "A1", "autobahn", "A1 | a - b", iso(-48 * H), iso(48 * H))] });
    expect(announcementsOf(lowerFirst, NOW).map((x) => [x.id, x.family, x.also])).toEqual([["a", "autobahn", ["nms_events"]]]);
    // a situation that is not a closure, or has no id or family, is none
    expect(closuresOf({ situations: [null, { ...closure("x", "A1", "autobahn", "h", null, null), kind: "jam" }, closure("", "A1", "autobahn", "h", null, null), closure("y", "A1", "", "h", null, null)] })).toEqual([]);
    // a start more than ten minutes off is another event
    const apart = closuresOf({ situations: [SITUATIONS[0]!, { ...SITUATIONS[1]!, validity: { from: iso(-6 * 24 * H + 11 * 60_000), until: iso(21 * 24 * H) } }] });
    expect(announcementsOf(apart, NOW)).toHaveLength(2);
  });

  it("eight at most, the longest first, then by road and id", () => {
    const many = closuresOf({ situations: Array.from({ length: 12 }, (_, i) => closure(`k${String(i)}`, `A${String(i + 1)}`, "autobahn", `A${String(i + 1)} | x - y`, iso(-H), iso((30 + i) * H))) });
    const got = announcementsOf(many, NOW);
    expect(got).toHaveLength(ANNOUNCE_LIMIT);
    expect(got[0]?.id).toBe("k11");
  });

  it("the publisher's words: the road and internal references taken out, a bare stretch saying nothing", () => {
    expect(whatOf("A1", "A1 | Beispielort 5 - Musterort 5")).toBeNull();
    expect(whatOf("A1", "A1 Vollsperrung | Beispielstadt-West - Beispielstadt-Ost")).toBe("Vollsperrung");
    expect(whatOf("A9", "A 9 Brückenarbeiten - AlD 4601")).toBe("Brückenarbeiten");
    expect(whatOf(null, "roadClosed")).toBeNull();
    expect(whatOf(null, null)).toBeNull();
  });
});

describe("the switch, the words, the fuel rule", () => {
  it("news is a group of its own, off by default", () => {
    expect(API_SOURCE_GROUPS).toContain("news");
    expect(readEnv({}).apiSources).toBeUndefined();
    expect(readEnv({ VIAFREI_API_URL: "http://api:8080", WEB_API_SOURCES: "news" }).apiSources?.has("news")).toBe(true);
  });

  it.each([...LANGS])("%s holds every German key of the news section, with its placeholders, none empty where the German is not", (lang: Lang) => {
    const de = BLOCKS_COPY.de.news;
    const c = BLOCKS_COPY[lang].news;
    expect(Object.keys(c).sort()).toEqual(Object.keys(de).sort());
    const holes = (x: string): string[] => [...x.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] ?? "").sort();
    for (const [k, v] of Object.entries(de)) {
      const own = (c as Readonly<Record<string, string>>)[k] ?? "";
      if (v !== "" || lang !== "de") expect(own.trim(), `${lang} news.${k}`).not.toBe("");
      expect(holes(own), `${lang} news.${k}`).toEqual(holes(v));
    }
  });

  it.each([...LANGS])("%s: writes every entry with no fuel figure and asks no fuel operation", async (lang) => {
    const { m, html } = await fragment(lang);
    expect(all(html, "li")).toHaveLength(4);
    expect(html).not.toMatch(FUEL);
    expect(m.calls.some((c) => /fuel/u.test(c.url.pathname))).toBe(false);
  });

  it("matches the golden of the German and English fragment from the recorded frame and the fixture's closures", async () => {
    const lines: string[] = [];
    for (const lang of ["de", "en"] as const) lines.push(`${lang}\t${(await fragment(lang)).html}`);
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("./__golden__/news-traffic-13.tsv");
  });
});
