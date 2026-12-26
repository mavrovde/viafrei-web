/**
 * The reads of a motorway page: its own (the conditions, the junctions, an exit's ways), which decide its status and its head,
 * and the cards' reads, started beside them. A read that fails says so in its card; nothing is guessed. No fuel datum is read.
 */
import type { ApiCache } from "../../api/cache.js";
import { type ChargingFilter, isChargingFiltered, NO_CHARGING_FILTER } from "../../blocks/charging-filter-bar.js";
import { type BlockRead, readBlock } from "../../blocks/common.js";
import { OVERVIEW_MIN_POPULATION } from "../../blocks/map-context.js";
import type { CardPaging } from "../../blocks/motorway-card-pager.js";
import type { FormRadius } from "../../blocks/motorway-filter-form.js";
import { type ChargingAsk, MOTORWAY_CONDITIONS_FIRST_LIMIT, MOTORWAY_CONDITIONS_LIMIT, readConditionsPages, wholeListEndsAt } from "../../blocks/motorway-pager.js";
import type { PageYou } from "../../blocks/motorway-you.js";
import { type ChoiceAsk, choiceJunctionsOf, choiceOf } from "../../lib/motorway-choice.js";
import type { CardRetryKind } from "../../lib/motorway-retry-href.js";
import { SETTINGS } from "../../lib/settings.js";
import type { ExitVerdict } from "../../lib/sitemap-api.js";
import type { Lang } from "../../site/pages.js";
import { banStatesOf } from "./ban.js";
import type { MotorwayApiAnswer } from "./head.js";
import type { MotorwayReads } from "./page-parts.js";
import { renderMotorwayPage } from "./page.js";
import { junctionSlug, junctionsOf } from "./route.js";

/** How many days after today the lorry ban's outlook looks ahead (today's `lorryBanOutlook` default, the API's too). */
export const BAN_DAYS = 7;

/** Locations of each speed block a page asks (`WEB_MOTORWAY_SPEED_ROWS`, the API's most). */
const MOTORWAY_SPEED_ROWS = SETTINGS.motorwaySpeedRows;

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
