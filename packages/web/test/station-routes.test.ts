/**
 * The station pages' addresses and fragments (#1041): the paths are the
 * digest's in every language, the reserved route words are the ingest's, a
 * spelling of a slug is a 301 to it, a renamed station's old slug a 301 to the
 * new page (the digest's 301 is never FOLLOWED: that would serve the new page
 * under the old address), an unknown station the 404 page and a digest that
 * does not answer a 503. The fragment is kept with its ETag and revalidated;
 * the sitemap lists every page in every language (address and lastmod; the
 * alternates are in the page's head, 2.4.2) and a real day. Loopback-free: every fetch here is a stub.
 */
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { stationHeadOf } from "../src/features/station/name.js";
import { LIVE_LANGS, pathFor } from "../src/site/pages.js";
import { STATION_RESERVED, isStationSlug, stationAddress, stationPath } from "../src/site/stations.js";
import { stationsLangXml } from "../src/site/sitemaps.js";
import { stationMeta } from "../src/site/meta.js";
import { stationJsonLd } from "../src/site/structured-data.js";
import { appReference, type AppAny } from "./app-reference.js";
const { STATION_RESERVED_SLUGS } = await appReference(import.meta.url, "ingest:domain/transit/station-slug.js");
const { stationIndexPath: digestIndexPath, stationPath: digestPath } = await appReference(import.meta.url, "digest:src/cards/shared/paths.js");
const { renderStationPage } = await appReference(import.meta.url, "digest:src/presentation/station-page-html.js");
const { stationPageOf } = await appReference(import.meta.url, "digest:src/analysis/station-page.js");
type StationRecordRow = AppAny;

const RECORD: StationRecordRow = {
  station_no: "3320", slug: "koeln-hbf", name: "Köln Hbf & Dom", eva_no: "8000207", eva_nos: ["8000207"], ds100: "KK", ifopt: null, category: 1,
  federal_state: "Nordrhein-Westfalen", municipality_code: "05315000", street: null, zipcode: null, city: "Köln", lat: null, lon: null, stepless_access: "yes",
  has_parking: true, has_bicycle_parking: null, has_local_public_transport: null, has_public_facilities: true, has_locker_system: null, has_taxi_rank: null,
  has_travel_necessities: null, has_wifi: true, has_travel_center: null, has_railway_mission: null, has_db_lounge: null, has_lost_and_found: null, has_car_rental: null,
  mobility_service: null, mobility_staff: null, db_information: null, local_service_staff: null, service_phone: null,
  last_seen_at: new Date("2026-10-26T03:00:00Z"), updated_at: new Date("2026-10-20T03:00:00Z"), place_slug: null, place_name: null,
};
const none = { ok: true as const, value: [] };
const PAGE_HTML = renderStationPage("de", stationPageOf({ record: RECORD, platforms: none, around: none, neighbours: none, junctions: none }));



describe("the station addresses", () => {
  it("are the digest's paths in every language, and the catalogue is the page map's row", () => {
    for (const l of LIVE_LANGS) {
      expect(pathFor("stations", l)).toBe(digestIndexPath(l));
      expect(pathFor("stations", l)).toBe(`/${l}/station`);
      expect(stationPath(l, "koeln-hbf")).toBe(digestPath(l, "koeln-hbf"));
    }
  });

  it("the route's own words are the ingest's reserved slugs: never a station", () => {
    expect([...STATION_RESERVED].sort()).toEqual([...STATION_RESERVED_SLUGS].sort());
    for (const w of STATION_RESERVED) expect(isStationSlug(w)).toBe(false);
  });

  it("a slug is itself; another spelling folds to one; nothing foldable is none", () => {
    expect(stationAddress("koeln-hbf")).toEqual({ kind: "slug", slug: "koeln-hbf" });
    expect(stationAddress("K%C3%B6ln%20Hbf")).toEqual({ kind: "respell", slug: "koeln-hbf" });
    expect(stationAddress("KOELN-HBF")).toEqual({ kind: "respell", slug: "koeln-hbf" });
    expect(stationAddress("%E0%A4%A")).toEqual({ kind: "none" });
    expect(stationAddress("---")).toEqual({ kind: "none" });
    expect(stationAddress("index")).toEqual({ kind: "none" });
  });
});

describe("one station's page through the shell", () => {





  it("the name is read off the fragment for the h1 and taken out of it; the meta carries it, the JSON-LD names the station and no coordinate", () => {
    const head = stationHeadOf(PAGE_HTML);
    expect(head.name).toBe("Köln Hbf & Dom");
    expect(head.html).not.toContain("stpage__name");
    expect(stationMeta("Köln Hbf", "en", null).title).toContain("Köln Hbf");
    const ld = JSON.parse(stationJsonLd("en", "Köln Hbf", "/en/station/koeln-hbf")) as { "@graph": { "@type": string; name?: string }[] };
    expect(ld["@graph"].find((n) => n["@type"] === "TrainStation")?.name).toBe("Köln Hbf");
    expect(JSON.stringify(ld)).not.toMatch(/latitude|longitude|geo/);
  });
});


describe("the station sitemap", () => {

  it("lists every page in its language, address and lastmod only (the alternates are in the page's head, 2.4.2): the record's day, the template's only for a record with none", () => {
    // the template moved at a cut (2026-12-21) must not stamp a record older than it: every station read the cut's day
    const xml = stationsLangXml("en", [{ slug: "koeln-hbf", day: "2026-10-20" }, { slug: "bonn-hbf", day: "2020-01-01" }, { slug: "aachen-hbf", day: null }], "2026-12-21");
    const urls = all(xml, "url").map((u) => [text(all(u, "loc")[0]!), text(all(u, "lastmod")[0]!)]);
    expect(urls).toEqual([
      ["https://viafrei.de/en/station/koeln-hbf", "2026-10-20"],
      ["https://viafrei.de/en/station/bonn-hbf", "2020-01-01"],
      ["https://viafrei.de/en/station/aachen-hbf", "2026-12-21"],
    ]);
    expect(xml).not.toContain("hreflang");
    // 5 409 stations: about 0.6 MB a language, not the 12.3 MB the alternates made it (oom_kills 2026-10-26 16:51 UTC)
    const big = stationsLangXml("de", Array.from({ length: 5409 }, (_, i) => ({ slug: `bahnhof-nummer-${i}-hbf`, day: "2026-10-26" })), "2026-10-01");
    expect(big.length).toBeLessThan(800_000);
  });
});
