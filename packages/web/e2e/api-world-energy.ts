/**
 * The browser suites' Autohof (#1188 AC 1, `energy-autohof.ts`) over the API stand-in (`api-world.ts`): the charging
 * site and the fuel station of the digest fixture's Autohof Kitzingen-Schwarzach, at its point, as `getChargingSite`
 * and `getFuelStation` answer them by their page slugs, over the mock's recorded answer (its charge points and prices
 * stay the mock's). Their town is Kitzingen: `api-world-places.ts` names the Gemeinde at that point.
 */
import { AUTOHOF_CHARGING_SLUG, AUTOHOF_FUEL_SLUG, AUTOHOF_NEAR, AUTOHOF_POINTS } from "./energy-autohof.js";
import { NOW } from "./fixture-world.js";

/** The Autohof's point and address, the fixture's. */
export const AUTOHOF_AT = { lat: 49.7425, lon: 10.1467 } as const;
const STREET = "Gewerbegebiet an der Bundesautobahn A 3 Würzburg–Nürnberg";
const OPERATOR = "Autohof Kitzingen Schnellladepark Betriebsgesellschaft mbH & Co. KG";
const SITE_NAME = "Schnellladepark am Autohof Kitzingen-Schwarzach, Nord- und Südseite";

/**
 * GET /v1/charging-options/{chargingId} for the Autohof's page slug: its fields over the mock's site; undefined otherwise.
 * Its points are the hub's `AUTOHOF_POINTS` (the fixture's: more than the page lists one by one, so the table is at its
 * longest and the "+N" line printed), each with four plugs, its power and a fresh state; the mock's recorded site has two.
 */
export function autohofCharging(id: string): Record<string, unknown> | undefined {
  if (id !== AUTOHOF_CHARGING_SLUG) return undefined;
  const states = ["available", "occupied", "out_of_order", "available"] as const;
  const at = new Date(NOW.getTime() - 60_000).toISOString();
  const terms = { open247: null, card: null, free: null, public: null };
  const chargePoints = Array.from({ length: AUTOHOF_POINTS }, (_, i) => {
    const kw = i % 3 === 0 ? 400 : i % 3 === 1 ? 150 : 22;
    return {
      id: `AUTOHOF-KT-1-${String(i + 1)}`,
      current: kw >= 50 ? "dc" : "ac",
      maxPowerKw: kw,
      availability: { state: states[i % states.length]!, observedAt: at },
      connectors: ["CCS2", "CHAdeMO", "Typ 2", "Schuko"].map((type) => ({ type, powerKw: kw, count: 1 })),
      terms,
    };
  });
  const summary = { chargePoints: AUTOHOF_POINTS, availableNow: chargePoints.filter((p) => p.availability.state === "available").length, maxPowerKw: 400 };
  return { name: SITE_NAME, operator: OPERATOR, location: AUTOHOF_AT, slug: AUTOHOF_CHARGING_SLUG, address: { street: STREET, number: "1", postcode: "97318", city: "Kitzingen" }, summary, chargePoints };
}

/** GET /v1/fuel-options/{fuelId} for the Autohof's page slug: its fields over the mock's station; undefined otherwise. */
export function autohofFuel(id: string): Record<string, unknown> | undefined {
  if (id !== AUTOHOF_FUEL_SLUG) return undefined;
  return { name: "Autohof Kitzingen-Schwarzach Tank- und Rastanlage", brand: "Autohof Kitzingen Tankstelle", location: AUTOHOF_AT, slug: AUTOHOF_FUEL_SLUG, address: { street: STREET, number: "1", postcode: "97318", place: "Kitzingen" } };
}

/** A charge point of a planted site: its power, its last report (`state` `ageMin` minutes old) and its plug, as the fixture had them. */
export type PlantedPoint = { readonly kw: number | null; readonly state?: "available" | "occupied" | "out_of_order"; readonly ageMin?: number; readonly plug?: "ccs2" | "type2" };
export type PlantedSite = { readonly family: string; readonly id: string; readonly name: string; readonly operator: string | null; readonly operatorKey: string | null; readonly street: string; readonly number: string; readonly city: string; readonly lat: number; readonly lon: number; readonly distanceM: number; readonly slug?: string; /** `ChargingSite.sourceVersion`; none: null. */ readonly sourceVersion?: string; readonly points: readonly PlantedPoint[] };
const times = (n: number, pt: PlantedPoint): readonly PlantedPoint[] => Array.from({ length: n }, () => pt);

/**
 * #1081: the place reads' charging world, the digest fixture's `CHARGING_SITES` (the browser harness before the site read
 * viafrei-api alone): three sites inside the card's 5 km ring, the card every place page shows unfiltered, and the
 * sites only a wider ring or a filter reaches, with the mixed cases the filter names (an 11 kW Type 2 and a 150 kW
 * CCS2 point on one site, a site whose points state no power, a site naming no operator, EnBW in a second spelling).
 * As in the fixture, each site's distance is the same from any asked point. Each site has its charging page (#1190: the
 * fixture served one for every planted site, so the card links each), its slug the one v0.11.7's keyed rule gave it
 * (`chargingPageKeyedSlug`); the site key reads every slug (`ChargingSite.slug`: filled for a key with the scope site).
 */
const PLANTED_CHARGING: readonly PlantedSite[] = [
  { family: "afir_chargecloud_stat", id: "c1", slug: "rheinenergie-koeln-deutz-muelheimer-str-yddehaviuu", name: "Ladepark Köln-Deutz", operator: "RheinEnergie", operatorKey: "rheinenergie", street: "Deutz-Mülheimer Str.", number: "30", city: "Köln", lat: 50.9401, lon: 6.9752, distanceM: 900, sourceVersion: "2026-10-02T12:00:43+00:00",
    points: [...times(4, { kw: 150, state: "available", ageMin: 3 }), { kw: 150, state: "occupied", ageMin: 3 }, { kw: 50 }] },
  { family: "bnetza_lsr", id: "c2", slug: "tanke-cologne-caecilienstr-yzbmbnvyvh", name: "Parkhaus Cäcilienstraße", operator: "TankE", operatorKey: "tanke", street: "Cäcilienstr.", number: "32", city: "Cologne", lat: 50.9335, lon: 6.9443, distanceM: 1700, points: times(4, { kw: 22 }) },
  { family: "afir_enbw_stat", id: "c3", slug: "enbw-koeln-venloer-str-ljxyldybyn", name: "Ladesäule Ehrenfeld", operator: "EnBW", operatorKey: "enbw", street: "Venloer Str.", number: "421", city: "Köln", lat: 50.9494, lon: 6.9157, distanceM: 3600,
    points: [{ kw: 50, state: "out_of_order", ageMin: 3 }, { kw: 50, state: "available", ageMin: 3 }] },
  { family: "afir_enbw_stat", id: "c4", slug: "enbw-mobility-ag-co-kg-koeln-max-planck-str-mkvswbnuzp", name: "Schnellladepark Köln-Marsdorf", operator: "EnBW mobility+ AG & Co. KG", operatorKey: "enbw", street: "Max-Planck-Str.", number: "2", city: "Köln", lat: 50.9203, lon: 6.8592, distanceM: 6200,
    points: times(4, { kw: 300, state: "available", ageMin: 3, plug: "ccs2" }) },
  { family: "bnetza_lsr", id: "c5", slug: "ionity-gmbh-koeln-emdener-str-wlgtmamvqb", name: "Ladepark Köln-Niehl", operator: "IONITY GmbH", operatorKey: "ionity", street: "Emdener Str.", number: "1", city: "Köln", lat: 51.0003, lon: 6.9541, distanceM: 7400, points: times(6, { kw: 350, plug: "ccs2" }) },
  { family: "bnetza_lsr", id: "c6", slug: "aral-pulse-frechen-europaallee-lbjqwqegjo", name: "Autohof Frechen", operator: "Aral pulse", operatorKey: "aral", street: "Europaallee", number: "30", city: "Frechen", lat: 50.9132, lon: 6.8247, distanceM: 9100, points: [{ kw: 11, plug: "type2" }, { kw: 150, plug: "ccs2" }] },
  { family: "bnetza_lsr", id: "c7", slug: "parkplatz-am-rathaus-pulheim-pulheim-alte-koelner-str-llkoqpssgi", name: "Parkplatz am Rathaus Pulheim", operator: null, operatorKey: null, street: "Alte Kölner Str.", number: "26", city: "Pulheim", lat: 51.0003, lon: 6.8072, distanceM: 10300, points: times(2, { kw: 22, plug: "type2" }) },
  { family: "bnetza_lsr", id: "c8", slug: "rheinenergie-bergisch-gladbach-lindenallee-wgqyqtgkxc", name: "Hotel Lindenhof", operator: "RheinEnergie", operatorKey: "rheinenergie", street: "Lindenallee", number: "4", city: "Bergisch Gladbach", lat: 50.9921, lon: 7.1325, distanceM: 11800, points: times(2, { kw: null }) },
  { family: "bnetza_lsr", id: "c9", slug: "tesla-germany-gmbh-huerth-theresienhoehe-qikpfvbjnb", name: "Supercharger Hürth", operator: "Tesla Germany GmbH", operatorKey: "tesla", street: "Theresienhöhe", number: "1", city: "Hürth", lat: 50.8806, lon: 6.8764, distanceM: 12500, points: times(8, { kw: 250, plug: "ccs2" }) },
];

/** The planted sites of the Köln world. */
export const plantedSites = (): readonly PlantedSite[] => PLANTED_CHARGING;

/** The charging sites beside the Autohof (`AUTOHOF_NEAR`), each with its page: what a read at the Autohof's point finds. */
const AUTOHOF_NEIGHBOURS: readonly PlantedSite[] = AUTOHOF_NEAR.map((n) => ({
  family: n.feed, id: n.siteId, name: n.name, operator: n.operator, operatorKey: null, street: n.street, number: "1", city: "Kitzingen",
  lat: AUTOHOF_AT.lat, lon: AUTOHOF_AT.lon, distanceM: n.metres, slug: n.slug, points: times(4, { kw: 150, state: "available", ageMin: 1, plug: "ccs2" }),
}));
const atAutohof = (at: string | null): boolean => at !== null && /^49\.742\d*,10\.146\d*$/.test(at);

/** The parameters the planted world answers; any other (`group`, `conditions`, `access`) leaves the read to the mock. */
const CHARGING_PARAMS = new Set(["at", "radius_m", "limit", "min_kw", "max_kw", "connector", "operator", "only_available", "lang"]);

/** A planted site in the contract's shape (`ChargingSite`), its points kept by `keep` (every point unless `min_kw` narrows them). */
export function chargingSite(x: PlantedSite, lang: string, keep: (p: PlantedPoint) => boolean): Record<string, unknown> {
  const at = (m: number): string => new Date(NOW.getTime() - m * 60_000).toISOString();
  const pts = x.points.filter(keep);
  const plugName = (p: "ccs2" | "type2"): string => (p === "ccs2" ? "CCS2" : lang === "de" ? "Typ 2" : "Type 2");
  const terms = { open247: null, card: null, free: null, public: null };
  const chargePoints = pts.map((p, k) => ({
    id: `${x.id}-${String(k + 1)}`,
    current: p.kw === null ? null : p.kw >= 50 ? "dc" : "ac",
    maxPowerKw: p.kw,
    availability: p.state === undefined ? null : { state: p.state, observedAt: at(p.ageMin ?? 0) },
    connectors: p.plug === undefined ? [] : [{ type: plugName(p.plug), powerKw: p.kw, count: 1 }],
    terms,
  }));
  const kws = pts.flatMap((p) => (p.kw === null ? [] : [p.kw]));
  const reported = pts.filter((p) => p.state !== undefined);
  return {
    id: `${x.family}:${x.id}`, name: x.name, operator: x.operator, operatorKey: x.operatorKey, location: { lat: x.lat, lon: x.lon }, distanceM: x.distanceM, access: "public",
    summary: { chargePoints: pts.length, availableNow: reported.length === 0 ? null : reported.filter((p) => p.state === "available").length, maxPowerKw: kws.length === 0 ? null : Math.max(...kws) },
    chargePoints, sourceFamily: x.family, alsoFamilies: reported.length === 0 ? [] : [x.family.replace(/_stat$/u, "_dyn")], slug: x.slug ?? null, address: { street: x.street, number: x.number, postcode: null, city: x.city }, sourceVersion: x.sourceVersion ?? null, sourceEnded: null, bay: null, terms,
  };
}

/**
 * GET /v1/charging-options as the API keeps a filter: the planted sites within `radius_m`, with a point of at least
 * `min_kw` and at most `max_kw`, of the `connector`, of the `operator`'s brand key, available now (`only_available`);
 * nearest first, at most `limit`. Undefined for a read the world does not model.
 */
export function chargingOptions(q: URLSearchParams): { readonly rows: readonly Record<string, unknown>[]; readonly limit: number; readonly total: number } | undefined {
  if ([...q.keys()].some((k) => !CHARGING_PARAMS.has(k)) || q.get("at") === null) return undefined;
  const radius = Number(q.get("radius_m") ?? "5000");
  const limit = Number(q.get("limit") ?? "20");
  const min = q.get("min_kw") === null ? null : Number(q.get("min_kw"));
  const max = q.get("max_kw") === null ? null : Number(q.get("max_kw"));
  const plug = q.get("connector");
  const op = q.get("operator");
  const free = q.get("only_available") === "true";
  const inRange = (p: PlantedPoint): boolean => (min === null || (p.kw !== null && p.kw >= min)) && (max === null || (p.kw !== null && p.kw <= max));
  const point = (p: PlantedPoint): boolean => inRange(p) && (plug === null || p.plug === plug) && (!free || p.state === "available");
  // the Autohof's point (#1188) finds the sites beside it; any other point the Köln world
  const kept = (atAutohof(q.get("at")) ? AUTOHOF_NEIGHBOURS : PLANTED_CHARGING).filter((x) => x.distanceM <= radius && (op === null || x.operatorKey === op) && x.points.some(point));
  const rows = kept.slice(0, limit).map((x) => chargingSite(x, q.get("lang") ?? "de", min === null ? () => true : inRange));
  return { rows, limit, total: kept.length };
}

/** GET /v1/charging-options/{chargingId} for a planted Köln site's page slug: the site whole; undefined otherwise. */
export function plantedCharging(id: string, lang: string): Record<string, unknown> | undefined {
  const x = PLANTED_CHARGING.find((y) => y.slug === id);
  return x === undefined ? undefined : chargingSite(x, lang, () => true);
}

/** Every Autohof and planted-page request the world answers, for the contract test: each field it sets (the rest is the mock's recorded site). */
export const ENERGY_REQUESTS: readonly { readonly template: string; readonly url: string; readonly only: string }[] = [
  ...["name", "operator", "location", "slug", "address", "summary", "chargePoints"].map((only) => ({ template: "/v1/charging-options/{chargingId}", url: `/v1/charging-options/${AUTOHOF_CHARGING_SLUG}`, only })),
  ...["name", "brand", "location", "slug", "address"].map((only) => ({ template: "/v1/fuel-options/{fuelId}", url: `/v1/fuel-options/${AUTOHOF_FUEL_SLUG}`, only })),
  // #1190: a planted Köln site's page, its fields over the mock's recorded site
  ...["id", "name", "operator", "location", "slug", "address", "summary", "chargePoints", "sourceFamily", "sourceVersion"].map((only) => ({ template: "/v1/charging-options/{chargingId}", url: "/v1/charging-options/rheinenergie-koeln-deutz-muelheimer-str-yddehaviuu", only })),
];

/** Every planted charging request the world answers, for the contract test: the card's read, the circle's and filtered ones. */
export const CHARGING_REQUESTS: readonly { readonly template: string; readonly url: string }[] = [
  { template: "/v1/charging-options", url: "/v1/charging-options?at=50.93333,6.95&radius_m=5000&limit=5" },
  { template: "/v1/charging-options", url: "/v1/charging-options?at=49.74250,10.14670&radius_m=5000&limit=5" },
  { template: "/v1/charging-options", url: "/v1/charging-options?at=50.93333,6.95&radius_m=5000&limit=100" },
  { template: "/v1/charging-options", url: "/v1/charging-options?at=50.93333,6.95&radius_m=20000&limit=100&min_kw=50&max_kw=149.99&connector=ccs2&lang=en" },
  { template: "/v1/charging-options", url: "/v1/charging-options?at=50.93333,6.95&radius_m=20000&limit=100&operator=enbw&only_available=true" },
];
