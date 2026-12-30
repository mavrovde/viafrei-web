/**
 * A motorway page and an exit page, written in the fragment contract `MotorwayPage.astro` reads: the root `<section class="motorway"
 * id="motorway" data-title … data-description … data-robots …>` (on an exit page with `data-exit`, its coordinates and
 * `data-canonical`), the first screen (`#page-first`), the lead, the traffic light (`#motorway-ampel`), what is reported now, the
 * map, the lists (`#mw-cards`), the route, the rules, the sources, the road's questions and the assistant block.
 */
import { pageCreditsOf } from "../../lib/sources-line.js";
import { esc } from "@viafrei/design";
import { atOf, berlinWhen } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { MOTORWAY_ENDS } from "../../blocks/motorway-ends.js";
import { formJunctionsOf, motorwayFilterHtml } from "../../blocks/motorway-filter-form.js";
import { junctionOfName, motorwayFirstHtml, motorwayIntroHtml, usedAttributions } from "../../blocks/motorway-first.js";
import { measuredFamilies, measuredOf } from "../../blocks/motorway-measured.js";
import { motorwaySearchHtml } from "../../blocks/motorway-search.js";
import type { BlockState } from "../../blocks/motorway-top.js";
import { isQuiet, type Known } from "../../blocks/quiet.js";
import { choiceOf } from "../../lib/motorway-choice.js";
import { MOTORWAY_LAYERS } from "../../lib/motorway.js";
import { creditsOfSeveral } from "../../shared/credit-lines.js";
import { motorwayExitPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { closureIdle, greenText } from "../situation/lamp.js";
import { linkAmpelRows, reasonOfLamp } from "./ampel.js";
import { COPY } from "./around-words.js";
import { askHtml } from "./ask.js";
import { lorryBanHtml } from "./ban.js";
import { fastChargingOf } from "./charging.js";
import { type Conditions, conditionsOf, countsOf, placedOf, roadReadOf, stretchConditionsOf } from "./conditions.js";
import { crossingsIn } from "./crossings.js";
import { exitLeadHtml, nearestReport, quietAround } from "./exit-lead.js";
import { exitWaysHtml } from "./exit-ways.js";
import { faqHtml } from "./faq.js";
import { countsText, exitOfSegment, type MotorwayApiAnswer, pageLead, pageRootTag } from "./head.js";
import { heardOf, heardText } from "./heard.js";
import { liveHead } from "./live-head.js";
import { roadMapHtml } from "./map.js";
import { listsHtml, pageCardsOf, showsCard } from "./page-cards.js";
import { choosesPart, hasNoCourse, type MotorwayPageView, type MotorwayReads, type PageParts, pageState, pageStretchOf, PLAIN_VIEW, siteReadsOf } from "./page-parts.js";
import { truckSpaceOf } from "./parking.js";
import { nearExitReads } from "./near-exit.js";
import { type JunctionHref, liveCards } from "./reports.js";
import { exitNavHtml, junctionSlug, junctionsOf, routeHtml, stretchIdsOf, unlinkAbsentJunctions } from "./route.js";
import { roadRulesHtml } from "./rules.js";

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
  // a note without a source of its own stands here for the conditions' answer; each other answer's stands in its card
  return pageCreditsOf(creditsOfSeveral(p.lang, [cond.meta, ...[reads.list, ...shown].map((r) => r?.meta)], used, { looseOf: "first" }), "end");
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
  const ampel = exitLampOf(p);
  const head = liveHead(lang, { road, d: p.d, cond: p.cond, timeline: reads.timeline, exit, search, unread: p.unread, kept: p.kept, chosen: choosesPart(p.view.chosen), ampel, heard: p.heard }, p.now);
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
    // the same on every motorway: once, on the road's page
    (p.exit === null ? roadRulesHtml(lang, lorryBanHtml(lang, reads.ban, now)) : "") +
    `<footer class="motorway__foot" id="mw-sources">${credits}</footer>` +
    (p.exit === null ? faqHtml(lang, road, countsOf(d, now), junctions, placed, cond, p.heard, now) : "") +
    askHtml(lang, { road, cond, list: reads.list, counts: countsOf(d, now), reports: cond.stale ? [] : placed, planned, junctions, truck: truckSpaceOf(parking, junctions ?? []), fast: fastChargingOf(charging), parking, charging, ban: reads.ban ?? null }, now)
  );
}

/** What the lamp at an exit page's junction judges; null when it was not read, or is old. */
function exitLampOf(p: PageParts): Conditions | null {
  const lamp = p.reads.exitLamp ?? null;
  return lamp === null || lamp.stale ? null : conditionsOf(lamp, p.now);
}

/** How many reports each card of the page lists. */
const cardCountsOf = (placed: PageParts["placed"]): ReturnType<typeof countsOf> => {
  const n = (card: string): number => placed.filter((x) => x.card === card).length;
  return { closures: n("closures"), jams: n("jams"), warnings: n("warnings"), roadworks: n("roadworks") };
};

/** The page of its parts; `rows`: the conditions its live cards list (an exit page's are its junction's own). */
function pageHtml(p: PageParts, rows: Conditions): string {
  const { lang, road, now, reads, d, cond, junctions, exit, placed } = p;
  const words = BLOCKS_COPY[lang].mw;
  const stand = fill(words.page.stand, { t: berlinWhen(lang, atOf(cond), now) });
  // the first block speaks of the page's own subject: the road's reports and lamp, or the exit's own
  const own = exit === null ? d : rows;
  const judged = exit === null ? d : exitLampOf(p);
  const countsLine = countsText(lang, own, now);
  const reason = countsLine === null && judged !== null ? reasonOfLamp(lang, judged, now) : null;
  const idle = countsLine === null && own.situations.some((s) => closureIdle(s, now));
  const { heard } = p;
  const known: Known = { counts: countsLine, reason, gap: heard.gap || heard.weatherGap, others: heardText(lang, heard), idle: idle ? fill(greenText(lang, own.situations, now), { t: berlinWhen(lang, atOf(cond), now) }) : null };
  const quiet = isQuiet(lang, known);
  const said = countsLine ?? reason;
  // nothing counted is not yet a quiet road (`blocks/quiet.ts`): the lead then states no count
  const lead = pageLead(words, road, said, stand, cond.stale || (said === null && !quiet));
  const junctionHref: JunctionHref = (name, no) => {
    const j = junctionOfName(junctions, name, no);
    return j === null ? null : motorwayExitPath(lang, road, junctionSlug(j));
  };
  const live = liveCards(lang, rows, placed, cond, heard, now, junctionHref, p.view.you);
  const ways = exit === null || cond.stale ? "" : exitWaysHtml(lang, reads.exitWays ?? null, quiet);
  const cards = pageCardsOf(p, live.cards);
  const map = pageMapHtml(p, cards);
  const SEARCH = "\u0000mws\u0000";
  const body =
    pageHeadHtml(p, SEARCH) +
    // the choice of a stretch lists every junction of the road: it stands on the road's page, which an exit page links
    (exit === null || p.view.layers !== null ? pageFormHtml(p) : "") +
    map +
    (p.noCourse ? `<p class="motorway__note motorway__nocourse">${esc(COPY[lang].noCourse)}</p>` : "") +
    listsHtml(lang, road, cards, cond.stale ? null : atOf(cond), now) +
    live.foot +
    pageEndHtml(p, pageCreditsHtml(p, ways));
  // the search reads the page it stands on, so a result only ever points at a row the page shows
  const page = body.replace(SEARCH, () => motorwaySearchHtml(lang, { road, junctions, find: p.view.find, page: body, slug: junctionSlug }, now));
  // the road's course, or what lastingly names the exit
  const intro =
    exit === null
      ? motorwayIntroHtml(lang, { road, junctions, lines: reads.lines ?? null, placed, page, fallback: lead, stale: cond.stale, slug: junctionSlug })
      : exitLeadHtml(lang, road, exit, junctions ?? [], reads.exitWays ?? null);
  const speaks = exit !== null && !cond.stale && !p.unread;
  const near = speaks ? nearestReport(lang, { ways: reads.exitWays ?? null, exit, placed, heard, now }) : null;
  // a lamp lit by something else than a report on the road (the weather) says why before it
  const saidNear = near === null ? (speaks && quiet ? quietAround(lang, road, reads.exitWays ?? null) : null) : `${reason === null ? "" : `${esc(reason)}. `}${near.html}`;
  const counts = exit === null ? countsOf(d, now) : cardCountsOf(placed);
  const first = motorwayFirstHtml(lang, { road, lamp: judged?.lamp ?? null, cond, counts, known, credits: near?.credits ?? (said === null && !known.gap ? heard.credits : []), placed, junctions: exit === null ? junctions : null, list: reads.list, map: map !== "", unread: p.unread, ways, said: saidNear, lead: intro }, now);
  return linkAmpelRows(unlinkAbsentJunctions(pageRootTag(p) + `<div class="pagefirst" id="page-first">${first}</div><!--/page-first-->` + page + `</section>`));
}

/**
 * The page from its reads (`segment`: an exit page's path segment). The road's page is `index, follow`; an exit page's
 * robots and its canonical are its verdict's (`head.ts`).
 */
export function renderMotorwayPage(lang: Lang, road: string, read: MotorwayReads, segment: string | undefined, now: Date, o: Partial<MotorwayPageView> = {}): MotorwayApiAnswer {
  const view: MotorwayPageView = { ...PLAIN_VIEW, ...o };
  const cond0 = read.cond;
  const d = cond0 === null ? null : conditionsOf(cond0, now);
  if (cond0 === null || d === null) return { kind: "unavailable" };
  const { cond, unread } = roadReadOf(cond0, d);
  const junctions = junctionsOf(read.list, road);
  const found = exitOfSegment(junctions, segment);
  if ("answer" in found) return found.answer;
  const exit = found.exit;
  // the lists that hold the whole road's rows: near the exit on its page
  const { reads, near } = exit === null || junctions === null ? { reads: read, near: {} } : nearExitReads(read, exit, junctions);
  const stretch = pageStretchOf(reads, road, exit, view);
  // an exit page's cards and map list the junction's own rows; its head and Ampel keep the road's read
  const rows = exit === null || junctions === null ? d : stretchConditionsOf(d, junctions, exit.id, now);
  const parts: Omit<PageParts, "heard"> = {
    lang,
    road,
    segment,
    now,
    view,
    reads,
    near,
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
  const html = pageHtml({ ...parts, heard: heardOf(parts) }, rows);
  const state: BlockState = unread ? "error" : pageState(cond, d);
  return { kind: "page", road, html, state, ...(exit === null ? {} : { exit: { name: exit.name, lat: exit.lat, lon: exit.lon } }) };
}
