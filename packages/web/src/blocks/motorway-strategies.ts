/**
 * The road operator's switched strategies (0.11.7's `strategiesBlockHtml`, the strategic routing): the detour or guidance
 * a road operator recommends on a motorway now, under a head naming it as the one recommending, each line ending that it
 * is its recommendation and no route of ours. Two answers the pages already read carry them, so none is asked for them:
 *
 *  - the motorway page: `getMotorwayConditions`, `data.roadStatus.guidance` (the rows `listMotorwayPlans` states as
 *    `strategies`), the sources not current in `guidanceNotCurrent`;
 *  - a place's motorway card: `listNearby`, `motorways[].plans`, which is `listMotorwayPlans`' answer of each motorway.
 *
 * One language per page (#449): the publisher's German words on the German page, its own English on the English one; any
 * other page keeps the roads, the places and the times and says where the wording is. Each source stands under its own
 * publisher's name with its own time; one that is not current is named with its last check, and nothing of it is shown.
 * Never a lamp or a verdict of the page.
 */
import { esc } from "@viafrei/design";
import { pagedRows } from "../lib/card-rows.js";
import type { Lang } from "../site/pages.js";
import { berlinWhen, instant, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { registerAttribution } from "./motorway-first.js";
import { sourceFreshHtml } from "./motorway-card.js";
import { creditsFor } from "./motorway-layers.js";

/** The publishers' names, as they name themselves on every page. */
const PUBLISHERS = { autobahn: "Autobahn GmbH", ni: "Niedersächsische Landesbehörde für Straßenbau und Verkehr" } as const;
/**
 * The strategy sources the API serves, a closed list: each one's name and who publishes it, so whose recommendation a line
 * says it is. A source not listed here shows nothing: its publisher is not known, and would be claimed.
 */
const STRATEGY_SOURCES = {
  routing_bab: { source: "Strategisches Routing", publisher: "autobahn" },
  routing_bayern: { source: "Strategisches Routing Bayern", publisher: "autobahn" },
  routing_dvl_ni: { source: "Verkehrsstrategien Niedersachsen", publisher: "ni" },
} as const satisfies Readonly<Record<string, { readonly source: string; readonly publisher: keyof typeof PUBLISHERS }>>;
export type StrategyFamily = keyof typeof STRATEGY_SOURCES;
export const STRATEGY_FAMILIES = ["routing_bab", "routing_bayern", "routing_dvl_ni"] as const satisfies readonly StrategyFamily[];
const familyOf = (v: unknown): StrategyFamily | null => STRATEGY_FAMILIES.find((f) => f === v) ?? null;
/** The words that name a family's publisher: the head, the guidance head, whose recommendation it is. */
const wordsBy = (lang: Lang, f: StrategyFamily): { readonly head: string; readonly guidanceHead: string; readonly notOurs: string } => {
  const c = BLOCKS_COPY[lang].mw.strategy;
  return STRATEGY_SOURCES[f].publisher === "ni" ? c.ni : c;
};

/** One switched strategy as viafrei-api states it (`RoadStatusGuidance`), the texts trimmed, an empty one null. */
export type Strategy = {
  readonly road: string;
  readonly family: StrategyFamily;
  readonly detour: boolean;
  readonly via: string | null;
  readonly words: string | null;
  readonly title: string | null;
  readonly titleEn: string | null;
  readonly wordsEn: string | null;
  readonly places: readonly string[];
  readonly until: Date | null;
};
/** The strategies in force, and each source that is not current with its last check (one never read has none and is not said). */
export type Strategies = { readonly rows: readonly Strategy[]; readonly old: readonly { readonly family: StrategyFamily; readonly checked: Date }[] };
export const NO_STRATEGIES: Strategies = { rows: [], old: [] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): readonly Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;
/** The strategy source whose rows are located through the BASt location code list, which is then credited beside it. */
const TMC_LOCATED: StrategyFamily = "routing_bab";

/** The strategies of an answer's two lists; one past its stated end at `at` (a kept answer's) is no longer in force, one of a source not current is not shown. */
export function strategiesOf(rows: unknown, notCurrent: unknown, at: Date): Strategies {
  const stale = arr(notCurrent);
  const isOld = (f: StrategyFamily): boolean => stale.some((x) => x["sourceFamily"] === f);
  const kept = arr(rows).flatMap((x): Strategy[] => {
    const road = str(x["road"]);
    const family = familyOf(x["sourceFamily"]);
    const until = instant(x["until"]);
    if (road === null || family === null || isOld(family) || (until !== null && until.getTime() <= at.getTime())) return [];
    const places = [str(x["from"]), str(x["to"])].filter((p): p is string => p !== null);
    return [{ road, family, detour: x["kind"] === "detour", via: str(x["via"]), words: str(x["words"]), title: str(x["title"]), titleEn: str(x["titleEnglish"]), wordsEn: str(x["wordsEnglish"]), places, until }];
  });
  // `listMotorwayPlans` names the plans' own sources beside the strategies': only a strategy source is said here, once
  const old = STRATEGY_FAMILIES.flatMap((family) => {
    const checks = stale.filter((x) => x["sourceFamily"] === family).flatMap((x) => instant(x["lastChecked"])?.getTime() ?? []);
    return checks.length === 0 ? [] : [{ family, checked: new Date(Math.max(...checks)) }];
  });
  return { rows: kept, old };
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
  return `<li>${withRoad ? `${nameHtml(s.road)} · ` : ""}${parts.join(" · ")}. ${esc(wordsBy(lang, s.family).notOurs)}</li>`;
}

/**
 * The strategies, one group per source: the head naming its publisher and the source's own time (none when the
 * answer does not say it), the list with its later
 * pages folded, then one note per source that is not current, by its name. "" when nothing is in force and every source is
 * current. `r`: the answer that carries them.
 */
export function strategiesHtml(lang: Lang, x: Strategies, r: BlockRead, now: Date, withRoad: boolean): string {
  const c = BLOCKS_COPY[lang].mw.strategy;
  const groups = STRATEGY_FAMILIES.flatMap((family) => {
    const rows = x.rows.filter((s) => s.family === family);
    if (rows.length === 0) return [];
    const by = wordsBy(lang, family);
    const said = rows.map((s) => ({ s, w: wordsOf(lang, s) }));
    const lis = said.map(({ s, w }) => strategyLi(lang, s, now, withRoad, w.quotes));
    const time = sourceFreshHtml(lang, r, now, family);
    // called a detour only when the publisher calls every one listed a detour
    const head = `<p class="motorway__note"><strong>${esc(rows.every((s) => s.detour) ? by.head : by.guidanceHead)}</strong>${time === "" ? "" : ` ${time}`}</p>`;
    const german = said.some(({ w }) => w.omitted) ? `<p class="motorway__note">${esc(BLOCKS_COPY[lang].mw.messages.wordingGerman)}</p>` : "";
    return [`${head}${pagedRows(lang, lis, '<ul class="pcard__list motorway__detours">')}${german}`];
  });
  const old = x.old.map(({ family, checked }) => {
    const { source, publisher } = STRATEGY_SOURCES[family];
    return `<p class="motorway__note">${esc(fill(c.stale, { source: "\u0000", t: berlinWhen(lang, checked, now) })).replace("\u0000", () => nameHtml(`${source} (${PUBLISHERS[publisher]})`))}</p>`;
  });
  return [...groups, ...old].join("");
}

/** The families the listed strategies are credited to: each one's source, and the location code list beside the one located through it. */
export function strategyFamilies(x: Strategies): ReadonlySet<string> {
  const out = new Set<string>(x.rows.map((s) => s.family));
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
