/**
 * What every answer of viafrei-api says of itself (`meta`): whom it credits, its notes, when its sources were read. One
 * reader for all parts of the site: `metaOf` checks the shape and answers null for anything else, `standOf` says which
 * instant an answer shows.
 */
import { noteUsed } from "../site/source-used.js";
import { isObj, isStrings } from "./json.js";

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
type FreshnessEntry = { readonly family: string; readonly dataAsOf: string | null; /** The data's age in whole seconds when the API read it. */ readonly ageS?: number; readonly stale?: boolean; readonly lastCheckedAt?: string | null };
/** One entry of meta.statements: what a source says of its own data, and the language the text is in. */
type SourceStatement = { readonly family: string; readonly text: string; readonly textLanguage: string };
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
  /** meta.page.nextCursor: where the list goes on; absent on its last page. */
  readonly nextCursor?: string;
  /** meta.related (the crossings answer's, Release B): the motorways related to the road that it does not cross; absent when an answer carries none. */
  readonly related?: readonly unknown[];
};

function isAttribution(v: unknown): v is Attribution {
  if (!isObj(v)) return false;
  for (const k of ["family", "publisher", "text", "licence", "licenceUrl"]) if (typeof v[k] !== "string") return false;
  return typeof v["shareAlike"] === "boolean" && (v["sourceUrl"] === null || v["sourceUrl"] === undefined || typeof v["sourceUrl"] === "string");
}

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

/** One family's freshness entry: its family and its data instant; none when it names no family. */
function freshnessOf(f: Readonly<Record<string, unknown>>): FreshnessEntry[] {
  if (typeof f["family"] !== "string") return [];
  return [{ family: f["family"], dataAsOf: typeof f["dataAsOf"] === "string" ? f["dataAsOf"] : null, ...(typeof f["ageS"] === "number" ? { ageS: f["ageS"] } : {}), ...(typeof f["stale"] === "boolean" ? { stale: f["stale"] } : {}), ...(typeof f["lastCheckedAt"] === "string" ? { lastCheckedAt: f["lastCheckedAt"] } : {}) }];
}

/** The family whose tick is the motorway panels' Stand (the owner rule): the Autobahn GmbH feed. */
export const MOTORWAY_STAND_FAMILY = "autobahn";

/** An answer's Stand: the instant it shows, and whether that instant's source is past its own cadence. */
type Stand = { readonly at: string; readonly stale: boolean };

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
    ...(isObj(meta["page"]) && meta["page"]["hasMore"] === true && typeof meta["page"]["nextCursor"] === "string" ? { nextCursor: meta["page"]["nextCursor"] } : {}),
    ...(Array.isArray(meta["related"]) ? { related: meta["related"] as readonly unknown[] } : {}),
  };
}
