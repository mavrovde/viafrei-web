/**
 * The answer of viafrei-api's `GET /v1/germany/now` (viafrei-api#100), as the home reads it (viafrei-web#13): the live
 * tiles (the answer's `topics`). National fuel is not asked: data-steward's Tankerkoenig ruling (viafrei-api#345) withholds
 * it for good (`FUEL_WITHHELD`); the home's fuel tile stays the digest's, which the API path reads from it
 * (`from-api.ts` `fetchTilesFromApi`, owner 2026-12-05).
 *
 * The API answers codes and numbers only; the words are the site's (`copy.ts`). Every part carries its own `outcome`,
 * so one tile that failed never takes the others with it, and its `sources` name the families whose attribution sits in
 * `meta.attribution`, which the site prints as it arrives.
 *
 * The types follow the contract on the branch `test/home-api.test.ts` names (its fixtures are copied from that branch
 * byte for byte); `readNow` checks the shape a renderer relies on and answers `null` for anything else, so a page shows
 * its error state and never a half-read answer.
 */
import type { ApiCache, CachedReadOptions } from "../api/cache.js";
import type { Lang } from "../site/pages.js";
import { apiLangOf } from "../api/client.js";
import { noteUsed } from "../site/source-used.js";

export const NOW_PATH = "/v1/germany/now";

export const OUTCOMES = ["ok", "empty", "unavailable", "timeout", "withheld"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export type NowSeen = { readonly at: string | null; readonly ageS: number | null; readonly staleAfterS: number; readonly stale: boolean };
/** A family the answer names no freshness for is a figure of unknown age: shown as never seen, and stale. */
export const UNSEEN: NowSeen = { at: null, ageS: null, staleAfterS: 0, stale: true };
/** An instant's time, or null for none or one that does not parse: instants are compared as times, never as strings. */
const timeOf = (at: string | null): number | null => {
  const t = at === null ? Number.NaN : Date.parse(at);
  return Number.isNaN(t) ? null : t;
};
/** The newest of `list` by its data instant (an unseen one only when none is seen); UNSEEN for an empty list. */
export const newestOf = (list: readonly NowSeen[]): NowSeen =>
  list.reduce<NowSeen | null>((best, x) => {
    if (best === null) return x;
    const t = timeOf(x.at);
    const b = timeOf(best.at);
    return t !== null && (b === null || t > b) ? x : best;
  }, null) ?? UNSEEN;

/** What every part has: how it went, how often it can change, its newest figure, and whom it credits. */
export type PartBase = {
  readonly outcome: Outcome;
  readonly cadenceSeconds: number;
  readonly seen: NowSeen;
  readonly sources: readonly string[];
  readonly missingSources: readonly string[];
};
export type Part<F> = PartBase & { readonly figures?: F };

/** National fuel, withheld for good (data-steward's Tankerkoenig ruling, viafrei-api#345): never asked, always this part. */
export const FUEL_WITHHELD: PartBase = Object.freeze({ outcome: "withheld", cadenceSeconds: 0, seen: Object.freeze({ at: null, ageS: null, staleAfterS: 0, stale: false }), sources: [], missingSources: [] });

export type NowPlace = {
  readonly kind: "section" | "note" | "junction" | "none";
  readonly text: string | null;
  readonly name: string | null;
  readonly metres: number | null;
  readonly why: "no_coordinates" | "no_place_nearby" | "lookup_unavailable" | "gazetteer_not_loaded" | "gazetteer_not_attributable" | null;
  /** One exit page segment per named end, in the order the text names them. */
  readonly exitSlugs?: readonly (string | null)[];
};
export type NowReport = {
  readonly rank: number;
  readonly kind: string;
  readonly what: string | null;
  readonly whatVerbatim: string;
  readonly road: string | null;
  readonly place: NowPlace;
  readonly direction: { readonly from: string; readonly to: string } | null;
  readonly whereRaw: string | null;
  readonly since: string | null;
  readonly until: string | null;
  readonly delaySeconds: number | null;
  readonly seen: NowSeen;
  readonly sourceFamily: string;
  readonly alsoSourceFamilies: readonly string[];
  readonly location: { readonly lat: number; readonly lon: number } | null;
};
export type NowCount = { readonly key: string; readonly n: number };
export type NowSourceCount = { readonly sourceFamily: string; readonly sites: number; readonly units: number | null; readonly seen: NowSeen; readonly statusOnly: boolean };
export type NowLifts = {
  readonly total: number;
  readonly outOfService: number;
  readonly unknown: number;
  readonly stationsAffected: number;
  readonly groups: readonly { readonly kind: string; readonly state: string; readonly n: number; readonly stations: number; readonly oldestSince: string | null }[];
};
export type NowArea = {
  readonly code: string;
  readonly name: string | null;
  readonly observed: number;
  readonly late: number;
  readonly sharePct: number;
  readonly skipped: number;
  readonly typicalDelayMin: number | null;
  readonly stops: number;
  readonly untimed: number;
  readonly withheld: "untimed" | "implausible" | null;
  readonly seen: NowSeen | null;
  /** A city's place page slug. */
  readonly slug?: string | null;
};
export type NowPunctuality = {
  readonly windowMinutes: number;
  readonly reporting: number;
  readonly trips: number | null;
  readonly stops: number;
  readonly lands: readonly NowArea[];
  readonly cities: readonly NowArea[];
};
export type NowMainStation = {
  readonly dhid: string;
  readonly name: string;
  readonly observed: number;
  readonly late: number;
  readonly sharePct: number;
  readonly skipped: number;
  readonly typicalDelayMin: number | null;
  readonly untimed: number;
  readonly stopsKnown: number;
  readonly withheld: "untimed" | "implausible" | null;
  /** The station page's slug. */
  readonly slug?: string | null;
};
export type NowJam = {
  readonly origin: "police" | "autobahn";
  readonly city: string;
  readonly distanceM: number;
  readonly roads: readonly string[];
  readonly where: string;
  readonly direction: string | null;
  readonly text: string | null;
  readonly queueKm: number | null;
  readonly delaySeconds: number | null;
  readonly since: string | null;
  readonly jamType: string | null;
  readonly sourceFamily: string;
  readonly alsoSourceFamilies: readonly string[];
};
export type NowJams = {
  readonly current: boolean;
  readonly radiusKm: number;
  readonly rvwd: boolean;
  readonly cities: readonly { readonly key: string; readonly placeId: string | null; readonly count: number }[];
  readonly longest: readonly NowJam[];
};

export type NowTiles = {
  readonly reports?: Part<{ readonly items: readonly NowReport[] }>;
  readonly roads?: Part<{ readonly total: number; readonly kinds: readonly NowCount[]; readonly busiest: readonly NowCount[] }>;
  readonly charging?: Part<{ readonly counts: readonly NowSourceCount[] }>;
  readonly lorry?: Part<{ readonly counts: readonly NowSourceCount[] }>;
  readonly carparks?: Part<{ readonly counts: readonly NowSourceCount[] }>;
  readonly lifts?: Part<NowLifts>;
  /** national fuel is withheld for good (viafrei-api#345): only ever the withheld frame, never figures */
  readonly fuel?: PartBase;
  readonly transit?: PartBase & { readonly state: "arriving" };
  readonly punctuality?: Part<NowPunctuality>;
  readonly jams?: Part<NowJams>;
  readonly station?: Part<{ readonly windowMinutes: number; readonly reporting: number; readonly stations: readonly NowMainStation[] }>;
};
export type NowFact = { readonly figure: number; readonly ags: string | null; readonly sourceFamily: string | null };
export type NowFacts = { readonly roads?: Part<NowFact>; readonly punctuality?: Part<NowFact>; readonly charging?: Part<NowFact>; readonly lorry?: Part<NowFact> };

export type Attribution = {
  readonly family: string;
  readonly domain: string;
  readonly publisher: string;
  readonly text: string;
  readonly licence: string;
  readonly licenceUrl: string;
  readonly shareAlike: boolean;
  readonly shareAlikeOffer: string | null;
  readonly termsUrl: string | null;
  readonly sourceUrl: string | null;
};
/** One family's entry of meta.freshness: its data instant (null when unknown), and whether the API calls it stale by the family's own cadence (absent when it does not say); when its source was last asked and found current, where the answer says it. */
export type FreshnessEntry = { readonly family: string; readonly dataAsOf: string | null; /** The data's age in whole seconds when the API read it. */ readonly ageS?: number; readonly stale?: boolean; readonly lastCheckedAt?: string | null };
/** One entry of meta.statements: what a source says of its own data, and the language the text is in. */
export type SourceStatement = { readonly family: string; readonly text: string; readonly textLanguage: string };
export type NowMeta = {
  readonly requestId: string;
  readonly generatedAt: string;
  readonly language: string;
  readonly asOf: string | null;
  readonly attribution: readonly Attribution[];
  readonly notes: { readonly condition: readonly string[]; readonly purpose: readonly string[] };
  readonly warnings: readonly { readonly code: string; readonly detail: string }[];
  /** meta.notes by the family each note belongs to (every data answer of the contract carries it); {} when an answer does not. */
  readonly notesByFamily: Readonly<Record<string, { readonly condition: readonly string[]; readonly purpose: readonly string[] }>>;
  /** meta.statements: which of the notes are what a source says of its data (viafrei-api#563); absent when none says anything. */
  readonly statements?: readonly SourceStatement[];
  /** meta.freshness: each family's data instant (`dataAsOf`, null when unknown); absent when the answer carries none. */
  readonly freshness?: readonly FreshnessEntry[];
  /** meta.around (the parking answer's): what lies around the asked point beside the list, as the API sends it; absent when an answer carries none. */
  readonly around?: Readonly<Record<string, unknown>>;
  /** meta.related (the crossings answer's, Release B): the motorways related to the road that it does not cross; absent when an answer carries none. */
  readonly related?: readonly unknown[];
};
export type GermanyNow = {
  readonly data: { readonly tiles?: NowTiles; readonly facts?: NowFacts };
  readonly meta: NowMeta;
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStrings = (v: unknown): v is readonly string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

function isSeen(v: unknown): v is NowSeen {
  return isObj(v) && (v["at"] === null || typeof v["at"] === "string") && (v["ageS"] === null || typeof v["ageS"] === "number") && typeof v["staleAfterS"] === "number" && typeof v["stale"] === "boolean";
}

/** A part a renderer may read: a known outcome, its seen and sources, and figures whenever it says ok. */
export function isPart(v: unknown): v is PartBase & { readonly figures?: unknown } {
  if (!isObj(v)) return false;
  if (!(OUTCOMES as readonly unknown[]).includes(v["outcome"])) return false;
  if (typeof v["cadenceSeconds"] !== "number" || !isSeen(v["seen"]) || !isStrings(v["sources"]) || !isStrings(v["missingSources"])) return false;
  return v["outcome"] !== "ok" || isObj(v["figures"]);
}

function isAttribution(v: unknown): v is Attribution {
  if (!isObj(v)) return false;
  for (const k of ["family", "publisher", "text", "licence", "licenceUrl"]) if (typeof v[k] !== "string") return false;
  return typeof v["shareAlike"] === "boolean" && (v["sourceUrl"] === null || v["sourceUrl"] === undefined || typeof v["sourceUrl"] === "string");
}

/**
 * The answer, when its frame holds: `meta.generatedAt` a date, every attribution complete, the notes and the asked
 * topics block present. A single part that does not hold is dropped (its tile then renders as unavailable), so one
 * malformed part never costs the page the others.
 */
export function asGermanyNow(envelope: unknown): GermanyNow | null {
  if (!isObj(envelope) || !isObj(envelope["data"])) return null;
  const meta = metaOf(envelope["meta"]);
  if (meta === null) return null;
  // The API's plain-data block (`topics`) is read into the site's own frame (`tiles`).
  const block = envelope["data"]["topics"];
  if (!isObj(block)) return null;
  const parts = Object.fromEntries(Object.entries(block).filter(([, p]) => isPart(p)));
  return { data: { tiles: parts }, meta };
}

/** One family's freshness entry: its family and its data instant; none when it names no family. */
function freshnessOf(f: Readonly<Record<string, unknown>>): FreshnessEntry[] {
  if (typeof f["family"] !== "string") return [];
  return [{ family: f["family"], dataAsOf: typeof f["dataAsOf"] === "string" ? f["dataAsOf"] : null, ...(typeof f["ageS"] === "number" ? { ageS: f["ageS"] } : {}), ...(typeof f["stale"] === "boolean" ? { stale: f["stale"] } : {}), ...(typeof f["lastCheckedAt"] === "string" ? { lastCheckedAt: f["lastCheckedAt"] } : {}) }];
}

/** The family whose tick is the motorway panels' Stand (the owner rule): the Autobahn GmbH feed. */
export const MOTORWAY_STAND_FAMILY = "autobahn";

/** An answer's Stand: the instant it shows, and whether that instant's source is past its own cadence. */
export type Stand = { readonly at: string; readonly stale: boolean };

const instantOf = (v: string | null): string | null => (v === null || Number.isNaN(Date.parse(v)) ? null : v);

/**
 * An answer's Stand by the owner rule: the freshest delivering source, never the oldest one's check (the API's
 * `meta.asOf`, which one slow feed holds back). With `family` and an entry of that family that carries a data instant,
 * that family's (the motorway panels show the Autobahn GmbH tick); else the newest data instant among the entries the API
 * does not call stale, each judged against its own cadence, else the newest of any. `meta.asOf` stands only when the
 * answer carries no data instant in `meta.freshness` (or no freshness at all); null when it has none either.
 */
export function standOf(meta: Pick<NowMeta, "asOf" | "freshness">, family?: string): Stand | null {
  const seen: (NowSeen & { readonly family: string })[] = (meta.freshness ?? []).flatMap((f) => {
    const at = instantOf(f.dataAsOf);
    return at === null ? [] : [{ family: f.family, at, ageS: null, staleAfterS: 0, stale: f.stale === true }];
  });
  const own = family === undefined ? undefined : seen.find((x) => x.family === family);
  const live = seen.filter((x) => !x.stale);
  const pick = own ?? newestOf(live.length > 0 ? live : seen);
  if (pick.at !== null) return { at: pick.at, stale: pick.stale };
  const asOf = instantOf(meta.asOf);
  return asOf === null ? null : { at: asOf, stale: false };
}

const isStatement = (v: unknown): v is SourceStatement => isObj(v) && typeof v["family"] === "string" && typeof v["text"] === "string" && typeof v["textLanguage"] === "string";

/** An answer's meta, when it holds: `generatedAt` a date, every attribution complete, the notes present. */
export function metaOf(meta: unknown): NowMeta | null {
  if (!isObj(meta)) return null;
  if (typeof meta["generatedAt"] !== "string" || Number.isNaN(Date.parse(meta["generatedAt"]))) return null;
  if (!Array.isArray(meta["attribution"]) || !meta["attribution"].every(isAttribution)) return null;
  noteUsed(meta["attribution"]);
  const notes = meta["notes"];
  if (!isObj(notes) || !isStrings(notes["condition"]) || !isStrings(notes["purpose"])) return null;
  return {
    requestId: typeof meta["requestId"] === "string" ? meta["requestId"] : "",
    generatedAt: meta["generatedAt"],
    language: typeof meta["language"] === "string" ? meta["language"] : "",
    asOf: typeof meta["asOf"] === "string" ? meta["asOf"] : null,
    attribution: meta["attribution"],
    notes: { condition: notes["condition"], purpose: notes["purpose"] },
    warnings: Array.isArray(meta["warnings"]) ? (meta["warnings"] as NowMeta["warnings"]) : [],
    notesByFamily: isObj(meta["notesByFamily"]) ? (meta["notesByFamily"] as NowMeta["notesByFamily"]) : {},
    ...(Array.isArray(meta["statements"]) ? { statements: meta["statements"].filter(isStatement) } : {}),
    ...(Array.isArray(meta["freshness"]) ? { freshness: meta["freshness"].filter(isObj).flatMap(freshnessOf) } : {}),
    ...(isObj(meta["around"]) ? { around: meta["around"] } : {}),
    ...(Array.isArray(meta["related"]) ? { related: meta["related"] as readonly unknown[] } : {}),
  };
}

/** One read of the answer, and how long the cache has held it: every age in it grows by that before it is shown. */
export type NowRead = { readonly now: GermanyNow; readonly heldMs: number };

/**
 * Asks the cache for the answer. The words are the site's, so the API is asked in German on a German
 * page and in English on every other (the only languages the client sends; the codes do not change with it, and the
 * notes are then printed in German or English, as every other attribution line is). `null`: no answer to render.
 */
export async function readNow(cache: ApiCache, lang: Lang, needs: readonly string[], o: Pick<CachedReadOptions, "timeoutMs"> = {}): Promise<NowRead | null> {
  const answer = await cache.get<unknown>(NOW_PATH, { needs: needs.join(",") }, { apiLang: apiLangOf(lang), ...o });
  if (answer.state !== "fresh" && answer.state !== "stale") return null;
  const now = asGermanyNow(answer.envelope);
  return now === null ? null : { now, heldMs: answer.ageMs };
}
