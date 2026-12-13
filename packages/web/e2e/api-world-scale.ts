/**
 * The world at production scale (#1064): the reads behind a heavy motorway's cards that the fixture's own rows do not
 * reach (`api-world-motorway.ts` scales those it holds), and the national fuel board's sixteen Länder, generated so the
 * page budget (`scripts/budget.ts`) weighs pages as full as production's. Each count is production's, read from the
 * budget's profile (`MOTORWAY_PROFILE_CARDS`, `test/fixtures/motorway-profile.json`) or the site's own figure
 * (the board's stations per Land, the most the recorded board's fullest Land holds); never typed here.
 *
 * Deterministic: the k-th row is a function of k and the road's own junctions alone. Each row is the contract's own
 * example row (`exampleOf`) with its identity, its words and its place replaced, so every answer keeps the
 * contract's shape (the world's contract test, `test/api-world.test.ts`, validates each). Names are invented; no
 * production row is copied.
 */
import { exampleOf } from "../test/api-mock.js";
import { exitsOf, MOTORWAY_PROFILE_CARDS } from "./api-world-motorway.js";

type Obj = Record<string, unknown>;
type Credited = { readonly data: Obj; readonly meta: { readonly attribution: readonly { readonly family: string }[] } };

/** The template's own keys, each taking `vals`' value where it names one: a generated row never carries a key the contract's example does not. */
const fit = (tpl: Obj, vals: Obj): Obj => Object.fromEntries(Object.keys(tpl).map((k) => [k, k in vals ? vals[k] : tpl[k]]));
const first = (rows: unknown, what: string): Obj => {
  const r = Array.isArray(rows) ? (rows[0] as Obj | undefined) : undefined;
  if (r === undefined) throw new Error(`api-world-scale: the contract's example holds no ${what} row`);
  return r;
};
const count = (card: string): number => {
  const n = MOTORWAY_PROFILE_CARDS[card];
  if (n === undefined) throw new Error(`api-world-scale: the motorway profile has no ${card} count`);
  return n;
};

/** The road's junctions, spread over its length: the k-th of n rows at the junction that far along. */
function junctionsOf(road: string): (k: number, n: number) => { readonly junction: Obj; readonly at: { readonly lat: number; readonly lon: number } } {
  const xs = exitsOf(road);
  if (xs.length === 0) throw new Error(`api-world-scale: ${road} has no junction`);
  return (k, n) => {
    const x = xs[Math.floor(((k + 0.5) * xs.length) / Math.max(1, n)) % xs.length]!;
    return { junction: { id: x.id, number: x.number, name: x.name, kind: x.kind, state: x.state, lat: x.lat, lon: x.lon }, at: { lat: x.lat + 0.002, lon: x.lon + 0.001 } };
  };
}

/** Every family the answers credit, once each, in order. */
const creditsOf = (...answers: readonly Credited[]): readonly unknown[] => {
  const rows = answers.flatMap((a) => a.meta.attribution);
  return rows.filter((a, k) => rows.findIndex((b) => b.family === a.family) === k);
};

/**
 * GET /v1/motorways/{road}/along at production scale: the police and Land messages, the signed detours near the road and
 * the road cameras, each as many as production's cards held; the standing detours and the borders stay the contract's.
 */
export function scaledAlong(road: string, borders: boolean): { readonly data: Obj; readonly attribution: readonly unknown[] } {
  const at = junctionsOf(road);
  const context = exampleOf<Credited>("listMotorwayAlong");
  const messages = exampleOf<Credited>("listMotorwayAlong", "messages");
  const cams = exampleOf<Credited>("listMotorwayAlong", "example");
  const m = messages.data["messages"] as Obj;
  const mTpl = first(m["items"], "message");
  const kinds = ["accident", "warning", "obstruction", "warning"] as const;
  const nM = count("messages");
  const items = Array.from({ length: nM }, (_, k) => {
    const p = at(k, nM);
    return fit(mTpl, { kind: kinds[k % kinds.length], detail: `Meldung ${String(k + 1)}: Fahrstreifen bei ${String(p.junction["name"])} eingeschränkt`, place: `${road} Richtung ${k % 2 === 0 ? "Nord" : "Süd"}`, location: p.at, junction: p.junction });
  });
  const d = context.data["detours"] as Obj;
  const dTpl = first(d["items"], "detour");
  const standing = Array.isArray(d["standing"]) ? d["standing"] : [];
  const nD = Math.max(0, count("detours") - standing.length);
  const near = Array.from({ length: nD }, (_, k) => {
    const p = at(k, nD);
    return fit(dTpl, { id: `scale-u${String(k + 1)}`, name: `U ${String(20 + k)}`, location: p.at, distanceM: 150 + ((k * 37) % 600), junction: p.junction });
  });
  const w = cams.data["webcams"] as Obj;
  const wTpl = first(w["items"], "camera");
  const nW = count("cameras");
  const webcams = Array.from({ length: nW }, (_, k) => {
    const p = at(k, nW);
    return fit(wTpl, { id: `scale-cam${String(k + 1)}`, label: `Autobahn ${String(p.junction["name"])}`, location: p.at, distanceM: 200 + ((k * 53) % 500), junction: p.junction });
  });
  const data: Obj = {
    messages: { ...m, items, detours: [] },
    detours: { ...d, items: near },
    webcams: { ...w, items: webcams },
    ...(borders ? {} : { borders: { outcome: "ok", items: [], borderLand: false } }),
  };
  // a road with no border crossing credits no border list
  const borderFamilies = new Set(borders ? [] : ((context.data["borders"] as Obj | null)?.["items"] as readonly Obj[] | undefined ?? []).map((b) => b["sourceFamily"]));
  return { data, attribution: creditsOf(context, messages, cams).filter((a) => !borderFamilies.has((a as Obj)["family"])) };
}

/** GET /v1/motorways/{road}/weather at production scale: the DWD's warnings on the road's stretches, as many as production's card held. */
export function scaledWeather(road: string): Obj {
  const at = junctionsOf(road);
  const ex = exampleOf<Credited>("listMotorwayWeatherWarnings");
  const tpl = first(ex.data["warnings"], "warning");
  const wTpl = tpl["warning"] as Obj;
  const sTpl = tpl["stretch"] as Obj;
  const hazards = [["frost", "FROST", "Amtliche WARNUNG vor FROST"], ["wind", "WINDBÖEN", "Amtliche WARNUNG vor WINDBÖEN"], ["fog", "NEBEL", "Amtliche WARNUNG vor NEBEL"], ["ice", "GLÄTTE", "Amtliche WARNUNG vor GLÄTTE"]] as const;
  const n = count("weather");
  const warnings = Array.from({ length: n }, (_, k) => {
    const [hazard, event, headline] = hazards[k % hazards.length]!;
    const a = at(k, n);
    const b = at(k + 1, n);
    const id = `dwd:SCALE-${event}-${String(k + 1)}`;
    return { ...tpl, warning: fit(wTpl, { id, identifier: id, hazard, event, headline, level: 1 + (k % 3), levelName: `Stufe ${String(1 + (k % 3))}` }), stretch: fit(sTpl, { from: a.junction, to: b.junction }), location: a.at };
  });
  return { road, warnings };
}

/** GET /v1/motorways/{road}/road-weather at production scale: the forecast at as many stations as production's card listed. */
export function scaledRoadWeather(road: string): Obj {
  const at = junctionsOf(road);
  const ex = exampleOf<Credited>("listMotorwayRoadWeather");
  const tpl = first(ex.data["stations"], "station");
  const n = count("roadweather");
  const stations = Array.from({ length: n }, (_, k) => {
    const p = at(k, n);
    return fit(tpl, { id: `SCALE-${String(4800 + k)}`, name: `Messfeld ${String(p.junction["name"])}`, segmentType: k % 4 === 0 ? 2 : 1, location: p.at, distanceM: 0, junction: p.junction });
  });
  return { road, stations };
}

/** GET /v1/motorways/{road}/car-parks at production scale: OpenStreetMap's car parks at the road's junctions, as many as the parking card's entries, so the card's OpenStreetMap share reaches its cap whatever the other shares hold. */
export function scaledCarParks(road: string): Obj {
  const at = junctionsOf(road);
  const ex = exampleOf<Credited>("listMotorwayCarParks");
  const tpl = first(ex.data["carParks"], "car park");
  const n = count("parking");
  const carParks = Array.from({ length: n }, (_, k) => {
    const p = at(k, n);
    return fit(tpl, { id: `way/${String(790_001 + k)}`, name: `Parkplatz ${String(p.junction["name"])}`, street: `Rastweg ${String(k + 1)}`, houseNumber: null, location: p.at, distanceM: 120 + ((k * 41) % 700), junction: p.junction });
  });
  return { road, carParks };
}

/**
 * GET /v1/motorways/{road}/places at production scale: the towns at the road's exits, as many as production's cities card
 * named; the big and middle towns first, as the API ranks them. `own` (the A1's Köln) leads, kept as the journey reads it.
 */
export function scaledPlaces(road: string, own: readonly unknown[]): readonly unknown[] {
  const xs = exitsOf(road);
  const kept = own.filter((x): x is Obj => typeof x === "object" && x !== null);
  const n = Math.max(0, count("cities") - kept.length);
  const towns = Array.from({ length: n }, (_, k) => {
    const x = xs[Math.floor(((k + 0.5) * xs.length) / Math.max(1, n)) % xs.length]!;
    const cls = k < 12 ? "big" : k < 48 ? "mid" : "small";
    const ags = `09${String(100_000 + k).padStart(6, "0")}`;
    const name = `Musterhausen ${String(k + 1)}`;
    return {
      id: ags, name, slug: `musterhausen-${String(k + 1)}`, kind: "municipality", location: { lat: x.lat + 0.03, lon: x.lon + 0.02 }, sourceFamily: "bkg_gvisys", districtCode: ags.slice(0, 5), ags, class: cls,
      exit: { id: x.id, number: x.number, name: x.name, kind: x.kind, state: x.state, lat: x.lat, lon: x.lon, km: x.km, order: x.order },
      exitM: 900 + ((k * 211) % 2_000), website: null, motorways: [{ road, lamp: "green" }], lamp: "green",
    };
  });
  return [...kept, ...towns];
}

/**
 * GET /v1/fuel/board at production scale: every Land holds as many stations as the recorded board's fullest Land (the
 * board's per-Land figure, `FUEL_BOARD_PER_LAND`, which `test/api-world.test.ts` holds equal), as production's board
 * does; a Land's planted stations stay, the rest are the first planted station's row under a new name and town.
 */
export function scaledBoard(board: { readonly data: unknown; readonly meta: Obj }, townAt: (k: number) => Obj): { readonly data: unknown; readonly meta: Obj } {
  const d = board.data as Obj;
  const lands = d["lands"] as readonly Obj[];
  const tpl = lands.flatMap((l) => (Array.isArray(l["stations"]) ? (l["stations"] as Obj[]) : []))[0];
  if (tpl === undefined) throw new Error("api-world-scale: the fuel board holds no station");
  const perLand = Math.max(...lands.map((l) => (Array.isArray(l["stations"]) ? l["stations"].length : 0)));
  let k = 0;
  const full = lands.map((l) => {
    const have = Array.isArray(l["stations"]) ? (l["stations"] as Obj[]) : [];
    const add = Array.from({ length: Math.max(0, perLand - have.length) }, () => {
      k += 1;
      const town = townAt(k);
      return { ...tpl, name: `Muster-Tankstelle ${String(k)}`, street: `Musterweg ${String(k)}`, houseNo: String(k), city: town["name"], town };
    });
    return { ...l, stations: [...have, ...add], heldCount: Math.max(Number(l["heldCount"] ?? 0), perLand) };
  });
  return { data: { ...d, lands: full }, meta: board.meta };
}
