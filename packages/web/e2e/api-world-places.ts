/**
 * The browser suites' places over the API stand-in (`api-world.ts`): the old stub digest's (`stub-digest.ts`, in git
 * until 6d7394b) place answers turned into the contract's shape. Its catalogue places were themselves, each at the
 * fixture's point for the town (`real-towns.ts`); any other point was "Teststadt"; the district a person picks from
 * the search was Wehlheiden in Kassel, at the point its pick named. Köln stays the recorded answers' (the unit mock's).
 */
import { POPULAR_PLACES } from "../src/site/places.js";
import { slugify } from "../src/site/slug.js";
import { UNRECORDED } from "../test/api-mock.js";
import { MAP_TOWNS } from "./real-towns.js";

type Point = { readonly lat: number; readonly lon: number };
type Gemeinde = { readonly name: string; readonly slug: string; readonly code: string; readonly at: Point };

const metres = (a: Point, b: Point): number => {
  const rad = Math.PI / 180;
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  return Math.sqrt(x * x + ((b.lat - a.lat) * rad) ** 2) * 6_371_008.8;
};

/** The catalogue's places (the popular ones and Nürnberg, `api-world.ts`' PLACE_ENTRIES), each at the fixture's town point. */
const PLACES: readonly Gemeinde[] = [...POPULAR_PLACES, { ags: "09564000", name: "Nürnberg" }].map((p) => {
  const town = MAP_TOWNS.find((t) => t.name === p.name);
  if (town === undefined) throw new Error(`real-towns.ts holds no point for ${p.name}`);
  return { name: p.name, slug: slugify(p.name), code: p.ags, at: { lat: town.lat, lon: town.lon } };
});
/**
 * The towns a Land page links (`getStateFacts`' `cities`, the synthetic answers of `test/fixtures/api-unrecorded.json`),
 * each a place of the world at the fixture's point for the town, as on prod every one of them is a place page. Without
 * them the world contradicted itself: the Land page named Duisburg, Bochum, Wuppertal, Bielefeld and Münster, and the
 * place read answered them 404 (web 0.15.4's release run: the crawl reached them through the home's Land links).
 */
const STATE_CITIES: readonly Gemeinde[] = Object.values(UNRECORDED.answers["getStateFacts"] ?? {})
  .flatMap((a) => {
    const v = a.value as { readonly data?: { readonly cities?: readonly { readonly ags?: unknown; readonly name?: unknown; readonly slug?: unknown }[] } };
    return v.data?.cities ?? [];
  })
  .flatMap((c) => {
    if (typeof c.name !== "string" || typeof c.slug !== "string" || typeof c.ags !== "string" || PLACES.some((p) => p.slug === c.slug)) return [];
    const town = MAP_TOWNS.find((t) => t.name === c.name);
    if (town === undefined) throw new Error(`real-towns.ts holds no point for ${c.name}, a town a Land page links`);
    return [{ name: c.name, slug: c.slug, code: c.ags, at: { lat: town.lat, lon: town.lon } }];
  })
  .filter((g, i, all) => all.findIndex((x) => x.slug === g.slug) === i);
/** The stub's name for any point that is no catalogue place, at the browser suites' emulated position. */
const TESTSTADT: Gemeinde = { name: "Teststadt", slug: "teststadt", code: "00000000", at: { lat: 52, lon: 9 } };
const KOELN = "koeln";
/** A point inside this of a place's point is that place's (a Großstadt's reach). */
const TOWN_REACH_M = 15_000;
/** Köln's recorded answers serve every point this near it (the unit mock's place). */
const KOELN_REACH_M = 30_000;

/** The district the search offers for "wehl…" (`location.test.ts`' key) at its pick's point (`pt:51.3105,9.4575`). */
const WEHLHEIDEN = {
  id: "2891122",
  name: "Wehlheiden",
  kind: "locality",
  location: { lat: 51.3105, lon: 9.4575 },
  sourceFamily: "geonames",
  districtCode: null,
  geonameId: 2891122,
  partOf: "Kassel",
};

/** GET /v1/places/{slug}/overview: a catalogue place's (or Teststadt's) own name and point; 404 for a slug the API knows not; Köln's the mock's. */
export function placeOverview(slug: string): { readonly status: 404 } | { readonly place: Record<string, unknown> } | undefined {
  if (slug === KOELN) return undefined;
  const g = [...PLACES, TESTSTADT, KEHL, WEIL_AM_RHEIN, KITZINGEN, BONN, ...KOELN_NEIGHBOURS, ...STATE_CITIES].find((p) => p.slug === slug);
  if (g === undefined) return { status: 404 };
  return { place: { id: g.code, name: g.name, kind: "municipality", location: g.at, sourceFamily: "geonames" } };
}

/**
 * #1070: the world's border town, Kehl, the nearest German town to Strasbourg (the browser suites' border position),
 * a Gemeinde with its own page.
 */
const KEHL: Gemeinde = { name: "Kehl", slug: "kehl", code: "08317057", at: { lat: 48.5728, lon: 7.8156 } };
/** #1070: the nearest German town to Basel (the page-weight gate's border address, `test/fixtures/geoip-fixture.csv`). */
const WEIL_AM_RHEIN: Gemeinde = { name: "Weil am Rhein", slug: "weil-am-rhein", code: "08336091", at: { lat: 47.5947, lon: 7.6106 } };
/** #1188: Kitzingen, the town of the Autohof (`api-world-energy.ts`), a Gemeinde at the Autohof's point. */
const KITZINGEN: Gemeinde = { name: "Kitzingen", slug: "kitzingen", code: "09675139", at: { lat: 49.7425, lon: 10.1467 } };
/** Köln's neighbours the recorded answers link by slug (listNeighbouringPlaces' Leverkusen, Hürth and Frechen), at their points. */
/** Bonn, whose Hbf the station suites open: the API describes a point by its Gemeinde, a catalogue place or not. */
const BONN: Gemeinde = { name: "Bonn", slug: "bonn", code: "05314000", at: { lat: 50.737, lon: 7.098 } };
/** The one town whose place page carries the surroundings blocks (`api-world-city.ts`). */
export const CITY_TOWN: Gemeinde = BONN;
export const KOELN_NEIGHBOURS: readonly Gemeinde[] = [
  { name: "Leverkusen", slug: "leverkusen", code: "05316000", at: { lat: 51.03245, lon: 6.98432 } },
  { name: "Hürth", slug: "huerth", code: "05362028", at: { lat: 50.86948, lon: 6.864 } },
  { name: "Frechen", slug: "frechen", code: "05362016", at: { lat: 50.90971, lon: 6.81232 } },
];
/**
 * The foreign positions inside Germany's box the world knows, each with its reach and the motorway border crossings
 * near it its location code list holds (`borderCrossings`): Strasbourg across the Rhine from Kehl (the browser suites'
 * border position), and Basel beside Weil am Rhein (the page-weight gate's, `scripts/budget.ts` RUNGS).
 */
const FOREIGN: readonly { readonly at: Point; readonly crossings: readonly { readonly road: string; readonly name: string; readonly distanceM: number }[] }[] = [
  { at: { lat: 48.5734, lon: 7.7521 }, crossings: [{ road: "A5", name: "", distanceM: 12_400 }] },
  { at: { lat: 47.5596, lon: 7.5886 }, crossings: [{ road: "A5", name: "", distanceM: 4_300 }] },
];
const FOREIGN_REACH_M = 3_000;
/** The farthest a foreign point's nearest German Gemeinde is named, as `describeLocation`'s `borderGemeinde` (30 km). */
const BORDER_GEMEINDE_M = 30_000;
/** A point this near Kehl's or Kitzingen's own point is that town's. */
const PLANTED_REACH_M = 3_000;
/** Germany's box: a point outside it lies outside Germany. */
const BOX = { south: 47.27, north: 55.06, west: 5.87, east: 15.04 };
/** The farthest a foreign point's nearest German municipality is named, as `describeLocation`'s `municipality` (50 km). */
const MUNICIPALITY_REACH_M = 50_000;

/**
 * GET /v1/location's facts for a point outside Germany (Strasbourg, Basel, or anything outside Germany's box), as
 * viafrei-api answers one (#1070): it may lie outside Germany, no Gemeinde is named, and the nearest German municipality
 * within its reach (Kehl from Strasbourg, Weil am Rhein from Basel; none from Paris or Reykjavik) is, as `municipality`
 * and, within 30 km, as Release B's `borderGemeinde`; asked with `include=border_crossings`, the motorway crossings
 * near it (the A5 at both; none elsewhere). Undefined for a point in Germany.
 */
export function locationOutside(at: string | null, include: string | null = null): Record<string, unknown> | undefined {
  const [lat, lon] = (at ?? "").split(",").map(Number);
  if (lat === undefined || lon === undefined || Number.isNaN(lat) || Number.isNaN(lon)) return undefined;
  const here = { lat, lon };
  const outBox = lat < BOX.south || lat > BOX.north || lon < BOX.west || lon > BOX.east;
  const foreign = FOREIGN.find((f) => metres(here, f.at) <= FOREIGN_REACH_M);
  if (!outBox && foreign === undefined) return undefined;
  const near = [...PLACES, KEHL, WEIL_AM_RHEIN].map((p) => ({ p, m: metres(here, p.at) })).sort((a, b) => a.m - b.m)[0];
  const municipality = near === undefined || near.m > MUNICIPALITY_REACH_M ? null : { id: near.p.code, name: near.p.name, location: near.p.at, distanceM: Math.round(near.m / 100) * 100, sourceFamily: "bkg_gvisys" };
  const borderGemeinde = near === undefined || near.m > BORDER_GEMEINDE_M ? null : { name: near.p.name, code: near.p.code, slug: near.p.slug, location: near.p.at, distanceM: Math.round(near.m / 100) * 100, sourceFamily: "bkg_gvisys" };
  const asked = (include ?? "").split(",").includes("border_crossings");
  const crossings = asked ? { borderCrossings: (foreign?.crossings ?? []).map((c) => ({ ...c })) } : {};
  return { gemeinde: null, mayLieOutsideGermany: true, municipality, borderGemeinde, ...crossings };
}

/** GET /v1/location: the Gemeinde a point lies in — a catalogue place inside its reach, Köln near Köln (over its recorded answer), else Teststadt. */
export function locationGemeinde(at: string | null): Record<string, unknown> | undefined {
  const [lat, lon] = (at ?? "").split(",").map(Number);
  if (lat === undefined || lon === undefined || Number.isNaN(lat) || Number.isNaN(lon)) return undefined;
  const here = { lat, lon };
  if (metres(here, KITZINGEN.at) <= PLANTED_REACH_M) return { name: KITZINGEN.name, slug: KITZINGEN.slug, code: KITZINGEN.code, inside: true, kreis: "Kitzingen", bezirk: "Unterfranken", sourceFamily: "bkg_gvisys" };
  if (metres(here, KEHL.at) <= PLANTED_REACH_M) return { name: KEHL.name, slug: KEHL.slug, code: KEHL.code, inside: true, kreis: "Ortenaukreis", bezirk: "Freiburg", sourceFamily: "bkg_gvisys" };
  if (metres(here, WEIL_AM_RHEIN.at) <= PLANTED_REACH_M) return { name: WEIL_AM_RHEIN.name, slug: WEIL_AM_RHEIN.slug, code: WEIL_AM_RHEIN.code, inside: true, kreis: "Lörrach", bezirk: "Freiburg", sourceFamily: "bkg_gvisys" };
  const near = [...PLACES, BONN].map((p) => ({ p, m: metres(here, p.at) })).sort((a, b) => a.m - b.m)[0];
  const koeln = PLACES.find((p) => p.slug === KOELN)!;
  // near Köln the recorded answer, its Gemeinde with the page's slug the contract requires (recorded before the field);
  // a catalogue town nearer than Köln (Bonn, 25 km off) is its own
  const ownTown = near !== undefined && near.p.slug !== KOELN && near.m <= TOWN_REACH_M;
  if (!ownTown && metres(here, koeln.at) <= KOELN_REACH_M) return { name: "Köln", code: "05315000", inside: true, kreis: "Köln", bezirk: "Köln", sourceFamily: "bkg_gvisys", slug: KOELN };
  const g = near !== undefined && near.m <= TOWN_REACH_M ? near.p : TESTSTADT;
  return { name: g.name, slug: g.slug, code: g.code, inside: true, kreis: g.name, bezirk: null, sourceFamily: "bkg_gvisys" };
}

/** The postcode the search offers for "34121" (`location.test.ts`' area), its point in Kassel-Wehlheiden. */
const POSTCODE_34121 = { id: "postcode:34121", name: "Kassel", kind: "postcode", location: WEHLHEIDEN.location, sourceFamily: "osm", districtCode: null, postcode: "34121" };

/** The stadium the search offers for "Allianz Arena" (the owner's POI example, 2026-10-28), as `listPois` and `getPoi` answer it. */
const ALLIANZ_ARENA = {
  id: 418230,
  name: "Allianz Arena",
  category: "leisure",
  kind: "stadium",
  brand: null,
  operator: "Allianz Arena München Stadion GmbH",
  street: "Werner-Heisenberg-Allee",
  number: "25",
  postcode: "80939",
  place: "München",
  location: { lat: 48.218777, lon: 11.624748 },
  distanceM: null,
  dataAsOf: "2026-10-27",
  sourceFamily: "osm",
};

/** GET /v1/pois by name: the stadium for its name; undefined otherwise (the mock's). */
export function poisList(q: URLSearchParams): readonly Record<string, unknown>[] | undefined {
  if (/^\d+$/u.test((q.get("name") ?? "").trim())) return [];
  return (q.get("name") ?? "").trim().toLowerCase() === ALLIANZ_ARENA.name.toLowerCase() ? [ALLIANZ_ARENA] : undefined;
}

/** GET /v1/pois/{poiId}: the stadium by its id, with the town it lies in; undefined otherwise (the mock's). */
export function poiPicked(id: string): Record<string, unknown> | undefined {
  return id === String(ALLIANZ_ARENA.id) ? { ...ALLIANZ_ARENA, town: ALLIANZ_ARENA.place } : undefined;
}

/**
 * GET /v1/addresses for a typed Kassel street: the nearest number it knows, 99, whatever number was typed (the
 * recorded street has no 100); undefined otherwise (the mock's).
 */
export function addressesList(q: URLSearchParams): { readonly addresses: readonly Record<string, unknown>[] } | undefined {
  // a postcode alone names no street
  if (/^\d{5}$/u.test((q.get("q") ?? "").trim())) return { addresses: [] };
  if (!/^wilhelmshöher allee\b/iu.test((q.get("q") ?? "").trim())) return undefined;
  const at = { lat: 51.31262, lon: 9.46011 };
  return {
    addresses: [
      {
        street: "Wilhelmshöher Allee",
        number: "99",
        postcode: "34121",
        place: "Kassel",
        land: "hessen",
        location: at,
        dataAsOf: "2026-10-27",
        sourceFamily: "osm",
        osmType: "node",
        mergedFrom: { count: 1, spreadM: 0, points: [{ osmType: "node", location: at, distanceM: 0 }] },
        fromFirstM: null,
        objects: [],
      },
    ],
  };
}

/** GET /v1/places for the district: by its key (`geoname_id`), or a locality search its name begins with; the postcode 34121; undefined otherwise (the mock's). */
export function placesList(q: URLSearchParams): readonly Record<string, unknown>[] | undefined {
  if (q.get("geoname_id") === WEHLHEIDEN.id) return [WEHLHEIDEN];
  if (q.get("kind") === "postcode") return (q.get("q") ?? "").trim() === POSTCODE_34121.postcode ? [POSTCODE_34121] : [];
  const text = (q.get("q") ?? "").trim().toLowerCase();
  // a town search no Gemeinde of the world begins with finds none (the mock answers Köln to any words)
  if (q.get("kind") === "municipality" && !["köln", "koeln", "cologne", ...PLACES.map((p) => p.name.toLowerCase())].some((n) => n.startsWith(text) || text.startsWith(n))) return [];
  if (q.get("kind") === "locality" && text.length > 0 && WEHLHEIDEN.name.toLowerCase().startsWith(text)) return [WEHLHEIDEN];
  return undefined;
}

/** Every places request the world answers, for the contract test (`only`: the field a merged answer sets). */
export const PLACES_REQUESTS: readonly { readonly template: string; readonly url: string; readonly only?: string }[] = [
  { template: "/v1/places/{placeId}/overview", url: "/v1/places/berlin/overview", only: "place" },
  { template: "/v1/places/{placeId}/overview", url: "/v1/places/teststadt/overview", only: "place" },
  { template: "/v1/location", url: "/v1/location?at=52,9", only: "gemeinde" },
  { template: "/v1/location", url: "/v1/location?at=48.14,11.58", only: "gemeinde" },
  { template: "/v1/location", url: "/v1/location?at=50.94,6.96", only: "gemeinde" },
  { template: "/v1/location", url: "/v1/location?at=48.57280,7.81560", only: "gemeinde" },
  { template: "/v1/location", url: "/v1/location?at=48.57340,7.75210", only: "municipality" },
  { template: "/v1/location", url: "/v1/location?at=48.57340,7.75210", only: "mayLieOutsideGermany" },
  { template: "/v1/location", url: "/v1/location?at=48.57340,7.75210", only: "gemeinde" },
  { template: "/v1/location", url: "/v1/location?at=49.74250,10.14670", only: "gemeinde" },
  { template: "/v1/location", url: "/v1/location?at=48.85660,2.35220", only: "municipality" },
  { template: "/v1/location", url: "/v1/location?at=48.57340,7.75210", only: "borderGemeinde" },
  { template: "/v1/location", url: "/v1/location?at=47.55960,7.58860", only: "borderGemeinde" },
  { template: "/v1/location", url: "/v1/location?at=47.55960,7.58860&include=border_crossings", only: "borderCrossings" },
  { template: "/v1/location", url: "/v1/location?at=47.59470,7.61060", only: "gemeinde" },
  { template: "/v1/places/{placeId}/overview", url: "/v1/places/weil-am-rhein/overview", only: "place" },
  { template: "/v1/location", url: "/v1/location?at=48.57340,7.75210&include=border_crossings", only: "borderCrossings" },
  { template: "/v1/places", url: "/v1/places?geoname_id=2891122&limit=1" },
  { template: "/v1/places", url: "/v1/places?q=wehl&kind=locality&limit=5" },
  { template: "/v1/places", url: "/v1/places?q=34121&kind=postcode&limit=1" },
  { template: "/v1/pois", url: "/v1/pois?name=Allianz%20Arena&limit=3" },
  { template: "/v1/pois", url: "/v1/pois?name=34121&limit=3" },
  { template: "/v1/places", url: "/v1/places?q=34121&kind=municipality&limit=8" },
  { template: "/v1/places", url: "/v1/places?q=wehl&kind=municipality&limit=8" },
  { template: "/v1/addresses", url: "/v1/addresses?q=34121&limit=3" },
  { template: "/v1/pois/{poiId}", url: "/v1/pois/418230" },
  { template: "/v1/addresses", url: "/v1/addresses?q=Wilhelmsh%C3%B6her%20Allee%20100%2C%20Kassel&limit=3" },
];
