/**
 * A motorway page and an exit page from the API, written in the main app's
 * fragment contract so `MotorwayPage.astro` renders it unchanged: the root `<section class="motorway" id="motorway"
 * data-title … data-description … data-robots …>` (and, on an exit page, `data-exit`, its coordinates and
 * `data-canonical`), the first screen (`#page-first`), the lead, the Ampel (`#motorway-ampel`, lifted by `liftAmpel`),
 * today's timeline, then the cards (`pcard mwk`, read by `filterCardsOf`) and the route.
 *
 * The sections, in today's page's order (its h2 outline): the Ampel, "reported now" (`motorway-now-t`: the quiet line,
 * today's hours), the map (`mw-map-h`), the lists (`mw-lists`: the cards in their grid `#mw-cards`), the route
 * (`mw-route`), the rules of every motorway (`mw-rules`), the road's questions (`mw-faq-h`, the bare road's page only)
 * and the assistant block (`motorway-ask-t`); `motorway-sections.ts` writes the map, the rules, the questions and the
 * assistant block.
 *
 * The reads: `getMotorwayConditions` (the page stands or falls with it), `listMotorways?road=` (the junctions, for the
 * route and an exit page's junction), the released `timeline`, `crossings`, `weather`, `road-weather`, the towns below
 * the road (`places`), what lies along it (`along`: messages, bridges, detours, border crossings, lorry networks and
 * cameras, `motorway-along.ts`), the map's lines (`/v1/map/layers/motorways`) and the layers; an exit page also its two
 * directions (`getMotorwayExit`). A read that fails says so in its card where today's does; nothing is guessed. No fuel datum is read here: the fuel card stays the person-gated
 * fragment the layout loads (`motorway-fuel.ts`).
 */
import { limitsUnsaidHtml } from "./work-facts.js";
import { creditLine, looseNotes } from "../home/tiles-render.js";
import { isWarningsFamily } from "../site/summary-credit.js";
import { pagedRows, restRow, rowsFold } from "../lib/card-rows.js";
import { SETTINGS } from "../lib/settings.js";
import { esc } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import { numberFormat } from "../lib/intl-formats.js";
import type { Lang } from "../site/pages.js";
import { motorwayExitPath, motorwayPath } from "../site/motorways.js";
import { placePath } from "../site/places.js";
import { exitSlug } from "../site/slug.js";
import { atOf, instant, berlinWhen, contextOf, creditsOf, DWD_WARNINGS_FAMILY, oldWarningsOf, oldWarningsReason, lacksSources, lampOn, readBlock, sourcesFoot, staleSourcesHtml, type BlockRead, readAt } from "./common.js";
import { MOTORWAY_STAND_FAMILY, standOf } from "../home/germany-now.js";
import { NO_CHARGING_FILTER, isChargingFiltered, type ChargingFilter } from "./charging-filter-bar.js";
import { BLOCKS_COPY, fill, plural } from "./copy.js";
import { englishOf, germanFoldHtml, hazardWord } from "./weather-words.js";
import { closureIdle, directionHtml, entryHtml, familiesOfSituation, footnoteHtml, greenText, lampedNow, phaseOf, rowNow, sourcesOfSituation, whereHtml, type Situation } from "./entry.js";
import type { BlockState } from "./motorway-top.js";
import { mapPart } from "./map-app.js";
import { cardHtml, freshHtml, layoutCardsHtml, listHtml, warningsFreshHtml, type CardRetry } from "./motorway-card.js";
import { CARD_RETRY_WAITS_MS, motorwayRetryHref, type CardRetryKind } from "../lib/motorway-retry-href.js";
import { MOTORWAY_CONDITIONS_FIRST_LIMIT, MOTORWAY_CONDITIONS_LIMIT, readConditionsPages, wholeListEndsAt, type ChargingAsk } from "./motorway-pager.js";
import { CUT_CARD_CLASS, pageCard, wholeListLink, type CardPaging } from "./motorway-card-pager.js";
import { chargingCard, type MotorwayChargingBar, fastChargingOf, fuelCard, CARD_FIRST, listMore, nearestJunction, parkingCard, speedCard, stretchReadsOf, truckSpaceOf, youReadsOf } from "./motorway-layers.js";
import { eventAlong, youListHtml, type PageYou } from "./motorway-you.js";
import { alongCards, exitWaysHtml, type SwitchedBlock } from "./motorway-along.js";
import { conditionStrategies, strategiesHtml, strategyCredits } from "./motorway-strategies.js";
import { jamHtml, jamsOf } from "./motorway-jam.js";
import { measuredFamilies, measuredHtml, measuredOf } from "./motorway-measured.js";
import { distanceText } from "./place-fuel.js";
import { ampelHowHtml, ampelSvgHtml } from "./motorway-ampel-parts.js";
import { OVERVIEW_MIN_POPULATION } from "./map-context.js";
import { choiceJunctionsOf, choiceOf, type ChoiceAsk, type MotorwayChoice } from "../lib/motorway-choice.js";
import { MOTORWAY_LAYERS } from "../lib/motorway.js";
import { formJunctionsOf, motorwayFilterHtml, type FormRadius } from "./motorway-filter-form.js";
import { askHtml, banStatesOf, faqHtml, lorryBanHtml, isPlannedClosure, plannedSituation, roadLengthKm, roadMapHtml, rulesHtml, type PlacedReport, type RoadCounts } from "./motorway-sections.js";

/** How many days after today the lorry ban's outlook looks ahead (today's `lorryBanOutlook` default, the API's too). */
export const BAN_DAYS = 7;
/** Locations of each speed block a page asks (`WEB_MOTORWAY_SPEED_ROWS`, the API's most). */
export const MOTORWAY_SPEED_ROWS = SETTINGS.motorwaySpeedRows;
import { junctionAnchor, junctionOfName, landAnchor, motorwayFirstHtml, motorwayIntroHtml, usedAttributions, type RoadJunction } from "./motorway-first.js";
import { exitHead, motorwayHead, type HeadPair } from "./heads.js";
import { MOTORWAY_ENDS } from "./motorway-ends.js";
import { junctionLinkHtml, junctionNameHtml, sectionNameHtml, wholeJunction } from "./junction-name.js";
import { motorwaySearchHtml } from "./motorway-search.js";
import { pathsOf } from "./live-map.js";
import AROUND_COPY from "./copy/motorway-around.json" with { type: "json" };
import type { ExitVerdict } from "../lib/sitemap-api.js";
import { showsOriginal } from "../i18n/original.js";

/** The around block's words the road page shares (the no-course note). */
const AROUND_WORDS = AROUND_COPY.langs as Readonly<Record<Lang, { readonly noCourse: string; readonly stale: string }>>;
/** A related motorway's lamp whose reading is not fresh (0.11.7's `motorwayRelated.stale`). */
/** A row with no point says so (0.11.7's `mapOrNoCoords`): "keine Koordinaten" in the page's language. */
const AROUND_NO_COORDS = Object.fromEntries(Object.entries(AROUND_COPY.langs).map(([l, w]) => [l, w.around.noCoords])) as Readonly<Record<Lang, string>>;
const AROUND_STALE = Object.fromEntries(Object.entries(AROUND_WORDS).map(([l, w]) => [l, w.stale])) as Readonly<Record<Lang, string>>;

export type Lamp = "red" | "amber" | "green";
type Junction = RoadJunction;
/** The exit page of a junction a report names (its name and register number), or null when the road lists none of that name. */
type JunctionHref = (name: string, no: string | null | undefined) => string | null;
type LampReason = { readonly reason: string; readonly lamp: Lamp; readonly count: number };
/** A `roadStatus` item as viafrei-api states it: `title` and `subtitle` are nullable there, so they are here. */
type RoadStatusItem = { /** What the entry is called: closure, roadworks or restriction. */ readonly term?: string;  readonly sourceFamily?: string; readonly publicationId?: string | null; /** The validity windows touching the days read, the next first. */ readonly windowStarts?: readonly (string | null)[]; readonly windowEnds?: readonly (string | null)[]; readonly status: string; readonly title: string | null; readonly subtitle: string | null; readonly from: string | null; readonly to: string | null; readonly lat?: number | null; readonly lon?: number | null; /** As a situation's (viafrei-api#553). */ readonly wordsPhase?: Situation["wordsPhase"] };
/**
 * The conditions as `conditionsOf` admits them. viafrei-api states `roadWide` null exactly when its `motorway` is: it
 * holds no Autobahn GmbH reading of the road. Today's page then has no tick of the road in its window and writes the
 * page as quiet, with the last Autobahn GmbH read as its Stand (the main app's `liveOf`: no tick, read at all → quiet),
 * so this page does the same (`quietOf`), never "unavailable".
 */
type Conditions = {
  readonly lamp: Lamp;
  /** The Stand of each attributed source family (viafrei-api's `sourceStamps`); the Autobahn GmbH's dates a quiet road. */
  readonly sourceStamps?: readonly SourceStamp[];
  readonly lampReasons: readonly LampReason[];
  /** The sources the lamp read, by group, each fresh or not (viafrei-api's `sight`); any not fresh is the `limited_sight` reason. */
  readonly sight?: readonly { readonly group: string; readonly state: string }[];
  readonly situations: readonly (Situation & { readonly kind: string })[];
  readonly roadWide: { readonly jams: number; readonly warnings: number; readonly closures: number; readonly roadworks: number; /** The police and Land messages the lamp read, by kind. */ readonly police?: { readonly jams: number; readonly closures: number } } | null;
  readonly roadStatus: { readonly windowEnd: string | null; readonly items: readonly RoadStatusItem[] } | null;
};
type SourceStamp = { readonly family: string; readonly lastCheckedAt: string | null; readonly possiblyStale: boolean };
type TimelineHour = { readonly hour: number; readonly observed: boolean; readonly reached: boolean; readonly jams: number; readonly items: readonly { readonly headline: string; /** API 2.22: `viafrei` for our own word of a jam, never the operator's. */ readonly headlineBy?: string; readonly subtitle: string | null }[] };
type Crossing = { readonly junction: Junction; readonly km: number | null; readonly roads: readonly { readonly road: string; readonly junction?: Junction | null; readonly lamp: Lamp | null }[] };
type Warning = { /** What it warns of, by the answer's code or the DWD's event name. */ readonly hazard?: unknown; readonly event?: unknown; /** The DWD's own English text, as issued. */ readonly english?: { readonly headline: string; readonly description: string | null } | null; readonly headline: string; readonly description: string | null; readonly level: number; readonly until: string | null; readonly stretch: { readonly from: { readonly name: string }; readonly to: { readonly name: string } } | null };
type RoadWeather = { readonly name: string; readonly location?: { readonly lat?: unknown; readonly lon?: unknown } | null; readonly segmentType: number | null; readonly junction: { readonly name: string } | null; readonly hours: readonly { readonly validAt: string; readonly runAt: string; readonly surfaceTempC: number | null; readonly airTempC: number | null; readonly roadCondition: number | null }[] };

/** The API's answer for a motorway or exit page: the fragment, or why there is none. */
type MotorwayApiAnswer =
  /** `exit`: an exit page's junction, its name and point (the place cards around it are read there). */
  | {
      readonly kind: "page";
      readonly road: string;
      readonly html: string;
      readonly state: BlockState;
      readonly exit?: { readonly name: string; readonly lat: number; readonly lon: number };
      /** #15: a stretch or direction page's own path tail below the road (`/a-to-b/towards-c`), "" for the whole road. */
      readonly choicePath?: string;
    }
  | { readonly kind: "unavailable" }
  | { readonly kind: "not-found" };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;
const LAMP_WORD = { red: "red", amber: "yellow", green: "green" } as const;
const LAMP_CARD = { red: "attention", amber: "info", green: "clear" } as const;

/** The Ampel's reason codes in the main app's words (`why`); a code with none reads as a warning, never dropped. */
const WHY: Readonly<Record<string, string>> = { road_closed: "closure", ramp_closed: "ramp", jam: "jam", narrowing: "roadworks", warning: "warning", safety: "warning", weather_warning: "warning" };
/** Where a reason's rows are on the page. */
const WHY_CARD: Readonly<Record<string, string>> = { road_closed: "#mwk-closures", ramp_closed: "#mwk-closures", jam: "#mwk-jams", narrowing: "#mwk-roadworks", weather_warning: "#mwk-weather" };

/**
 * The time a planned closure of the road's status is closed for now, when it has begun since the API's read (`read`):
 * its phase, else the validity window that has opened (night works hold the start of the whole works), else its own
 * start. Null for every other item: one still to come, works that close nothing (`term`), and one whose start the read
 * already knew. That one is planned for another reason: outside its windows, or from a source that states plans alone.
 */
function begunPlan(x: RoadStatusItem, read: Date, now: Date): { readonly from: string; readonly until: string | null } | null {
  if (x.status !== "planned" || x.term !== "closure") return null;
  const phase = phaseOf(x);
  const starts = x.windowStarts ?? [];
  const times = phase !== null ? [{ from: phase.from?.toISOString() ?? null, until: phase.until?.toISOString() ?? null }]
    : starts.length > 0 ? starts.map((from, i) => ({ from, until: x.windowEnds?.[i] ?? null }))
    : [{ from: x.from, until: x.to }];
  for (const t of times) {
    const at = Date.parse(t.from ?? "");
    if (at > read.getTime() && at <= now.getTime() && rowNow({ validity: t }, now) === "in_force") return { from: t.from!, until: t.until };
  }
  return null;
}

/** Whether a report is the planned item's own row: a traffic message's id ends in its publisher's id of it (`datex:<source>:<publicationId>`). */
const isRowOf = (s: unknown, x: RoadStatusItem): boolean =>
  isObj(s) && typeof s["id"] === "string" && typeof x.publicationId === "string" && x.publicationId !== "" && s["id"].startsWith("datex:") && s["id"].endsWith(`:${x.publicationId}`)
  && [s["sourceFamily"], ...arr(s["alsoFrom"])].includes(x.sourceFamily);

/**
 * The answer with the planned closures of its road status that have begun since the read taken out of the plans: each is
 * its own row of the reports, or, where the answer lists none, stands there as one written from the plan, in force.
 */
function plansBegun(answer: unknown, read: Date, now: Date): unknown {
  if (!isObj(answer) || !isObj(answer["roadStatus"]) || !Array.isArray(answer["situations"])) return answer;
  const items = arr(answer["roadStatus"]["items"]) as readonly RoadStatusItem[];
  const begun = items.flatMap((x) => { const time = begunPlan(x, read, now); return time === null ? [] : [{ x, time }]; });
  if (begun.length === 0) return answer;
  const given = arr(answer["situations"]);
  const rows = begun.filter(({ x }) => !given.some((s) => isRowOf(s, x))).map(({ x, time }, i) => ({ ...plannedSituation(x, i), ...(phaseOf(x) === null ? { validity: time } : {}), announced: true }));
  return { ...answer, situations: [...given, ...rows], roadStatus: { ...answer["roadStatus"], items: items.filter((x) => !begun.some((b) => b.x === x)) } };
}

function conditionsOf(r: BlockRead, now: Date): Conditions | null {
  const v = lampedNow(plansBegun(r.data, readAt(r), now), now, readAt(r));
  if (!isObj(v) || (v["lamp"] !== "red" && v["lamp"] !== "amber" && v["lamp"] !== "green") || !(isObj(v["roadWide"]) || v["roadWide"] === null)) return null;
  return quietOf(cardedOf(v as unknown as Conditions));
}

/**
 * An answer without the road's Autobahn GmbH reading (`roadWide` null) is the quiet road today's page writes: no live
 * row, no count, no reason drawn from a row; the limited-sight reason stays, as it keeps today's lamp from green.
 */
const quietOf = (d: Conditions): Conditions => (d.roadWide === null ? { ...d, situations: [], lampReasons: d.lampReasons.filter((x) => x.reason === "limited_sight") } : d);

/** Today's sight of the Autobahn GmbH (`sightOf`): read but possibly out of date (with its Stand), or not read at all. */
type AutobahnSight = { readonly state: "stale"; readonly at: Date } | { readonly state: "missing" };

/**
 * The road's read as today's page judges it (the main app's `liveOf`). With the road's Autobahn GmbH reading
 * (`roadWide`), the answer itself. Without it: Autobahn GmbH read at all → quiet, its Stand the last Autobahn GmbH read
 * (the family's `sourceStamps` entry, never the answer's own time); possibly out of date → stale, no current claim;
 * never read → unknown (`unread`): no quiet line, no FAQ, no Stand — never a "no" that was not read.
 */
function roadReadOf(cond: BlockRead, d: Conditions): { readonly cond: BlockRead; readonly unread: boolean } {
  if (d.roadWide !== null) return { cond, unread: false };
  const stamp = (d.sourceStamps ?? []).find((s) => s.family === "autobahn" && s.lastCheckedAt !== null);
  if (stamp?.lastCheckedAt === undefined || stamp.lastCheckedAt === null) return { cond: { ...cond, stale: true }, unread: true };
  const at = stamp.lastCheckedAt;
  // the Stand is that read alone: it stands as the answer's only freshness entry, so no other family's instant is shown
  const freshness = [{ family: MOTORWAY_STAND_FAMILY, dataAsOf: at, stale: stamp.possiblyStale }];
  return { cond: { ...cond, meta: { ...cond.meta, generatedAt: at, asOf: at, freshness }, heldMs: 0, stale: cond.stale || stamp.possiblyStale }, unread: false };
}

/**
 * The counts the page says of the road, as the lamp counts them: the road operator's road-wide ones with the jams and
 * closures of the police and Land messages beside them (the API leaves out a message of an event the operator reports).
 * A kind both hold none of, though its card lists a report in force, is one at least: the first line said "nothing
 * reported" under a red lamp, over a listed closure. None without the road's reading.
 */
function countsOf(d: Conditions, now: Date): RoadCounts & { readonly warnings: number } {
  if (d.roadWide === null) return { closures: 0, jams: 0, warnings: 0, roadworks: 0 };
  const { police, ...w } = d.roadWide;
  const least = (card: SituationCard, n: number): number => (n === 0 && d.situations.some((s) => SITUATION_CARD(s) === card && rowNow(s, now) === "in_force") ? 1 : n);
  return { closures: least("closures", w.closures + (police?.closures ?? 0)), jams: least("jams", w.jams + (police?.jams ?? 0)), warnings: least("warnings", w.warnings), roadworks: least("roadworks", w.roadworks) };
}

/** The lamp's first reason in words, for a first line that counts no report ("Wetterwarnung · 2 gemeldet"); null under a green lamp. */
function reasonOfLamp(lang: Lang, d: Conditions, now: Date): string | null {
  const c = BLOCKS_COPY[lang].mw.ampel;
  const x = d.lampReasons.find((r) => r.count > 0);
  if (d.lamp === "green" || x === undefined) return null;
  if (x.reason === "limited_sight") return weatherSightOf(lang, d, now) ?? c.sight.word;
  return `${c.why[(WHY[x.reason] ?? "warning") as keyof typeof c.why]} · ${fill(c.grouped, { n: x.count })}`;
}

export function lampHtml(lang: Lang, lamp: Lamp | null): string {
  const c = BLOCKS_COPY[lang].mw;
  if (lamp === null) return `<span class="mw-lamp mw-lamp--grey"><span class="mw-lamp__dot" aria-hidden="true"></span>${esc(fill(c.crossings.lamp, { lamp: c.crossings.grey }))}</span>`;
  const w = LAMP_WORD[lamp];
  return `<span class="mw-lamp mw-lamp--${w}"><span class="mw-lamp__dot" aria-hidden="true"></span>${esc(fill(c.crossings.lamp, { lamp: c.ampel.lamp[w] }))}</span>`;
}

const kmText = (lang: Lang, m: number, digits = 1): string => `${numberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(m)} km`;

/** The reason the Autobahn GmbH's limited sight gives: its reading is old (with its Stand) or missing; null when read. */
function sightTextOf(lang: Lang, sight: AutobahnSight | null, now: Date): string | null {
  if (sight === null) return null;
  const c = BLOCKS_COPY[lang].mw.ampel.sight;
  return sight.state === "stale" ? fill(c.autobahnStale, { t: berlinWhen(lang, sight.at, now) }) : c.autobahnMissing;
}

/** The DWD warnings' part of the road's limited sight: old (with the last good check) or missing; null when current or not said. */
function weatherSightOf(lang: Lang, d: Conditions, now: Date): string | null {
  const w = arr(d.sight).find((x) => isObj(x) && x["group"] === "weather" && x["state"] !== "fresh");
  if (!isObj(w)) return null;
  const c = BLOCKS_COPY[lang].mw;
  if (w["state"] !== "stale") return `${c.cards.kind.weather}: ${c.ampel.sight.word}`;
  return oldWarningsReason(lang, instant(arr(d.sourceStamps).filter(isObj).find((s) => s["family"] === DWD_WARNINGS_FAMILY)?.["lastCheckedAt"]), now);
}

/** The Ampel: the road's lamp, its reasons grouped by code (the API counts them), the scope line. */
export function ampelHtml(lang: Lang, road: string, d: Conditions, r: BlockRead, now: Date, scope: "road" | "choice" = "road", sight: AutobahnSight | null = null): string {
  const c = BLOCKS_COPY[lang].mw.ampel;
  // today's limited sight of the Autobahn GmbH keeps the lamp from green and is said as a reason of its own
  const lamp: Lamp = sight !== null && d.lamp === "green" ? "amber" : d.lamp;
  const w = LAMP_WORD[lamp];
  const sightText = sightTextOf(lang, sight, now);
  type Row = { readonly lamp: Lamp; readonly html: string; readonly head: string };
  const weatherSight = weatherSightOf(lang, d, now);
  // the weather's own sight reason stands for the group it names; the plain word for the other sources, if any
  const onlyWeather = weatherSight !== null && arr(d.sight).every((x) => !isObj(x) || x["state"] === "fresh" || x["group"] === "weather");
  const rows: Row[] = d.lampReasons
    .filter((x) => x.count > 0)
    .flatMap((x): Row[] => {
      if (x.reason === "limited_sight") {
        // a source out of sight is no warning, and its count is of sources, not of reports
        const word = `<strong>${esc(c.sight.word)}</strong>`;
        const weather: Row[] = weatherSight === null ? [] : [{ lamp: x.lamp, head: esc(weatherSight), html: `<a href="#mwk-weather">${esc(weatherSight)}</a>` }];
        return onlyWeather ? weather : [...weather, { lamp: x.lamp, head: word, html: word }];
      }
      const what = `<strong>${esc(c.why[(WHY[x.reason] ?? "warning") as keyof typeof c.why])}</strong>`;
      const word = `${what} · ${esc(fill(c.grouped, { n: x.count }))}`;
      const to = WHY_CARD[x.reason];
      return [{ lamp: x.lamp, head: what, html: to === undefined ? word : `<a href="${to}">${word}</a>` }];
    });
  // the sight reason stands after the red reasons and before the yellow ones (today's order by lamp)
  if (sightText !== null) rows.splice(rows.filter((x) => x.lamp === "red").length, 0, { lamp: "amber", head: esc(sightText), html: esc(sightText) });
  const line =
    rows.length === 0
      ? `<strong class="ampel__word">${esc(c.lamp[w])}</strong> — ${esc(fill(greenText(lang, d.situations, now), { t: berlinWhen(lang, atOf(r), now) }))}`
      : `<strong class="ampel__word">${esc(c.lamp[w])}</strong> — ${rows[0]?.head ?? ""}`;
  const reason = (x: Row): string => `<li class="ampel__reason ampel__reason--${LAMP_WORD[x.lamp]}">${x.html}</li>`;
  const why = rows.length === 0 ? "" : `<ol class="ampel__why" id="ampel-why" aria-label="${esc(c.reasonsLabel)}">${rows.map(reason).join("")}</ol>`;
  // a reason that counts the DWD's warnings is our summary of them: its line stands with it
  const warned = d.lampReasons.some((x) => x.reason === "weather_warning" && x.count > 0) ? r.meta.attribution.filter((a) => isWarningsFamily(a.family)) : [];
  const source = [...new Set(warned.map((a) => creditLine(contextOf(lang, r), a)))].join("");
  return `<section class="pcard pcard--${LAMP_CARD[lamp]} ampel ampel--${w}" id="motorway-ampel" aria-labelledby="ampel-h"><header class="pcard__head"><h2 class="pcard__title ampel__title" id="ampel-h">${esc(fill(c.head, { road }))}</h2></header><div class="ampel__body">${ampelSvgHtml(lang, w, "ampel", why === "" ? "ampel-line" : "ampel-why")}<div class="ampel__text"><p class="ampel__line" id="ampel-line">${line}</p><p class="motorway__note ampel__scope">${esc(fill(c.scope[scope], { road }))}</p>${why}${source}</div></div>${ampelHowHtml(lang)}</section>`;
}

const two = (n: number): string => String(n).padStart(2, "0");
/** A bar's shade: none, one, two or three, four and more jams. */
function jamLevel(n: number): number {
  if (n <= 0) return 0;
  if (n === 1) return 1;
  return n <= 3 ? 2 : 3;
}
/** A jam's name in the strip: a word of ViaFrei's own is the page's word for a jam, never a name of the publisher's. */
function timelineJamName(lang: Lang, j: TimelineHour["items"][number]): string {
  if (j.headlineBy === "viafrei") return esc(BLOCKS_COPY[lang].mw.kind.jam);
  if (showsOriginal(lang)) return nameHtml(j.headline);
  // a translated page names the jam's stretch in its own words (#449): the publisher's title is "A7 | AS X - AS Y"
  return sectionNameHtml(lang, j.headline.slice(j.headline.indexOf("|") + 1).trim());
}
/** One jam of an hour's panel: its name and, in brackets, its subtitle as published. */
function timelineJamHtml(lang: Lang, j: TimelineHour["items"][number]): string {
  const subtitle = (j.subtitle ?? "").trim();
  const subtitleHtml = subtitle === "" ? "" : ` <span translate="no">(${esc(subtitle)})</span>`;
  return `<li>${timelineJamName(lang, j)}${subtitleHtml}</li>`;
}
/** One hour of the strip: its bar, and its panel where it saw jams it can list. */
function timelineHour(lang: Lang, c: (typeof BLOCKS_COPY)[Lang]["mw"]["timeline"], h: TimelineHour, label: string, id: string): { readonly bar: string; readonly panel: string | null } {
  const span = `${two(h.hour)}:00–${two((h.hour + 1) % 24)}:00`;
  if (!h.reached || !h.observed) {
    const k = h.reached ? "gap" : "later";
    return { bar: `<li class="timeline__bar timeline__bar--${k}" aria-label="${esc(`${span}: ${k === "gap" ? c.timelineGap : c.timelineLater}`)}"><span>${label}</span></li>`, panel: null };
  }
  const n = h.jams;
  const count = fill(c.timelineJams, { n });
  const level = jamLevel(n);
  if (n === 0 || h.items.length === 0) return { bar: `<li class="timeline__bar timeline__bar--l${String(level)}" aria-label="${esc(`${span}: ${count}`)}"><span>${label}</span></li>`, panel: null };
  const rows = h.items
    .slice(0, 6)
    .map((j) => timelineJamHtml(lang, j))
    .join("");
  return {
    bar: `<li class="timeline__bar timeline__bar--l${String(level)}"><a href="#${id}-${label}" aria-label="${esc(`${span}: ${count}`)}">${label}</a></li>`,
    panel: `<div class="timeline__panel" id="${id}-${label}" tabindex="-1"><p><strong>${esc(span)}</strong> · ${esc(count)}</p><ul>${rows}${n > 6 ? "<li>…</li>" : ""}</ul></div>`,
  };
}

/** Today's strip (the main app's `timelineHtml`), its ids from `id`: nothing when no hour was observed. */
export function timelineHtml(lang: Lang, v: unknown, id = "mw-tl"): string {
  const c = BLOCKS_COPY[lang].mw.timeline;
  const hours = isObj(v) ? (arr(v["hours"]) as readonly TimelineHour[]) : [];
  if (!hours.some((h) => h.reached && h.observed)) return "";
  const seen = new Set<string>();
  let peak = 0;
  const bars: string[] = [];
  const panels: string[] = [];
  for (const h of hours) {
    let label = two(h.hour);
    if (seen.has(label)) label = `${label}b`;
    seen.add(label);
    const one = timelineHour(lang, c, h, label, id);
    bars.push(one.bar);
    if (one.panel !== null) panels.push(one.panel);
    if (h.reached && h.observed) peak = Math.max(peak, h.jams);
  }
  const quiet = peak === 0 ? `<p class="timeline__quiet">${esc(c.timelineQuiet)}</p>` : "";
  return `<section class="timeline" id="${id}" aria-labelledby="${id}-h"><h3 class="timeline__head" id="${id}-h">${esc(c.timelineHead)}</h3><ol class="timeline__bars">${bars.join("")}</ol>${quiet}${panels.join("")}</section>`;
}

type SituationCard = "closures" | "jams" | "roadworks" | "warnings";
/**
 * A report's card, or null for none (0.11.7's `listsOf`): the closures are the Autobahn GmbH closure list's (the count
 * `roadWide.closures` gives) and the blocked works; a closure from another of its lists is on no card, as 0.11.7 showed
 * it nowhere. The ramp closures (`closure_entry_exit`) are on none either: 0.11.7 never read that list (it read the
 * warning, roadworks and closure lists alone). A situation that states no list (another publisher, or an answer before
 * Release B) keeps its closure on the card.
 */
const SITUATION_CARD = (s: { readonly kind: string; readonly blocked: boolean; readonly autobahnList?: string | null }): SituationCard | null =>
  s.autobahnList === "closure_entry_exit"
    ? null
    : s.kind === "closure"
    ? s.autobahnList === undefined || s.autobahnList === null || s.autobahnList === "closure"
      ? "closures"
      : null
    : s.kind === "jam"
      ? "jams"
      : s.kind === "roadworks"
        ? s.blocked
          ? "closures"
          : "roadworks"
        : "warnings";
/** The read's situations a card holds: a closure on no card is dropped on admission, before anything counts, places or maps it. */
const cardedOf = (d: Conditions): Conditions => (d.situations.every((s) => SITUATION_CARD(s) !== null) ? d : { ...d, situations: d.situations.filter((s) => SITUATION_CARD(s) !== null) });

const CARD_ORDER = ["closures", "jams", "warnings", "roadworks"] as const;
const ROW_PREFIX = { closures: "c", jams: "j", roadworks: "r", warnings: "x" } as const;

/**
 * An exit page's live rows (#901's one rule, 0.11.7's `inStretch` with lo = hi = the junction): the reports and the
 * announced items whose nearest junction is the page's, the road-wide counts the kept rows' own; a row with no point
 * is no row of any junction.
 */
function stretchConditionsOf(d: Conditions, js: readonly Junction[], id: string, now: Date): Conditions {
  const ours = (at: { readonly lat: number; readonly lon: number } | null): boolean => nearestJunction(js, at)?.id === id;
  const situations = d.situations.filter((s) => ours(s.location));
  const n = (card: SituationCard): number => situations.filter((s) => SITUATION_CARD(s) === card && !closureIdle(s, now)).length;
  const roadWide = d.roadWide === null ? null : { closures: n("closures"), jams: n("jams"), warnings: n("warnings"), roadworks: n("roadworks") };
  const point = (x: RoadStatusItem): { lat: number; lon: number } | null => (typeof x.lat === "number" && typeof x.lon === "number" ? { lat: x.lat, lon: x.lon } : null);
  const roadStatus = d.roadStatus === null ? null : { ...d.roadStatus, items: d.roadStatus.items.filter((x) => ours(point(x))) };
  return { ...d, situations, roadWide, roadStatus };
}

/** Every report with its card and its row's anchor, in the cards' order: the rows, the map's marks and the questions read one list. */
function placedOf(d: Conditions): PlacedReport[] {
  return CARD_ORDER.flatMap((card) => d.situations.filter((s) => SITUATION_CARD(s) === card).map((s, i) => ({ s, card, anchor: `mw-${ROW_PREFIX[card]}${String(i)}` })));
}

/** The old sources' lines of a card without a credits foot of its own (the page's foot credits it): `families`' of the answer, or all. */
const staleOf = (lang: Lang, r: BlockRead, families: ReadonlySet<string | null | undefined> | null = null): string => staleSourcesHtml(lang, r, r.meta.attribution.filter((a) => families === null || families.has(a.family)));

/**
 * The live cards: closures, jams, roadworks, warnings, each row the shared entry. As on today's page the closures, the
 * jams and the roadworks always stand, an empty one saying "none" (it folds into the quiet line), and a road-wide count
 * beyond the rows listed is said ("and N more"); the further warnings only when there are any.
 */
function situationCards(lang: Lang, placed: readonly PlacedReport[], counts: RoadCounts & { readonly warnings: number }, r: BlockRead & { readonly more?: boolean }, now: Date, junctionHref: JunctionHref = () => null, you: PageYou | null = null): { readonly cards: string[]; readonly foot: string } {
  const c = BLOCKS_COPY[lang].mw;
  const fresh = freshHtml(lang, r, now, MOTORWAY_STAND_FAMILY);
  const at = atOf(r);
  const jams = jamsOf(r.data);
  const gap = lacksSources(r);
  const out: string[] = [];
  let unplaced = 0;
  for (const kind of CARD_ORDER) {
    // a card counts the rows it lists (prod 2026-12-15: a stretch's or a position's rows under the whole road's count
    // said "1 entry", listed none and sent the rest to the AI assistant): the site answers in full, never "and N more"
    const rows = placed.filter((x) => x.card === kind);
    // the page's one read cut the list (web 0.12.11, `more`): a card that lists rows, or whose kind the road-wide count
    // holds past them, counts the rows it lists and links its whole list (`?<card>=99`), never "none" for a kind whose
    // rows may stand past the read; a kind the road-wide count holds none of stays "none", as on web 0.12.8
    const cutHere = r.more === true && (rows.length > 0 || counts[kind] > 0);
    const cut = cutHere ? { cls: CUT_CARD_CLASS } : {};
    const all = cutHere ? wholeListLink(lang, kind) : "";
    if (rows.length === 0) {
      if (cutHere) out.push(cardHtml(lang, kind, c.cards.kind[kind], null, fresh, all, cut));
      // a source did not answer: no kind is said to have none, and the first card says why
      else if (gap && kind === "closures") out.push(cardHtml(lang, kind, c.cards.kind[kind], null, fresh, `<p class="motorway__none">${esc(BLOCKS_COPY[lang].gap.note)}</p>`));
      else if (!gap && kind !== "warnings") out.push(cardHtml(lang, kind, c.cards.kind[kind], 0, fresh, `<p class="motorway__none">${esc(c.page.noneHere)}</p>`));
      continue;
    }
    const items = rows.map(({ s, anchor }) => {
      if (s.location === null) unplaced += 1;
      return `<li id="${anchor}">${entryHtml(lang, { situation: s, sources: sourcesOfSituation(r.meta.attribution, s), junctionHref, tail: kind === "jams" ? jamHtml(lang, jams.get(s.id), at) : "" }, at)}</li>`;
    });
    // D13: on a page rendered for a position every list stands in the travel order around it, the divider between
    const list = you === null ? listHtml(items) : youListHtml(lang, you, items.map((li, k) => ({ li, d: eventAlong(you, rows[k]!.s.id, rows[k]!.s.location) })));
    out.push(cardHtml(lang, kind, c.cards.kind[kind], rows.length, fresh, list + all + limitsUnsaidHtml(lang, rows.map((x) => x.s)) + staleOf(lang, r, new Set(rows.flatMap(({ s }) => familiesOfSituation(s)))), cut));
  }
  return { cards: out, foot: footnoteHtml(lang, unplaced) };
}

/**
 * A planned closure's lead: the publisher's title, or, for an item without one, the kind's word ("Sperrung"). The
 * main app keeps such an item and names it by its kind (its title read as empty: no stretch, no words), so it is
 * listed here too, never dropped and never an empty row.
 */
function plannedWhat(lang: Lang, x: RoadStatusItem): string {
  if (x.title !== null && x.title.trim() !== "") return nameHtml(x.title);
  return esc(isPlannedClosure(x) ? BLOCKS_COPY[lang].mw.kind.closure : x.term === "roadworks" ? BLOCKS_COPY[lang].mw.kind.roadworks : BLOCKS_COPY[lang].entries.kinds.restriction);
}


/**
 * One planned closure's row: the entry (where, direction, window, impact, what), as prod's v0.11.7 lists it on every
 * page (#1061), the publisher's German title left out (#449); a title naming no stretch: its lead, then its subtitle
 * and its start, each only when it has one.
 */
function plannedRow(lang: Lang, x: RoadStatusItem, i: number, r: BlockRead, now: Date): string {
  // the API still calls it planned: a time of its own that holds now is its plan's, never "in force now"
  const s = { ...plannedSituation(x, i), planOnly: true };
  const sources = x.sourceFamily === undefined ? [] : sourcesOfSituation(r.meta.attribution, s);
  if (s.position?.junctionFrom != null) return `<li id="mw-p${String(i)}">${entryHtml(lang, { situation: s, sources, wordingHidden: true }, now)}</li>`;
  const parts = [plannedWhat(lang, x)];
  if ((x.subtitle ?? "") !== "") parts.push(nameHtml(x.subtitle ?? ""));
  const from = instant(x.from);
  if (from !== null) parts.push(esc(fill(BLOCKS_COPY[lang].mw.planned.from, { t: berlinWhen(lang, from, now) })));
  parts.push(...sources.map(nameHtml));
  return `<li id="mw-p${String(i)}">${parts.join(" · ")}${mapPart(lang, x.lat, x.lon)}</li>`;
}

/** The planned closures and works of the coming days (`roadStatus`, status planned), each called what it is and with its source. */
function plannedCard(lang: Lang, d: Conditions, r: BlockRead, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.planned;
  if (d.roadStatus === null) return "";
  const at = atOf(r);
  const days = d.roadStatus.windowEnd === null ? 14 : Math.max(1, Math.round((Date.parse(d.roadStatus.windowEnd) - at.getTime()) / 86_400_000));
  const rows = d.roadStatus.items.filter((x) => x.status === "planned");
  const t = berlinWhen(lang, at, now);
  // 0.11.7's card: titled by its kind (a chip of the quiet line stays one short word), the window a note inside it
  const headNote = `<p class="motorway__note mwk__span">${esc(fill(c.head, { d: days }))}</p>`;
  const body =
    headNote +
    (rows.length === 0
      ? `<p class="pcard__note">${esc(lacksSources(r) ? BLOCKS_COPY[lang].gap.note : fill(c.none, { d: days, t }))}</p>`
      : `<p class="pcard__note">${esc(fill(c.intro, { t }))}</p>${listHtml(
          rows.map((x, i) => plannedRow(lang, x, i, r, now)),
        )}`);
  return cardHtml(lang, "planned", BLOCKS_COPY[lang].mw.cards.kind.planned, rows.length === 0 && lacksSources(r) ? null : rows.length, freshHtml(lang, r, now), body);
}

/** The other motorway's page at its own point of the interchange (today's `interchangePointPath`), or its whole page when that point is no named junction. */
function otherRoadHref(lang: Lang, y: { readonly road: string; readonly junction?: Junction | null }): string {
  const j = y.junction ?? null;
  return j === null || j.name.trim() === "" ? motorwayPath(lang, y.road) : motorwayExitPath(lang, y.road, junctionSlug(j));
}

/** One related motorway of `meta.related` (AroundRelated): the contact's kind, the other road, this road's junction there, the other's, its lamp. */
type Related = { readonly kind: "spur" | "joins" | "bridge" | "bridged"; readonly road: string; readonly exitId: string; readonly lamp: Lamp | null; readonly lampStale: boolean; readonly location: { readonly lat: number; readonly lon: number } | null; readonly otherExit: { readonly number: string | null; readonly name: string } | null; readonly gap: readonly [GapEnd, GapEnd] | null };

/** One end of an interruption (AroundCrossingExit): the junction as the interrupted motorway names it. */
type GapEnd = { readonly exitId: string; readonly name: string };

const RELATED_KINDS: readonly string[] = ["spur", "joins", "bridge", "bridged"];

/** The answer's related motorways (`meta.related`); none when the answer carries none. */
export function relatedOf(r: BlockRead): readonly Related[] {
  return (r.meta.related ?? []).filter(isObj).flatMap((x): Related[] => {
    if (typeof x["kind"] !== "string" || !RELATED_KINDS.includes(x["kind"]) || typeof x["road"] !== "string" || typeof x["exitId"] !== "string") return [];
    const lamp = x["lamp"] === "red" || x["lamp"] === "amber" || x["lamp"] === "green" ? x["lamp"] : null;
    const loc = isObj(x["location"]) && typeof x["location"]["lat"] === "number" && typeof x["location"]["lon"] === "number" ? { lat: x["location"]["lat"], lon: x["location"]["lon"] } : null;
    const o = isObj(x["otherExit"]) && typeof x["otherExit"]["name"] === "string" ? { number: typeof x["otherExit"]["number"] === "string" ? x["otherExit"]["number"] : null, name: x["otherExit"]["name"] } : null;
    const ends = Array.isArray(x["gap"]) ? x["gap"].filter(isObj).flatMap((g): GapEnd[] => (typeof g["exitId"] === "string" && typeof g["name"] === "string" ? [{ exitId: g["exitId"], name: g["name"] }] : [])) : [];
    const [a, b] = ends;
    const gap = ends.length === 2 && a !== undefined && b !== undefined ? ([a, b] as const) : null;
    return [{ kind: x["kind"] as Related["kind"], road: x["road"], exitId: x["exitId"], lamp, lampStale: x["lampStale"] === true, location: loc, otherExit: o, gap }];
  });
}

/**
 * 0.11.7's related block (#1032, `relatedHtml`) after the crossings: each motorway the road meets without a Kreuz or
 * Dreieck, its badge linked to its page at its junction there, its lamp beside it, and the kind's sentence. A spur's or
 * a beginning's sentence names this road's junction there; an interruption's (bridge, bridged) names its two ends
 * (`gap`, as the interrupted motorway names them; whole from this road's junctions when they are this road's). A row
 * whose junctions the answer does not carry says only where its link leads.
 */
function relatedHtml(lang: Lang, road: string, rel: readonly Related[], junctions: readonly Junction[] | null): string {
  if (rel.length === 0) return "";
  const c = BLOCKS_COPY[lang].mw.crossings;
  const lis = rel.map((e) => {
    const href = otherRoadHref(lang, { road: e.road, junction: e.otherExit === null ? null : ({ ...e.otherExit } as Junction) });
    const badge = `<a class="shield" href="${esc(href)}" aria-label="${esc(fill(c.relatedLink, { road: e.road }))}" translate="no">${esc(e.road)}</a>`;
    const lamp = e.lampStale ? `<span class="mw-lamp mw-lamp--grey"><span class="mw-lamp__dot" aria-hidden="true"></span>${esc(fill(c.lamp, { lamp: AROUND_STALE[lang] }))}</span>` : lampHtml(lang, e.lamp);
    const here = junctions?.find((j) => j.id === e.exitId) ?? null;
    const end = (g: GapEnd): string => {
      const own = junctions?.find((j) => j.id === g.exitId);
      return junctionNameHtml(lang, own === undefined ? g.name : wholeJunction(own));
    };
    const text =
      (e.kind === "spur" || e.kind === "joins") && here !== null
        ? withHtml(c[e.kind], { road }, "junction", junctionNameHtml(lang, wholeJunction(here)))
        : (e.kind === "bridge" || e.kind === "bridged") && e.gap !== null
          ? withSlots(c[e.kind], { road }, { a: end(e.gap[0]), b: end(e.gap[1]) })
          : esc(fill(c.relatedLink, { road: e.road }));
    const map = e.location === null ? "" : mapPart(lang, e.location.lat, e.location.lon);
    return `<li class="mwrel__row mwrel--${e.kind}" id="mwrel-${esc(e.road.toLowerCase().replace(/[^a-z0-9]/gu, ""))}"><span class="mwc__other">${badge} ${lamp}</span> – ${text}${map}</li>`;
  });
  return `<h4 class="mwrel__h">${esc(c.relatedRows)}</h4>${pagedRows(lang, lis, '<ul class="pcard__list motorway__list mwrel__list">', CARD_FIRST)}`;
}

/** The interchanges and the motorways met there, each with that road's lamp; then the related motorways (`meta.related`). */
export function crossingsCard(lang: Lang, road: string, r: BlockRead | null, now: Date, filtered = false, junctions: readonly Junction[] | null = null): string {
  if (r === null) return "";
  const c = BLOCKS_COPY[lang].mw;
  const rows = arr(r.data) as readonly Crossing[];
  const related = relatedOf(r);
  const rel = relatedHtml(lang, road, related, junctions);
  // a page cut to a stretch with none inside it is not "the road meets none": the card is only empty (today's #1049)
  if (rows.length === 0) return cardHtml(lang, "crossings", c.cards.kind.crossings, related.length, freshHtml(lang, r, now), (filtered ? "" : `<p class="pcard__note">${esc(fill(c.crossings.none, { road }))}</p>`) + rel);
  const roads = new Set(rows.flatMap((x) => x.roads.map((y) => y.road)));
  const head = `<p class="motorway__counts mwc__head">${esc(plural(lang, c.crossings.interchanges, rows.length))} · ${esc(plural(lang, c.crossings.roads, roads.size))}</p>`;
  const items = rows.map((x) => {
    const others = x.roads
      // each road met is its own group, its shield beside its own lamp (0.11.7's rowHtml)
      .map((y) => `<span class="mwc__other"><a class="shield" href="${esc(otherRoadHref(lang, y))}" aria-label="${esc(fill(c.crossings.atJunction, { road: y.road }))}" translate="no">${esc(y.road)}</a> ${lampHtml(lang, lampOn(r, y.lamp))}</span>`)
      .join(" ");
    const no = x.junction.number === null ? "" : `<span class="motorway__no">${esc(x.junction.number)}</span> `;
    const km = x.km === null ? "" : ` <span class="motorway__km">${esc(fill(c.km, { km: kmText(lang, x.km, 0) }))}</span>`;
    // 0.11.7's row (`motorway-crossings-html.ts`): its link to the junction's row in the route ("im Verlauf", where the
    // page lists that junction), then its map links, or that it has no point ("keine Koordinaten", `mapOrNoCoords`)
    const inRoute = junctions?.some((j) => j.id === x.junction.id) === true ? ` · <a href="#${esc(junctionAnchor(x.junction))}">${esc(c.crossings.row)}</a>` : "";
    const map = mapPart(lang, x.junction.lat, x.junction.lon);
    const where = map === "" ? ` · <span class="motorway__nocoord">${esc(AROUND_NO_COORDS[lang])}</span>` : map;
    return `<li id="mwc-${esc(x.junction.id.replace(/[^A-Za-z0-9_-]/g, "-"))}">${no}${junctionNameHtml(lang, wholeJunction(x.junction))}${km} → ${others}${inRoute}${where}</li>`;
  });
  return cardHtml(lang, "crossings", c.cards.kind.crossings, rows.length + related.length, freshHtml(lang, r, now), head + pagedRows(lang, items, '<ul class="pcard__list motorway__list mwc__list">', CARD_FIRST) + rel, { foot: `<p class="motorway__note">${esc(c.crossings.note)}</p>` });
}

const textOrNull = (v: unknown): string | null => (typeof v === "string" ? v : null);
const junctionName = (j: unknown): string | null => (isObj(j) ? textOrNull(j["name"]) : null);

/**
 * The warnings of `listMotorwayWeatherWarnings` (`data.warnings[]`: each the warning as getWeatherRisk states one, the
 * stretch of junctions its area covers, its point), in the card's row; null when the answer holds no list, which the
 * card says is unreadable, never that there is no warning. A row without its headline or level is no row.
 */
export function warningsOf(data: unknown): readonly Warning[] | null {
  if (!isObj(data) || !Array.isArray(data["warnings"])) return null;
  return data["warnings"].flatMap((x): Warning[] => {
    const w = isObj(x) ? x["warning"] : null;
    if (!isObj(x) || !isObj(w) || typeof w["headline"] !== "string" || typeof w["level"] !== "number") return [];
    const v = isObj(w["validity"]) ? w["validity"] : {};
    const s = isObj(x["stretch"]) ? x["stretch"] : null;
    const from = s === null ? null : junctionName(s["from"]);
    const to = s === null ? null : junctionName(s["to"]);
    return [{ hazard: w["hazard"], event: w["event"] ?? w["headline"], english: englishOf(w), headline: w["headline"], description: textOrNull(w["description"]), level: w["level"], until: textOrNull(v["until"]), stretch: from === null || to === null ? null : { from: { name: from }, to: { name: to } } }];
  });
}

/**
 * A warning's lead and what stands behind its fold: on the German page the DWD's German text; on the English page its own
 * English one; elsewhere, or without it, what it warns of in the page's words, the DWD's German text behind the fold.
 */
function warningWords(lang: Lang, w: Warning): { readonly head: string; readonly more: string } {
  const official = (of: string, t: string): string => `<span class="pcard__official" lang="${of}">${esc(t)}</span>`;
  const en = lang === "en" ? (w.english ?? null) : null;
  if (en !== null) {
    const more = en.description === null ? "" : `<details class="pcard__more"><summary class="pcard__moresum">${esc(BLOCKS_COPY[lang].mw.warnDetails)}</summary><div class="pcard__morebody"><p class="pcard__official" lang="en">${esc(en.description)}</p></div></details>`;
    return { head: official("en", en.headline), more };
  }
  const word = showsOriginal(lang) ? null : hazardWord(lang, w.hazard, w.event);
  if (word !== null) return { head: `<strong>${esc(word)}</strong>`, more: germanFoldHtml(lang, [w.headline, w.description]) };
  return { head: `${official("de", w.headline)}${showsOriginal(lang) ? "" : ` (${esc(BLOCKS_COPY[lang].entries.inGerman)})`}`, more: germanFoldHtml(lang, [w.description]) };
}

/**
 * The DWD's official warnings on the road's stretches, each in the page's language (`warningWords`). A read that failed, or an
 * answer without its list, is the card's error line, as on the main app's page: never "no warning" without the answer.
 */
export function weatherCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const c = BLOCKS_COPY[lang].mw;
  const rows = r === null ? null : warningsOf(r.data);
  if (r === null || rows === null) return cardHtml(lang, "weather", c.cards.kind.weather, null, r === null ? "" : warningsFreshHtml(lang, r, now), `<p class="motorway__error">${esc(c.weather.error)}</p>`);
  // old warnings and none listed: no "none", and no count, so the card is never laid among the quiet ones
  const old = oldWarningsOf(r);
  if (rows.length === 0 && old !== null) return cardHtml(lang, "weather", c.cards.kind.weather, null, warningsFreshHtml(lang, r, now), `<p class="pcard__note">${esc(BLOCKS_COPY[lang].state.weatherStale)}</p>${r.stale ? "" : staleOf(lang, r)}`);
  const body =
    rows.length === 0
      ? `<p class="pcard__note">${esc(c.weather.none)}</p>`
      : `<ul class="pcard__list motorway__list motorway__warnings">${rows
          .map((w, i) => {
            const level = c.warnLevel[w.level] ?? "";
            const end = instant(w.until);
            const until = end === null ? "" : ` · —${esc(berlinWhen(lang, end, now))}`;
            const stretch = w.stretch === null ? "" : ` · ${esc(fill(c.weather.stretch, { a: "\u0000a", b: "\u0000b" })).replace("\u0000a", () => junctionNameHtml(lang, w.stretch!.from.name)).replace("\u0000b", () => junctionNameHtml(lang, w.stretch!.to.name))}`;
            const said = warningWords(lang, w);
            return `<li id="mw-w${String(i)}">${said.head}${level === "" ? "" : ` · <strong>${esc(level)}</strong>`}${until}${stretch}${said.more}</li>`;
          })
          .join("")}</ul>`;
  return cardHtml(lang, "weather", c.cards.kind.weather, rows.length, warningsFreshHtml(lang, r, now), body + staleOf(lang, r));
}

/**
 * The DWD road-weather forecast at the nearest stations (`listMotorwayRoadWeather`: `data.stations[]`, the run, whether
 * it is stale, whether the forecast is offered): a model, never a measurement or a warning. As on the main app's page,
 * no card when the forecast is not offered (`available` false), the read failed or no station answers; a run older
 * than four hours (`stale`) is said first.
 */
export function roadWeatherCard(lang: Lang, r: BlockRead | null, now: Date): string {
  if (r === null || !isObj(r.data) || r.data["available"] === false) return "";
  const d = r.data;
  const c = BLOCKS_COPY[lang].mw.roadWeather;
  // each station with its next hour; a station without one is left out
  const rows = (arr(d["stations"]).filter(isObj) as unknown as readonly RoadWeather[]).flatMap((s) => {
    const h = arr(s.hours)[0] as RoadWeather["hours"][number] | undefined;
    const next = instant(h?.validAt);
    return h === undefined || next === null ? [] : [{ s, h, next }];
  });
  if (rows.length === 0) return "";
  const num = (v: number): string => numberFormat(lang, { maximumFractionDigits: 1 }).format(v).replace(/^-/, "−");
  const run = instant(textOrNull(d["runAt"]) ?? rows[0]?.h.runAt);
  const stale = d["stale"] === true ? `${esc(c.stale)} ` : "";
  const note = run === null ? "" : `<p class="motorway__note">${stale}${esc(fill(c.head, { t: berlinWhen(lang, run, now) }))}</p>`;
  const items = rows.map(({ s, h, next }, i) => {
    const cls = h.roadCondition === null ? c.clsNone : (c.cls[h.roadCondition] ?? c.clsNone);
    const temp = h.surfaceTempC === null ? c.tempNone : fill(c.temp, { v: num(h.surfaceTempC) });
    const air = h.airTempC === null ? "" : ` · ${esc(fill(c.air, { v: num(h.airTempC) }))}`;
    const seg = s.segmentType === 2 ? c.segment.bridge : c.segment.road;
    const at = s.junction === null ? "" : `, ${esc(BLOCKS_COPY[lang].mw.parking.at.replace("{junction}", "\u0000"))}`.replace("\u0000", () => junctionNameHtml(lang, s.junction!.name));
    return `<li id="mw-rw${String(i)}">${junctionNameHtml(lang, s.name)} (${esc(seg)}${at}) · ${esc(fill(c.next, { t: berlinWhen(lang, next, now), cls, temp }))}${air}${isObj(s.location) && typeof s.location.lat === "number" && typeof s.location.lon === "number" ? mapPart(lang, s.location.lat, s.location.lon) : ""}</li>`;
  });
  return cardHtml(lang, "roadweather", BLOCKS_COPY[lang].mw.cards.kind.roadweather, rows.length, freshHtml(lang, r, now), note + listHtml(items) + staleOf(lang, r), { foot: `<p class="motorway__note">${esc(c.slipNote)} ${esc(c.point)}</p>` });
}

/** The reach a town's class takes from its exit (today's `CITY_REACH`, the API's rule): big 15 km, mid 8 km, others 3 km. */
const CITY_REACH_M = { big: 15_000, mid: 8_000, small: 3_000 } as const;

/**
 * The towns at the road's exits (`listMotorwayPlaces`), as today's card writes them: each once at its nearest exit, the
 * big and middle towns first, then the others, in the road's order; the town's page, its class, its exit (linked to its
 * route row) and how far the town lies from it, its own website, its map link and the motorways it is along with its
 * lamp; the reach rule under the list. A read that failed says so; none in reach says that.
 */
export function citiesCard(lang: Lang, road: string, r: BlockRead | null, now: Date): string {
  const c = BLOCKS_COPY[lang].mw;
  if (r === null) return cardHtml(lang, "cities", c.cards.kind.cities, null, "", `<p class="motorway__error">${esc(c.cities.unread)}</p>`);
  const rows = arr(r.data).filter(isObj);
  if (rows.length === 0) return cardHtml(lang, "cities", c.cards.kind.cities, 0, freshHtml(lang, r, now), `<p class="pcard__note">${esc(fill(c.cities.none, { road }))}</p>`);
  const ordered = [...rows.filter((t) => t["class"] !== "small"), ...rows.filter((t) => t["class"] === "small")];
  const items = ordered.map((t) => {
    const name = typeof t["name"] === "string" ? t["name"] : "";
    const slug = typeof t["slug"] === "string" ? t["slug"] : null;
    const town = slug === null ? nameHtml(name) : `<a href="${esc(placePath(lang, slug))}" translate="no">${esc(name)}</a>`;
    const cls = t["class"] === "big" ? ` <span class="mwcity__cls mwcity__cls--big">${esc(c.cities.big)}</span>` : t["class"] === "mid" ? ` <span class="mwcity__cls">${esc(c.cities.mid)}</span>` : "";
    const j = isObj(t["exit"]) && typeof t["exit"]["id"] === "string" && typeof t["exit"]["name"] === "string" ? { id: t["exit"]["id"], name: t["exit"]["name"], number: typeof t["exit"]["number"] === "string" ? t["exit"]["number"] : null } : null;
    const exitM = typeof t["exitM"] === "number" ? t["exitM"] : null;
    const junction = j === null ? "" : `<a href="#${esc(junctionAnchor(j))}">${junctionNameHtml(lang, wholeJunction(j))}${j.number === null ? "" : ` (${nameHtml(j.number)})`}</a>`;
    const exit = j === null || exitM === null ? "" : ` · ${esc(fill(c.cities.exit, { junction: "\u0000", km: distanceText(lang, exitM) })).replace("\u0000", () => junction)}`;
    const website = typeof t["website"] === "string" ? t["website"] : null;
    const web = website === null ? "" : ` · <a href="${esc(website)}" target="_blank" rel="noopener noreferrer external" class="mw-ext" aria-label="${esc(`${c.cities.website} ${name}, ${c.cities.external}`)}">${esc(c.cities.website)}<span class="mw-ext__mark" aria-hidden="true"> ↗</span></a>`;
    const at = isObj(t["location"]) ? t["location"] : null;
    const map = at === null ? "" : mapPart(lang, at["lat"] as number, at["lon"] as number);
    const roads = arr(t["motorways"]).filter(isObj).map((m) => m["road"]).filter((x): x is string => typeof x === "string");
    const lamp = lampOn(r, t["lamp"] === "red" || t["lamp"] === "amber" || t["lamp"] === "green" ? t["lamp"] : null);
    const state = roads.length === 0 ? "" : `<span class="pcard__sub mwp-state">${esc(fill(BLOCKS_COPY[lang].place.neighbours.along, { roads: roads.join(", ") }))} · ${lampHtml(lang, lamp)}</span>`;
    const id = typeof t["ags"] === "string" ? t["ags"] : typeof t["id"] === "string" ? t["id"] : "";
    return `<li id="mw-city-${esc(id)}">${town}${cls}${exit}${web}${map}${state}</li>`;
  });
  const rule = `<p class="motorway__note">${esc(fill(c.cities.rule, { big: distanceText(lang, CITY_REACH_M.big), mid: distanceText(lang, CITY_REACH_M.mid), small: distanceText(lang, CITY_REACH_M.small) }))}</p>`;
  return cardHtml(lang, "cities", c.cards.kind.cities, rows.length, freshHtml(lang, r, now), listMore(lang, items) + rule, { foot: sourcesFoot(lang, staleOf(lang, r) + creditsOf(contextOf(lang, r))) });
}

/** The route: its ends, its Länder and every junction in order, each exit linked to its own page. */
/**
 * The route: its ends, its length and Länder (always the whole road's), then the junction strip — on a stretch's page only
 * the stretch's junctions (prod 0.11.7's digest `stripHtml` with `inStretch`), `keep` naming them by id.
 */
export function routeHtml(lang: Lang, road: string, junctions: readonly Junction[] | null, keep: ReadonlySet<string> | null = null, relative = false): string {
  const c = BLOCKS_COPY[lang].mw.page;
  const h = `<h2 class="motorway__h2" id="mw-route">${esc(c.route)}</h2>`;
  if (junctions === null) return `${h}<p class="pcard__note">${esc(c.staticError)}</p>`;
  if (junctions.length === 0) return `${h}<p class="pcard__note">${esc(c.noJunctions)}</p>`;
  const first = junctions[0];
  const last = junctions[junctions.length - 1];
  const ends = first === undefined || last === undefined ? "" : esc(fill(c.ends, { a: "\u0000a", b: "\u0000b" })).replace("\u0000a", () => junctionNameHtml(lang, wholeJunction(first))).replace("\u0000b", () => junctionNameHtml(lang, wholeJunction(last)));
  const lands = landsOf(lang, junctions);
  const landsLine = lands.length === 0 ? "" : `<p>${esc(fill(c.lands, { list: lands.join(", ") }))} <span class="motorway__note">(${esc(c.landsNote)})</span></p>`;
  const names = BLOCKS_COPY[lang].entries.lands as Readonly<Record<string, string>>;
  const marked = new Set<string>();
  const rows = (keep === null ? junctions : junctions.filter((j) => keep.has(j.id))).map((j, i) => {
    const no = j.number === null ? "" : `<span class="motorway__no">${esc(j.number)}</span> `;
    const label = `${no}${junctionNameHtml(lang, wholeJunction(j))}`;
    // today's landmark: the first junction of each Land says "from here <Land>", the Land's anchor for the intro and the search
    const land = j.state !== null && names[j.state] !== undefined && !marked.has(j.state) ? j.state : null;
    if (land !== null) marked.add(land);
    const mark = land === null ? "" : `<span class="motorway__landmark" id="${landAnchor(land)}">${esc(fill(c.landFrom, { land: names[land]! }))}</span> `;
    // on the motorway's own page each link is relative (`a7/exit-…`, as 0.11.7's strip): the road's path is the base
    const href = relative ? `${road.toLowerCase()}/${junctionSlug(j)}` : motorwayExitPath(lang, road, junctionSlug(j));
    return `<li id="${esc(junctionAnchor(j))}"${restRow(i)}>${mark}<a href="${esc(href)}">${label}</a>${mapPart(lang, j.lat, j.lon)}</li>`;
  });
  // today's `lengthHtml`: the road's schematic length, from the kilometre viafrei-api 2.7.1 states for its last junction
  const km = roadLengthKm(junctions);
  const length = km === null ? "" : `<p class="motorway__note">${esc(fill(c.length, { km: distanceText(lang, km * 1000) }))}</p>`;
  return `${h}<p>${ends} · ${esc(plural(lang, c.n.junctions, junctions.length))}</p>${length}${landsLine}<h3 class="motorway__h" id="mw-junctions">${esc(c.junctions)}</h3><ol class="motorway__junctions motorway__strip" id="mw-junctions-list">${rows.join("")}</ol>${rowsFold(lang, rows.length, "mw-junctions-list")}`;
}

/** The ids of the chosen stretch's junctions (the address's choice), or null for the whole road. */
export function stretchIdsOf(list: BlockRead | null, road: string, chosen: MotorwayChoice | null): ReadonlySet<string> | null {
  const st = chosen?.stretch ?? null;
  const js = st === null || list === null ? null : choiceJunctionsOf(list.data, road);
  return st === null || js === null ? null : new Set(js.slice(st.lo, st.hi + 1).map((j) => j.id));
}

/** An exit's path segment as the main app writes it: `exit-115-passau-nord` (the type prefix "AS " is not part of it). */
export const junctionSlug = (j: Pick<Junction, "number" | "name">): string => exitSlug({ no: j.number, name: j.name.replace(/^(?:AS|AK|AD|AD\.|AK\.)\s+/u, "") });

/**
 * An exit page's way along the motorway (today's `exitNavHtml`): the previous and the next junction in road order,
 * each linked to its own page, and the whole motorway.
 */
function exitNavHtml(lang: Lang, road: string, junctions: readonly Junction[], exit: Junction): string {
  const c = BLOCKS_COPY[lang].mw.exitSeo;
  const ordered = [...junctions].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const at = ordered.findIndex((j) => j.id === exit.id);
  const slot = (tpl: string, html: string): string => esc(fill(tpl, { junction: "\u0000", road: "\u0001" })).replace("\u0000", () => html).replace("\u0001", () => `<span translate="no">${esc(road)}</span>`);
  const step = (k: number, tpl: string): string | null => {
    const y = at < 0 ? undefined : ordered[k];
    return y === undefined || y.name.trim() === "" ? null : `<li>${slot(tpl, junctionLinkHtml(lang, wholeJunction(y), motorwayExitPath(lang, road, junctionSlug(y))))}</li>`;
  };
  const items = [step(at - 1, c.prev), step(at + 1, c.next), `<li><a href="${esc(motorwayPath(lang, road))}">${slot(c.whole, "")}</a></li>`].filter((y): y is string => y !== null);
  return `<nav class="motorway__exitnav" aria-label="${esc(fill(c.nav, { road }))}"><ul>${items.join("")}</ul></nav>`;
}

function junctionsOf(r: BlockRead | null, road: string): readonly Junction[] | null {
  if (r === null) return null;
  const row = (arr(r.data) as readonly Record<string, unknown>[]).find((x) => x["road"] === road);
  return row === undefined ? null : (arr(row["exits"]) as readonly Junction[]);
}

/** The road-wide counts, the zero ones left out ("6 Sperrungen, 6 Staus"), or null when all are zero. */
function countsText(lang: Lang, d: Conditions, now: Date): string | null {
  const n = BLOCKS_COPY[lang].mw.page.n;
  const w = countsOf(d, now);
  const parts = ([["closures", w.closures], ["jams", w.jams], ["warnings", w.warnings], ["roadworks", w.roadworks]] as const).filter(([, v]) => v > 0).map(([k, v]) => plural(lang, n[k], v));
  return parts.length === 0 ? null : parts.join(", ");
}

/** The Länder of the junctions, in route order, in the page's language. */
function landsOf(lang: Lang, junctions: readonly Junction[]): string[] {
  const names = BLOCKS_COPY[lang].entries.lands as Readonly<Record<string, string>>;
  return [...new Set(junctions.map((j) => j.state).filter((s): s is string => s !== null))].map((s) => names[s] ?? s);
}

/**
 * The motorway page (or, with `segment`, the exit page) from the API, in the fragment contract. `unavailable` when the
 * conditions cannot be read; `not-found` when `segment` names no exit of the road's junctions. `verdict`: what the
 * API's exit catalogue says of the exit (`exitVerdict`, read beside the page's reads), the one rule an exit page's
 * robots follow (`EXIT_ROBOTS`; absent: unlisted).
 */
/**
 * The page's reads, all at once: the conditions, the junctions, today's hours, the crossings, the weather, the road
 * weather, the towns below the road, what lies along it (`listMotorwayAlong`: the messages, bridges, detours, border
 * crossings, lorry networks and cameras in one read), the map's lines and the layers; on an exit page the exit's two
 * directions (`getMotorwayExit`), asked as soon as the junctions name the exit's id, and no hours (the road page's
 * alone). The conditions and the junctions, which decide whether there is a page at all, are the page's own reads
 * (`first`).
 */
/**
 * `choice` (#15): a stretch, a direction or the form's fields, read against the API's junctions (`lib/motorway-choice.ts`)
 * and asked of the conditions as `from_exit`, `to_exit`, `direction`; the answer names the choice's own path. `layers`:
 * the layers the address chose (`f=1`), the cards of the others left out; null for every layer.
 */
/** The options of a motorway page's read (`fetchMotorwayPageFromApi`, `fetchMotorwayPageStreamed`). */
type MotorwayPageOptions = {
  readonly timeoutMs?: number;
  /** The request's deadline (epoch ms, `locals.budgetEndsAt`): the conditions' later pages get what is left of it. */
  readonly endsAt?: number;
  readonly segment?: string;
  readonly verdict?: ExitVerdict | Promise<ExitVerdict>;
  readonly find?: string;
  readonly choice?: ChoiceAsk;
  readonly layers?: ReadonlySet<string> | null;
  /**
   * The pages of the conditions read (`readConditionsPages`): 1 by default, one read of `MOTORWAY_CONDITIONS_FIRST_LIMIT`
   * (web 0.12.8's), the rest behind each card's fold; more, the whole list, by pages of `MOTORWAY_CONDITIONS_LIMIT`.
   */
  readonly pages?: number;
  /** The charging filter's parameters (`chargingAskOf`); none by default. */
  readonly charging?: ChargingAsk;
  /** #1081: the address's charging filter (`chargingFilterOf`), the bar's choice; none by default. */
  readonly chargingFilter?: ChargingFilter;
  /** A render for the visitor's radius (the around block's main): the form's radius variant (`FormRadius`). */
  readonly radius?: FormRadius | null;
  /** The position of that render (the around answer's, `PageYou`): the cards keep its rows, the map draws it. */
  readonly you?: PageYou | null;
  /** The card pager (#1061, `motorway-card-pager.ts`): the cards' first rows and their folds, a `?<card>=N` card opened; absent: every row. */
  readonly paging?: { readonly open: CardPaging["open"] };
  /**
   * An exit page's junction as soon as the junction list names it (web 0.12.12): its caller starts the exit's own
   * reads at its point (the place cards) then, beside the page's, not after the whole page (prod 2026-12-16: read
   * after it, they held the exit pages at 3.0 to 3.5 s).
   */
  readonly onExit?: (exit: { readonly name: string; readonly lat: number; readonly lon: number }) => void;
  /**
   * A card asked again (`lib/motorway-retry.ts`): of the card reads, only that card's own are started; the page's own
   * reads (the conditions, the junctions, an exit's ways) still decide whether there is a page at all.
   */
  readonly onlyCard?: CardRetryKind;
};

/**
 * A motorway page from the API (`fetchMotorwayPageStreamed`), awaited whole: the status and head as decided by the page's
 * own reads, the fragment with every card.
 */
export async function fetchMotorwayPageFromApi(
  lang: Lang,
  road: string,
  cache: ApiCache,
  o: MotorwayPageOptions = {},
  nowOf: () => Date = () => new Date(),
): Promise<MotorwayApiAnswer> {
  const a = await fetchMotorwayPageStreamed(lang, road, cache, o, nowOf);
  return a.kind === "stream" ? a.page : a;
}

/**
 * A motorway page whose status and head are decided by its own reads (the conditions, the junctions; an exit page's
 * ways and catalogue entry): `head` is the page written from them alone, `page` the whole page once the card reads
 * (started beside them) answered. The head's root attributes and lead are the whole page's (`renderMotorwayPage`).
 */
type MotorwayStream = { readonly kind: "stream"; readonly head: Extract<MotorwayApiAnswer, { kind: "page" }>; readonly page: Promise<Extract<MotorwayApiAnswer, { kind: "page" }>> };

export async function fetchMotorwayPageStreamed(
  lang: Lang,
  road: string,
  cache: ApiCache,
  o: MotorwayPageOptions = {},
  nowOf: () => Date = () => new Date(),
): Promise<MotorwayStream | Exclude<MotorwayApiAnswer, { kind: "page" }>> {
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  const at = { road };
  // the two reads the page cannot stand without (the conditions and the junctions) are the page's own: they start before
  // any card read queued at the site's limiter, as a station's or a place's own read does (`first`); on an exit page
  // so are its junction's own reads, the exit and its Ampel (prod 2026-12-16: chained after the junctions, they queued
  // behind the card reads and held the exit pages' p90 near 3 s)
  const own = { ...t, first: true };
  const listP = readBlock(cache, lang, "/v1/motorways", { road }, own);
  const segment = o.segment;
  const exitP =
    segment === undefined
      ? Promise.resolve(null)
      : listP.then((list) => {
          const exit = junctionsOf(list, road)?.find((j) => junctionSlug(j) === segment);
          if (exit !== undefined) o.onExit?.({ name: exit.name, lat: exit.lat, lon: exit.lon });
          return exit === undefined ? null : readBlock(cache, lang, "/v1/motorways/{road}/exits/{exitId}", { road, exitId: exit.id }, own);
        });
  // the lorry ban's outlook over the road's Länder, an exit page's over its junction's (today's `sectionLands`): asked once the list named them
  const banOf = (c: typeof t): Promise<BlockRead | null> => listP.then((list) => {
    const js = junctionsOf(list, road);
    const states = js === null ? null : banStatesOf(js, segment === undefined ? null : (js.find((j) => junctionSlug(j) === segment) ?? null));
    return states === null ? null : readBlock(cache, lang, "/v1/lorry-rules/outlook", { states, days: BAN_DAYS }, c);
  });
  // a choice's conditions are asked once the junctions named its ends: the stretch and carriageway are the API's own filter
  const chosenP =
    o.choice === undefined
      ? Promise.resolve(null)
      : listP.then((list) => {
          const js = list === null ? null : choiceJunctionsOf(list.data, road);
          return js === null ? null : choiceOf(js, o.choice ?? {});
        });
  // the conditions: by default one read of web 0.12.8's size, each card's rows past it behind its fold (`?<card>=N`,
  // the whole list: prod 2026-12-16, every page read on every road page took the motorway pages' p90 from about 1.5 to
  // 3 s); the whole list (`pages` above 1) reads the API's largest page, page after page by its cursor, those the counts
  // announce asked at once (`MOTORWAY_CONDITIONS_CONCURRENCY`)
  const pages = o.pages ?? 1;
  // the whole list has its own deadline, not the page's two seconds (`wholeListEndsAt`); one read keeps the request's
  const ends = wholeListEndsAt(o.endsAt, pages);
  // and each of its reads gets what is left of that deadline, not the page's per-read timeout (the route's `timeoutMs`,
  // itself cut to the page's two seconds): prod 2026-12-16 on 0.12.12, A7's later pages were still given up at it
  const paged = ends === undefined ? own : { first: true as const, ...(pages > 1 || o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs }), endsAt: ends };
  const lim = { limit: pages > 1 ? MOTORWAY_CONDITIONS_LIMIT : MOTORWAY_CONDITIONS_FIRST_LIMIT };
  const condP = o.choice === undefined ? readConditionsPages(cache, lang, { ...at, ...lim }, pages, paged) : chosenP.then((c) => (c === null ? null : readConditionsPages(cache, lang, { road, ...c.query, ...lim }, pages, paged)));
  const chargingFilter = o.chargingFilter ?? NO_CHARGING_FILTER;
  // under a choice the bar still offers what the whole road holds: its unfiltered read beside the card's own
  const circleOf = (c: typeof t): Promise<BlockRead | null> => (isChargingFiltered(chargingFilter) ? readBlock(cache, lang, "/v1/motorways/{road}/charging", at, c) : Promise.resolve(null));
  // an exit page's Ampel is its one junction's (0.11.7's exit page drew it under the `exit-…` stretch filter, the scope
  // a crossing's lamp is judged for), so it is the lamp the link to it showed: the API judges that junction's lamp over
  // all its situations, one row asked; the page's lists stay the road's
  const exitLampOf = (): Promise<BlockRead | null> =>
    o.choice !== undefined || segment === undefined
      ? Promise.resolve(null)
      : listP.then((list) => {
          const js = list === null ? null : choiceJunctionsOf(list.data, road);
          const c = js === null ? null : choiceOf(js, { stretch: segment });
          return c === null || c.stretch === null || c.stretch.lo !== c.stretch.hi ? null : readBlock(cache, lang, "/v1/motorways/{road}/conditions", { road, ...c.query, limit: 1 }, own);
        });
  // the page's own reads decide its status and its head (`MotorwayStream`); every other read is a card's, started beside them
  // (the map's lines too: one national read the cache holds for every road, and the first block names the map when there is one)
  // a card asked again reads its own card's reads alone (`onlyCard`): every other card read is not started
  const only = o.onlyCard;
  const other = only !== undefined;
  const none = Promise.resolve(null);
  const linesP = other ? none : readBlock(cache, lang, "/v1/map/layers/motorways", undefined, t);
  const gaveUp = new AbortController();
  const c = { ...t, signal: gaveUp.signal };
  // the crossings too: the lead links their card (`#mwk-crossings`) only when they were read
  const crossingsP = other ? none : readBlock(cache, lang, "/v1/motorways/{road}/crossings", at, t);
  const parkingOn = only === undefined || only === "parking";
  const chargingOn = only === undefined || only === "charging";
  // the cards' reads start here, beside the page's own (as main's one `Promise.all` did), never after them: each gets the
  // `timeoutMs` the page's budget fixed at its start, so one started after the own reads could end past the budget, and on
  // a whole-list page past the edge's proxy timeout. An address that turns out no page gives them up (`gaveUp`): a read
  // still queued leaves the queue, one in flight is dropped once no other request waits on it (`CachedReadOptions.signal`)
  const cardsP = Promise.all([
    other ? none : exitLampOf(),
    // today's hours are the road page's alone: an exit page neither shows them nor credits them (`liveHead`, `usedAttributions`)
    other || segment !== undefined ? none : readBlock(cache, lang, "/v1/motorways/{road}/timeline", at, c),
    other ? none : readBlock(cache, lang, "/v1/motorways/{road}/weather", at, c),
    other ? none : readBlock(cache, lang, "/v1/motorways/{road}/road-weather", at, c),
    other ? none : readBlock(cache, lang, "/v1/motorways/{road}/places", at, c),
    other ? none : readBlock(cache, lang, "/v1/motorways/{road}/along", at, c),
    // the road map's Großstädte (0.11.7's held context, #984): one national read, the same key for every road's map,
    // which the cache holds for all of them; an exit page's map is its junction's and asks none
    other || segment !== undefined ? none : readBlock(cache, lang, "/v1/map/layers/towns", { min_population: OVERVIEW_MIN_POPULATION }, c),
    parkingOn ? readBlock(cache, lang, "/v1/motorways/{road}/parking-options", at, c) : none,
    parkingOn ? readBlock(cache, lang, "/v1/motorways/{road}/car-parks", at, c) : none,
    chargingOn ? readBlock(cache, lang, "/v1/motorways/{road}/charging", { ...at, ...o.charging }, c) : none,
    other ? none : readBlock(cache, lang, "/v1/motorways/{road}/speed-cameras", { ...at, limit: MOTORWAY_SPEED_ROWS }, c),
    other ? none : banOf(c),
    other ? none : circleOf(c),
  ]);
  // an address that is no page: its card reads are given up and their outcome is never read
  const giveUp = <A>(answer: A): A => {
    gaveUp.abort();
    cardsP.catch(() => undefined);
    return answer;
  };
  const [chosen, verdict, cond, list, exitWays, lines, crossings] = await Promise.all([chosenP, o.verdict ?? "unlisted", condP, listP, exitP, linesP, crossingsP]).catch((err: unknown) => {
    // an own read that threw leaves no page either: the cards are given up, the error is the caller's
    giveUp(null);
    throw err;
  });
  // the register answered and holds no such road (an address like /autobahn/a999): no page, the index (today's 301),
  // never the degraded page an unread source gets
  if (list !== null && junctionsOf(list, road) === null && cond === null) return giveUp({ kind: "not-found" });
  const render = (r: Omit<MotorwayReads, "cond" | "list" | "exitWays" | "lines" | "chargingBar"> & { readonly chargingCircle: BlockRead | null }): MotorwayApiAnswer => {
    const page = renderMotorwayPage(lang, road, { ...r, cond, list, exitWays, lines, chargingBar: { filter: chargingFilter, circle: r.chargingCircle } }, o.segment, nowOf(), {
      verdict,
      find: o.find ?? "",
      layers: o.layers ?? null,
      chosen,
      radius: o.radius ?? null,
      you: o.you ?? null,
      paging: o.paging === undefined ? null : { lang, road, exit: o.segment ?? null, open: o.paging.open },
    });
    return page.kind === "page" && chosen !== null ? { ...page, choicePath: chosen.path } : page;
  };
  // the head: the page written from its own reads alone, every card's read unanswered — its root's title, description,
  // robots and exit, its first block and its lead are the whole page's (they rest on the conditions, the junctions, the
  // exit's ways and the map's lines)
  const head = render({ exitLamp: null, timeline: null, crossings, weather: null, roadWeather: null, places: null, along: null, towns: null, parking: null, carParks: null, charging: null, speed: null, ban: null, chargingCircle: null });
  if (head.kind !== "page") return giveUp(head);
  const page = cardsP.then(([exitLamp, timeline, weather, roadWeather, places, along, towns, parking, carParks, charging, speed, ban, chargingCircle]) => {
    const whole = render({ exitLamp, timeline, crossings, weather, roadWeather, places, along, towns, parking, carParks, charging, speed, ban, chargingCircle });
    // the status was the head's: the same own reads cannot write another one with the cards
    if (whole.kind !== "page") throw new Error(`the motorway page's cards changed its answer to ${whole.kind}`);
    return whole;
  });
  return { kind: "stream", head, page };
}

/** The reads one page is written from; null where the API answered nothing usable (`lines`: the map's, absent: no map). */
export type MotorwayReads = { /** `more`: the API holds rows past those read (`readConditionsPages`). */ readonly cond: (BlockRead & { readonly more?: boolean }) | null; /** An exit page's own junction's conditions (its Ampel's scope), one row. */ readonly exitLamp?: BlockRead | null; readonly list: BlockRead | null; readonly timeline: BlockRead | null; readonly crossings: BlockRead | null; readonly weather: BlockRead | null; readonly roadWeather: BlockRead | null; readonly places: BlockRead | null; readonly along?: BlockRead | null; readonly exitWays?: BlockRead | null; readonly ban?: BlockRead | null; readonly lines?: BlockRead | null; /** The map's towns (`getMapTowns`). */ readonly towns?: BlockRead | null; readonly parking?: BlockRead | null; readonly carParks?: BlockRead | null; readonly charging?: BlockRead | null; readonly speed?: BlockRead | null; readonly chargingBar?: MotorwayChargingBar };

type MotorwayWords = (typeof BLOCKS_COPY)[Lang]["mw"];

/** The exit an exit page's segment names (null on the road's page), or the answer when the register has none of that name. */
function exitOfSegment(junctions: readonly Junction[] | null, segment: string | undefined): { readonly exit: Junction | null } | { readonly answer: MotorwayApiAnswer } {
  if (segment === undefined) return { exit: null };
  const exit = junctions?.find((j) => junctionSlug(j) === segment);
  if (exit !== undefined) return { exit };
  return { answer: junctions === null ? { kind: "unavailable" } : { kind: "not-found" } };
}

/**
 * The page's search head (owner 2026-12-22: titles and descriptions stable; `heads.ts`): the motorway's or the exit's
 * evergreen title and description, from the register alone — never what is reported now, so a closure, a jam, a quiet
 * road and a failed live read give the same head. A road's head is its name alone (no ends from the junction list, no
 * map word from the map: reads that can fail while the page answers); an exit page exists only with the register read.
 */
export function motorwayPageHead(lang: Lang, road: string, exit: Junction | null, junctions: readonly Junction[] | null): HeadPair {
  if (exit !== null) {
    const land = exit.state === null ? null : ((BLOCKS_COPY[lang].entries.lands as Readonly<Record<string, string>>)[exit.state] ?? exit.state);
    return exitHead(lang, road, exit, junctions, land);
  }
  return motorwayHead(lang, road);
}

/** The page's lead: plain for an old answer, else what is on the road now or that it is quiet, with the stand. */
function pageLead(words: MotorwayWords, road: string, exit: Junction | null, counts: string | null, stand: string, stale: boolean): string {
  if (stale) return exit === null ? fill(words.seo.plain, { road }) : fill(words.exitSeo.plain, { road, exit: exit.name });
  if (exit === null) return counts === null ? fill(words.seo.quiet, { road, stand }) : fill(words.seo.now, { road, counts, stand });
  return counts === null ? fill(words.exitSeo.introQuiet, { road, junction: exit.name, stand }) : fill(words.exitSeo.introNow, { road, junction: exit.name, counts, stand });
}

/**
 * The Ampel and "reported now": a kept answer past its life is said to be old and shows no lamp, no hour and no live
 * row (never an old state as current); a fresh one its lamp, its quiet line when nothing is reported, and today's hours.
 */
type LiveHeadInput = {
  readonly road: string;
  readonly d: Conditions;
  readonly cond: BlockRead;
  readonly timeline: BlockRead | null;
  readonly exit: Junction | null;
  /** The search box's slot, before the heading. */
  readonly search: string;
  /** Autobahn GmbH was never read for this road. */
  readonly unread: boolean;
  /** The answer is a kept one past its life. */
  readonly kept: boolean;
  /** A stretch or a direction the address chose: the Ampel judges that choice (the digest's `pageAmpel` scope). */
  readonly chosen: boolean;
  /** An exit page's junction's conditions: its Ampel's lamp and reasons. */
  readonly ampel?: Conditions | null;
};

/** The main app's `motorwayCountsText`: "2 Sperrungen · 1 Stau · 4 Baustellen", the warnings only when there are some; no zero with a source missing (`gap`). */
function liveCountsText(lang: Lang, c: { readonly closures: number; readonly jams: number; readonly warnings: number; readonly roadworks: number }, gap = false): string {
  const n = BLOCKS_COPY[lang].mw.page.n;
  return (["closures", "jams", "warnings", "roadworks"] as const).filter((k) => c[k] > 0 || (k !== "warnings" && !gap)).map((k) => plural(lang, n[k], c[k])).join(" · ");
}

/** A copy line with one slot `{key}` filled by markup (a name), the rest escaped as text. */
function withHtml(text: string, vars: Readonly<Record<string, string | number>>, key: string, html: string): string {
  return withSlots(text, vars, { [key]: html });
}

/** `text` filled with `vars` escaped and each of `slots` put in as the markup it is (a junction's name: `translate="no"`). */
function withSlots(text: string, vars: Readonly<Record<string, string | number>>, slots: Readonly<Record<string, string>>): string {
  const keys = Object.keys(slots);
  const marks = Object.fromEntries(keys.map((k, i) => [k, `\u0000${String(i)}\u0000`]));
  return keys.reduce((out, k, i) => out.replace(`\u0000${String(i)}\u0000`, () => slots[k] ?? ""), esc(fill(text, { ...vars, ...marks })));
}

/**
 * The head line under "reported now" (prod 0.11.7's digest `liveHtml` head: `motorway__counts`, `headerHtml`,
 * `jamTotalsHtml`), from the conditions this page already read: the road-wide counts (of the whole works' time, so said as counted, in force and planned) with their sign; the counts per
 * direction and the jams' delay per direction, both only when the read holds every report the counts count (a split of
 * a part would be a guess); and the next planned full closure of `roadStatus`.
 */
export function liveHeadLine(lang: Lang, d: Conditions, cond: BlockRead, now: Date): string {
  if (d.roadWide === null) return "";
  const w = countsOf(d, now);
  const head = `<p class="motorway__counts"><strong>${esc(fill(BLOCKS_COPY[lang].mw.page.counted, { counts: liveCountsText(lang, w, lacksSources(cond)) }))}</strong> ${freshHtml(lang, cond, now)}</p>`;
  const byCard = { closures: 0, jams: 0, warnings: 0, roadworks: 0 };
  for (const s of d.situations) {
    const k = SITUATION_CARD(s);
    if (k !== null) byCard[k] += 1;
  }
  const whole = byCard.closures === w.closures && byCard.jams === w.jams && byCard.roadworks === w.roadworks;
  const dirOf = (s: Situation): string | null => (s.directionText === null || s.directionText.trim() === "" ? null : s.directionText.trim());
  return head + (whole ? byDirectionHtml(lang, d, dirOf, lacksSources(cond)) : "") + nextClosureHtml(lang, d, now) + (byCard.jams > 0 && byCard.jams === w.jams ? jamTotalsHtml(lang, d, dirOf) : "");
}

/** The counts per direction (the digest's `headerHtml`): only when two directions or more hold something. */
function byDirectionHtml(lang: Lang, d: Conditions, dirOf: (s: Situation) => string | null, gap: boolean): string {
  const c = BLOCKS_COPY[lang].mw.page;
  const by = new Map<string | null, { closures: number; jams: number; roadworks: number }>();
  for (const s of d.situations) {
    const k = SITUATION_CARD(s);
    if (k === null || k === "warnings") continue;
    const key = dirOf(s);
    const e = by.get(key) ?? { closures: 0, jams: 0, roadworks: 0 };
    e[k] += 1;
    by.set(key, e);
  }
  const rows = [...by].filter(([, e]) => e.closures + e.jams + e.roadworks > 0);
  if (rows.length < 2) return "";
  const lis = rows.map(([dir, e]) => `<li>${withHtml(c.direction, { counts: liveCountsText(lang, { ...e, warnings: 0 }, gap) }, "dir", dir === null ? esc(c.noDirection) : nameHtml(dir))}</li>`);
  return `<h3 class="motorway__h">${esc(c.byDirection)}</h3><ul class="motorway__dirs">${lis.join("")}</ul>`;
}

/** When a planned closure begins: the phase's own start where the answer states one. */
const beginOf = (x: RoadStatusItem): number => {
  const phase = phaseOf(x);
  return phase === null ? Date.parse(x.from ?? "") : (phase.from?.getTime() ?? Number.NaN);
};

/** The next planned full closure that has not begun: its lead and direction as the planned card names them, its start. */
function nextClosureHtml(lang: Lang, d: Conditions, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.page;
  let next: RoadStatusItem | null = null;
  for (const x of d.roadStatus?.items ?? []) {
    const t = x.status === "planned" && isPlannedClosure(x) ? beginOf(x) : Number.NaN;
    if (Number.isFinite(t) && t >= now.getTime() && (next === null || t < beginOf(next))) next = x;
  }
  if (next === null) return "";
  // the closure named as its entry names it (#449): its stretch and direction in the page's words, never the German title
  const s = plannedSituation(next, 0);
  const sub = (next.subtitle ?? "").trim();
  const where = s.position?.junctionFrom == null ? [plannedWhat(lang, next), ...(sub === "" ? [] : [nameHtml(sub)])].join(" · ") : [whereHtml(lang, s), directionHtml(lang, s)].filter((x) => x !== "").join(" · ");
  return `<p class="motorway__next">${withHtml(c.nextClosure, { t: berlinWhen(lang, new Date(beginOf(next)), now) }, "where", where)}</p>`;
}

/** The jams' delay per named direction (the digest's `jamTotalsHtml`). */
function jamTotalsHtml(lang: Lang, d: Conditions, dirOf: (s: Situation) => string | null): string {
  const c = BLOCKS_COPY[lang].mw.page;
  const by = new Map<string, { n: number; m: number }>();
  for (const s of d.situations) {
    const dir = s.kind === "jam" ? dirOf(s) : null;
    if (dir === null) continue;
    const e = by.get(dir) ?? { n: 0, m: 0 };
    e.n += 1;
    e.m += s.delayMin !== null && s.delayMin > 0 ? s.delayMin : 0;
    by.set(dir, e);
  }
  if (by.size === 0) return "";
  const lis = [...by].map(([dir, e]) => {
    const n = plural(lang, c.n.jams, e.n);
    return `<li>${e.m >= 1 ? withHtml(c.jamTotal, { m: e.m, n }, "dir", nameHtml(dir)) : withHtml(c.jamTotalNoDelay, { n }, "dir", nameHtml(dir))}</li>`;
  });
  return `<h3 class="motorway__h">${esc(c.jamTotalsHead)}</h3><ul class="motorway__dirs motorway__jam-totals">${lis.join("")}</ul>`;
}

/**
 * #1085 AC 2 (prod 0.11.7): each reason of the Ampel links the first row of its kind the page renders (`#mw-c0`), so the
 * reason leads to the report itself and the filter (D8) can tell whether it hid that row; a kind whose card holds no row
 * keeps the link to its card.
 */
export function linkAmpelRows(html: string): string {
  const why = /<ol class="ampel__why" id="ampel-why"[\s\S]*?<\/ol>/u.exec(html)?.[0];
  if (why === undefined) return html;
  const linked = why.replace(/href="#(mwk-[a-z]+)"/gu, (m, card: string) => {
    const at = html.indexOf(` id="${card}"`);
    if (at < 0) return m;
    // the next card's own id (` id="mwk-jams"`), never one of this card's inner ids (` id="mwk-closures-t"`)
    const after = / id="mwk-[a-z]+"/gu;
    after.lastIndex = at + card.length + 6;
    const next = after.exec(html)?.index ?? -1;
    const row = /<li id="(mw-[a-z]+\d+)"/u.exec(html.slice(at, next < 0 ? undefined : next))?.[1];
    return row === undefined ? m : `href="#${row}"`;
  });
  return html.replace(why, () => linked);
}

function liveHead(lang: Lang, i: LiveHeadInput, now: Date): string {
  const { road, d, cond, timeline, exit, search, unread, kept, chosen } = i;
  const c = BLOCKS_COPY[lang].mw.page;
  const scope = exit === null && !chosen ? "road" : "choice";
  const head = `${search}<h2 class="motorway__h2" id="motorway-now-t">${esc(c.now)}</h2>`;
  // today's page keeps its Ampel whatever the live state (its sight says the Autobahn GmbH is not read or old) and
  // only says so under "reported now"; a kept answer past its life states no lamp or reason of its own as current
  if (unread || cond.stale) {
    const at = new Date(standOf(cond.meta, MOTORWAY_STAND_FAMILY)?.at ?? cond.meta.generatedAt);
    const old: Conditions = kept ? { ...d, lamp: "amber", lampReasons: [] } : d;
    const sight: AutobahnSight = unread ? { state: "missing" } : { state: "stale", at };
    const note = unread ? c.liveError : fill(c.stale, { t: berlinWhen(lang, at, now) });
    return ampelHtml(lang, road, old, cond, now, scope, sight) + `${head}<p class="motorway__note">${esc(note)}</p>`;
  }
  // quiet is the ROAD's (0.11.7's `live.state`): a chosen stretch with nothing on it still has the road-wide counts line,
  // which no stretch splits; only a road with nothing reported anywhere says the quiet line
  const w = countsOf(d, now);
  const gap = lacksSources(cond);
  const quiet = d.situations.length === 0 && w.closures + w.jams + w.warnings + w.roadworks === 0;
  return (
    ampelHtml(lang, road, i.ampel ?? d, cond, now, scope) +
    head +
    (quiet ? "" : liveHeadLine(lang, d, cond, now)) +
    (quiet && !gap ? `<p class="motorway__quiet">${esc(fill(c.quiet, { t: berlinWhen(lang, atOf(cond), now) }))}</p>` : "") +
    // a source that did not answer is said, and nothing here then says that there is no closure
    (gap ? `<p class="motorway__note">${esc(BLOCKS_COPY[lang].gap.note)}</p>` : "") +
    // the measured state of the whole road, under the counts (0.11.7's place for it), a quiet road's too
    measuredHtml(lang, measuredOf(cond.data), now) +
    (exit === null ? timelineHtml(lang, timeline?.data) : "")
  );
}

/** The live cards of a fresh answer: the reports' cards and the planned closures; none for an old one. */
function liveCards(lang: Lang, d: Conditions, placed: readonly PlacedReport[], cond: BlockRead, now: Date, junctionHref: JunctionHref, you: PageYou | null = null): { readonly cards: string[]; readonly foot: string } {
  if (cond.stale) return { cards: [], foot: "" };
  const live = situationCards(lang, placed, countsOf(d, now), cond, now, junctionHref, you);
  return { cards: [...live.cards, plannedCard(lang, d, cond, now)], foot: live.foot };
}

/**
 * The lists under their own heading, laid out as today's page lays them (`layoutCardsHtml`: the grid `#mw-cards` in the
 * tier order, the empty cards in the quiet line `#mw-quiet`); nothing when no card stands.
 */
function listsHtml(lang: Lang, road: string, cards: readonly string[], checkedAt: Date | null, now: Date): string {
  const laid = layoutCardsHtml(lang, cards, checkedAt, now);
  if (laid.html === "") return "";
  return `<h2 class="motorway__h2" id="mw-lists">${esc(fill(BLOCKS_COPY[lang].mw.page.listsHead, { road: "\u0000" })).replace("\u0000", () => nameHtml(road))}</h2>${laid.html}`;
}

/** The strategies the conditions state in force, as the detours card's block; null when there is nothing to say of them. */
function switchedOf(lang: Lang, cond: BlockRead, now: Date): SwitchedBlock | null {
  const s = conditionStrategies(cond.data, now);
  const html = strategiesHtml(lang, s, cond, now, false);
  return html === "" ? null : { n: s.rows.length, html: html + strategyCredits(lang, cond, s) };
}

/** An interchange's one address (#1110 item 1): the point GET /v1/motorways/{road}/exits/{exitId} names first, and the interchange's name. */
type InterchangeHead = { readonly name: string; readonly road: string; readonly number: string | null; readonly pointName: string };

/** The exit answer's `interchange` block, when the junction is one: its points, the canonical one first. */
function interchangeOf(r: BlockRead | null): InterchangeHead | null {
  const ix = r !== null && isObj(r.data) ? r.data["interchange"] : null;
  if (!isObj(ix)) return null;
  const name = ix["name"];
  const first = arr(ix["roads"])[0];
  if (typeof name !== "string" || !isObj(first) || typeof first["road"] !== "string" || typeof first["name"] !== "string") return null;
  return { name, road: first["road"].toLowerCase(), number: typeof first["number"] === "string" ? first["number"] : null, pointName: first["name"] };
}

/**
 * The exit page's head: its junction, and its one address — for an interchange, the point of the motorway its exit
 * answer names first (the digest's `data-canonical`), under the interchange's name; else its own.
 */
const exitAttrsOf = (lang: Lang, road: string, exit: Junction | null, ix: InterchangeHead | null): string => {
  if (exit === null) return "";
  const canonical = ix === null ? motorwayExitPath(lang, road, junctionSlug(exit)) : motorwayExitPath(lang, ix.road, junctionSlug({ number: ix.number, name: ix.pointName }));
  return ` data-exit="${esc(ix?.name ?? exit.name)}" data-exit-lat="${exit.lat.toFixed(5)}" data-exit-lon="${exit.lon.toFixed(5)}" data-canonical="${esc(canonical)}"`;
};

function pageState(cond: BlockRead, d: Conditions): BlockState {
  if (cond.stale) return "stale";
  return d.situations.length === 0 ? "empty" : "ok";
}

/**
 * The page from its reads (`segment`: an exit page's path segment). The road's page is `index, follow`; an exit page's
 * robots are its verdict's (`EXIT_ROBOTS`).
 */
/**
 * An exit page's robots: `index, follow` when the API's exit catalogue lists it, as the exit sitemap does, `noindex,
 * follow` when it does not, so no exit page is noindex while the sitemap lists it, nor indexable while it does not.
 * `unknown` when no list was read (the exit sitemap is a 503 then): no verdict, and the page writes no mark.
 */
const EXIT_ROBOTS: Readonly<Record<ExitVerdict, string>> = { listed: "index, follow", unlisted: "noindex, follow", unknown: "unknown" };

/** The digest's layers (`LAYER_IDS`) and the cards each one holds. */
const LAYER_OF_CARD = { live: "events", crossings: "events", messages: "events", lorry: "events", weather: "weather", roadWeather: "weather", parking: "parking", charging: "charging", cameras: "cameras" } as const;

/**
 * A card's link to a junction of the route list (`#mw-j-…`) is a link only while the list carries that junction: with
 * the junctions unread (the list's error line) or a junction the list does not name, the name stands as text, never a
 * link to nothing.
 */
function unlinkAbsentJunctions(html: string): string {
  const ids = new Set([...html.matchAll(/\sid="(mw-j-[^"]+)"/gu)].map((m) => m[1]));
  return html.replace(/<a(?: class="mw-in")? href="#(mw-j-[^"]+)">(.*?)<\/a>/gsu, (all, id: string, inner: string) => (ids.has(id) ? all : inner));
}

/** What a motorway page is written for beside its road, its reads and its segment. */
type MotorwayPageView = {
  /** What the API's exit catalogue says of an exit page (`EXIT_ROBOTS`). */
  readonly verdict: ExitVerdict;
  /** The search box's words. */
  readonly find: string;
  /** The layers the address keeps; null for all of them. */
  readonly layers: ReadonlySet<string> | null;
  /** The stretch or direction the address chose. */
  readonly chosen: MotorwayChoice | null;
  readonly radius: FormRadius | null;
  /** The reader's position, which the rows are kept and measured for. */
  readonly you: PageYou | null;
  readonly paging: CardPaging | null;
};
const PLAIN_VIEW: MotorwayPageView = { verdict: "unlisted", find: "", layers: null, chosen: null, radius: null, you: null, paging: null };

/** What the parts of a page are written from: its reads, each cut to the page's stretch or position, and what they say. */
type PageParts = {
  readonly lang: Lang;
  readonly road: string;
  readonly segment: string | undefined;
  readonly now: Date;
  readonly view: MotorwayPageView;
  readonly reads: MotorwayReads;
  readonly d: Conditions;
  readonly cond: BlockRead;
  /** The answer is a kept one past its life. */
  readonly kept: boolean;
  /** Autobahn GmbH was never read for this road. */
  readonly unread: boolean;
  /** The road's junctions; null unread. */
  readonly junctions: readonly Junction[] | null;
  readonly exit: Junction | null;
  readonly stretch: ReadonlySet<string> | null;
  readonly parking: BlockRead | null;
  readonly carParks: BlockRead | null;
  readonly charging: BlockRead | null;
  readonly crossings: BlockRead | null;
  readonly placed: readonly PlacedReport[];
  readonly noCourse: boolean;
};

/**
 * The junctions a page lists the rows of. A page for a stretch (an exit page's junction, the address's from/to) lists
 * only the rows inside it, as today's `motorwayCardSpecs` does (#901's one rule); a render for a position keeps the
 * around answer's rows (null).
 */
function pageStretchOf(reads: MotorwayReads, road: string, exit: Junction | null, view: MotorwayPageView): ReadonlySet<string> | null {
  if (view.you !== null) return null;
  return exit === null ? stretchIdsOf(reads.list, road, view.chosen) : new Set([exit.id]);
}

/** The parking and charging reads with the rows the page keeps: for a radius only those the around answer counts (#901), else the stretch's. */
function siteReadsOf(reads: MotorwayReads, you: PageYou | null, stretch: ReadonlySet<string> | null, junctions: readonly Junction[]): Pick<PageParts, "parking" | "carParks" | "charging"> {
  const kept = youReadsOf(you, reads.parking ?? null, reads.carParks ?? null, reads.charging ?? null);
  return you === null ? stretchReadsOf(stretch, junctions, kept.parking, kept.carParks, kept.charging) : kept;
}

/** The crossings at the stretch's junctions; all of them without one. */
function crossingsIn(crossings: BlockRead | null, stretch: ReadonlySet<string> | null): BlockRead | null {
  if (stretch === null || crossings === null) return crossings;
  return { ...crossings, data: (arr(crossings.data) as readonly Crossing[]).filter((x) => stretch.has(x.junction.id)) };
}

/**
 * 2.1.16 F4d (today's `motorwayCardSpecs`): a motorway the register records no course of (no junction, no line) has
 * no corridor — said once, plainly, and no card placed along it (parking, charging, cameras, speed, fuel, towns).
 */
function hasNoCourse(road: string, junctions: readonly Junction[] | null, lines: BlockRead | null): boolean {
  return junctions?.length === 0 && (lines === null || (pathsOf(lines.data).get(road) ?? "") === "");
}

/**
 * A live card whose read failed with no copy held is asked again by the browser (`lib/motorway-retry.ts`): only on the
 * road page and its exit pages, whose card the fragment writes from the same reads; never for a choice, a layer
 * choice or a position, nor for a card opened by its no-script pager.
 */
function cardRetryOf(p: PageParts, card: CardRetryKind): CardRetry | undefined {
  const { you, chosen, layers, paging } = p.view;
  if (you !== null || chosen !== null || layers !== null || (paging !== null && paging.open !== null)) return undefined;
  const href = motorwayRetryHref(p.lang, p.road, p.segment ?? null, card);
  return href === null ? undefined : { href, waitsMs: CARD_RETRY_WAITS_MS };
}

function parkingCardOf(p: PageParts): string {
  return parkingCard(p.lang, p.road, p.parking, p.carParks, p.junctions ?? [], p.now, p.view.you, cardRetryOf(p, "parking"));
}

function chargingCardOf(p: PageParts): string {
  const { you } = p.view;
  const bar = you === null ? (p.reads.chargingBar ?? { filter: NO_CHARGING_FILTER, circle: null }) : undefined;
  const wholeRoad = p.exit === null && p.stretch === null;
  return chargingCard(p.lang, p.charging, p.now, you, bar, cardRetryOf(p, "charging"), wholeRoad ? (p.junctions ?? []) : null);
}

/** The operator's switched strategies are the whole road's: a stretch, a direction or a position cannot tell whether one is in it. */
function pageStrategiesOf(p: PageParts): SwitchedBlock | null {
  const wholeRoad = p.view.you === null && p.stretch === null && (p.view.chosen === null || p.view.chosen.dir === null);
  return wholeRoad && !p.cond.stale ? switchedOf(p.lang, p.cond, p.now) : null;
}

/** Whether the page shows a card: a layer the address left out (`f=1` without it) leaves its cards out. */
const showsCard = (view: MotorwayPageView, card: keyof typeof LAYER_OF_CARD): boolean => view.layers === null || view.layers.has(LAYER_OF_CARD[card]);

/** The page's cards, each with its first rows and its pager's fold (#1061); `live`: the reports' cards. */
function pageCardsOf(p: PageParts, live: readonly string[]): readonly string[] {
  const { lang, road, now, reads, view } = p;
  const order = new Map((p.junctions ?? []).map((j, k) => [j.id, k]));
  const by = alongCards(lang, road, p.cond.stale ? null : (reads.along ?? null), order, now, pageStrategiesOf(p));
  const when = (card: keyof typeof LAYER_OF_CARD, cards: () => readonly string[]): readonly string[] => (showsCard(view, card) ? cards() : []);
  // the cards placed along the road's course; the cards of no layer stay
  const coursed = (): readonly string[] => [
    ...when("parking", () => [parkingCardOf(p)]),
    ...when("charging", () => [chargingCardOf(p)]),
    ...when("cameras", () => [by.cameras]),
    fuelCard(lang),
    citiesCard(lang, road, reads.places, now),
    speedCard(lang, reads.speed ?? null, now),
  ];
  const all = [
    ...when("live", () => live),
    ...when("crossings", () => [crossingsCard(lang, road, p.crossings, now, p.stretch !== null, p.junctions)]),
    ...when("messages", () => by.messages),
    ...when("lorry", () => [by.lorry]),
    ...when("weather", () => [weatherCard(lang, reads.weather, now)]),
    ...when("roadWeather", () => [roadWeatherCard(lang, reads.roadWeather, now)]),
    ...(p.noCourse ? [] : coursed()),
  ];
  // a page with no steps (a stretch, a position: the around block's) holds every row and folds those after the first
  // page in place
  const { paging } = view;
  return all.map((x) => (paging === null || view.you !== null ? pageCard(x, { lang, road, exit: null, open: null }, Infinity) : pageCard(x, paging)));
}

/** `r` with the notes the answers of `others` owe their families beside its own: one list of credits speaks for all of them. */
function withNotesOf(r: BlockRead, others: readonly (BlockRead | null | undefined)[]): BlockRead {
  const theirs = Object.assign({}, ...others.map((x) => x?.meta.notesByFamily ?? {})) as BlockRead["meta"]["notesByFamily"];
  return Object.keys(theirs).length === 0 ? r : { ...r, meta: { ...r.meta, notesByFamily: { ...theirs, ...r.meta.notesByFamily } } };
}

/** The page's sources: only the publishers whose rows it shows (today's `#mw-sources`), never every family an answer lists. */
function pageCreditsHtml(p: PageParts, ways: string): string {
  const { reads, cond, exit } = p;
  const measured = measuredOf(cond.data);
  const shown = [
    exit === null ? reads.timeline : null,
    ways === "" ? null : reads.exitWays,
    p.crossings,
    reads.weather,
    reads.roadWeather,
    reads.places,
    p.parking,
    p.carParks,
    p.charging,
    reads.speed,
  ];
  const ends = (exit === null && MOTORWAY_ENDS[p.road] !== undefined) || (!cond.stale && measured !== null && measured.near.length > 0);
  const used = usedAttributions({ cond, placed: p.placed, stated: measuredFamilies(measured), list: reads.list, route: (p.junctions ?? []).length > 0, reads: shown, ends });
  const noted = withNotesOf(cond, [reads.list, ...shown]);
  // notes the conditions' answer names no family for: `creditsOf` prints them only where no note names one
  const loose = noted === cond ? "" : looseNotes(contextOf(p.lang, cond));
  return sourcesFoot(p.lang, creditsOf(contextOf(p.lang, noted), used) + loose);
}

/**
 * The road's map. A mark links only to a row the cards render, by its anchor (a capped card's rest, and the rows behind
 * a card's pager fold, have no row on the page).
 */
function pageMapHtml(p: PageParts, cards: readonly string[]): string {
  const { reads, cond, view } = p;
  const rendered = new Set([...cards.join("").matchAll(/<li id="(mw-[a-z]+\d+)"/gu)].map((m) => m[1]!));
  const input = {
    lines: reads.lines ?? null,
    towns: reads.towns ?? null,
    junctions: p.junctions,
    reports: cond.stale ? [] : p.placed,
    cond,
    parking: p.parking,
    charging: p.charging,
    roadWeather: reads.roadWeather,
    warnings: showsCard(view, "weather") ? reads.weather : null,
    you: view.you,
    linkable: (anchor: string) => rendered.has(anchor),
  };
  return roadMapHtml(p.lang, p.road, input, p.now);
}

/** Whether the address chose a stretch or a direction. */
const choosesPart = (c: MotorwayChoice | null): boolean => c !== null && (c.stretch !== null || c.dir !== null);

/** The stretch-and-direction form (#892): an exit page's choice is its own junction, a choice page's the address's. */
function pageFormHtml(p: PageParts): string {
  const { chosen, layers, radius } = p.view;
  const js = formJunctionsOf(p.reads.list, p.road);
  const choice = chosen ?? (p.segment === undefined || js === null ? null : choiceOf(js, { stretch: p.segment }));
  const fewerLayers = layers !== null && layers.size < MOTORWAY_LAYERS.length;
  return motorwayFilterHtml(p.lang, p.road, js, choice, layers, fewerLayers || choosesPart(choice), radius);
}

/**
 * The Ampel and what is reported now, with the search box's slot (`search`); an exit page's way along the road stands
 * right after the Ampel, which leads the head (today's order).
 */
function pageHeadHtml(p: PageParts, search: string): string {
  const { lang, road, exit, reads } = p;
  const lamp = reads.exitLamp ?? null;
  const ampel = lamp === null || lamp.stale ? null : conditionsOf(lamp, p.now);
  const head = liveHead(lang, { road, d: p.d, cond: p.cond, timeline: reads.timeline, exit, search, unread: p.unread, kept: p.kept, chosen: choosesPart(p.view.chosen), ampel }, p.now);
  if (exit === null) return head;
  const ampelEnd = head.startsWith('<section class="pcard') ? head.indexOf("</section>") + "</section>".length : 0;
  return head.slice(0, ampelEnd) + exitNavHtml(lang, road, p.junctions ?? [], exit) + head.slice(ampelEnd);
}

/** What stands under the lists: the route, the rules, the sources (`credits`), the road's questions and the assistant block. */
function pageEndHtml(p: PageParts, credits: string): string {
  const { lang, road, now, reads, d, cond, junctions, placed, parking, charging } = p;
  const planned = d.roadStatus === null ? null : d.roadStatus.items.filter((x) => x.status === "planned");
  const routeStretch = p.view.you === null ? p.stretch : stretchIdsOf(reads.list, road, p.view.chosen);
  return (
    routeHtml(lang, road, junctions, routeStretch, p.segment === undefined) +
    rulesHtml(lang, cond, lorryBanHtml(lang, reads.ban, now)) +
    `<footer class="motorway__foot" id="mw-sources">${credits}</footer>` +
    (p.exit === null ? faqHtml(lang, road, countsOf(d, now), junctions, placed, cond, now) : "") +
    askHtml(lang, { road, cond, list: reads.list, counts: countsOf(d, now), reports: cond.stale ? [] : placed, planned, junctions, truck: truckSpaceOf(parking, junctions ?? []), fast: fastChargingOf(charging), parking, charging, ban: reads.ban ?? null }, now)
  );
}

/** The page's root tag: its search head, its robots and, on an exit page, its exit. */
function pageRootTag(p: PageParts): string {
  const { exit } = p;
  // the search head is evergreen (owner 2026-12-22 09:58): what is reported now stays on the page, never in the head
  const { title, description } = motorwayPageHead(p.lang, p.road, exit, p.junctions);
  const robots = exit === null ? "index, follow" : EXIT_ROBOTS[p.view.verdict];
  const exitAttrs = exitAttrsOf(p.lang, p.road, exit, exit === null ? null : interchangeOf(p.reads.exitWays ?? null));
  return `<section class="motorway" id="motorway" data-title="${esc(title)}" data-description="${esc(description)}" data-robots="${robots}"${exitAttrs} aria-labelledby="motorway-now-t">`;
}

/** The page of its parts; `rows`: the conditions its live cards list (an exit page's are its junction's own). */
function pageHtml(p: PageParts, rows: Conditions): string {
  const { lang, road, now, reads, d, cond, junctions, exit, placed } = p;
  const words = BLOCKS_COPY[lang].mw;
  const stand = fill(words.page.stand, { t: berlinWhen(lang, atOf(cond), now) });
  const countsLine = countsText(lang, d, now);
  const reason = countsLine === null ? reasonOfLamp(lang, d, now) : null;
  const idle = countsLine === null && d.situations.some((s) => closureIdle(s, now));
  // nothing counted while a source is missing is no quiet road: the lead then states no count
  const lead = pageLead(words, road, exit, countsLine ?? reason, stand, cond.stale || (countsLine === null && reason === null && (idle || lacksSources(cond))));
  const junctionHref: JunctionHref = (name, no) => {
    const j = junctionOfName(junctions, name, no);
    return j === null ? null : motorwayExitPath(lang, road, junctionSlug(j));
  };
  const live = liveCards(lang, rows, placed, cond, now, junctionHref, p.view.you);
  const ways = exit === null || cond.stale ? "" : exitWaysHtml(lang, reads.exitWays ?? null);
  const cards = pageCardsOf(p, live.cards);
  const map = pageMapHtml(p, cards);
  const SEARCH = "\u0000mws\u0000";
  const body =
    pageHeadHtml(p, SEARCH) +
    pageFormHtml(p) +
    map +
    (p.noCourse ? `<p class="motorway__note motorway__nocourse">${esc(AROUND_WORDS[lang].noCourse)}</p>` : "") +
    listsHtml(lang, road, cards, cond.stale ? null : atOf(cond), now) +
    live.foot +
    pageEndHtml(p, pageCreditsHtml(p, ways));
  // the search reads the page it stands on, so a result only ever points at a row the page shows
  const page = body.replace(SEARCH, () => motorwaySearchHtml(lang, { road, junctions, find: p.view.find, page: body, slug: junctionSlug }, now));
  const first = motorwayFirstHtml(lang, { road, lamp: d.lamp, cond, counts: countsOf(d, now), countsLine, reason, idle: idle ? fill(greenText(lang, d.situations, now), { t: berlinWhen(lang, atOf(cond), now) }) : null, placed, junctions, list: reads.list, map: map !== "", unread: p.unread, ways }, now);
  // the road's page: today's course sentence (the read stands in the first block); an exit page keeps its own read as its lead
  const intro =
    exit === null
      ? motorwayIntroHtml(lang, { road, junctions, lines: reads.lines ?? null, placed, page, fallback: lead, stale: cond.stale, slug: junctionSlug })
      : `<p class="lead motorway__intro">${esc(lead)}</p>`;
  return linkAmpelRows(unlinkAbsentJunctions(pageRootTag(p) + `<div class="pagefirst" id="page-first">${first}</div><!--/page-first-->` + intro + page + `</section>`));
}

export function renderMotorwayPage(lang: Lang, road: string, reads: MotorwayReads, segment: string | undefined, now: Date, o: Partial<MotorwayPageView> = {}): MotorwayApiAnswer {
  const view: MotorwayPageView = { ...PLAIN_VIEW, ...o };
  const cond0 = reads.cond;
  const d = cond0 === null ? null : conditionsOf(cond0, now);
  if (cond0 === null || d === null) return { kind: "unavailable" };
  const { cond, unread } = roadReadOf(cond0, d);
  const junctions = junctionsOf(reads.list, road);
  const found = exitOfSegment(junctions, segment);
  if ("answer" in found) return found.answer;
  const exit = found.exit;
  const stretch = pageStretchOf(reads, road, exit, view);
  // an exit page's cards and map list the junction's own rows; its head and Ampel keep the road's read
  const rows = exit === null || junctions === null ? d : stretchConditionsOf(d, junctions, exit.id, now);
  const parts: PageParts = {
    lang,
    road,
    segment,
    now,
    view,
    reads,
    d,
    cond,
    kept: cond0.stale,
    unread,
    junctions,
    exit,
    stretch,
    ...siteReadsOf(reads, view.you, stretch, junctions ?? []),
    crossings: crossingsIn(reads.crossings, stretch),
    placed: placedOf(rows),
    noCourse: hasNoCourse(road, junctions, reads.lines ?? null),
  };
  const html = pageHtml(parts, rows);
  const state: BlockState = unread ? "error" : pageState(cond, d);
  return { kind: "page", road, html, state, ...(exit === null ? {} : { exit: { name: exit.name, lat: exit.lat, lon: exit.lon } }) };
}
