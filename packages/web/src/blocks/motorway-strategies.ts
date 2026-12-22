/**
 * The road operator's switched strategies (0.11.7's `strategiesBlockHtml`, the strategic routing): the detour or guidance
 * the Autobahn GmbH recommends on a motorway now, under a head naming it as the one recommending, each line ending that it
 * is its recommendation and no route of ours. Two answers the pages already read carry them, so none is asked for them:
 *
 *  - the motorway page: `getMotorwayConditions`, `data.roadStatus.guidance` (the rows `listMotorwayPlans` states as
 *    `strategies`), the sources not current in `guidanceNotCurrent`;
 *  - a place's motorway card: `listNearby`, `motorways[].plans`, which is `listMotorwayPlans`' answer of each motorway.
 *
 * One language per page (#449): the publisher's German words on the German page, its own English on the English one; any
 * other page keeps the roads, the places and the times and says where the wording is. A source that is not current is
 * said with its last check, and nothing of it is shown. Never a lamp or a verdict of the page.
 */
import { esc } from "@viafrei/design";
import { pagedRows } from "../lib/card-rows.js";
import type { Lang } from "../site/pages.js";
import { berlinWhen, instant, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { registerAttribution } from "./motorway-first.js";
import { creditsFor } from "./motorway-layers.js";

/** One switched strategy as viafrei-api states it (`RoadStatusGuidance`), the texts trimmed, an empty one null. */
export type Strategy = {
  readonly road: string;
  readonly family: string;
  readonly detour: boolean;
  readonly via: string | null;
  readonly words: string | null;
  readonly title: string | null;
  readonly titleEn: string | null;
  readonly wordsEn: string | null;
  readonly places: readonly string[];
  readonly until: Date | null;
};
/** The strategies in force, and the last check of a strategy source that is not current (null: every one is, or none was ever read). */
export type Strategies = { readonly rows: readonly Strategy[]; readonly staleAt: Date | null };
export const NO_STRATEGIES: Strategies = { rows: [], staleAt: null };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): readonly Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;
/** The strategy sources' families: `listMotorwayPlans` names the plans' sources that are not current beside them. */
const isStrategyFamily = (f: string | null): boolean => f !== null && f.startsWith("routing_");
/** The strategy source whose rows are located through the BASt location code list, which is then credited beside it. */
const TMC_LOCATED = "routing_bab";

/** The strategies of an answer's two lists; one past its stated end at `at` (a kept answer's) is no longer in force. */
export function strategiesOf(rows: unknown, notCurrent: unknown, at: Date): Strategies {
  const kept = arr(rows).flatMap((x): Strategy[] => {
    const road = str(x["road"]);
    const family = str(x["sourceFamily"]);
    const until = instant(x["until"]);
    if (road === null || family === null || !isStrategyFamily(family) || (until !== null && until.getTime() <= at.getTime())) return [];
    const places = [str(x["from"]), str(x["to"])].filter((p): p is string => p !== null);
    return [{ road, family, detour: x["kind"] === "detour", via: str(x["via"]), words: str(x["words"]), title: str(x["title"]), titleEn: str(x["titleEnglish"]), wordsEn: str(x["wordsEnglish"]), places, until }];
  });
  const checks = arr(notCurrent)
    .filter((x) => isStrategyFamily(str(x["sourceFamily"])))
    .flatMap((x) => instant(x["lastChecked"])?.getTime() ?? []);
  return { rows: kept, staleAt: checks.length === 0 ? null : new Date(Math.max(...checks)) };
}

/** The motorway page's: the conditions' own list. */
export function conditionStrategies(data: unknown, at: Date): Strategies {
  const s = isObj(data) && isObj(data["roadStatus"]) ? data["roadStatus"] : null;
  return s === null ? NO_STRATEGIES : strategiesOf(s["guidance"], s["guidanceNotCurrent"], at);
}

/** A place's: those of every motorway `listNearby` lists (`motorways[].plans`). */
export function nearbyStrategies(motorways: unknown, at: Date): Strategies {
  const plans = arr(motorways).flatMap((m) => (isObj(m["plans"]) ? [m["plans"]] : []));
  return strategiesOf(
    plans.flatMap((p) => arr(p["strategies"])),
    plans.flatMap((p) => arr(p["sourcesNotRead"])),
    at,
  );
}

/** What a line quotes of the publisher, and whether it leaves out German words that this page does not carry. */
function wordsOf(lang: Lang, s: Strategy): { readonly quotes: readonly string[]; readonly omitted: boolean } {
  // a detour says its route in words alone; other guidance its title and comment, in German or in its own English
  const german = s.detour ? [s.words] : [s.title, s.words];
  const english = s.detour ? [null] : [s.titleEn, s.wordsEn];
  const own = lang === "de" ? german : lang === "en" ? english : [];
  const said = [...new Set(own.filter((x): x is string => x !== null))];
  const [open, close] = lang === "de" ? ["„", "“"] : ["“", "”"];
  return {
    quotes: said.map((w) => `${open}<span lang="${lang}">${esc(w)}</span>${close}`),
    omitted: lang !== "de" && german.some((w, i) => w !== null && (lang !== "en" || english[i] === null)),
  };
}

/** One strategy: until when it is switched, where, over which roads, its words, whose recommendation it is. */
function strategyLi(lang: Lang, s: Strategy, now: Date, withRoad: boolean, quotes: readonly string[]): string {
  const c = BLOCKS_COPY[lang].mw.strategy;
  const slot = (tpl: string, key: string, html: string): string => esc(fill(tpl, { [key]: "\u0000" })).replace("\u0000", () => html);
  const parts = [
    `<strong>${esc(s.until === null ? c.open : fill(c.until, { t: berlinWhen(lang, s.until, now) }))}</strong>`,
    ...(s.places.length === 0 ? [] : [slot(c.at, "where", s.places.map(nameHtml).join(" – "))]),
    ...(s.via === null ? [] : [slot(c.via, "via", nameHtml(s.via))]),
    ...quotes,
  ];
  return `<li>${withRoad ? `${nameHtml(s.road)} · ` : ""}${parts.join(" · ")}. ${esc(c.notOurs)}</li>`;
}

/** The list under its head, its later pages folded, with its notes; "" when nothing is in force and every source is current. */
export function strategiesHtml(lang: Lang, x: Strategies, now: Date, withRoad: boolean): string {
  const c = BLOCKS_COPY[lang].mw.strategy;
  const stale = x.staleAt === null ? "" : `<p class="motorway__note">${esc(fill(c.stale, { t: berlinWhen(lang, x.staleAt, now) }))}</p>`;
  if (x.rows.length === 0) return stale;
  const said = x.rows.map((s) => ({ s, w: wordsOf(lang, s) }));
  const lis = said.map(({ s, w }) => strategyLi(lang, s, now, withRoad, w.quotes));
  // called a detour only when the publisher calls every one listed a detour
  const head = `<p class="motorway__note"><strong>${esc(x.rows.every((s) => s.detour) ? c.head : c.guidanceHead)}</strong></p>`;
  const german = said.some(({ w }) => w.omitted) ? `<p class="motorway__note">${esc(BLOCKS_COPY[lang].mw.messages.wordingGerman)}</p>` : "";
  return `${head}${pagedRows(lang, lis, '<ul class="pcard__list motorway__detours">')}${german}${stale}`;
}

/** The families the listed strategies are credited to: each one's source, and the location code list beside the one located through it. */
export function strategyFamilies(x: Strategies): ReadonlySet<string> {
  const out = new Set(x.rows.map((s) => s.family));
  if (out.has(TMC_LOCATED)) out.add("bast_lcl");
  return out;
}

/** The credits of the listed strategies from the answer that carries them (the conditions' leaves the code list's line to the register). */
export function strategyCredits(lang: Lang, r: BlockRead, x: Strategies): string {
  const families = strategyFamilies(x);
  if (families.size === 0) return "";
  const named = !families.has("bast_lcl") || r.meta.attribution.some((a) => a.family === "bast_lcl");
  return creditsFor(lang, named ? r : { ...r, meta: { ...r.meta, attribution: [...r.meta.attribution, registerAttribution("bast_lcl")] } }, families);
}
