/**
 * What every block written from an API answer shares (viafrei-web#13): the answer's frame read once, the "as of"
 * time, and the sources footer — the main app's `sourcesFootHtml`: the publishers named in one line, the lines a
 * person must see in view, the rest in one native `<details>`. Every credit line comes from the answer's
 * `meta.attribution` (and its notes from `meta.notes`), printed as it arrives; none is written here.
 */
import { alwaysShownText, esc, foldWhole, PAGE_HEAD_COPY, shortSource, textOf } from "@viafrei/design";
import type { ApiCache, CachedAnswer, CachedReadOptions } from "../api/cache.js";
import type { ApiGetPath, ApiParams } from "../api/client.js";
import { metaOf, standOf, type Attribution, type NowMeta } from "../home/germany-now.js";
import { adapterLine, creditLine, looseNotes, type RenderContext } from "../home/tiles-render.js";
import { dateTimeFormat, relativeTimeFormat } from "../lib/intl-formats.js";
import { TAGS } from "../lib/dates.js";
import { SETTINGS } from "../lib/settings.js";
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { apiLangFor } from "../api/client.js";

/** An instant's Europe/Berlin calendar day, `YYYY-MM-DD`. */
export function berlinDayOf(at: Date): string {
  return dateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/**
 * The speed rows still true on `now`'s Europe/Berlin day: an announced mobile check whose last day (`lastDay`, else
 * `firstDay`) is before that day is left out. The API leaves such a check out of a fresh answer; a copy held across
 * midnight still lists it, so the card drops it when it renders.
 */
export function speedRowsOn<T>(rows: readonly T[], now: Date): T[] {
  const today = berlinDayOf(now);
  return rows.filter((x) => {
    if (!isObj(x) || x["kind"] !== "mobile_announced") return true;
    const last = typeof x["lastDay"] === "string" ? x["lastDay"] : typeof x["firstDay"] === "string" ? x["firstDay"] : null;
    return last === null || last >= today;
  });
}

/** One read of an API answer: its data, its meta, and how long the site's cache has held it (stale = kept past its life). */
export type BlockRead = { readonly data: unknown; readonly meta: NowMeta; readonly heldMs: number; readonly stale: boolean };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * `r` with `kept`, some of its rows, as its data, and the credits a read giving only those rows carries: the lines of
 * the kept rows' families, and every line that credits no row of the answer (the API's own credits of an answer).
 */
export function withRows(r: BlockRead, kept: readonly Readonly<Record<string, unknown>>[]): BlockRead {
  const all = Array.isArray(r.data) ? r.data.filter(isObj) : [];
  const family = (x: Readonly<Record<string, unknown>>): unknown => x["sourceFamily"];
  const rowFamilies = new Set(all.map(family));
  const keptFamilies = new Set(kept.map(family));
  const attribution = r.meta.attribution.filter((a) => keptFamilies.has(a.family) || !rowFamilies.has(a.family));
  return { ...r, data: kept, meta: { ...r.meta, attribution } };
}

/**
 * GET `path` through the site cache; null when the API failed and nothing is kept, or the frame does not hold. `first`:
 * a read of the page's own, started before any card read when calls queue (`CachedReadOptions.first`).
 */
export async function readBlock<P extends ApiGetPath>(cache: ApiCache, lang: Lang, path: P, params: ApiParams<P> | undefined, o: Pick<CachedReadOptions, "timeoutMs" | "first" | "signal"> = {}): Promise<BlockRead | null> {
  return blockReadOf(await cache.get<unknown>(path, params, { apiLang: apiLangFor(path, lang), ...o }));
}

/** A cached answer as a block reads it (`readBlock`): its data, meta and age, or null for no answer or an envelope without meta. */
export function blockReadOf(answer: CachedAnswer<unknown>): BlockRead | null {
  if (answer.state !== "fresh" && answer.state !== "stale") return null;
  const e = answer.envelope;
  if (!isObj(e) || !isObj(e["meta"])) return null;
  const meta = metaOf(e["meta"]);
  return meta === null ? null : { data: e["data"], meta, heldMs: answer.ageMs, stale: answer.state === "stale" };
}

/** The instant the page is written at: the answer's own time plus how long the cache held it. */
export const atOf = (r: BlockRead): Date => new Date(Date.parse(r.meta.generatedAt) + r.heldMs);

/**
 * A parking site's reading as a page may show it: none for a site behind the SID terms (`termsRequired`), whatever the
 * answer carries, so every card writes it as a site with no reading and only the gate's click reveals a figure (#707).
 * The click's own answer (`accept_terms`) carries `termsRequired: false`, so a revealed figure still shows.
 */
export function shownOccupancy(x: Readonly<Record<string, unknown>>): Record<string, unknown> | null {
  const o = x["occupancy"];
  return x["termsRequired"] === true || typeof o !== "object" || o === null || Array.isArray(o) ? null : (o as Record<string, unknown>);
}

/** An instant of an answer; null when it is absent or no date, so a malformed one is left out and never fails the page (a formatter throws on it). */
export function instant(v: unknown): Date | null {
  const ms = typeof v === "string" ? Date.parse(v) : Number.NaN;
  return Number.isNaN(ms) ? null : new Date(ms);
}

/** The main app's `berlinWhen`: the Berlin clock time today, else the short date with it (and the year when another). */
export function berlinWhen(lang: Lang, d: Date, now: Date): string {
  const day = berlinDayOf;
  const opts: Intl.DateTimeFormatOptions =
    day(d) === day(now)
      ? { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }
      : { timeZone: "Europe/Berlin", day: "numeric", month: "short", ...(day(d).slice(0, 4) === day(now).slice(0, 4) ? {} : { year: "numeric" }), hour: "2-digit", minute: "2-digit" };
  return dateTimeFormat(TAGS[lang], opts).format(d);
}

/** The main app's `berlinWhenDay`: yesterday by its word, else `berlinWhen`. */
export function berlinWhenDay(lang: Lang, d: Date, now: Date): string {
  const day = (x: Date): number => Date.parse(`${dateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(x)}T00:00:00Z`);
  if ((day(d) - day(now)) / 86_400_000 !== -1) return berlinWhen(lang, d, now);
  const word = relativeTimeFormat(TAGS[lang], { numeric: "auto" }).format(-1, "day");
  return `${word}, ${dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(d)}`;
}

/** The source family of the DWD's official warnings: what "no warning" rests on. */
export const DWD_WARNINGS_FAMILY = "dwd_warnings";

/**
 * Whether an answer's DWD warnings are old, and since when (null when no instant is known): the API calls the family
 * stale in its freshness, or the answer is the site's own copy kept past its life. Null for current warnings. An answer
 * with old warnings and none listed is no "no warning": nobody knows whether one applies.
 */
export function oldWarningsOf(r: BlockRead): { readonly at: Date | null } | null {
  const f = r.meta.freshness?.find((x) => x.family === DWD_WARNINGS_FAMILY);
  if (f?.stale !== true && !r.stale) return null;
  return { at: instant(f === undefined ? r.meta.generatedAt : f.dataAsOf) };
}

const STALE_OPEN = '<p class="pcard__note fresh fresh--stale">';
/**
 * The one line every card says old data with: "Stand 06:35, möglicherweise veraltet", after the source's name where the
 * card mixes sources. `at` null: the source's data was never known current, so there is no time to say.
 */
export function staleNote(lang: Lang, at: Date | null, now: Date, source: string | null = null): string {
  const c = BLOCKS_COPY[lang];
  const name = source === null ? "" : `<span translate="no">${esc(source)}</span> · `;
  const words = at === null ? `<span class="fresh__w">${esc(c.mw.panels.state.stale)}</span>` : `<time class="fresh__t" datetime="${esc(at.toISOString())}">${esc(fill(c.sources.old, { t: berlinWhen(lang, at, now) }))}</time>`;
  return `${STALE_OPEN}${name}${words}</p>`;
}

/** The line of an answer that is the site's own copy kept past its life, because the API did not answer again; "" for a current one. */
export function staleHtml(lang: Lang, r: BlockRead, now: Date): string {
  return r.stale ? staleNote(lang, instant(standOf(r.meta)?.at ?? r.meta.generatedAt), now) : "";
}

/**
 * The lines of the sources a card shows (`shown`) whose data the API calls old (`meta.freshness`, its own threshold per
 * source): one per publisher, its oldest instant, named only where the card shows more than one publisher. The rows
 * stay: a closure left out would be worse than one that may be over. "" when every source is current. Its "today" is
 * the page's (`atOf`: the answer's time and how long it was kept), so a copy kept across midnight says the date.
 */
export function staleSourcesHtml(lang: Lang, r: BlockRead, shown: readonly Attribution[]): string {
  const old = new Map((r.meta.freshness ?? []).filter((f) => f.stale === true).map((f) => [f.family, instant(f.dataAsOf)]));
  if (old.size === 0) return "";
  const nameOf = (a: Attribution): string => shortSource(a.text) || a.text;
  const byName = new Map<string, Date | null>();
  for (const a of shown) {
    const at = old.get(a.family);
    if (at === undefined) continue;
    const name = nameOf(a);
    const seen = byName.get(name);
    if (seen === undefined || (at !== null && seen !== null && at.getTime() < seen.getTime())) byName.set(name, at);
  }
  const mixed = new Set(shown.map(nameOf)).size > 1;
  return [...byName].map(([name, at]) => staleNote(lang, at, atOf(r), mixed ? name : null)).join("");
}

/** The sources a motorway lamp is judged by: an old one gives no "green". */
const LAMP_FAMILY = "autobahn";
/** Whether an answer's lamps stand on old data: the site's copy is past its life, or the API calls the Autobahn GmbH's data stale. */
export const oldLampsOf = (r: BlockRead): boolean => r.stale || r.meta.freshness?.find((f) => f.family === LAMP_FAMILY)?.stale === true;
/** A lamp as a page may show it: green only on current data (null, "unknown", on old), a red or yellow one as it is. */
export const lampOn = <L extends string>(r: BlockRead, lamp: L | null): L | null => (lamp === "green" && oldLampsOf(r) ? null : lamp);

/** An Ampel's reason for old DWD warnings: the source, that it is old, and since when; never the word for a warning. */
export function oldWarningsReason(lang: Lang, at: Date | null, now: Date): string {
  const c = BLOCKS_COPY[lang].mw;
  return `${c.cards.kind.weather}: ${c.panels.state.stale}${at === null ? "" : ` · ${fill(c.page.stand, { t: berlinWhen(lang, at, now) })}`}`;
}

/** The context the home's credit lines are written in (`tiles-render.ts`), for a block's answer. */
export const contextOf = (lang: Lang, r: BlockRead): RenderContext => ({ lang, meta: r.meta, heldS: Math.floor(r.heldMs / 1000) });

/**
 * The block's credit lines: one per attribution of the answer, in its order, the unsplit notes once, and the licence
 * our adapted figures stand under once when any source is share-alike.
 */
export function creditsOf(c: RenderContext, list: readonly Attribution[] = c.meta.attribution): string {
  const sa = list.find((a) => a.shareAlike);
  // one line once: two families of one publisher under one licence (KVB's lift and escalator files) say the same line
  return [...new Set(list.map((a) => creditLine(c, a)))].join("") + looseNotes(c) + (sa === undefined ? "" : adapterLine(c, sa));
}

const BLOCK = /<(p|div)\b[^>]*>[\s\S]*?<\/\1>/gu;
/** A credit line the sources component keeps in view whole (the 2026-11-03 ruling): it stands beside a folded card too (#1176). */
export const mustShow = (block: string): boolean => {
  const open = block.slice(0, block.indexOf(">") + 1);
  return /class="credit credit--/u.test(open) || block.includes("credit__note") || alwaysShownText(textOf(block));
};

/** The most credit lines a card shows open (`WEB_FOLD_CREDIT_LINES`, owner 2026-12-11 "Fold everything needed"). */
export const FOLD_CREDIT_LINES = SETTINGS.foldCreditLines;

/** How many credit lines a card's HTML holds: each `<p class="credit …">`, in view or in its "Quellen und Lizenzen". */
export const creditLineCount = (html: string): number => (html.match(/<p class="credit[ "]/gu) ?? []).length;

/** FS5: a Tankerkönig/MTS-K line (its `credit--fuel` frame, or the publisher named in a line of its own). */
const FUEL_CREDIT = /credit--fuel|Tankerk(?:ö|oe|&ouml;)nig/iu;

/**
 * Owner 2026-12-11 ("Fold everything needed"): a card whose credit block holds more than `limit` lines folds WHOLE — its
 * data and every credit line in one closed native `<details class="fold fold--long">` (FS1, rendered on the server, no
 * script, the text in the DOM, open in print), so no credit folds away from data in view (FS2, FS4). The summary is
 * `labelHtml` (already escaped; the card's lead or its "… anzeigen") with the FS3 line naming every publisher inside;
 * a line of a class the ruling did not read stays in view after the fold (FS8, `foldWhole`), and a notice is never split
 * (`liftCredits`). A card crediting Tankerkönig never folds (FS5). At or under the limit the card is returned unchanged.
 */
export function foldLongCredits(lang: Lang, body: string, labelHtml: string, limit: number = FOLD_CREDIT_LINES): string {
  if (creditLineCount(body) <= limit || FUEL_CREDIT.test(body)) return body;
  return foldWhole(lang, body, labelHtml, "fold--long");
}

/** The most list rows a long data card shows open on a desktop (`WEB_FOLD_CARD_ROWS`, owner 2026-12-11 "Fold everything needed"). */
export const FOLD_CARD_ROWS = SETTINGS.foldCardRows;

/** How many list rows a card's HTML holds: each `<li>`, nested ones too (a row's own sub-list is still that row's length). */
export const listRowCount = (html: string): number => (html.match(/<li[\s>]/gu) ?? []).length;

/** A card body's own lead (`<p class="pcard__lead">` on a place, `<p class="stpage__lead">` on a station) at its start. */
const LEAD = /^<p class="(pcard__lead|stpage__lead)">([\s\S]*?)<\/p>/u;

/**
 * Owner 2026-12-11 ("Fold everything needed"): a long data card — one listing more than `limit` rows — folds WHOLE on a
 * desktop, as a card with too many credit lines does (`foldLongCredits`, the same `fold--long`): its rows and its credit
 * lines in one closed native `<details>` (FS1–FS3), its summary the card's lead, moved out of the body unchanged (else its
 * "<title> anzeigen", `fold--bare`), with the FS3 line naming every publisher inside. The lead is data in view, so the
 * lines the sources component keeps in view (`mustShow`: ALWAYS_SHOWN, `credit--…`, `credit__note`) stand right after
 * the fold (FS4), as a place card's phone fold keeps them beside its lamp (`foldCard`). Fuel never folds (FS5). The rows
 * are not split (the first ones open, the rest behind "alle n anzeigen"): measured, a split at any row count from 2 left
 * the rich world's place page 9.2 screens high at 1280 px, its road rows ~250 px each. At or under the limit the credit-
 * line rule alone applies.
 */
export function foldLongCard(lang: Lang, body: string, title: string, limit: number = FOLD_CARD_ROWS): string {
  if (listRowCount(body) <= limit || FUEL_CREDIT.test(body)) return foldLongCredits(lang, body, showLabel(lang, title));
  const m = LEAD.exec(body);
  if (m === null) return foldWhole(lang, body, showLabel(lang, title), "fold--long fold--rows fold--bare");
  // the lead is data standing in view, in the summary: the lines kept in view beside data (FS4, `mustShow`) stand after the fold
  return foldWhole(lang, body.slice(m[0].length), `<span class="${m[1] ?? ""}">${m[2] ?? ""}</span>`, "fold--long fold--rows", mustShow);
}

/** A card's "… anzeigen" summary label from its title (escaped). */
export const showLabel = (lang: Lang, title: string): string => esc(PAGE_HEAD_COPY[lang].showCounted.replace("{x}", () => title));

/** The main app's `sourcesFootHtml`: the credits as they are when nothing may be folded, else the line, the kept lines and the fold. */
export function sourcesFoot(lang: Lang, lines: string, also = ""): string {
  // the old sources' lines stand first and in view, never among the credits behind the disclosure
  const old = (lines.match(STALE_BLOCK) ?? []).join("");
  return old + creditsFoot(lang, old === "" ? lines : lines.replace(STALE_BLOCK, ""), also);
}
const STALE_BLOCK = /<p class="pcard__note fresh fresh--stale">[\s\S]*?<\/p>/gu;
function creditsFoot(lang: Lang, credits: string, also: string): string {
  const blocks = credits.match(BLOCK) ?? [];
  if (blocks.length === 0 || credits.replace(BLOCK, "").trim() !== "") return credits;
  const isCredit = (b: string): boolean => /^<p class="credit[ "]/u.test(b);
  const shown = blocks.filter((b) => isCredit(b) && mustShow(b));
  const folded = blocks.filter((b) => !shown.includes(b));
  if (folded.length === 0) return credits;
  const c = BLOCKS_COPY[lang].sources;
  // a line that is only the answer's notes (`looseNotes`) names no publisher
  const notesOnly = (b: string): boolean => b.startsWith('<p class="credit credit--note"><span class="credit__note"');
  // `also`: the credit lines that stand ABOVE the footer, inside a block of the card (#1193: the lorry block's ODbL
  // line, K7.1): the short line names every provider of the card's lines (#1120), theirs first, as their lines stand
  const inside = also.match(BLOCK) ?? [];
  const names = [...new Set([...inside, ...blocks].filter((b) => isCredit(b) && !notesOnly(b)).map((b) => shortSource(textOf(b))).filter((n) => n !== ""))];
  const list = names.map((n) => `<span translate="no">${esc(n)}</span>`).join(", ");
  const line = names.length === 0 ? "" : `<p class="sources__line">${fill(esc(c.credits), { list })}</p>`;
  return `${line}${shown.join("")}<details class="sources"><summary>${esc(c.creditsMore)}</summary>${folded.join("")}</details>`;
}
