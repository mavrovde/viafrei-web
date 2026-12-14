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
import { MOTORWAY_PROFILE_CARDS, PARKING_CARD_CAPS, setMotorwayScale } from "../e2e/api-world-motorway.js";
import { OSM_PARKING_SHOWN, PARKING_SHOWN } from "../src/blocks/motorway-layers.js";
import { FUEL_BOARD_PER_LAND } from "../src/blocks/fuel-board.js";

type Schema = Readonly<Record<string, unknown>>;
const spec = JSON.parse(readFileSync(new URL("./fixtures/api-openapi.json", import.meta.url), "utf8")) as {
  readonly paths: Readonly<Record<string, { readonly get?: { readonly responses: Readonly<Record<string, { readonly content?: Readonly<Record<string, { readonly schema?: Schema }>> }>> } }>>;
  readonly components: { readonly schemas: Readonly<Record<string, Schema>> };
};

/** The keywords the validator reads, and those that only describe. */
const READ = new Set(["$ref", "type", "properties", "required", "additionalProperties", "items", "enum", "minimum", "maximum", "minItems", "maxItems", "format", "pattern"]);
const DESCRIBE = new Set(["description", "examples", "title", "deprecated", "x-proposed", "x-release"]);
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const typeOf = (v: unknown): string => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v === "number" ? (Number.isInteger(v) ? "integer" : "number") : typeof v);

/** The paths in `v` where it breaks `s`; empty when it conforms. */
export function violations(v: unknown, s: Schema, at = "$"): string[] {
  const out: string[] = [];
  for (const k of Object.keys(s)) if (!READ.has(k) && !DESCRIBE.has(k) && !k.startsWith("x-")) out.push(`${at}: the schema keyword ${k} is not read`);
  if (typeof s["$ref"] === "string") {
    const name = s["$ref"].replace("#/components/schemas/", "");
    const target = spec.components.schemas[name];
    return target === undefined ? [...out, `${at}: no schema ${name}`] : [...out, ...violations(v, target, at)];
  }
  const t = typeOf(v);
  if (s["type"] !== undefined) {
    const types = (Array.isArray(s["type"]) ? s["type"] : [s["type"]]) as string[];
    if (!types.includes(t) && !(t === "integer" && types.includes("number"))) return [...out, `${at}: ${t}, not ${types.join("|")}`];
  }
  if (Array.isArray(s["enum"]) && !s["enum"].includes(v)) out.push(`${at}: ${JSON.stringify(v)} is not one of the enum`);
  if (typeof v === "number") {
    if (typeof s["minimum"] === "number" && v < s["minimum"]) out.push(`${at}: below ${String(s["minimum"])}`);
    if (typeof s["maximum"] === "number" && v > s["maximum"]) out.push(`${at}: above ${String(s["maximum"])}`);
    if (s["format"] === "int64" && !Number.isInteger(v)) out.push(`${at}: not an integer`);
  }
  if (typeof v === "string" && s["format"] === "date-time" && !DATE_TIME.test(v)) out.push(`${at}: not a date-time`);
  if (typeof v === "string" && s["format"] === "date" && !DATE.test(v)) out.push(`${at}: not a date`);
  if (typeof v === "string" && typeof s["pattern"] === "string" && !new RegExp(s["pattern"], "u").test(v)) out.push(`${at}: does not match ${s["pattern"]}`);
  if (t === "array" && typeof s["maxItems"] === "number" && (v as unknown[]).length > s["maxItems"]) out.push(`${at}: more than ${String(s["maxItems"])} items`);
  if (t === "array" && typeof s["minItems"] === "number" && (v as unknown[]).length < s["minItems"]) out.push(`${at}: fewer than ${String(s["minItems"])} items`);
  if (t === "array" && s["items"] !== undefined) (v as unknown[]).forEach((x, i) => out.push(...violations(x, s["items"] as Schema, `${at}[${String(i)}]`)));
  if (t === "object") {
    const o = v as Record<string, unknown>;
    const props = (s["properties"] ?? {}) as Readonly<Record<string, Schema>>;
    for (const r of (s["required"] ?? []) as string[]) if (!(r in o)) out.push(`${at}.${r}: required, absent`);
    for (const [k, x] of Object.entries(o)) {
      const p = props[k];
      if (p !== undefined) out.push(...violations(x, p, `${at}.${k}`));
      else if (s["additionalProperties"] === false) out.push(`${at}.${k}: not in the schema`);
      else if (typeof s["additionalProperties"] === "object") out.push(...violations(x, s["additionalProperties"] as Schema, `${at}.${k}`));
    }
  }
  return out;
}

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
  it("the parking card's caps the world mirrors are the site's own", () => {
    expect(PARKING_CARD_CAPS).toEqual({ listed: PARKING_SHOWN, osm: OSM_PARKING_SHOWN });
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
