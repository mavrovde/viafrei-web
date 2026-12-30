/**
 * The list of the sources ViaFrei credits, as the API states it now (`listSources`, `/v1/sources`): the connect page's
 * source list, llms.txt, the counts and every credit line named by a source's id read it here and nowhere else.
 *
 * - At start the list is the copy written into the image (`generated/catalogue.json`), so no page ever waits for the API.
 * - `watchSourceList` asks the API at the first request and every `WEB_SOURCES_REFRESH_MS` after it. A line whose words
 *   the API states otherwise takes the API's words; a source the API lists and the copy does not is added. No build and
 *   no release is needed for either.
 * - Whether a source may be shown is the API's word (`shown`), and then that word alone decides. While a row carries
 *   none, a source the copy does not hold is added only once an answer of the API credited it (`source-used.ts`); the
 *   others are counted in the log and not shown, so nothing held back can appear by accident.
 * - An ask that fails, or an answer that is no list of sources, changes nothing: the last good list stays, however old,
 *   the log says so, and the API is asked again after `WEB_SOURCES_RETRY_MS`.
 * - What the API does not state yet stays the copy's: a line's condition of use, its wording for a summary (`altered`),
 *   the links a licensor prescribes inside it (`parts`), and a source the API leaves out.
 */
import catalogue from "../generated/catalogue.json" with { type: "json" };
import { createApiClient, type ApiClientOptions } from "../api/client.js";
import { logLine } from "../lib/log.js";
import { outsideRequests } from "../lib/outside-requests.js";
import { SETTINGS } from "../lib/settings.js";
import { RETRIEVAL_YEAR } from "./attribution-year.js";
import { isUsed, usedCount } from "./source-used.js";
import { isObj } from "../shared/json.js";

/** One credit line of the list. */
export type SourceCredit = {
  readonly id: string;
  readonly text: string;
  readonly url: string;
  readonly licence: { readonly name: string; readonly url: string } | null;
  readonly condition: string | null;
  readonly altered: string | null;
  readonly verbatim: boolean;
  readonly parts: readonly { readonly text: string; readonly href: string | null }[] | null;
  /** The licence as the API names it, with a text of its own or without; null or absent: it names none. */
  readonly licenceName?: string | null;
};

/**
 * A licence with its text; `named`: a statute or the source's own terms, which its link leads to and which is no licence
 * text; `none`: a label without a licence text (a class of use, "no licence set", a bare name), printed word for word;
 * `own`: our own content, or nothing stated.
 */
export type Licence = { readonly kind: "text" | "named"; readonly name: string; readonly url: string } | { readonly kind: "none"; readonly name: string } | { readonly kind: "own" };

/**
 * What the API states of a source beyond its credit line, each part null or empty where it states none: never guessed,
 * and never the API's `publisher`, which is a title of the dataset for our own use and no publisher's name.
 */
type SourceFacts = {
  readonly licence: Licence;
  /** The publisher's and the dataset's own names. */
  readonly publisherName: string | null;
  readonly sourceName: string | null;
  /** What we changed. */
  readonly changes: string | null;
  /** The time of its newest data. */
  readonly dataAsOf: Date | null;
  /** When the terms were last checked. */
  readonly checked: Date | null;
  readonly shareAlike: boolean;
  /** Where the copy of a share-alike database can be had. */
  readonly offerUrl: string | null;
  readonly termsUrl: string | null;
  /** The database's name, where the licence asks for it. */
  readonly databaseName: string | null;
  /** What the licence or the publisher asks beyond the credit line, as `listSources` states it (`SourceCondition`). */
  readonly conditions: readonly SourceCondition[];
  /** The credit lines of further sources a row of this one may be credited to. */
  readonly parts: readonly string[];
  /** The credit line for its texts summarised or translated. */
  readonly summary: string | null;
  /** The notes to show word for word, in the API's two languages. */
  readonly notes: { readonly de: readonly string[]; readonly en: readonly string[] };
};

/** `kind` is the API's word (no_redistribution, accept_terms, verbatim_note, share_alike, or one it added since). */
export type SourceCondition = { readonly kind: string; readonly text: string | null; readonly lang: string | null; readonly url: string | null };

const SOURCES_PATH = "/v1/sources" as const;
/** How often the list is asked, and how soon again after an ask that failed. */
export const SOURCES_REFRESH_MS = SETTINGS.sourcesRefreshMs;
export const SOURCES_RETRY_MS = SETTINGS.sourcesRetryMs;
/** An answer with fewer usable rows than this is no list of our sources (an empty table, a key that may read little). */
export const SOURCES_LEAST = SETTINGS.sourcesLeast;

/** The copy the image carries. */
export const BUILT_CREDITS: readonly SourceCredit[] = catalogue.credits;
const BUILT_IDS: ReadonlySet<string> = new Set(BUILT_CREDITS.map((c) => c.id));
/** The register names a Mobilithek family with this prefix, the API without it. */
const FEED_PREFIX = "mobilithek_";

type Obj = Readonly<Record<string, unknown>>;
const words = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const web = (v: unknown): string | null => (typeof v === "string" && URL.canParse(v) && /^https?:\/\//u.test(v) ? v : null);
const strings = (v: unknown): readonly string[] => (Array.isArray(v) ? v.map(words).filter((x) => x !== "") : []);
/** A line without its year of retrieval: the copy carries a token for it, the API the year itself. */
const yearless = (t: string): string => t.split(RETRIEVAL_YEAR).join("0000").replace(/\b20\d\d\b/gu, "0000");
const sameLine = (built: string, api: string): boolean => built === api || (built.includes(RETRIEVAL_YEAR) && yearless(built) === yearless(api));

/** The labels of a source without a licence: a platform's class of use, "free of licence", a duty to publish. */
const NO_LICENCE = /^LICENSE_|^lizenzfrei\b|\bkeine (?:benannte )?Lizenz\b/iu;
const OWN_SITE = "viafrei.de";
/** The licence a row states: a label that names none, or a link that leads to a site's home page, is no licence text. */
export function licenceOf(name: string, link: unknown): Licence {
  const url = web(link);
  if (name === "" || (url !== null && new URL(url).hostname === OWN_SITE)) return { kind: "own" };
  return NO_LICENCE.test(name) || url === null || new URL(url).pathname === "/" ? { kind: "none", name } : { kind: "text", name, url };
}

/** The kinds of link beside a licence's name that are its own words, though no licence text (`licenceUrlKind`). */
const NAMED_KINDS: ReadonlySet<unknown> = new Set(["statute", "source_terms"]);
/** A row's licence: by the API's own word of what each link leads to; an answer without these fields is read by `licenceOf`. */
function licenceIn(row: Obj): Licence {
  const name = words(row["licence"]);
  const plain = licenceOf(name, row["licenceUrl"]);
  if (plain.kind === "own" || !("licenceTextUrl" in row)) return plain;
  const text = web(row["licenceTextUrl"]);
  if (text !== null) return { kind: "text", name, url: text };
  const url = web(row["licenceUrl"]);
  return url !== null && NAMED_KINDS.has(row["licenceUrlKind"]) && !NO_LICENCE.test(name) ? { kind: "named", name, url } : { kind: "none", name };
}

/** A row's conditions, one the API states without a word of any kind left out. */
const conditionsIn = (row: Obj): readonly SourceCondition[] =>
  (Array.isArray(row["conditions"]) ? row["conditions"] : []).filter(isObj).flatMap((c) => (words(c["kind"]) === "" ? [] : [{ kind: words(c["kind"]), text: words(c["text"]) || null, lang: words(c["textLanguage"]) || null, url: web(c["url"]) }]));

/** A source whose publisher is a private person: it is never listed, counted or named, whatever else the API says. */
const isPrivate = (row: Obj): boolean => [row["publisher"], row["publisherName"], row["attribution"]].some((v) => /\bPrivatperson\b/u.test(words(v)));
const dayOf = (v: unknown): Date | null => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);

/** One row of the answer: its credit line, whether it may be shown (null: the API does not say), and its facts. */
export type SourceRow = { readonly credit: SourceCredit; readonly shown: boolean | null; readonly facts: SourceFacts };

/** One row of the answer; null for a row that names no source or no words to credit it with. */
function rowOf(row: unknown, notes: (family: string) => SourceFacts["notes"], offer: (family: string) => string | null): SourceRow | null {
  if (!isObj(row)) return null;
  const id = words(row["family"]);
  const text = words(row["attribution"]);
  const url = web(row["sourceUrl"]) ?? web(row["termsUrl"]);
  if (id === "" || text === "" || url === null) return null;
  const licence = licenceIn(row);
  const summary = words(row["summaryText"]) || null;
  return {
    credit: { id, text, url, licence: licence.kind === "text" ? { name: licence.name, url: licence.url } : null, condition: null, altered: summary, verbatim: false, parts: null, licenceName: words(row["licence"]) || null },
    shown: typeof row["shown"] === "boolean" ? row["shown"] : null,
    facts: { licence, publisherName: words(row["publisherName"]) || null, sourceName: words(row["sourceName"]) || null, changes: words(row["changesNote"]) || null, dataAsOf: dayOf(row["dataAsOf"]), checked: dayOf(row["termsCheckedAt"]), shareAlike: row["shareAlike"] === true, offerUrl: web(row["exportUrl"]) ?? offer(id), termsUrl: web(row["termsUrl"]), databaseName: words(row["databaseName"]) || null, conditions: conditionsIn(row), parts: [...new Set((Array.isArray(row["creditParts"]) ? row["creditParts"] : []).filter((p) => isObj(p) && !isPrivate(p)).flatMap((p) => words((p as Obj)["attribution"]) || []))], summary, notes: notes(id) },
  };
}

/** The ids of an answer's rows that cannot be credited (no family, no credit line, no link): a fault to name in the log. */
export const incompleteOf = (data: unknown): readonly string[] => (Array.isArray(data) ? data.filter((x) => !isObj(x) || !isPrivate(x)).flatMap((x) => (rowOf(x, () => NO_NOTES, () => null) === null ? [isObj(x) && words(x["family"]) !== "" ? words(x["family"]) : "?"] : [])) : []);
const NO_NOTES: SourceFacts["notes"] = { de: [], en: [] };

const metaPart = (body: unknown, k: string): unknown => (isObj(body) && isObj(body["meta"]) ? body["meta"][k] : undefined);
/** Every note of a family in an answer (`meta.notesByFamily`), its conditions first. */
function notesIn(body: unknown, family: string): readonly string[] {
  const by = metaPart(body, "notesByFamily");
  const n = isObj(by) ? by[family] : undefined;
  return isObj(n) ? [...strings(n["condition"]), ...strings(n["purpose"])] : [];
}

/** The rows of the German answer (its credit lines, its notes), with the English answer's notes beside; null when it is no list of sources. */
export function sourceRowsOf(de: unknown, en: unknown = null, least = SOURCES_LEAST): readonly SourceRow[] | null {
  if (!isObj(de) || !Array.isArray(de["data"])) return null;
  const offers = new Map<string, string | null>();
  const credited = metaPart(de, "attribution");
  for (const a of Array.isArray(credited) ? credited : []) if (isObj(a)) offers.set(words(a["family"]), web(a["shareAlikeOffer"]));
  const rows = de["data"].filter((x) => !isObj(x) || !isPrivate(x)).flatMap((x) => rowOf(x, (f) => ({ de: notesIn(de, f), en: notesIn(en, f) }), (f) => offers.get(f) ?? null) ?? []);
  return rows.length < least ? null : rows;
}

/** One source of the list: its credit line and, where the API lists it, its facts. */
export type ListedSource = { readonly credit: SourceCredit; readonly facts: SourceFacts | null };
type SourceList = { readonly sources: readonly ListedSource[]; /** The families the API lists that are not shown. */ readonly hidden: readonly string[] };

/**
 * The list for an answer's rows: the copy's lines in their order, each in the API's words where they differ, then every
 * further line that may be shown, in the order of its words, once each.
 */
function sourceListOf(rows: readonly SourceRow[], used: (family: string) => boolean = isUsed, built: readonly SourceCredit[] = BUILT_CREDITS): SourceList {
  const byId = new Map(rows.map((r) => [r.credit.id, r] as const));
  const taken = new Set<string>();
  const sources: ListedSource[] = [];
  const hidden: string[] = [];
  for (const b of built) {
    const r = byId.get(b.id) ?? (b.id.startsWith(FEED_PREFIX) ? byId.get(b.id.slice(FEED_PREFIX.length)) : undefined);
    if (r !== undefined) taken.add(r.credit.id);
    if (r?.shown === false) {
      hidden.push(r.credit.id);
      continue;
    }
    // a register line that stands for several families of the API is found by its words
    const facts = r?.facts ?? rows.find((x) => sameLine(b.text, x.credit.text))?.facts ?? null;
    sources.push({ credit: r === undefined || sameLine(b.text, r.credit.text) ? b : { ...b, text: r.credit.text, url: r.credit.url, licence: r.credit.licence, licenceName: r.credit.licenceName ?? null, parts: null }, facts });
  }
  for (const r of [...rows].sort((x, y) => x.credit.text.localeCompare(y.credit.text, "de") || (x.credit.id < y.credit.id ? -1 : 1))) {
    // a family whose very line stands in the list already is that source
    if (taken.has(r.credit.id) || (r.shown !== false && sources.some((l) => sameLine(l.credit.text, r.credit.text)))) continue;
    if (r.shown ?? used(r.credit.id)) sources.push({ credit: r.credit, facts: r.facts });
    else hidden.push(r.credit.id);
  }
  return { sources, hidden };
}

const BUILT_LIST: SourceList = { sources: BUILT_CREDITS.map((credit) => ({ credit, facts: null })), hidden: [] };
let rows: readonly SourceRow[] | null = null;
let held: { readonly list: SourceList; readonly credits: readonly SourceCredit[]; readonly byId: ReadonlyMap<string, SourceCredit>; readonly entries: ReadonlySet<string>; readonly facts: ReadonlyMap<string, SourceFacts>; readonly used: number } | null = null;

/** The list now, written anew when the API gave a new one or credited a further source. */
function current(): NonNullable<typeof held> {
  const n = usedCount();
  if (held === null || (rows !== null && held.used !== n)) {
    const list = rows === null ? BUILT_LIST : sourceListOf(rows);
    const credits = list.sources.map((x) => x.credit);
    held = { list, credits, byId: new Map(credits.map((c) => [c.id, c] as const)), entries: new Set(list.sources.flatMap((x) => (x.facts === null ? [] : [x.credit.id]))), facts: new Map(list.sources.flatMap((x) => (x.facts === null ? [] : [[x.credit.id, x.facts] as const]))), used: n };
  }
  return held;
}

/** Every source now, with its facts. */
export const listedSources = (): readonly ListedSource[] => current().list.sources;
/** The newest data of the sources and how many have some from the last `withinMs`; null while the API states no time. A time ahead of the clock is no reading. */
export function sourcesFresh(now: Date, withinMs: number): { readonly newest: Date; readonly within: number } | null {
  const times = listedSources().flatMap((x) => (x.facts?.dataAsOf == null || x.facts.dataAsOf > now ? [] : [x.facts.dataAsOf.getTime()]));
  return times.length === 0 ? null : { newest: new Date(Math.max(...times)), within: times.filter((t) => now.getTime() - t <= withinMs).length };
}
/** The families the API lists that are not shown. */
export const hiddenSources = (): readonly string[] => current().list.hidden;
/** Whether the API lists a family and says that its data is shown (`shown`); false while it says neither. */
export const isShownSource = (family: string): boolean => rows?.some((r) => r.credit.id === family && r.shown === true) ?? false;
/** Every credit line now, in the list's order. */
export const sourceCredits = (): readonly SourceCredit[] => current().credits;
/** The credit line of a source id, or undefined. */
export const sourceCredit = (id: string): SourceCredit | undefined => current().byId.get(id);

/** The licence a source's credit is under as the API names it now, else as it did when the copy was made; null: it names none. */
export function licenceNameOf(c: SourceCredit): string | null {
  const facts = current().facts.get(c.id)?.licence;
  return c.licence?.name ?? (facts === undefined || facts.kind === "own" ? (c.licenceName ?? null) : facts.name);
}

/** The lines the API lists beyond the image's copy. */
export const addedCredits = (): readonly SourceCredit[] => current().credits.filter((c) => !BUILT_IDS.has(c.id));
/** The list's own id of a source an answer credits: its line's, else its family's; null for one without an entry (not in the list, or no facts stated). */
export function listedIdOf(a: { readonly family: string; readonly text: string }): string | null {
  const { byId, credits, entries } = current();
  const own = byId.get(a.family) ?? byId.get(`${FEED_PREFIX}${a.family}`);
  // one entry per line: two families under the very same line lead to the first one's
  const line = own !== undefined && sameLine(own.text, a.text) ? credits.find((c) => c.text === own.text) : credits.find((c) => sameLine(c.text, a.text));
  const id = (line ?? own)?.id;
  return id === undefined || !entries.has(id) ? null : id;
}

/** Takes `next` as the API's rows from now on (null: the image's copy again). The refresh's; tests call it. */
export function holdSourceRows(next: readonly SourceRow[] | null): void {
  rows = next;
  held = null;
}

/** One ask: the rows taken when the answer is a list; false, a log line and the list as it was when it is not. */
export async function refreshSourceList(o: ApiClientOptions): Promise<boolean> {
  const api = createApiClient(o);
  const [de, en] = await Promise.all([api.get<unknown, typeof SOURCES_PATH>(SOURCES_PATH, undefined, { lang: "de" }), api.get<unknown, typeof SOURCES_PATH>(SOURCES_PATH, undefined, { lang: "en" })]);
  const next = de === null ? null : sourceRowsOf(de, en);
  if (de === null || next === null) {
    logLine(40, { kind: "source_list_refused", key: "sources" }, de === null ? "the API gave no list of sources: the last good list stays" : "the API's answer is no list of sources: the last good list stays");
    return false;
  }
  holdSourceRows(next);
  const faults = incompleteOf(de.data);
  if (faults.length > 0) logLine(50, { kind: "source_incomplete", key: "sources", count: faults.length }, `sources without a credit line or a link, not shown: ${faults.join(", ")}`);
  const bare = listedSources().filter((x) => x.facts === null).map((x) => x.credit.id);
  if (bare.length > 0) logLine(40, { kind: "source_without_facts", key: "sources", count: bare.length }, `listed sources the API states no legal facts of: ${bare.join(", ")}`);
  const hidden = hiddenSources();
  if (hidden.length > 0) logLine(30, { kind: "source_hidden", key: "sources", count: hidden.length }, "sources the API lists that no answer credited yet, or that it holds back: counted here, not shown");
  return true;
}

const watching = new Set<string>();
/** Asks the API of `baseUrl` now and again and again, outside any request; once per process and API. */
export function watchSourceList(baseUrl: string, o: { readonly refresh?: (o: ApiClientOptions) => Promise<boolean>; readonly refreshMs?: number; readonly retryMs?: number } = {}): void {
  if (watching.has(baseUrl)) return;
  watching.add(baseUrl);
  const refresh = o.refresh ?? refreshSourceList;
  const round = async (): Promise<void> => {
    const good = await refresh({ baseUrl });
    outsideRequests(() => setTimeout(() => void round(), good ? (o.refreshMs ?? SOURCES_REFRESH_MS) : (o.retryMs ?? SOURCES_RETRY_MS))).unref();
  };
  outsideRequests(() => void round());
}
