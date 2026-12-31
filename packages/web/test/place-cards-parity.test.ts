/**
 * The around block's row counts against today's page (the digest's place cards): each listing card holds more rows
 * than it shows, and shows today's count in today's order. Today's rules: parking, lorry and charging show the rows
 * inside the ring of the nearest row (5, 15 or 50 km), nearest first, at most three (`CARD_ROWS`); the parking card
 * adds OpenStreetMap's car parks inside 5 km, none within 75 m of a listed site, at most five; speed lists every site
 * in its 5 km ring (as many as the API answers, 50). The rows are SYNTHETIC, shaped as the recorded answers.
 */
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import { PAGE_ROWS } from "../src/lib/card-rows.js";
import type { OwnSite } from "../src/features/place/charging.js";
import { withinRing } from "../src/features/place/rows.js";
import { PLACE_LIMITS, PLACE_SHOWN } from "../src/features/place/rules.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { exampleOf, snapshotOf } from "./api-mock.js";

const NOW = new Date("2026-12-01T18:45:00Z");
type Env = { data: unknown; meta: BlockRead["meta"] };
const metaOf = (id: string): BlockRead["meta"] => (snapshotOf<Env>(id) ?? exampleOf<Env>(id)).meta;
/** A read of `id` with the recorded meta; a parking read lists the OpenStreetMap car parks `osm` (none unless given). */
const read = (id: string, data: unknown, osm: unknown[] = []): BlockRead => ({
  data,
  meta: { ...metaOf(id), notesByFamily: {}, ...(id === "listParkingOptions" ? { around: { ...metaOf(id).around, osmCarParks: osm } } : {}) },
  heldMs: 0,
  stale: false,
});
const none: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
const cardOf = (reads: Partial<PlaceCardReads>, own?: OwnSite) =>
  (id: string) => {
    const html = renderPlaceCards("de", { ...none, ...reads }, { label: "Köln", slug: "koeln", now: NOW, ...(own === undefined ? {} : { ownCharging: own }) });
    const i = html.indexOf(`id="pcard-${id}"`);
    return html.slice(html.lastIndexOf("<article", i), html.indexOf("</article>", i));
  };
/** A point `m` metres north of the Dom, so two rows' distance apart is their difference. */
const at = (m: number) => ({ lat: 50.9413 + m / 111_195, lon: 6.9583 });

describe("today's row counts, in today's order", () => {
  it("parking: the three nearest inside the nearest one's ring, then OpenStreetMap's five nearest that are no listed site", () => {
    const base = (snapshotOf<Env>("listParkingOptions")?.data as Record<string, unknown>[])[0] ?? {};
    const sites = [900, 300, 4200, 600, 2500, 3100, 4900, 1200, 6000, 4400].map((m, i) => ({ ...base, id: `p${String(i)}`, name: `Parkhaus ${String(m)}`, kind: "garage", occupancy: null, termsRequired: false, distanceM: m, location: at(m) }));
    // 8 OSM car parks: one 40 m from the listed site at 300 m (that site), one beyond 5 km
    const osm: Record<string, unknown>[] = [340, 700, 1500, 2000, 2600, 3300, 3900, 5600].map((m) => ({ id: `way/${String(m)}`, name: `OSM ${String(m)}`, location: at(m), distanceM: m }));
    // a car park without a name or a point keeps its place by its distance; one without a distance is not placed
    osm.splice(2, 0, { id: "way/800", distanceM: 800 }, { id: "way/900", name: "OSM ohne Abstand", location: at(900) });
    // the parking card's own read lists them (`meta.around.osmCarParks`): the place page asks no other read for them
    const card = cardOf({ parking: read("listParkingOptions", sites, osm) })("parking");
    const lists = all(card, "ul.pcard__list");
    expect(lists).toHaveLength(2);
    expect(all(lists[0]!, "li").map((li) => text(li).split(" · ")[1])).toEqual(["Parkhaus 300", "Parkhaus 600", "Parkhaus 900"]);
    expect(all(lists[1]!, "li").map((li) => text(li).split(" · ")[0])).toEqual(["OSM 700", "Parkplatz, nähere Angaben unbekannt", "OSM 1500", "OSM 2000", "OSM 2600"]);
    expect(all(lists[1]!, "li")).toHaveLength(PAGE_ROWS);
    expect(card).toContain("ODbL");
    expect(PLACE_LIMITS.parking).toBeGreaterThan(PLACE_SHOWN);
    // no operator's site around: OpenStreetMap's car parks alone
    const alone = cardOf({ parking: read("listParkingOptions", [], osm) })("parking");
    expect(all(alone, "ul.pcard__list")).toHaveLength(1);
    expect(all(alone, ".pcard__list li").map((li) => text(li).split(" · ")[0])[0]).toBe("OSM 340");
  });

  it("lorry: the nearest one's ring decides; at most three", () => {
    const base = (snapshotOf<Env>("listParkingOptions")?.data as Record<string, unknown>[])[0] ?? {};
    const row = (m: number) => ({ ...base, kind: "rest_area", name: `Rast ${String(m)}`, occupancy: null, distanceM: m });
    const names = (ms: number[]) => all(cardOf({ lorry: read("listParkingOptions", ms.map(row)) })("lorry"), ".pcard__list li").map((li) => text(li).split(" · ")[1]);
    expect(names([9000, 14_000, 6000, 12_000, 30_000])).toEqual(["Rast 6000", "Rast 9000", "Rast 12000"]);
    expect(names([4000, 9000])).toEqual(["Rast 4000"]);
    expect(names([20_000, 49_000, 60_000])).toEqual(["Rast 20000", "Rast 49000"]);
  });

  it("charging: the page's own site left out, then the three nearest inside the nearest one's ring", () => {
    const rows = (snapshotOf<Env>("listChargingOptions")?.data as Record<string, unknown>[]).map((x, i) => ({ ...x, slug: i === 0 ? "beispiel-koeln-eigenweg-1-abcdefghij" : null, distanceM: [50, 700, 300, 1200, 2400][i] ?? 4000 + i }));
    expect(withinRing(rows, PLACE_SHOWN)?.rows.map((x) => x["distanceM"])).toEqual([50, 300, 700]);
    const card = cardOf({ charging: read("listChargingOptions", rows) })("charging");
    const where = ["50 m", "300 m", "700 m", "1,2 km"].map((d) => card.indexOf(d));
    expect(where.slice(0, 3).every((i, k, a) => i > 0 && (k === 0 || i > (a[k - 1] ?? 0)))).toBe(true);
    expect(where[3]).toBe(-1);
    // on the site's own page (the nearest row), the next three
    const own = cardOf({ charging: read("listChargingOptions", rows) }, { slug: "beispiel-koeln-eigenweg-1-abcdefghij" })("charging");
    expect(own.indexOf("1,2 km")).toBeGreaterThan(0);
  });

  it("speed: every site of the 5 km ring the API answers, up to its most (50), those that say the same as one line with their number", () => {
    const s = snapshotOf<Env>("listSpeedCameras")?.data as Record<string, unknown>;
    const one = ((s["osm"] as Record<string, unknown>[])[0] ?? (s["official"] as Record<string, unknown>[])[0]) ?? {};
    const osm = Array.from({ length: 45 }, (_, i) => ({ ...one, id: `n${String(i)}`, distanceM: 100 * (i + 1) }));
    const card = cardOf({ speed: read("listSpeedCameras", { ...s, official: [], osm, osmTotal: 45 }) })("speed");
    expect(all(card, ".pcard__list ol li")).toHaveLength(45);
    expect(all(card, ".pcard__list li")).toHaveLength(46);
    expect(PLACE_LIMITS.speed).toBe(50);
  });
});
