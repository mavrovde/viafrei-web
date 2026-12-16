/**
 * The stretch page's no-script card pager and charging filter, from viafrei-api, where the
 * main app's digest answered them:
 *  - `?<card>=N` (#1061, a card's first N pages) on a stretch or a direction: the conditions read follows the API's own
 *    paging (`limit`, `cursor` from `meta.page.nextCursor`, released) for up to N pages, at most
 *    `MOTORWAY_PAGER_PAGES_MAX`, the situations of every page in one list, so the cards list them all (each card's "show
 *    all" holds the rows past its first ones); on the road page and an exit page the key opens the card's own pager
 *    instead (`motorway-card-pager.ts`);
 *  - `ev_op`, `ev_kw`, `ev_plug`, `ev_free`, `ev_term` (#1081): the charging read asked with `listMotorwayCharging`'s
 *    filter parameters (proposed: `operator`, `power_bands`, `connector`, `only_available`, `conditions`).
 */
import { LIMITER_MIN_START_MS, type ApiCache, type CachedAnswer } from "../api/cache.js";
import { apiLangFor, type ApiParams } from "../api/client.js";
import { SETTINGS } from "../lib/settings.js";
import { budgetLeft } from "../lib/page-budget.js";
import type { Lang } from "../site/pages.js";
import { blockReadOf, type BlockRead } from "./common.js";

/** The most pages of the conditions a `?<card>=N` address reads (`WEB_MOTORWAY_PAGER_PAGES_MAX`). */
export const MOTORWAY_PAGER_PAGES_MAX = SETTINGS.motorwayPagerPagesMax;

/** Situations asked per page of a motorway's conditions (`WEB_MOTORWAY_CONDITIONS_LIMIT`, the API's `limit`). */
export const MOTORWAY_CONDITIONS_LIMIT = SETTINGS.motorwayConditionsLimit;

/** Situations the road page and an exit page ask in their one conditions read (`WEB_MOTORWAY_CONDITIONS_FIRST_LIMIT`, 0.12.8's 20). */
export const MOTORWAY_CONDITIONS_FIRST_LIMIT = SETTINGS.motorwayConditionsFirstLimit;

/** The whole list's own deadline (`WEB_MOTORWAY_WHOLE_LIST_BUDGET_MS`), measured from the start of the page's read. */
export const MOTORWAY_WHOLE_LIST_BUDGET_MS = SETTINGS.motorwayWholeListBudgetMs;

/**
 * The deadline the conditions' later pages share: for one read (`pages` 1) the request's own (`endsAt`); for the whole
 * list the later of it and the whole list's own (`MOTORWAY_WHOLE_LIST_BUDGET_MS` from `started`), so an opened card is
 * read to its end and lists what it counts, not cut at a person's two-second page budget (prod 2026-12-16, A7). No
 * request deadline at all stays none.
 */
export function wholeListEndsAt(endsAt: number | undefined, pages: number, started: number = Date.now()): number | undefined {
  return endsAt === undefined || pages <= 1 ? endsAt : Math.max(endsAt, started + MOTORWAY_WHOLE_LIST_BUDGET_MS);
}

/** Later pages of a motorway's conditions asked at once ahead of the cursor chain (`WEB_MOTORWAY_CONDITIONS_CONCURRENCY`); 1 = one after another. */
export const MOTORWAY_CONDITIONS_CONCURRENCY = SETTINGS.motorwayConditionsConcurrency;

const CONDITIONS = "/v1/motorways/{road}/conditions" as const;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The next page's cursor an answer names (`meta.page.nextCursor`), or null on the last page. */
function nextCursorOf(envelope: unknown): string | null {
  const page = isObj(envelope) && isObj(envelope["meta"]) ? envelope["meta"]["page"] : null;
  const c = isObj(page) && page["hasMore"] === true ? page["nextCursor"] : null;
  return typeof c === "string" && /^[0-9]{1,4}$/u.test(c) ? c : null;
}

/** How many situations the filters keep before limit and cursor (`data.counts`, summed over the families), or null without counts. */
function keptOf(data: Record<string, unknown>): number | null {
  const counts = data["counts"];
  if (!Array.isArray(counts) || counts.length === 0) return null;
  let n = 0;
  for (const c of counts as readonly unknown[]) {
    const k = isObj(c) ? c["situations"] : null;
    if (typeof k !== "number" || !Number.isInteger(k) || k < 0) return null;
    n += k;
  }
  return n;
}

/**
 * The cursors of the later pages, asked ahead of the chain (prod 2026-12-15, web 0.12.9: a road's pages read one after
 * another, 429 ms each, took the motorway pages' p90 from 1483 to 2981 ms): from the first page's cursor in steps of
 * `limit`, as far as the kept count (`keptOf`) reaches and `pages` allows. Empty when the query names no limit, the
 * answer no counts, or the first cursor is not the offset past a full first page; a guess the chain does not confirm is
 * never used (`readConditionsPages`).
 */
export function cursorsAhead(first: string, limit: unknown, kept: number | null, pages: number): readonly string[] {
  const step = typeof limit === "number" ? limit : typeof limit === "string" && /^[0-9]{1,3}$/u.test(limit) ? Number(limit) : NaN;
  const at = Number(first);
  // the first page full at the asked limit names the cursor `limit` when the cursor is the offset; any other first cursor: no guess
  if (kept === null || !Number.isInteger(step) || step <= 0 || at !== step) return [];
  const out: string[] = [];
  for (let c = at; c < kept && out.length < pages - 1; c += step) out.push(String(c));
  return out;
}

/** The conditions as `readConditionsPages` read them: the block's read, and whether the API holds rows past the pages read. */
export type ConditionsRead = BlockRead & { readonly more: boolean };

/**
 * The conditions for `query` over up to `pages` pages: the first page as a block reads it, its `situations` joined by
 * those of the pages after it, in the order of the cursor each names, and `more` when the API names a page past the
 * last one read (the cards then offer the whole list, `?<card>=N`). Every page is asked in the language the block's own
 * read asks (`apiLangFor`: a message-text read, in the page's own language), and the first page's cursor is taken from
 * its own answer (prod 2026-12-16, web 0.12.10: a second read of the first page in "en" missed the cache on every page
 * in another language, one more full conditions call after the first, and the later pages' rows came in English).
 * The later pages the counts announce are asked at once, `concurrency` at a time (`cursorsAhead`); a page is taken only
 * when its cursor is the one the page before named, so the list is the one the chain reads, and past a guess the chain
 * did not confirm it reads on one by one; a page asked ahead and not taken is given up (its signal). A later page that
 * fails ends the list there (the cards say what the pages read hold); null only when the first page gave no answer. The
 * later pages share ONE deadline (review of #200): the request's (`endsAt`, `locals.budgetEndsAt`), else the first
 * read's start plus `timeoutMs`; each is given only what is left of it, and none is asked once less than the limiter's
 * least start is left.
 */
export async function readConditionsPages(cache: ApiCache, lang: Lang, query: ApiParams<typeof CONDITIONS>, pages: number, o: { readonly timeoutMs?: number; readonly first?: boolean; readonly endsAt?: number; readonly concurrency?: number } = {}): Promise<ConditionsRead | null> {
  const started = Date.now();
  const { endsAt, concurrency = MOTORWAY_CONDITIONS_CONCURRENCY, ...read } = o;
  const apiLang = apiLangFor(CONDITIONS, lang);
  const deadline = endsAt ?? (o.timeoutMs === undefined ? undefined : started + o.timeoutMs);
  // the whole list's reads (`pages` above 1) may wait in their lane's queue through what is left of its deadline
  // (`CachedReadOptions.waitMs`, web 0.12.13: under the morning's queue a two-second wait refused them), each call
  // still ending at the cache's ceiling
  const waitOf = (left: number) => (pages > 1 && Number.isFinite(left) ? { waitMs: left } : {});
  const answer = await cache.get<unknown>(CONDITIONS, query, { apiLang, ...read, ...waitOf(budgetLeft(deadline)) });
  const first = blockReadOf(answer);
  if (first === null) return null;
  let cursor = answer.state === "fresh" || answer.state === "stale" ? nextCursorOf(answer.envelope) : null;
  if (pages <= 1 || !isObj(first.data)) return { ...first, more: cursor !== null };
  const optsOf = (left: number) => ({ apiLang, ...waitOf(left), ...(Number.isFinite(left) ? { timeoutMs: Math.min(o.timeoutMs ?? left, left) } : o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs }) });
  const situations: unknown[] = Array.isArray(first.data["situations"]) ? [...(first.data["situations"] as readonly unknown[])] : [];
  // a row's identity: its id, or the row itself when it names none (never merged with another)
  const idOf = (x: unknown): unknown => (isObj(x) && typeof x["id"] === "string" ? x["id"] : x);
  const seen = new Set<unknown>(situations.map(idOf));
  // the later pages asked ahead, `concurrency` in flight; a read of a cursor the chain names is taken from here
  const ahead = cursor === null || concurrency <= 1 ? [] : cursorsAhead(cursor, query.limit, keptOf(first.data), pages);
  const asked = new Map<string, { readonly p: Promise<CachedAnswer<unknown> | null>; readonly stop: AbortController }>();
  const taken = new Set<string>();
  let next = 0;
  const askAhead = (upTo: number): void => {
    for (; next < ahead.length && next < upTo; next += 1) {
      const left = budgetLeft(deadline);
      if (left <= LIMITER_MIN_START_MS) return;
      const c = ahead[next]!;
      const stop = new AbortController();
      // a page asked ahead that fails is only a guess lost: the chain then reads that cursor itself
      const p = cache.get<unknown>(CONDITIONS, { ...query, cursor: c }, { ...optsOf(left), signal: stop.signal }).catch(() => null);
      asked.set(c, { p, stop });
    }
  };
  askAhead(concurrency);
  try {
    for (let n = 2; n <= pages && cursor !== null; n += 1) {
      // the deadline spent: the rows read stand, the next page is not asked
      if (budgetLeft(deadline) <= LIMITER_MIN_START_MS) break;
      const early = asked.get(cursor);
      if (early !== undefined) taken.add(cursor);
      // a guess that failed (an error answer, or a read given up) is only a guess lost: the chain reads that cursor itself
      const guessed = early === undefined ? null : await early.p;
      const held = guessed !== null && (guessed.state === "fresh" || guessed.state === "stale") ? guessed : null;
      const r = held ?? (await cache.get<unknown>(CONDITIONS, { ...query, cursor }, optsOf(budgetLeft(deadline))));
      // the next guesses go out as soon as the chain took one, so `concurrency` stay in flight
      if (early !== undefined) askAhead(ahead.indexOf(cursor) + 1 + concurrency);
      if (r.state !== "fresh" && r.state !== "stale") break;
      const d = isObj(r.envelope) ? r.envelope["data"] : null;
      // a page that adds no row ends the chain (a cursor the API repeats, or a page past the rows)
      const fresh = isObj(d) && Array.isArray(d["situations"]) ? (d["situations"] as readonly unknown[]).filter((x) => !seen.has(idOf(x))) : [];
      if (fresh.length === 0) break;
      for (const x of fresh) seen.add(idOf(x));
      situations.push(...fresh);
      cursor = nextCursorOf(r.envelope);
    }
  } finally {
    // the pages asked ahead that the chain did not take are given up: queued, they leave the limiter's queue
    for (const [c, x] of asked) if (!taken.has(c)) x.stop.abort();
  }
  return { ...first, data: { ...first.data, situations }, more: cursor !== null };
}

/** `listMotorwayCharging`'s filter parameters (proposed) for an address's `ev_*` keys; empty without one. */
export type ChargingAsk = { readonly operator?: string; readonly power_bands?: string; readonly connector?: string; readonly only_available?: boolean; readonly conditions?: string };

const BANDS: ReadonlySet<string> = new Set(["ac", "mid", "fast", "hpc"]);
const PLUGS: ReadonlySet<string> = new Set(["ccs2", "type2", "chademo", "mcs"]);
const TERMS: ReadonlySet<string> = new Set(["open247", "card", "free", "public"]);

/** The values of one `ev_*` key, a comma list or repeated, those `allowed` keeps, once each, in the address's order. */
const valuesOf = (params: URLSearchParams, k: string, allowed: (v: string) => boolean): readonly string[] => [
  ...new Set(
    params
      .getAll(k)
      .flatMap((v) => v.split(","))
      .map((v) => v.trim().toLowerCase())
      .filter(allowed),
  ),
];

/** The charging read's filter for an address (#1081 D3: a value of no known meaning is dropped, the card unfiltered by it). */
export function chargingAskOf(params: URLSearchParams): ChargingAsk {
  const operator = valuesOf(params, "ev_op", (v) => /^[a-z0-9äöüß-]{1,80}$/u.test(v))[0];
  const bands = valuesOf(params, "ev_kw", (v) => BANDS.has(v));
  const plugs = valuesOf(params, "ev_plug", (v) => PLUGS.has(v));
  const terms = valuesOf(params, "ev_term", (v) => TERMS.has(v));
  return {
    ...(operator === undefined ? {} : { operator }),
    ...(bands.length === 0 ? {} : { power_bands: bands.join(",") }),
    ...(plugs.length === 0 ? {} : { connector: plugs.join(",") }),
    ...(params.get("ev_free") === "1" ? { only_available: true } : {}),
    ...(terms.length === 0 ? {} : { conditions: terms.join(",") }),
  };
}
