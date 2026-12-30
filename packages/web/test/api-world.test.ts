/**
 * The browser suites' world (`e2e/api-world.ts`) answers in the contract's shape: every keyed request, asked through
 * the stand-in the suites run over, gives a body that validates against its operation's 200 schema in
 * `fixtures/api-openapi.json` (the mock's frame with the world's `data` and `meta.page`), and answers what it keys.
 * The validator reads the keywords the contract uses (`$ref`, `type`, `properties`, `required`,
 * `additionalProperties`, `items`, `minItems`, `maxItems`, `enum`, `minimum`, `maximum`, and the formats `int64`, `date-time`, `date`);
 * a keyword it does not read fails the test, so the check never passes on a schema it skipped.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApiStandIn, type ApiStandIn } from "../e2e/api-stand-in.js";
import { WORLD_REQUESTS } from "../e2e/api-world.js";
import { liveFamily } from "../e2e/api-world-facts.js";
import { germanNote } from "../e2e/api-world-german.js";
import { MOTORWAY_PROFILE_CARDS, setMotorwayScale } from "../e2e/api-world-motorway.js";
import { FUEL_BOARD_PER_LAND } from "../src/features/fuel-board/rules.js";
import { PROPOSED_FIELDS } from "./api-mock.js";
import { violationsOf, type Schema } from "./schema-violations.js";

const spec = JSON.parse(readFileSync(new URL("./fixtures/api-openapi.json", import.meta.url), "utf8")) as {
  readonly paths: Readonly<Record<string, { readonly get?: { readonly responses: Readonly<Record<string, { readonly content?: Readonly<Record<string, { readonly schema?: Schema }>> }>> } }>>;
  readonly components: { readonly schemas: Readonly<Record<string, Schema>> };
};

// a field the site proposes for a released schema, and the world answers already, has the proposal's own schema
for (const [name, f] of Object.entries(PROPOSED_FIELDS)) {
  const [schema = "", field = "", ...deeper] = name.split(".");
  const properties = spec.components.schemas[schema]?.["properties"] as Record<string, Schema> | undefined;
  if (deeper.length === 0 && properties !== undefined) properties[field] = (f as unknown as { readonly schema: Schema }).schema;
}

// a fact of a place the coming contract alone states, and the world answers already, has that contract's schema; absent it is no violation
const NEXT = (JSON.parse(readFileSync(new URL("./fixtures/api-next-schemas.json", import.meta.url), "utf8")) as { readonly schemas: Readonly<Record<string, Schema>> }).schemas;
const schemas = spec.components.schemas as Record<string, Schema>;
for (const [name, s] of Object.entries(NEXT)) {
  const held = schemas[name]?.["properties"] as Record<string, Schema> | undefined;
  if (held === undefined) schemas[name] = s;
  else for (const [field, x] of Object.entries((s["properties"] ?? {}) as Readonly<Record<string, Schema>>)) held[field] ??= x;
}

const violations = (v: unknown, schema: Schema, at = "$"): string[] => violationsOf(v, schema, spec.components.schemas, at);

let api: ApiStandIn;
beforeAll(async () => {
  api = await startApiStandIn();
});
afterAll(async () => {
  await api.close();
});

describe("the browser suites' world answers in the contract's shape", () => {
  it("keys at least one request (never passes on nothing)", () => {
    expect(WORLD_REQUESTS.length).toBeGreaterThan(0);
  });
  it.each(WORLD_REQUESTS.map((r) => [r.url, r.template, ((r as { readonly only?: string }).only ?? null)] as const))("%s validates against %s's 200 schema", async (url, template, only) => {
    const schema = spec.paths[template]?.get?.responses["200"]?.content?.["application/json"]?.schema;
    expect(schema, `${template} has a 200 schema`).toBeDefined();
    const r = await fetch(api.url + url);
    expect(r.status).toBe(200);
    const body = (await r.json()) as { readonly data: Readonly<Record<string, unknown>> };
    // a merged answer: the world's own field of `data` (the rest is the mock's recording)
    const deref = (s: Schema | undefined): Schema | undefined => (typeof s?.["$ref"] === "string" ? spec.components.schemas[s["$ref"].replace("#/components/schemas/", "")] : s);
    const sub = only === null ? undefined : deref((deref(deref(schema)?.["properties"] as Schema | undefined)?.["data"] as Schema | undefined) as Schema | undefined);
    const field = sub === undefined ? undefined : (sub["properties"] as Readonly<Record<string, Schema>> | undefined)?.[only ?? ""];
    if (only !== null) expect(field, `${template}'s data has ${only}`).toBeDefined();
    const found = only === null ? violations(body, schema!) : violations(body.data[only], field!, `$.data.${only}`);
    expect(found, found.join("\n")).toEqual([]);
  });
  const whole = async (url: string, template: string): Promise<{ readonly found: readonly string[]; readonly data: unknown; readonly meta: Readonly<Record<string, unknown>> }> => {
    const body = (await (await fetch(api.url + url)).json()) as { readonly data: unknown; readonly meta: Readonly<Record<string, unknown>> };
    return { found: violations(body, spec.paths[template]!.get!.responses["200"]!.content!["application/json"]!.schema!), data: body.data, meta: body.meta };
  };
  it.each(["de", "en"])("the source list, whole, with the legal details of every row (%s)", async (lang) => {
    const { found, data } = await whole(`/v1/sources?lang=${lang}`, "/v1/sources");
    expect(found, found.slice(0, 20).join("\n")).toEqual([]);
    const rows = data as { readonly family: string; readonly conditions: readonly { readonly kind: string; readonly textLanguage: string | null }[]; readonly usage: Readonly<Record<string, unknown>> }[];
    expect(rows.length).toBeGreaterThan(300);
    const by = (f: string) => rows.find((r) => r.family === f)!;
    expect(by("autobahn").usage).toMatchObject({ role: "sweep", scope: "national", precedence: 0, motorwayOperator: true, plannedOnly: false });
    expect(by("traffic_berlin").usage).toMatchObject({ role: "source", scope: "land", precedence: 1000 });
    expect(by("roadworks_akd").usage).toMatchObject({ plannedOnly: true, motorwayOperator: false });
    // a source's notes are stated in both languages of the API, whichever is asked
    expect(new Set(by("dwd_road_catalogue").conditions.map((c) => c.textLanguage))).toEqual(new Set(["de", "en"]));
  });
  it("a Land's road rows state how far their source reaches; what the recorded rows lack since earlier releases is known", async () => {
    const { found, data } = await whole("/v1/states/05/road-conditions?lang=de", "/v1/states/{state}/road-conditions");
    // fields the contract took before 2.24.0 and the recording of an older API does not hold
    const OLDER = ["headlineBy", "jamEnd", "town", "autobahnList", "state", "notesByFamily"];
    expect(found.filter((x) => !OLDER.some((k) => x.endsWith(`.${k}: required, absent`)))).toEqual([]);
    const rows = (data as { readonly situations: readonly Readonly<Record<string, unknown>>[] }).situations;
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows.filter((x) => x["sourceFamily"] === "autobahn")) expect(r).toMatchObject({ scope: "national", precedence: 0, motorwayOperator: true, plannedOnly: false });
  });
  it("the country's summary, whose facilities are counts and no units", async () => {
    expect((await whole("/v1/germany", "/v1/germany")).found.filter((x) => x.includes("facilities"))).toEqual([]);
  });
  it("a live charging site credits the source of its own state and no other site's; one without a live state none", async () => {
    const { data, meta } = await whole("/v1/charging-options?at=50.93333,6.95&radius_m=5000&limit=5", "/v1/charging-options");
    const also = Object.fromEntries((data as { sourceFamily: string; alsoFamilies: string[] }[]).map((x) => [x.sourceFamily, x.alsoFamilies]));
    expect(also).toEqual({ afir_chargecloud_stat: ["afir_chargecloud_dyn"], bnetza_lsr: [], afir_enbw_stat: ["afir_enbw_dyn"] });
    expect((meta["attribution"] as { family: string }[]).map((a) => a.family)).toEqual(expect.arrayContaining(["afir_chargecloud_dyn", "afir_enbw_dyn"]));
    expect(liveFamily("afir_chargecloud_stat", ["afir_enbw_dyn", "ocpdb_chargecloud_dyn"])).toBe("ocpdb_chargecloud_dyn");
    expect(liveFamily("bnetza_lsr", ["afir_enbw_dyn"])).toBeUndefined();
  });
  it("the validator refuses what breaks a schema (it is no pass-through)", () => {
    const s = { type: "object", additionalProperties: false, required: ["a"], properties: { a: { type: "integer", format: "int64", minimum: 1 }, b: { type: ["string", "null"], format: "date-time" } } };
    expect(violations({ a: 1, b: null }, s)).toEqual([]);
    expect(violations({ a: 0, b: "yesterday", c: 1 }, s)).toEqual(["$.a: below 1", "$.b: not a date-time", "$.c: not in the schema"]);
    expect(violations({}, s)).toEqual(["$.a: required, absent"]);
    expect(violations(1, { oneOf: [] })).toEqual(["$: the schema keyword oneOf is not read"]);
    expect(violations("3412", { type: "string", pattern: "^\\d{5}$" })).toEqual(["$: does not match ^\\d{5}$"]);
    expect(violations([1], { type: "array", minItems: 2 })).toEqual(["$: fewer than 2 items"]);
  });
});

describe("the catalogues are the fixture's, whole, on one page", () => {
  it.each([
    ["stations", 5],
    ["places", 13],
    ["roads", 2],
    ["states", 16],
  ] as const)("%s: %i entries, total equal, cursor ended", async (kind, n) => {
    const b = (await (await fetch(`${api.url}/v1/catalogue/${kind}?limit=50000`)).json()) as { data: { kind: string; total: number; items: unknown[] }; meta: { page: { hasMore: boolean; nextCursor: string | null } } };
    expect(b.data.kind).toBe(kind);
    expect(b.data.items).toHaveLength(n);
    expect(b.data.total).toBe(n);
    expect(b.meta.page).toMatchObject({ hasMore: false, nextCursor: null });
  });
});

describe("#1070: the border positions the world knows", () => {
  type Loc = { readonly data: Readonly<Record<string, unknown>> };
  const read = async (q: string): Promise<Loc> => (await (await fetch(`${api.url}/v1/location?${q}`)).json()) as Loc;
  // the page-weight gate's border address is Basel (`test/fixtures/geoip-fixture.csv`, `scripts/budget.ts` RUNGS): a
  // world that answered it as a German Gemeinde rendered no "outside Germany" line, and the gate refused the home
  it("Basel lies outside Germany: no Gemeinde, its nearest German town Weil am Rhein, and the A5's crossing near it", async () => {
    const basel = await read("at=47.55960,7.58860&include=border_crossings");
    expect(basel.data["gemeinde"]).toBeNull();
    expect(basel.data["mayLieOutsideGermany"]).toBe(true);
    expect(basel.data["borderGemeinde"]).toMatchObject({ name: "Weil am Rhein", slug: "weil-am-rhein" });
    expect(basel.data["borderCrossings"]).toEqual([{ road: "A5", name: "", distanceM: 4_300 }]);
    // and the town's own point is that Gemeinde, inside Germany
    expect((await read("at=47.59470,7.61060")).data["gemeinde"]).toMatchObject({ name: "Weil am Rhein", slug: "weil-am-rhein", inside: true });
  });
  it("Strasbourg keeps Kehl and its own crossing", async () => {
    const s = await read("at=48.57340,7.75210&include=border_crossings");
    expect(s.data["borderGemeinde"]).toMatchObject({ name: "Kehl" });
    expect(s.data["borderCrossings"]).toEqual([{ road: "A5", name: "", distanceM: 12_400 }]);
  });
});

describe("#1064: the world at production scale (the page budget's), in the contract's shape and at production's counts", () => {
  type Body = { readonly data: unknown };
  const schemaOf = (template: string): Schema => spec.paths[template]!.get!.responses["200"]!.content!["application/json"]!.schema!;
  const read = async (url: string, template: string): Promise<Body> => {
    const r = await fetch(api.url + url);
    expect(r.status, url).toBe(200);
    const body = (await r.json()) as Body;
    const found = violations(body, schemaOf(template));
    expect(found, `${url}\n${found.join("\n")}`).toEqual([]);
    return body;
  };
  const n = (card: string): number => MOTORWAY_PROFILE_CARDS[card]!;
  beforeAll(() => setMotorwayScale(true));
  afterAll(() => setMotorwayScale(false));
  it.each(["A1", "A7"])("the %s: messages, detours, cameras, weather, road weather, car parks and towns as many as production's cards", async (road) => {
    const along = (await read(`/v1/motorways/${road}/along`, "/v1/motorways/{road}/along")).data as Record<string, { items: unknown[]; standing?: unknown[] }>;
    expect(along["messages"]!.items.length).toBe(n("messages"));
    expect(along["detours"]!.items.length + (along["detours"]!.standing ?? []).length).toBeGreaterThanOrEqual(n("detours"));
    expect(along["webcams"]!.items.length).toBe(n("cameras"));
    expect(((await read(`/v1/motorways/${road}/weather`, "/v1/motorways/{road}/weather")).data as { warnings: unknown[] }).warnings.length).toBe(n("weather"));
    expect(((await read(`/v1/motorways/${road}/road-weather`, "/v1/motorways/{road}/road-weather")).data as { stations: unknown[] }).stations.length).toBe(n("roadweather"));
    expect(((await read(`/v1/motorways/${road}/car-parks`, "/v1/motorways/{road}/car-parks")).data as { carParks: unknown[] }).carParks.length).toBeGreaterThan(0);
    expect(((await read(`/v1/motorways/${road}/places`, "/v1/motorways/{road}/places")).data as unknown[]).length).toBe(n("cities"));
    const c = (await read(`/v1/motorways/${road}/conditions`, "/v1/motorways/{road}/conditions")).data as { roadStatus: { items: { status: string; kind: string }[] }; situations: { kind: string }[] };
    expect(c.roadStatus.items.filter((i) => i.status === "planned").length).toBe(n("planned"));
    expect(c.roadStatus.items.filter((i) => i.status === "closed").length).toBe(n("closures"));
    expect(c.roadStatus.items.filter((i) => i.status === "current").length).toBe(n("roadworks"));
    expect(c.situations.filter((s) => s.kind === "jam").length).toBe(n("jams"));
    expect(((await read(`/v1/motorways/${road}/crossings`, "/v1/motorways/{road}/crossings")).data as unknown[]).length).toBeGreaterThanOrEqual(n("crossings"));
    await read(`/v1/motorways/${road}/parking-options`, "/v1/motorways/{road}/parking-options");
  });
  it("the fuel board: every Land with its stations (its data; the meta is the recorded frame the e2e board has too)", async () => {
    const r = await fetch(`${api.url}/v1/fuel/board`);
    expect(r.status).toBe(200);
    const deref = (x: Schema | undefined): Schema | undefined => (typeof x?.["$ref"] === "string" ? spec.components.schemas[x["$ref"].replace("#/components/schemas/", "")] : x);
    const dataSchema = deref((deref(schemaOf("/v1/fuel/board"))?.["properties"] as Readonly<Record<string, Schema>> | undefined)?.["data"]);
    expect(dataSchema).toBeDefined();
    const body = (await r.json()) as Body;
    const found = violations(body.data, dataSchema!, "$.data");
    expect(found, found.join("\n")).toEqual([]);
    const b = body.data as { lands: { stations: unknown[] }[] };
    expect(b.lands.map((l) => l.stations.length)).toEqual(b.lands.map(() => FUEL_BOARD_PER_LAND));
    expect(b.lands).toHaveLength(16);
  });
});

describe("the visual gate's worlds answer as the API does (v0.12.2's red shots)", () => {
  type Credited = { readonly meta: { readonly attribution: readonly { readonly family: string }[] } };
  const families = (b: Credited): readonly string[] => b.meta.attribution.map((a) => a.family);
  // the station index's "Bahnhöfe jetzt": the API credits the realtime, alert and lift families of its counts, never
  // only the stop's own timetable family (the world had credited `delfi_static` alone)
  it("the station board credits its realtime departures, its alerts and the lift families beside the stops' own", async () => {
    const b = (await (await fetch(`${api.url}/v1/affected-stations?limit=10`)).json()) as Credited & { readonly data: readonly { readonly slug: string; readonly families: readonly string[] }[] };
    expect(families(b)).toEqual(expect.arrayContaining(["delfi_static", "delfi_siri_et", "service_alerts_gtfsrt", "db_fasta"]));
    expect(b.data.map((r) => [r.slug, r.families[0]])).toEqual([["koeln-hbf", "delfi_static"], ["aachen-hbf", "delfi_static"]]);
    // a row names the families of the figures it counts: Köln's lift, Aachen's alert, neither the other's
    expect(b.data[0]?.families).toContain("db_fasta");
    expect(b.data[0]?.families).not.toContain("service_alerts_gtfsrt");
    expect(b.data[1]?.families).toContain("service_alerts_gtfsrt");
    expect(b.data[1]?.families).not.toContain("db_fasta");
  });
  // the A7's related map: the around answer carries the frame's towns and the other motorways (it had carried none)
  it("the around map's context holds the frame's towns, largest first by rank, and the other motorways cut to it", async () => {
    type Around = Credited & { readonly data: { readonly map: { readonly frame: { x: number; y: number; w: number; h: number }; readonly context: { readonly towns: readonly { name: string; x: number; y: number; pop: number }[]; readonly network: readonly { road: string; chains: readonly (readonly { x: number; y: number }[])[] }[] } } } };
    const b = (await (await fetch(`${api.url}/v1/motorways/A7/around?at=54.7551,9.4999&radius_m=25000`)).json()) as Around;
    const { frame, context } = b.data.map;
    expect(context.towns.length).toBeGreaterThan(0);
    for (const t of context.towns) expect(t.x >= frame.x && t.x <= frame.x + frame.w && t.y >= frame.y && t.y <= frame.y + frame.h).toBe(true);
    expect(context.towns.map((t) => t.pop)).toEqual(context.towns.map((_, i) => context.towns.length - i));
    const roads = context.network.map((n) => n.road);
    expect(roads).not.toContain("A7");
    expect(roads.length).toBeGreaterThan(0);
    expect([...roads].sort()).toEqual(roads);
    for (const n of context.network) for (const ch of n.chains) expect(ch.length).toBeGreaterThan(1);
    expect(families(b)).toEqual(expect.arrayContaining(["autobahn", "bast_lcl", "bkg_gvisys"]));
  });
});

describe("the equal world's stop boards in the contract's order (the Köln place's stations card)", () => {
  let equal: ApiStandIn;
  beforeAll(async () => {
    equal = await startApiStandIn({ equalData: true });
  });
  afterAll(async () => {
    await equal.close();
  });
  it("the nearest railway station first wherever it lies in the radius, then the nearest stops by distance", async () => {
    const b = (await (await fetch(`${equal.url}/v1/stop-boards?at=50.9413,6.9583&radius_m=5000&include=facilities,survey`)).json()) as { readonly data: { readonly stops: readonly { readonly name: string; readonly distanceM: number }[] } };
    const stops = b.data.stops;
    expect(stops.map((s) => s.name).slice(0, 3)).toEqual(["Köln Hbf", "Dom/Hbf", "Breslauer Platz/Hbf"]);
    expect(stops.length).toBeLessThanOrEqual(8);
    const rest = stops.slice(1).map((s) => s.distanceM);
    expect([...rest].sort((x, y) => x - y)).toEqual(rest);
  });
});

const LIST_NOTES = (JSON.parse(readFileSync(new URL("./fixtures/api-snapshots/listSources.json", import.meta.url), "utf8")) as { meta: { notesByFamily: Record<string, { condition: string[]; purpose: string[] }> } }).meta.notesByFamily;
describe("the source list's notes in German", () => {
  it("every recorded English note has the German the API sends; none reaches a German page in English", () => {
    const notes = Object.values(LIST_NOTES).flatMap((n) => [...n.condition, ...n.purpose]);
    expect(notes.length).toBeGreaterThan(10);
    // the fuel note is recorded in German: the register holds no other
    expect(notes.filter((n) => germanNote(n) === n).map((n) => n.slice(0, 40))).toEqual(["Hinweis zu den Kraftstoffpreisdaten (MTS"]);
  });
});
