/**
 * The browser suites' places over the API stand-in (`api-world.ts`): the old stub digest's (`stub-digest.ts`, in git
 * until 6d7394b) place answers turned into the contract's shape. Its catalogue places were themselves, each at the
 * fixture's point for the town (`real-towns.ts`); any other point was "Teststadt"; the district a person picks from
 * the search was Wehlheiden in Kassel, at the point its pick named. Köln stays the recorded answers' (the unit mock's).
 */
import { POPULAR_PLACES } from "../src/site/places.js";
import { slugify } from "../src/site/slug.js";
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
  const g = [...PLACES, TESTSTADT].find((p) => p.slug === slug);
  if (g === undefined) return { status: 404 };
  return { place: { id: g.code, name: g.name, kind: "municipality", location: g.at, sourceFamily: "geonames" } };
}

/** GET /v1/location: the Gemeinde a point lies in — a catalogue place inside its reach, Köln's recorded answer near Köln, else Teststadt. */
export function locationGemeinde(at: string | null): Record<string, unknown> | undefined {
  const [lat, lon] = (at ?? "").split(",").map(Number);
  if (lat === undefined || lon === undefined || Number.isNaN(lat) || Number.isNaN(lon)) return undefined;
  const here = { lat, lon };
  const near = PLACES.map((p) => ({ p, m: metres(here, p.at) })).sort((a, b) => a.m - b.m)[0];
  const koeln = PLACES.find((p) => p.slug === KOELN)!;
  if (metres(here, koeln.at) <= KOELN_REACH_M) return undefined;
  const g = near !== undefined && near.m <= TOWN_REACH_M ? near.p : TESTSTADT;
  return { name: g.name, slug: g.slug, code: g.code, inside: true, kreis: g.name, bezirk: null, sourceFamily: "bkg_gvisys" };
}

/** GET /v1/places for the district: by its key (`geoname_id`), or a locality search its name begins with; undefined otherwise (the mock's). */
export function placesList(q: URLSearchParams): readonly Record<string, unknown>[] | undefined {
  if (q.get("geoname_id") === WEHLHEIDEN.id) return [WEHLHEIDEN];
  const text = (q.get("q") ?? "").trim().toLowerCase();
  if (q.get("kind") === "locality" && text.length > 0 && WEHLHEIDEN.name.toLowerCase().startsWith(text)) return [WEHLHEIDEN];
  return undefined;
}

/** Every places request the world answers, for the contract test (`only`: the field a merged answer sets). */
export const PLACES_REQUESTS: readonly { readonly template: string; readonly url: string; readonly only?: string }[] = [
  { template: "/v1/places/{placeId}/overview", url: "/v1/places/berlin/overview", only: "place" },
  { template: "/v1/places/{placeId}/overview", url: "/v1/places/teststadt/overview", only: "place" },
  { template: "/v1/location", url: "/v1/location?at=52,9", only: "gemeinde" },
  { template: "/v1/location", url: "/v1/location?at=48.14,11.58", only: "gemeinde" },
  { template: "/v1/places", url: "/v1/places?geoname_id=2891122&limit=1" },
  { template: "/v1/places", url: "/v1/places?q=wehl&kind=locality&limit=5" },
];
