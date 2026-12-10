/**
 * The browser suites' world over the API stand-in (`api-stand-in.ts`): the answers the unit mock (`test/api-mock.ts`)
 * gives once per operation, keyed here by the operation's parameters, so a suite finds the world it was written for.
 * Every value is the digest fixture's (the browser harness before the site read viafrei-api alone, `real-digest.ts`
 * in git until 7bd6726), turned into the contract's shape: nothing here is invented, and nothing is production's.
 * A keyed answer replaces the mock's `data` (and `meta.page` where the operation pages); the mock's `meta` stays, so
 * the answer keeps the contract's frame. `test/api-world.test.ts` holds every keyed answer to `api-openapi.json`.
 */
import { NOW } from "./fixture-world.js";
import { POPULAR_PLACES } from "../src/site/places.js";
import { STATES } from "../src/site/states.js";
import { exitSlug, slugify } from "../src/site/slug.js";

/** A keyed answer: the body's `data`, and its `meta.page` when the operation pages. */
export type WorldAnswer = { readonly data: unknown; readonly page?: { readonly limit: number; readonly hasMore: boolean; readonly nextCursor: string | null } };

const ago = (m: number): string => new Date(NOW.getTime() - m * 60_000).toISOString();

/** A catalogue entry with every field the kind does not carry at null (CatalogueEntry). */
const entry = (slug: string, over: Partial<Record<"lastModified" | "name" | "town" | "land" | "municipalityCode" | "sourceFamily", string | null>> & { readonly category?: number | null } = {}) => ({
  slug,
  lastModified: null,
  name: null,
  town: null,
  category: null,
  land: null,
  municipalityCode: null,
  sourceFamily: null,
  odblDatabases: [] as string[],
  ...over,
});

/**
 * The station catalogue: the fixture's five station records (`STATION_PAGE_ROWS`, #1041/#1043/#1087), by slug —
 * Köln Hbf, Bonn Hbf and Aachen Hbf from the station register, U Hermannplatz and Neumarkt from the timetable's.
 */
const STATION_ENTRIES = [
  entry("aachen-hbf", { lastModified: "2026-10-01T03:00:00.000Z", name: "Aachen Hbf", town: "Aachen", category: 2, land: "Nordrhein-Westfalen", municipalityCode: "05334002", sourceFamily: "db_stada" }),
  entry("berlin-u-hermannplatz", { lastModified: "2026-10-01T03:00:00.000Z", name: "U Hermannplatz", town: "Berlin", land: "Berlin", municipalityCode: "11000000", sourceFamily: "delfi_static" }),
  entry("bonn-hbf", { lastModified: "2026-10-01T03:00:00.000Z", name: "Bonn Hbf", town: "Bonn", category: 2, land: "Nordrhein-Westfalen", municipalityCode: "05314000", sourceFamily: "db_stada" }),
  entry("koeln-hbf", { lastModified: "2026-10-01T03:00:00.000Z", name: "Köln Hbf", town: "Köln", category: 1, land: "Nordrhein-Westfalen", municipalityCode: "05315000", sourceFamily: "db_stada" }),
  entry("koeln-neumarkt", { lastModified: "2026-10-01T03:00:00.000Z", name: "Neumarkt", town: "Köln", land: "Nordrhein-Westfalen", municipalityCode: "05315000", sourceFamily: "delfi_static" }),
];

/** The place catalogue: the fixture's place pages (`setPlaceSlugs`): the popular places, then Nürnberg, largest first as listed. */
const PLACE_ENTRIES = [...POPULAR_PLACES, { ags: "09564000", name: "Nürnberg" }].map((p) => entry(slugify(p.name), { name: p.name, municipalityCode: p.ags }));

/** The road catalogue: the fixture's two road pages (`ROAD_ROWS`, #1027), each dated by its newest row's first sighting. */
const ROAD_ENTRIES = [entry("b51", { lastModified: ago(3 * 1440 - 5) }), entry("nw/l249", { lastModified: ago(3 * 1440 - 5) })];

/** The Land catalogue: the sixteen, in their official order. */
const STATE_ENTRIES = STATES.map((s) => entry(s.slug));

/** The fixture's motorway register (`MOTORWAY_REGISTER`), by number. */
export const MOTORWAY_REGISTER = ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9", "A10", "A34", "A57", "A61"] as const;
/** The A4's planted junctions (`A4_POINTS`, #901 D13), west to east: number and name. */
const A4_JUNCTIONS: readonly (readonly [string, string])[] = [["1", "Aachen-Laurensberg"], ["2", "Aachen"], ["3", "Eschweiler-West"], ["4", "Weisweiler"], ["5", "Düren"], ["6", "Kerpen"], ["7", "Frechen"], ["8", "Köln-Lövenich"]];
/**
 * A fixture road's junctions at the e2e scale (`motorwayPoints`): the A4 its planted course, the A34 none, the A7 320
 * points and every other 36, four of every nine a junction numbered by its place in the chain and named
 * `<stem>-<Nord|Süd|Ost|West|Mitte> <n>` (Musterstadt on the A7, Beispielort elsewhere).
 */
export function fixtureJunctions(road: string): readonly { readonly no: string; readonly name: string }[] {
  if (road === "A4") return A4_JUNCTIONS.map(([no, name]) => ({ no, name }));
  const n = road === "A7" ? 320 : road === "A34" ? 0 : 36;
  const stem = road === "A7" ? "Musterstadt" : "Beispielort";
  const out: { no: string; name: string }[] = [];
  for (let i = 0; i < n; i++) if ([0, 2, 4, 6].includes(i % 9)) out.push({ no: String(i + 1), name: `${stem}-${["Nord", "Süd", "Ost", "West", "Mitte"][i % 5]!} ${String(i + 1)}` });
  return out;
}
/** The exit catalogue: every fixture junction's page (`<motorway>/<exit segment>`), by motorway number, then in road order. */
const EXIT_ENTRIES = [...MOTORWAY_REGISTER]
  .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))
  .flatMap((road) => fixtureJunctions(road).map((j) => entry(`${road.toLowerCase()}/${exitSlug(j)}`)));

const CATALOGUES: Readonly<Record<string, readonly ReturnType<typeof entry>[]>> = {
  stations: STATION_ENTRIES,
  places: PLACE_ENTRIES,
  roads: ROAD_ENTRIES,
  states: STATE_ENTRIES,
  exits: EXIT_ENTRIES,
};

/** GET /v1/catalogue/{kind}: the kind's whole list on one page (the fixture's lists are far below any limit), the cursor ended. */
function catalogue(kind: string, q: URLSearchParams): WorldAnswer | undefined {
  const items = CATALOGUES[kind];
  if (items === undefined) return undefined;
  const limit = Number(q.get("limit") ?? "50000");
  return { data: { kind, total: items.length, items, odblOffer: null }, page: { limit, hasMore: false, nextCursor: null } };
}

/** The keyed answer for a request, or undefined to leave it to the mock. */
export function worldAnswer(path: string, q: URLSearchParams): WorldAnswer | undefined {
  const cat = /^\/v1\/catalogue\/([a-z]+)$/.exec(path);
  if (cat !== null) return catalogue(cat[1]!, q);
  return undefined;
}

/** Every keyed request the world answers, for the contract test: its operation's path template and a request. */
export const WORLD_REQUESTS: readonly { readonly template: string; readonly url: string }[] = Object.keys(CATALOGUES).map((k) => ({ template: "/v1/catalogue/{kind}", url: `/v1/catalogue/${k}?limit=50000` }));
