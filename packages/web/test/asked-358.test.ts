/**
 * viafrei-web#358: a read a page asked and did not get is said on the page, never left out as if there were nothing. Each
 * case is the whole page over the API stand-in, once as it is and once with that one read failed.
 */
import { PAGE_HEAD_COPY } from "@viafrei/design";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { t } from "../src/i18n/index.js";
import { CASES, type SitePages, startSitePages } from "./site-pages.js";

const de = BLOCKS_COPY.de;
const UNREAD = de.mw.cards.unread;
const LAND = de.state.sectionFailed;

type Said = {
  readonly name: string;
  readonly page: RegExp;
  readonly o: { readonly fail?: RegExp; readonly card?: string };
  /** The heading the sentence stands under, and the sentence. */
  readonly head: string;
  readonly says: string;
};
const SAID: readonly Said[] = [
  { name: "a motorway: today's hours", page: /^\/autobahn\/a7$/u, o: { fail: /^\/v1\/motorways\/A7\/timeline/u }, head: de.mw.timeline.timelineHead, says: UNREAD },
  { name: "a motorway: the lorry ban", page: /^\/autobahn\/a7$/u, o: { fail: /^\/v1\/lorry-rules\/outlook/u }, head: de.mw.ban.head, says: UNREAD },
  { name: "a motorway: the mapped car parks", page: /^\/autobahn\/a7$/u, o: { fail: /^\/v1\/motorways\/A7\/car-parks/u }, head: de.mw.parking.osm, says: UNREAD },
  { name: "a Land: today's hours", page: /^\/state\//u, o: { fail: /^\/v1\/states\/\d+\/timeline/u }, head: de.mw.timeline.timelineHead, says: LAND },
  { name: "a Land: the long closures", page: /^\/state\//u, o: { fail: /min_age_h=/u }, head: de.state.longHead, says: LAND },
  { name: "a Land: its motorways", page: /^\/state\//u, o: { fail: /^\/v1\/motorways(?:\?|$)/u }, head: de.state.mapRoads.replace("{land}", "Nordrhein-Westfalen"), says: LAND },
  { name: "a Land: its places", page: /^\/state\//u, o: { fail: /^\/v1\/catalogue\/places/u }, head: `${de.state.placesFrom.replace("{n}", "10.000")}: Nordrhein-Westfalen`, says: LAND },
  { name: "a Land: its map", page: /^\/state\//u, o: { fail: /^\/v1\/states\/\d+\/facts/u }, head: PAGE_HEAD_COPY.de.map, says: LAND },
  { name: "a Land: its towns", page: /^\/state\//u, o: { fail: /^\/v1\/states\/\d+\/facts/u }, head: `${de.state.cities} · ${de.state.facts}`, says: LAND },
  { name: "a place: the disabled bays", page: /^\/place\/koeln$/u, o: { card: "bays" }, head: de.place.bays.head, says: UNREAD },
  { name: "a place: the low-emission zone", page: /^\/place\/koeln$/u, o: { card: "rules" }, head: de.place.zone.head, says: UNREAD },
  { name: "a station: the stations near it", page: /^\/station\/koeln-hbf$/u, o: { fail: /^\/v1\/stations\?/u }, head: de.station.connections.stations, says: UNREAD },
  { name: "a station: the motorways near it", page: /^\/station\/koeln-hbf$/u, o: { card: "nearby" }, head: de.station.connections.motorways, says: UNREAD },
  { name: "the station index: the stations now", page: /^\/station$/u, o: { fail: /^\/v1\/affected-stations/u }, head: t("de", "now.stationTop.head"), says: t("de", "tile.errorNote") },
  { name: "the home: the motorways now", page: /^$/u, o: { fail: /^\/v1\/motorways(?:\?|$)/u }, head: de.motorwayTop.head, says: de.motorwayTop.liveError },
];

/** The two motorways without a junction: no Land is known for them, so what is asked by the Land is not asked. */
const NO_JUNCTIONS = ["a320", "a640"].map((road) => ({ file: "[lang]/autobahn/[road]/[...rest].astro", path: `/autobahn/${road}`, params: { road }, bare: road.toUpperCase() }));
/** The sentences of `copy` under a key that says a read did not come. */
const failuresIn = (copy: unknown, key = ""): readonly string[] =>
  typeof copy === "string" ? (/unread|failed|error/iu.test(key) ? [copy] : []) : Object.entries(copy ?? {}).flatMap(([k, v]) => failuresIn(v, k));
const SENTENCES = [...new Set([...SAID.map((x) => x.says), ...failuresIn(de)])];

let site: SitePages;
beforeAll(async () => {
  site = await startSitePages();
}, 120_000);
afterAll(async () => {
  await site.close();
});

const lines = (html: string): string[] =>
  html
    .replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gu, "")
    .replace(/<\/?span\b[^>]*>/gu, "")
    .split(/<[^>]+>/u)
    .map((x) => x.trim())
    .filter((x) => x !== "");
/** How far under its heading the sentence may stand, in pieces of text: the lorry ban's rule stands between them. */
const UNDER = 6;
/** How often the sentence stands under the heading. */
const saidUnder = (html: string, head: string, says: string): number => {
  const all = lines(html);
  return all.filter((x, i) => x === head && all.slice(i + 1, i + 1 + UNDER).includes(says)).length;
};

describe("a read that was asked and did not come is said on the page", () => {
  const pageOf = async (c: { readonly file: string; readonly path: string; readonly params?: Readonly<Record<string, string>> }, before = "/de"): Promise<string> => {
    const r = await site.answer(c.file, `${before}${c.path}`, { lang: "de", ...c.params }, "de");
    expect(r.status).toBe(200);
    return r.text();
  };
  // a sentence that waits hidden for the page's own script says nothing yet
  const unreadIn = (html: string): readonly string[] => lines(html.replace(/<(\w+)\b[^>]*\shidden(?:="")?(?=[\s>])[^>]*>[^<]*<\/\1>/gu, "")).filter((x) => SENTENCES.includes(x));
  it.each(CASES.filter((c) => c.legal !== true))("$path: with every read answered, no part says that it could not be read", async (c) => {
    expect(unreadIn(await pageOf(c))).toEqual([]);
  });
  it.each(NO_JUNCTIONS)("$path: neither does one without a junction: the lorry ban's days are not asked", async (c) => {
    const html = await site.changed({ bare: c.bare }, () => pageOf(c));
    expect(unreadIn(html)).toEqual([]);
    expect(html).not.toContain(de.mw.ban.head);
  });
  it.each(NO_JUNCTIONS)("$path: with the road list unread the ban's days are not known", async (c) => {
    const html = await site.changed({ bare: c.bare, fail: /^\/v1\/motorways(?:\?|$)/u }, () => pageOf(c));
    expect(saidUnder(html, de.mw.ban.head, UNREAD)).toBeGreaterThan(0);
  });
  it("a card the API has switched off is absent, not failed", async () => {
    const c = CASES.find((x) => x.path === "/place/koeln");
    if (c === undefined) throw new Error("no place page");
    for (const [card, head] of [["bays", de.place.bays.head], ["rules", de.place.zone.head]] as const) {
      const page = async (): Promise<string> => (await site.answer(c.file, `/de${c.path}`, { lang: "de", ...c.params }, "de")).text();
      const off = await site.changed({ card, status: 404 }, page);
      expect(saidUnder(off, head, UNREAD), card).toBe(0);
      expect(lines(off), card).not.toContain(UNREAD);
    }
  });
  it.each(SAID)("$name", async ({ page, o, head, says }) => {
    const c = CASES.find((x) => page.test(x.path));
    if (c === undefined) throw new Error(`no page ${String(page)}`);
    const pageOf = async (): Promise<string> => {
      const r = await site.answer(c.file, `/de${c.path}`, { lang: "de", ...c.params }, "de");
      expect(r.status).toBe(200);
      return r.text();
    };
    expect(saidUnder(await pageOf(), head, says), "said with every read answered").toBe(0);
    expect(saidUnder(await site.changed(o, pageOf), head, says)).toBeGreaterThan(0);
  });
});

it("a motorway's car parks: without the mapped ones no number of them stands", async () => {
  const c = CASES.find((x) => x.path === "/autobahn/a7");
  if (c === undefined) throw new Error("no motorway page");
  const headOf = async (): Promise<string> => {
    const html = await (await site.answer(c.file, `/de${c.path}`, { lang: "de", ...c.params }, "de")).text();
    return /<header class="pcard__head mwk__head">(?:(?!<\/header>)[\s\S])*id="mwk-parking-t"[\s\S]*?<\/header>/u.exec(html)?.[0] ?? "";
  };
  expect(await headOf()).toContain("mwk__n");
  const without = await site.changed({ fail: /^\/v1\/motorways\/A7\/car-parks/u }, headOf);
  expect(without).toContain("mwk-parking-t");
  expect(without).not.toContain("mwk__n");
});
