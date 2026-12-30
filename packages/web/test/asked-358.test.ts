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
  { name: "a Land: its towns", page: /^\/state\//u, o: { fail: /^\/v1\/states\/\d+\/facts/u }, head: de.state.cities, says: LAND },
  { name: "a place: the disabled bays", page: /^\/place\/koeln$/u, o: { card: "bays" }, head: de.place.bays.head, says: UNREAD },
  { name: "a place: the low-emission zone", page: /^\/place\/koeln$/u, o: { card: "rules" }, head: de.place.zone.head, says: UNREAD },
  { name: "a station: the stations near it", page: /^\/station\/koeln-hbf$/u, o: { fail: /^\/v1\/stations\?/u }, head: de.station.connections.stations, says: UNREAD },
  { name: "a station: the motorways near it", page: /^\/station\/koeln-hbf$/u, o: { card: "nearby" }, head: de.station.connections.motorways, says: UNREAD },
  { name: "the station index: the stations now", page: /^\/station$/u, o: { fail: /^\/v1\/affected-stations/u }, head: t("de", "now.stationTop.head"), says: t("de", "tile.errorNote") },
  { name: "the home: the motorways now", page: /^$/u, o: { fail: /^\/v1\/motorways(?:\?|$)/u }, head: de.motorwayTop.head, says: de.motorwayTop.liveError },
];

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
  it.each(SAID)("$name", async ({ page, o, head, says }) => {
    const c = CASES.find((x) => page.test(x.path));
    if (c === undefined) throw new Error(`no page ${String(page)}`);
    const pageOf = async (): Promise<string> => {
      const r = await site.answer(c.file, `/de${c.path}`, { lang: "de", ...c.params }, "de");
      expect(r.status).toBe(200);
      return r.text();
    };
    expect(saidUnder(await pageOf(), head, says), "said with every read answered").toBe(0);
    expect(saidUnder(await site.failing(o, pageOf), head, says)).toBeGreaterThan(0);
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
  const without = await site.failing({ fail: /^\/v1\/motorways\/A7\/car-parks/u }, headOf);
  expect(without).toContain("mwk-parking-t");
  expect(without).not.toContain("mwk__n");
});
