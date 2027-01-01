/**
 * The place page from viafrei-api against today's (test/fixtures/todays-place-outline.json, recorded from today's
 * site's own renderer before it was retired): the cards' headings in today's order with the
 * neighbouring towns and the low-emission zone last, the neighbouring towns' rows, and the zone's boundary sentence at
 * the place's centre. The API answers here mirror the recorded world: two neighbouring towns (one along the A1 and
 * A3 with a green lamp, one along none) and the place's centre inside the national register's zone of Köln.
 */
import { readFileSync } from "node:fs";
import { all, text } from "@viafrei/design/testing";
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { esc } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { distanceText } from "../src/blocks/place-fuel.js";
import { calendarDay } from "../src/lib/dates.js";
import { motorwayReachM } from "../src/features/place/neighbours.js";
import { zoneDistance } from "../src/blocks/place-cards.js";
import { resolvePlacePageFromApi } from "./place-page-api.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, exampleOf, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Outline = { readonly h3: readonly string[]; readonly neighbours: { readonly lead: readonly string[]; readonly rows: readonly string[]; readonly notes: readonly string[] } };
const TODAY = (JSON.parse(readFileSync(new URL("./fixtures/todays-place-outline.json", import.meta.url), "utf8")) as { place: Readonly<Record<string, Outline>> }).place;
type Env = { data: unknown; meta: Record<string, unknown> };
const ok = (body: unknown): MockReply => ({ status: 200, body });
const NOW = new Date((snapshotOf<{ meta: { generatedAt: string } }>("listRoadConditions")?.meta.generatedAt ?? "2026-12-01T18:44:39Z"));

/** The neighbouring towns of the recorded world (SYNTHETIC rows in the released shape). */
const neighbours = (): MockReply => {
  const e = exampleOf<Env>("listNeighbouringPlaces");
  const row = { kind: "municipality", sourceFamily: "bkg_gvisys", kreis: "kreisfreie Stadt" };
  return ok({
    ...e,
    data: [
      { ...row, id: "1", name: "Leverkusen", location: { lat: 51.0303, lon: 6.98432 }, districtCode: "05316", distanceM: 16_000, ags: "05316000", population: 163_000, slug: "leverkusen", motorways: [{ road: "A1", lamp: "green" }, { road: "A3", lamp: "green" }], lamp: "green" },
      { ...row, id: "2", name: "Bergheim", location: { lat: 50.9553, lon: 6.6386 }, districtCode: "05362", distanceM: 24_500, ags: "05362004", population: 61_000, slug: "bergheim", motorways: [], lamp: null },
    ],
  });
};
/** The place's centre inside the national register's zone of Köln, the data of 2025-06-24 (SYNTHETIC lez answer). */
const KEY = "uba_umweltzonen/de:zone:DE_NW_23";
const zone = (): MockReply => {
  const e = exampleOf<Env>("getDrivingRules");
  const data = {
    ...(e.data as Record<string, unknown>),
    topic: "lez",
    zones: [{ key: KEY, role: "zone", name: "DE_NW_23", city: "Köln", publisher: "Umweltbundesamt", inside: true, distanceM: 0, sameZone: [], sourceFamily: "uba_umweltzonen" }],
    zoneVerdict: { kind: "inside", zone: KEY, transfer: null, exemptRoad: null, distanceM: null, plaque: { from: "curated_entry", entry: "Köln", plakette: "green", covered: true }, liftedOn: null, dataDate: "2025-06-24", boundaryReadAt: null },
    zoneCity: { name: "Köln", zone: null, plakette: "green", covered: true },
  };
  return ok({ ...e, data });
};

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
/** The same zone answer with another verdict (SYNTHETIC, mirroring the recorded cases). */
const zoneWith = (patch: Record<string, unknown>) => (): MockReply => {
  const r = zone() as { status: number; body: { data: Record<string, unknown> } };
  return ok({ ...r.body, data: { ...r.body.data, ...patch } });
};
const outsideAt = (m: number) => zoneWith({ zones: [{ key: KEY, role: "zone", name: "DE_NW_23", city: "Köln", publisher: "Umweltbundesamt", inside: false, distanceM: m, sameZone: [], sourceFamily: "uba_umweltzonen" }], zoneVerdict: { kind: "outside", zone: KEY, transfer: null, exemptRoad: null, distanceM: m, plaque: { from: "curated_entry", entry: "Köln", plakette: "green", covered: true }, liftedOn: null, dataDate: "2025-06-24", boundaryReadAt: null } });
const TRANSFER = "muenchen_umweltzone/t1";
const released = zoneWith({
  zones: [
    { key: TRANSFER, role: "transfer", name: "Transferfläche A96 - A95", city: "München", publisher: "Landeshauptstadt München", inside: true, distanceM: 0, sameZone: [], sourceFamily: "muenchen_umweltzone" },
    { key: "muenchen_umweltzone/z1", role: "zone", name: "Umweltzone München", city: "München", publisher: "Landeshauptstadt München", inside: false, distanceM: 40, sameZone: [], sourceFamily: "muenchen_umweltzone" },
  ],
  zoneVerdict: { kind: "transfer", zone: null, transfer: TRANSFER, exemptRoad: null, distanceM: null, plaque: { from: "curated_entry", entry: "Köln", plakette: "green", covered: true }, liftedOn: null, dataDate: null, boundaryReadAt: "2026-11-08T08:00:00Z" },
});
const pageOf = async (lang: Lang, respond: Readonly<Record<string, () => MockReply>> = {}) => {
  const m = createApiMock({ fields: ["StopBoard.slug"], respond: { listNeighbouringPlaces: neighbours, getDrivingRules: zone, ...respond } });
  mocks.push(m);
  const a = await resolvePlacePageFromApi(lang, "koeln", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => NOW });
  if (a?.state !== "current") throw new Error(`no page: ${String(a?.state)}`);
  return { m, html: a.place.html };
};
const ZONE_BLOCK = /<aside class="place__rules"[\s\S]*?<\/aside>/u;
const NEIGHBOURS_CARD = /<article[^>]*id="pcard-neighbours"[\s\S]*?<\/article>/u;
/** The check passes on the page and fails on the mutant, which must differ from it. */
const turnsRed = (check: (html: string) => void, html: string, mutant: string): void => {
  expect(mutant, "the mutant changes the page").not.toBe(html);
  check(html);
  expect(() => check(mutant)).toThrow();
};

describe("the place page's cards against today's", () => {
  it("the recording holds today's neighbouring towns and low-emission zone, the zone last", () => {
    for (const lang of LIVE_LANGS) {
      const h3 = TODAY[lang]?.h3 ?? [];
      expect(h3, lang).toContain(`🏙 ${BLOCKS_COPY[lang].place.title.neighbours}`);
      expect(h3.at(-1), lang).toBe(BLOCKS_COPY[lang].place.zone.head);
    }
  });

  it.each([...LIVE_LANGS])("%s: today's headings in today's order, the zone block after the last card", async (lang) => {
    const today = TODAY[lang]?.h3 ?? [];
    const { html } = await pageOf(lang);
    const check = (h: string): void => {
      const h3 = all(h, "h3").map((x) => text(x));
      expect(h3.filter((x) => today.includes(x))).toEqual(today);
      expect(h3.at(-1)).toBe(BLOCKS_COPY[lang].place.zone.head);
    };
    // mutants: the neighbouring towns not asked, the zone not asked, the zone before the planned speed enforcement
    const block = ZONE_BLOCK.exec(html)?.[0] ?? "";
    const speed = /<article[^>]*id="pcard-speed"[\s\S]*?<\/article>/u.exec(html)?.[0] ?? "";
    turnsRed(check, html, html.replace(NEIGHBOURS_CARD, ""));
    turnsRed(check, html, html.replace(block, ""));
    turnsRed(check, html, html.replace(block, "").replace(speed, block + speed));
  });

  it.each([...LIVE_LANGS])("%s: the neighbouring towns' card says today's lead, rows and note", async (lang) => {
    const today = TODAY[lang]?.neighbours;
    const { html } = await pageOf(lang);
    const check = (h: string): void => {
      const card = NEIGHBOURS_CARD.exec(h)?.[0] ?? "";
      expect(all(card, ".pcard__lead").map((p) => text(p))).toEqual(today?.lead);
      expect(all(card, "li").map((l) => text(l))).toEqual(today?.rows);
      expect(all(card, ".pcard__note").map((p) => text(p))).toEqual(today?.notes.map((x) => x.replace(/(?<=\p{Script=Cyrillic})'(?=\p{Script=Cyrillic})/gu, "’")));
    };
    const none = esc(fill(BLOCKS_COPY[lang].place.neighbours.alongNone, { d: distanceText(lang, 8_000) }));
    // mutants: the rows without their map link, the town along no motorway without its sentence
    turnsRed(check, html, html.replaceAll(/ · <a[^>]*href="https:\/\/www\.openstreetmap\.org[^"]*"[^>]*>[^<]*<\/a>/gu, ""));
    turnsRed(check, html, html.replace(none, ""));
  });

  const firstNote = (h: string): string | undefined => all(ZONE_BLOCK.exec(h)?.[0] ?? "", "p.pcard__note").map((p) => text(p))[0];
  /** The day in the page's words, as the card's review date. */
  const dated = (sentence: string, day: string, lang: Lang): string => {
    const said = fill(sentence, { d: calendarDay(day, lang) });
    // a date that ends in a full stop ("8 ноября 2026 г.") closes the sentence with it
    return said.endsWith("..") ? said.slice(0, -1) : said;
  };
  it.each([...LIVE_LANGS])("%s: the zone block's boundary sentence names the place's centre, with the data's date", async (lang) => {
    const { html } = await pageOf(lang);
    const z = BLOCKS_COPY[lang].place.zone;
    const where = fill(z.whereCentre, { place: "Köln" });
    const check = (h: string): void => {
      expect(firstNote(h)).toBe(`${fill(z.zoneIn, { where, zone: "Umweltzone Köln" })} ${dated(z.zoneDate, "2025-06-24", lang)}`);
    };
    // mutant: the boundary said of "the chosen point", as on a point's page
    turnsRed(check, html, html.replace(ZONE_BLOCK, (b) => b.replace(esc(where), esc(z.wherePoint))));
  });

  it.each([...LIVE_LANGS])("%s: the boundary sentence outside the zone (metres to 10, kilometres to one decimal) and in a released area", async (lang) => {
    const z = BLOCKS_COPY[lang].place.zone;
    const where = fill(z.whereCentre, { place: "Köln" });
    const outside = (d: string): string => `${fill(z.zoneOut, { where, zone: "Umweltzone Köln", d })} ${dated(z.zoneDate, "2025-06-24", lang)}`;
    const CASES = [
      [outsideAt(340), outside("340 m"), "340 m"],
      [outsideAt(960), outside("960 m"), "960 m"],
      [outsideAt(12_300), outside(zoneDistance(lang, 12_300)), "12"],
      [released, `${fill(z.zoneReleased, { where, zone: "Transferfläche A96 - A95" })} ${dated(z.zoneRead, "2026-11-08", lang)}`, "Transferfläche A96"],
    ] as const;
    for (const [answer, says, part] of CASES) {
      const { html } = await pageOf(lang, { getDrivingRules: answer });
      const check = (h: string): void => {
        expect(firstNote(h)).toBe(says);
      };
      turnsRed(check, html, html.replace(ZONE_BLOCK, (b) => b.replace(part, "7")));
    }
  });

  it.each([...LIVE_LANGS])("%s: the entry's sentence says which plaque the zone's signs show, the next one who may enter", async (lang) => {
    const { html } = await pageOf(lang);
    const z = BLOCKS_COPY[lang].place.zone;
    const check = (h: string): void => {
      expect(all(ZONE_BLOCK.exec(h)?.[0] ?? "", "p.pcard__note").map((p) => text(p)).slice(1, 3)).toEqual([`${fill(z.named, { name: "Köln" })} ${z.sign}`, z.plaque]);
    };
    turnsRed(check, html, html.replace(ZONE_BLOCK, ""));
  });

  it("a neighbour whose motorways were not read gets no state line and the card says the lamps could not be read, never 'no motorway'", async () => {
    const unread = (): MockReply => {
      const r = neighbours() as { status: number; body: { data: Record<string, unknown>[] } };
      return ok({ ...r.body, data: r.body.data.map((x) => ({ ...x, motorways: null, lamp: null })) });
    };
    const m = createApiMock({ fields: ["StopBoard.slug"], respond: { listNeighbouringPlaces: unread, getDrivingRules: zone } });
    mocks.push(m);
    const a = await resolvePlacePageFromApi("de", "koeln", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => NOW });
    if (a?.state !== "current") throw new Error("no page");
    const n = BLOCKS_COPY.de.place.neighbours;
    const check = (h: string): void => {
      const card = NEIGHBOURS_CARD.exec(h)?.[0] ?? "";
      expect(all(card, ".mwp-state")).toEqual([]);
      expect(all(card, ".pcard__note").map((p) => text(p))).toEqual([n.stateUnread]);
    };
    // mutants: the unread state shown as "no motorway"; the card's usual note in place of the unread one
    const none = fill(n.alongNone, { d: distanceText("de", 15_000) });
    const inCard = (f: (card: string) => string): string => a.place.html.replace(NEIGHBOURS_CARD, f);
    turnsRed(check, a.place.html, inCard((c) => c.replace("</li>", `<span class="pcard__sub mwp-state">${esc(none)}</span></li>`)));
    turnsRed(check, a.place.html, inCard((c) => c.replace(esc(n.stateUnread), esc(n.note))));
  });

  it("the bundled read asks them with the place's slug and name, and no read of their own", async () => {
    const { m } = await pageOf("de");
    const bundle = m.calls.filter((c) => c.operationId === "listPlaceCards").map((c) => [c.url.searchParams.get("place"), c.url.searchParams.get("city")]);
    expect(bundle).toEqual([["koeln", "Köln"]]);
    expect(m.calls.filter((c) => c.operationId === "listNeighbouringPlaces" || c.operationId === "getDrivingRules")).toEqual([]);
  });

  it("a town's motorways are read within its size class's reach, as today's", () => {
    expect([motorwayReachM(100_000), motorwayReachM(99_999), motorwayReachM(20_000), motorwayReachM(19_999), motorwayReachM(null)]).toEqual([15_000, 8_000, 8_000, 3_000, 3_000]);
  });
});
