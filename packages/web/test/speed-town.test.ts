/**
 * A town's speed checks announced by street alone (no point): listed in the place page's speed card with their days,
 * without a distance or a map link, each once and each source credited; and the DWD's own English headline of a
 * warning on the English page. Rows, families and credits are SYNTHETIC on the recorded answers' shape.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { renderPlaceCards, type PlaceCardReads } from "../src/blocks/place-cards.js";
import { checkDays, readTownSpeed, townSpeedRows, withTownRead } from "../src/blocks/speed-town.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, snapshotOf } from "./api-mock.js";

type Row = Record<string, unknown>;
type Env = { data: Record<string, unknown>; meta: BlockRead["meta"] };
const NOW = new Date("2026-12-23T11:00:00Z");
const NONE: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
const s = snapshotOf<Env>("listSpeedCameras")!;
const osm = s.data["osm"] as Row[];
const credit = (family: string, line: string): BlockRead["meta"]["attribution"][number] => ({ ...s.meta.attribution[0]!, family, domain: "roads", publisher: line, text: line, shareAlike: false, shareAlikeOffer: null });
const TOWN_A = credit("town_a", "Stadt Beispielstadt (Testzeile A)");
const TOWN_B = credit("town_b", "Stadt Beispielstadt (Testzeile B)");
const read = (official: Row[], osmRows: Row[], o: Partial<BlockRead> = {}, attribution = s.meta.attribution, total = official.length): BlockRead => ({
  data: { official, officialTotal: total, osm: osmRows, osmTotal: osmRows.length },
  meta: { ...s.meta, attribution, notesByFamily: {} },
  heldMs: 0,
  stale: false,
  ...o,
});
const street = (id: string, name: string, day: string, o: Row = {}): Row => ({ ...osm[0]!, id, kind: "mobile_announced", street: name, locationLabel: null, limitKmh: null, firstDay: day, lastDay: day, location: null, sourceFamily: "town_a", ...o });
const page = (reads: Partial<PlaceCardReads>, lang: Lang = "de"): string => renderPlaceCards(lang, { ...NONE, ...reads }, { label: "Beispielstadt", slug: "beispielstadt", now: NOW });
const card = (html: string, id: string): string => {
  const at = html.lastIndexOf("<article", html.indexOf(`id="pcard-${id}"`));
  return at < 0 ? "" : html.slice(at, html.indexOf("</article>", at) + "</article>".length);
};
const lines = (html: string): string[] => all(html, "li").map(text);
const town = [
  street("se:1", "Musterstraße", "2026-12-22"),
  street("se:2", "Musterstraße", "2026-12-23"),
  street("se:3", "Musterstraße", "2026-12-29", { sourceFamily: "town_b" }),
  street("se:4", "Beispielallee", "2026-12-24", { limitKmh: 30 }),
];

describe("speed checks a town announces by street", () => {
  it("asks the API by the municipality's eight-digit key, and nothing without one", async () => {
    const m = createApiMock();
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    expect(await readTownSpeed(cache, "de", "50.94,6.96", undefined)).toBeUndefined();
    expect(await readTownSpeed(cache, "de", "50.94,6.96", "05315")).toBeUndefined();
    expect(m.calls).toHaveLength(0);
    await readTownSpeed(cache, "de", "50.94,6.96", "05315000");
    expect(m.calls.map((c) => [c.url.pathname, c.url.searchParams.get("ags")])).toEqual([["/v1/speed-cameras", "05315000"]]);
  });

  it("a card of streets alone: today's and coming days, the ended one gone, a street once, both sources credited, no radius and no map link", () => {
    const html = card(page({ speed: read([], []), speedTown: read(town, [], {}, [TOWN_A, TOWN_B]) }), "speed");
    const mine = lines(html).filter((l) => l.includes("Musterstraße") || l.includes("Beispielallee"));
    expect(mine).toHaveLength(2);
    expect(mine[0]).toContain(`${checkDays("de", town[1]!, NOW)!}; ${checkDays("de", town[2]!, NOW)!}`);
    expect(mine[0]).not.toContain("22.");
    expect(mine[1]).toContain("30 km/h");
    expect(html).toContain(TOWN_A.text);
    expect(html).toContain(TOWN_B.text);
    expect(text(first(html, ".pcard__at")!)).toBe("Beispielstadt");
    expect(html).not.toContain("openstreetmap.org/?");
    expect(text(first(html, ".pcard__notice")!)).toBe(BLOCKS_COPY.de.place.speed.notice);
  });

  it("beside the ring's sites: streets first, the located sites keep their map links, the first page in view and the rest folded", () => {
    const many = Array.from({ length: 7 }, (_, i) => street(`se:${String(i)}`, `Weg ${String(i)}`, "2026-12-24"));
    const html = card(page({ speed: read([], osm.slice(0, 3)), speedTown: read(many, osm.slice(0, 3), {}, [TOWN_A]) }), "speed");
    const rows = lines(html).filter((l) => l.includes("km/h") || l.includes("Weg "));
    expect(rows).toHaveLength(10);
    expect(rows.slice(0, 7).every((l, i) => l.includes(`Weg ${String(i)}`))).toBe(true);
    expect(lines(html.slice(0, html.indexOf("<details")))).toHaveLength(3);
    expect(html).toContain("openstreetmap.org/?");
  });

  it("a row the card already lists is not listed again, and a located row of the town's answer is the ring's alone", () => {
    const placed = street("se:9", "Platz", "2026-12-24", { location: { lat: 50.94, lon: 6.96 } });
    const r = read([placed, town[1]!], []);
    expect(townSpeedRows(r, [], NOW).rows.map((x) => x["id"])).toEqual(["se:2"]);
    expect(townSpeedRows(r, [town[1]!], NOW).rows).toEqual([]);
  });

  it("without the town's read (no key, or failed) the card is today's, with its radius; only ended checks: no card", () => {
    const ring = { speed: read([], osm.slice(0, 2)) };
    const base = page(ring);
    expect(page({ ...ring, speedTown: null })).toBe(base);
    expect(page({ ...ring, speedTown: read([town[0]!], []) })).toBe(base);
    expect(text(first(card(base, "speed"), ".pcard__at")!)).toMatch(/5,0\skm/u);
    expect(page({ speed: read([], []), speedTown: read([town[0]!], []) })).not.toContain('id="pcard-speed"');
  });

  it.each(LIVE_LANGS)("%s: a list longer than the answer says how many are not listed", (lang) => {
    const html = card(page({ speed: read([], []), speedTown: read([town[1]!], [], {}, [TOWN_A], 12) }, lang), "speed");
    expect(all(html, ".pcard__note").map(text)).toContain(fill(BLOCKS_COPY[lang].place.speed.moreTown, { n: 11 }));
  });

  it("two cameras in one street stay two lines", () => {
    const fixed = ["f1", "f2"].map((id) => street(id, "Ring", "2026-12-24", { kind: "fixed", firstDay: null, lastDay: null }));
    const html = card(page({ speed: read([], []), speedTown: read(fixed, [], {}, [TOWN_A]) }), "speed");
    expect(lines(html).filter((l) => l.includes("Ring"))).toHaveLength(2);
  });

  it("a span names both its days, another year is written out, and a kept town answer makes the card say so", () => {
    expect(checkDays("de", street("x", "A", "2026-12-28", { lastDay: "2027-01-02" }), NOW)).toMatch(/28.*–.*2027/u);
    expect(checkDays("de", { ...town[1]!, kind: "fixed" }, NOW)).toBeNull();
    const merged = withTownRead(read([], []), read([town[1]!], [], { stale: true }, [TOWN_A]));
    expect(merged.stale).toBe(true);
    expect(merged.meta.attribution.map((a) => a.family)).toEqual([...s.meta.attribution.map((a) => a.family), "town_a"]);
  });
});

describe("a warning's headline in the page's language", () => {
  const w = snapshotOf<Env>("getWeatherRisk")!;
  const EN = { ...credit("dwd_warnings_en", "DWD English (test line)"), domain: "weather" };
  const DE = { ...credit("dwd_warnings", "DWD (Testzeile)"), domain: "weather" };
  const english = { headline: "Official WARNING of ICE", description: null, instruction: null, unaltered: true, sourceFamily: "dwd_warnings_en" };
  const weather = (e: unknown): BlockRead => ({
    data: { ...w.data, roadForecast: [], warnings: [{ level: 1, headline: "Amtliche WARNUNG vor FROST", english: e, validity: { until: "2026-12-24T09:00:00Z" }, sourceFamily: "dwd_warnings" }] },
    meta: { ...w.meta, attribution: [DE, EN], notesByFamily: {} },
    heldMs: 0,
    stale: false,
  });
  const warnings = (lang: Lang, e: unknown): string => card(page({ weather: weather(e) }, lang), "warnings");

  it("the English page prints the DWD's English headline with its credit; the German one its German", () => {
    const en = warnings("en", english);
    expect(en).toContain(english.headline);
    expect(en).not.toContain("FROST");
    expect(en).toContain(EN.text);
    const de = warnings("de", english);
    expect(de).toContain("Amtliche WARNUNG vor FROST");
    expect(de).not.toContain(english.headline);
    expect(de).not.toContain(EN.text);
  });

  it("no English text, or one not proven the DWD's own: level and end alone, no German headline and no English credit", () => {
    for (const e of [null, undefined, { ...english, unaltered: false }]) {
      const en = warnings("en", e);
      expect(en).not.toContain("FROST");
      expect(en).not.toContain(english.headline);
      expect(en).toContain(BLOCKS_COPY.en.place.warnings.level["1"]);
      expect(en).not.toContain(EN.text);
    }
  });

  it.each(LIVE_LANGS.filter((l) => l !== "de" && l !== "en"))("%s: as before, no headline", (lang) => {
    const html = warnings(lang, english);
    expect(html).not.toContain("FROST");
    expect(html).not.toContain(english.headline);
  });
});
