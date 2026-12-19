/**
 * The home's "motorways most affected now" block from viafrei-api (viafrei-web#13), the main app's
 * `renderMotorwayTop` in the site: the motorways with a closure or a jam now, worst first (closures and jams, then
 * the longest delay, warnings, roadworks, then road order), each one link with its shield, its route ends where the
 * API names them and its non-zero counts as chips; the call to every motorway; the sources.
 *
 * It reads GET /v1/motorways (the read the roads fact already makes, so the cache answers it once) with its
 * row fields `counts`, `worstDelayS` and `ends` (served since group 1). Each outcome says itself:
 * no answer is the error note; an answer kept past its life is the stale note with its time; an answer without the
 * counts (today's API) is the error note too, never a list ranked on figures it does not hold.
 */
import { esc, motorwayBadge } from "@viafrei/design";
import type { ApiCache, CachedReadOptions } from "../api/cache.js";
import { MOTORWAY_REGISTER, compareMotorways, motorwayPath } from "../site/motorways.js";
import { pathFor, type Lang } from "../site/pages.js";
import { BLOCKS_COPY, fill, plural } from "./copy.js";
import { atOf, berlinWhen, contextOf, creditsOf, foldLongCredits, readBlock, sourcesFoot, type BlockRead } from "./common.js";
import { MOTORWAY_STAND_FAMILY, standOf } from "../home/germany-now.js";

/** How many motorways the home lists, on every screen (web#123 § 4, owner redesign 2026-12-06: was five on a phone and ten in
 * the desktop's heat strip); the rest are one click away in the Autobahn directory, the block's own call to every motorway. */
export const MOTORWAY_TOP_MAX = 5;
export const MOTORWAYS_PATH = "/v1/motorways";

export type MotorwayCounts = { readonly closures: number; readonly jams: number; readonly warnings: number; readonly roadworks: number };
export type MotorwayTopRow = { readonly road: string; readonly counts: MotorwayCounts; readonly worstDelayS: number | null; readonly ends: { readonly from: string; readonly to: string } | null };
export type BlockState = "ok" | "empty" | "stale" | "unavailable" | "error";
export type BlockHtml = { readonly html: string; readonly state: BlockState };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
function countsOf(v: unknown): MotorwayCounts | null {
  if (!isObj(v)) return null;
  const { closures, jams, warnings, roadworks } = v;
  return count(closures) && count(jams) && count(warnings) && count(roadworks) ? { closures, jams, warnings, roadworks } : null;
}
const endsOf = (v: unknown): MotorwayTopRow["ends"] => (isObj(v) && typeof v["from"] === "string" && typeof v["to"] === "string" && v["from"] !== "" && v["to"] !== "" ? { from: v["from"], to: v["to"] } : null);

/** The rows that carry their counts; null when none does (an answer without the field, as one recorded before group 1). */
export function motorwayTopRows(data: unknown): readonly MotorwayTopRow[] | null {
  if (!Array.isArray(data)) return null;
  const out: MotorwayTopRow[] = [];
  for (const x of data) {
    if (!isObj(x) || typeof x["road"] !== "string") continue;
    const counts = countsOf(x["counts"]);
    if (counts === null) continue;
    const d = x["worstDelayS"];
    out.push({ road: x["road"], counts, worstDelayS: typeof d === "number" && d >= 0 ? d : null, ends: endsOf(x["ends"]) });
  }
  return out.length === 0 ? null : out;
}

const troubled = (r: MotorwayTopRow): boolean => r.counts.closures + r.counts.jams > 0;
function worstFirst(a: MotorwayTopRow, b: MotorwayTopRow): number {
  const s = (r: MotorwayTopRow): readonly number[] => [r.counts.closures + r.counts.jams, r.worstDelayS ?? 0, r.counts.warnings, r.counts.roadworks];
  const x = s(a);
  const y = s(b);
  for (let k = 0; k < x.length; k += 1) if (x[k] !== y[k]) return (y[k] ?? 0) - (x[k] ?? 0);
  return compareMotorways(a.road, b.road);
}

/** A card's chips: the non-zero counts, the jams with the longest delay where one is given (from a minute on). */
export function topChips(lang: Lang, n: MotorwayCounts, delayS: number | null): string {
  const w = BLOCKS_COPY[lang].counts;
  const delay = delayS !== null && delayS >= 60 ? ` ${fill(BLOCKS_COPY[lang].motorwayTop.delay, { m: Math.round(delayS / 60) })}` : "";
  const chip = (kind: string, text: string): string => `<span class="mwk mwc--${kind}">${esc(text)}</span>`;
  return [
    n.closures > 0 ? chip("closure", plural(lang, w.closures, n.closures)) : "",
    n.jams > 0 ? chip("jam", plural(lang, w.jams, n.jams) + delay) : "",
    n.warnings > 0 ? chip("warning", plural(lang, w.warnings, n.warnings)) : "",
    n.roadworks > 0 ? chip("roadworks", plural(lang, w.roadworks, n.roadworks)) : "",
  ].join("");
}

/** The block from one read (null: no answer and nothing kept). */
export function renderMotorwayTop(lang: Lang, r: BlockRead | null): BlockHtml {
  const c = BLOCKS_COPY[lang].motorwayTop;
  const open = `<section class="motorway-top" id="motorway-top" aria-labelledby="motorway-top-t"><h2 class="motorway-top__h" id="motorway-top-t">${esc(c.head)}</h2>`;
  // the catalogue of every motorway, the site's own register's count, in every state of the block
  const all = `<p class="motorway-top__cta"><a class="btn btn--primary" href="${esc(pathFor("motorways", lang))}">${esc(fill(c.cta, { n: MOTORWAY_REGISTER.length }))} →</a></p>`;
  const note = (text: string, state: BlockState): BlockHtml => ({ html: `${open}<p class="motorway__note">${esc(text)}</p>${all}</section>`, state });
  if (r === null) return note(c.liveError, "error");
  const rows = motorwayTopRows(r.data);
  if (rows === null) return note(c.liveError, "unavailable");
  const at = atOf(r);
  // the owner rule: the Stand is the Autobahn GmbH tick (the freshest delivering source), not the oldest feed's check
  const s = standOf(r.meta, MOTORWAY_STAND_FAMILY);
  if (s === null) return note(c.liveError, "unavailable");
  const stand = berlinWhen(lang, new Date(s.at), at);
  if (r.stale || s.stale) return note(fill(c.stale, { t: stand }), "stale");
  // prod 0.11.7's motorway foot (the digest's `motorwayFootHtml`): the "Daten:" line, the lines that stay in view
  // (`mustShow`: a condition, a note) in view, the rest under "Quellen und Lizenzen" (FS-2026-11-06 FS9 (c))
  const foot = `<footer class="motorway__foot">${sourcesFoot(lang, creditsOf(contextOf(lang, r)))}</footer>`;
  const top = rows.filter(troubled).sort(worstFirst).slice(0, MOTORWAY_TOP_MAX);
  if (top.length === 0) return { html: `${open}<p class="motorway__none">${esc(fill(c.none, { t: stand }))}</p>${all}${foot}</section>`, state: "empty" };
  const lis = top.map((x) => {
    const route = x.ends === null ? "" : `<span class="mwcard__r" translate="no">${esc(x.ends.from)} – ${esc(x.ends.to)}</span>`;
    return `<li><a class="mwcard" href="${esc(motorwayPath(lang, x.road))}">${motorwayBadge(esc(x.road), { href: null })}${route}<span class="mwcard__c">${topChips(lang, x.counts, x.worstDelayS)}</span></a></li>`;
  });
  const lead = esc(fill(c.lead, { t: stand }));
  const list = `<ol class="motorway-top__list" aria-label="${esc(c.listLabel)}">${lis.join("")}</ol>`;
  // owner 2026-12-11: a credit block longer than `WEB_FOLD_CREDIT_LINES` folds whole with the list (FS1–FS4), the heading
  // standing and the lead the fold's summary (it carries the time only, no figure: FS4), the call to every motorway after
  // it; at or under the limit the block stands as prod 0.11.7 showed it
  const folded = foldLongCredits(lang, list + foot, `<span class="motorway-top__lead">${lead}</span>`);
  if (folded !== list + foot) return { html: `${open}${folded}${all}</section>`, state: "ok" };
  return { html: `${open}<p class="motorway-top__lead">${lead}</p>${list}${all}${foot}</section>`, state: "ok" };
}

/**
 * The block as the home places it, by the rule the digest's panel had (`NationalBand.astro`): a
 * block that did not arrive (no answer and nothing kept) is left out of the page, and the live map's loader with it;
 * the list of every motorway stays in the band's road links. Every other state is shown as written.
 */
export function motorwayTopForHome(b: BlockHtml): { readonly kind: "ok"; readonly html: string } | { readonly kind: "failed" } {
  return b.state === "error" ? { kind: "failed" } : { kind: "ok", html: b.html };
}

/** GET /v1/motorways through the site cache, written as the block. */
export async function fetchMotorwayTopFromApi(lang: Lang, cache: ApiCache, o: Pick<CachedReadOptions, "timeoutMs"> = {}): Promise<BlockHtml> {
  return renderMotorwayTop(lang, await readBlock(cache, lang, MOTORWAYS_PATH, undefined, o));
}
