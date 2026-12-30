/**
 * The reads of a motorway page: its own (the conditions, the junctions, an exit's ways, the messages and warnings its first block speaks for), which decide its status and its head,
 * and the cards' reads, started beside them. A read that fails says so in its card; nothing is guessed. No fuel datum is read.
 */
import type { ApiCache } from "../../api/cache.js";
import { type ChargingFilter, isChargingFiltered, NO_CHARGING_FILTER } from "../../blocks/charging-filter-bar.js";
import { type BlockRead, readBlock } from "../../blocks/common.js";
import type { CardPaging } from "../../blocks/motorway-card-pager.js";
import type { FormRadius } from "../../blocks/motorway-filter-form.js";
import { type ChargingAsk, MOTORWAY_CONDITIONS_FIRST_LIMIT, MOTORWAY_CONDITIONS_LIMIT, readConditionsPages, wholeListEndsAt } from "../../blocks/motorway-pager.js";
import type { PageYou } from "../../blocks/motorway-you.js";
import { type ChoiceAsk, choiceJunctionsOf, choiceOf, type MotorwayChoice } from "../../lib/motorway-choice.js";
import type { CardRetryKind } from "../../lib/motorway-retry-href.js";
import { SETTINGS } from "../../lib/settings.js";
import type { ExitVerdict } from "../../lib/exit-list.js";
import { arr, isObj } from "../../shared/json.js";
import { MOTORWAY_REGISTER } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { OVERVIEW_MIN_POPULATION } from "../map/labels.js";
import { banStatesOf } from "./ban.js";
import type { MotorwayApiAnswer } from "./head.js";
import type { MotorwayReads } from "./page-parts.js";
import { renderMotorwayPage } from "./page.js";
import { junctionSlug, junctionsOf } from "./route.js";

/** How many days after today the lorry ban's outlook looks ahead (today's `lorryBanOutlook` default, the API's too). */
export const BAN_DAYS = 7;

/** Locations of each speed block a page asks (`WEB_MOTORWAY_SPEED_ROWS`, the API's most). */
const MOTORWAY_SPEED_ROWS = SETTINGS.motorwaySpeedRows;

/** The options of a motorway page's read (`fetchMotorwayPageFromApi`, `fetchMotorwayPageStreamed`). */
type MotorwayPageOptions = {
  readonly timeoutMs?: number;
  /** The request's deadline (epoch ms, `locals.budgetEndsAt`): the conditions' later pages get what is left of it. */
  readonly endsAt?: number;
  readonly segment?: string;
  /** What the exit list says of the exit (`exitVerdict`, read beside the page's reads), which its robots and its canonical follow; absent: unlisted. */
  readonly verdict?: ExitVerdict | Promise<ExitVerdict>;
  /** Whether the road truly has no junction (`hasNoExits`), asked when its own read names none; absent: nobody can say. */
  readonly noExits?: () => Promise<boolean>;
  readonly find?: string;
  /**
   * #15: a stretch, a direction or the form's fields, read against the API's junctions (`lib/motorway-choice.ts`) and asked
   * of the conditions as `from_exit`, `to_exit`, `direction`; the answer names the choice's own path.
   */
  readonly choice?: ChoiceAsk;
  /** The layers the address chose (`f=1`), the cards of the others left out; null for every layer. */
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
 * ways, its lamp and catalogue entry): `head` is the page written from them alone, `page` the whole page once the card reads
 * (started beside them) answered. The head's root attributes and lead are the whole page's (`renderMotorwayPage`).
 */
type MotorwayStream = { readonly kind: "stream"; readonly head: Extract<MotorwayApiAnswer, { kind: "page" }>; readonly page: Promise<Extract<MotorwayApiAnswer, { kind: "page" }>> };

/** One page's question to the API: its road, its options, and how its reads wait. */
type Asked = {
  readonly cache: ApiCache;
  readonly lang: Lang;
  readonly road: string;
  readonly o: MotorwayPageOptions;
  readonly wait: { readonly timeoutMs?: number };
  /**
   * The page's own reads, which it cannot stand without, start before any card read queued at the site's limiter, as a
   * station's or a place's own read does (`first`); on an exit page so do its junction's own, the exit and its Ampel
   * (prod 2026-12-16: chained after the junctions, they queued behind the card reads and held the exit pages' p90 near 3 s).
   */
  readonly own: { readonly timeoutMs?: number; readonly first: true };
};

/** The page's own reads: the junctions, an exit page's exit and its lamp, the choice the address made of the road, and the conditions asked for it. */
function ownReads({ cache, lang, road, o, own }: Asked): { readonly list: Promise<BlockRead | null>; readonly exit: Promise<BlockRead | null>; readonly exitLamp: Promise<BlockRead | null | undefined>; readonly chosen: Promise<MotorwayChoice | null>; readonly cond: ReturnType<typeof readConditionsPages> } {
  const { segment } = o;
  const list = readBlock(cache, lang, "/v1/motorways", { road }, own);
  const exit =
    segment === undefined
      ? Promise.resolve(null)
      : list.then((l) => {
          const j = junctionsOf(l, road)?.find((x) => junctionSlug(x) === segment);
          if (j !== undefined) o.onExit?.({ name: j.name, lat: j.lat, lon: j.lon });
          return j === undefined ? null : readBlock(cache, lang, "/v1/motorways/{road}/exits/{exitId}", { road, exitId: j.id }, own);
        });
  // an exit page's Ampel is its one junction's (0.11.7's exit page drew it under the `exit-…` stretch filter, the scope
  // a crossing's lamp is judged for), so it is the lamp the link to it showed: the API judges that junction's lamp over
  // all its situations, one row asked; the page's lists stay the road's. It lights the first block, so it is the head's.
  // Undefined: not asked, as for a junction the road's register gives no place on it, which is on no stretch
  const exitLamp =
    segment === undefined || o.choice !== undefined || o.onlyCard !== undefined
      ? Promise.resolve(undefined)
      : list.then((l) => {
          const at = choiceIn(l, road, { stretch: segment });
          return at === null || at.stretch === null || at.stretch.lo !== at.stretch.hi ? undefined : readBlock(cache, lang, "/v1/motorways/{road}/conditions", { road, ...at.query, limit: 1 }, own);
        });
  // a choice's conditions are asked once the junctions named its ends: the stretch and carriageway are the API's own filter
  const chosen = o.choice === undefined ? Promise.resolve(null) : list.then((l) => choiceIn(l, road, o.choice ?? {}));
  // the conditions: by default one read of web 0.12.8's size, each card's rows past it behind its fold (`?<card>=N`,
  // the whole list: prod 2026-12-16, every page read on every road page took the motorway pages' p90 from about 1.5 to
  // 3 s); the whole list (`pages` above 1) reads the API's largest page, page after page by its cursor, those the counts
  // announce asked at once (`MOTORWAY_CONDITIONS_CONCURRENCY`)
  const pages = o.pages ?? 1;
  // the whole list has its own deadline, not the page's two seconds (`wholeListEndsAt`); one read keeps the request's
  const endsAt = wholeListEndsAt(o.endsAt, pages);
  // and each of its reads gets what is left of that deadline, not the page's per-read timeout (the route's `timeoutMs`,
  // itself cut to the page's two seconds): prod 2026-12-16 on 0.12.12, A7's later pages were still given up at it
  const paged = endsAt === undefined ? own : { first: true as const, ...(pages > 1 || o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs }), endsAt };
  const conditions = (c: MotorwayChoice | null): ReturnType<typeof readConditionsPages> => readConditionsPages(cache, lang, { road, ...c?.query, limit: pages > 1 ? MOTORWAY_CONDITIONS_LIMIT : MOTORWAY_CONDITIONS_FIRST_LIMIT }, pages, paged);
  const cond = o.choice === undefined ? conditions(null) : chosen.then((c) => (c === null ? null : conditions(c)));
  return { list, exit, exitLamp, chosen, cond };
}
/**
 * The choice read against the junctions of `list`, null when it was not read. A list that names none of the road is no
 * reason to have no choice (the A320 and the A640 have none, and the API leaves the empty list out): a part of the road is
 * then decided by the whole register (`noExits`), everything else is the road's own.
 */
function choiceIn(list: BlockRead | null, road: string, ask: ChoiceAsk): MotorwayChoice | null {
  return list === null ? null : choiceOf(choiceJunctionsOf(list.data, road) ?? [], ask);
}

const ALONG = "/v1/motorways/{road}/along";
/** The parts of the along answer the head asks for, and those its cards do: together every one the API has. */
export const ALONG_OF_HEAD = "messages";
export const ALONG_OF_CARDS = "bridges,borders,detours,lorry_network,webcams";
type CardReads = Omit<MotorwayReads, "cond" | "list" | "exitWays" | "exitLamp" | "lines" | "crossings" | "messages" | "weather" | "chargingBar"> & { readonly chargingCircle: BlockRead | null };
const NO_CARD_READS: CardReads = { timeline: undefined, roadWeather: null, places: null, towns: null, parking: null, carParks: null, charging: null, speed: null, chargingCircle: null };

/**
 * The cards' reads, started beside the page's own (as main's one `Promise.all` did), never after them: each gets the
 * `timeoutMs` the page's budget fixed at its start, so one started after the own reads could end past the budget, and on
 * a whole-list page past the edge's proxy timeout. A card asked again (`onlyCard`) reads its own card's alone.
 */
async function cardReads({ cache, lang, road, o, wait }: Asked, list: Promise<BlockRead | null>, signal: AbortSignal): Promise<CardReads> {
  const { segment, onlyCard } = o;
  const c = { ...wait, signal };
  const at = { road };
  const none = Promise.resolve(null);
  const when = <T extends BlockRead | null | undefined>(asked: boolean, read: () => Promise<T>): Promise<T | null> => (asked ? read() : none);
  const every = onlyCard === undefined;
  const parkingOn = every || onlyCard === "parking";
  const chargingOn = every || onlyCard === "charging";
  const [along, timeline, roadWeather, places, towns, parking, carParks, charging, speed, ban, chargingCircle] = await Promise.all([
    when(every, () => readBlock(cache, lang, ALONG, { ...at, needs: ALONG_OF_CARDS }, c)),
    // today's hours are the road page's alone: an exit page neither shows them nor credits them (`liveHead`, `usedAttributions`)
    when(every && segment === undefined, () => readBlock(cache, lang, "/v1/motorways/{road}/timeline", at, c)),
    when(every, () => readBlock(cache, lang, "/v1/motorways/{road}/road-weather", at, c)),
    when(every, () => readBlock(cache, lang, "/v1/motorways/{road}/places", at, c)),
    // the road map's Großstädte (0.11.7's held context, #984): one national read, the same key for every road's map,
    // which the cache holds for all of them; an exit page's map is its junction's and asks none
    when(every && segment === undefined, () => readBlock(cache, lang, "/v1/map/layers/towns", { min_population: OVERVIEW_MIN_POPULATION }, c)),
    when(parkingOn, () => readBlock(cache, lang, "/v1/motorways/{road}/parking-options", at, c)),
    when(parkingOn, () => readBlock(cache, lang, "/v1/motorways/{road}/car-parks", at, c)),
    when(chargingOn, () => readBlock(cache, lang, "/v1/motorways/{road}/charging", { ...at, ...o.charging }, c)),
    when(every, () => readBlock(cache, lang, "/v1/motorways/{road}/speed-cameras", { ...at, limit: MOTORWAY_SPEED_ROWS }, c)),
    // the lorry ban's outlook over the road's Länder, asked once the list named them; it stands with the rules on the road's page alone
    when(every && segment === undefined, () =>
      list.then((l) => {
        if (l === null) return null;
        // a road whose junctions name no Land (the A320 and the A640 have none) is not asked about: nothing failed
        const states = banStatesOf(junctionsOf(l, road) ?? []);
        return states === null ? undefined : readBlock(cache, lang, "/v1/lorry-rules/outlook", { states, days: BAN_DAYS }, c);
      }),
    ),
    // under a choice the bar still offers what the whole road holds: its unfiltered read beside the card's own
    when(every && isChargingFiltered(o.chargingFilter ?? NO_CHARGING_FILTER), () => readBlock(cache, lang, "/v1/motorways/{road}/charging", at, c)),
  ]);
  // what was not asked is told from what did not come: the parts that say which (`blocks/asked.ts`)
  const ofRoad = every && segment === undefined;
  return { ...(every ? { along } : {}), ...(ofRoad ? { ban } : {}), timeline: ofRoad ? timeline : undefined, roadWeather, places, towns, parking, carParks, charging, speed, chargingCircle };
}

/** The page of its reads. `unavailable` when the conditions cannot be read; `not-found` when `segment` names no exit of the road's junctions. */
export async function fetchMotorwayPageStreamed(
  lang: Lang,
  road: string,
  cache: ApiCache,
  o: MotorwayPageOptions = {},
  nowOf: () => Date = () => new Date(),
): Promise<MotorwayStream | Exclude<MotorwayApiAnswer, { kind: "page" }>> {
  const wait = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  const asked: Asked = { cache, lang, road, o, wait, own: { ...wait, first: true } };
  const own = ownReads(asked);
  // the map's lines (one national read the cache holds for every road; the first block names the map when there is one) and
  // the crossings (the lead links their card only when they were read) are the head's too; a card asked again reads neither
  const heads = o.onlyCard === undefined;
  const linesP = heads ? readBlock(cache, lang, "/v1/map/layers/motorways", undefined, wait) : null;
  const crossingsP = heads ? readBlock(cache, lang, "/v1/motorways/{road}/crossings", { road }, wait) : null;
  // an address that turns out no page gives its card reads up, and their outcome is never read: one still queued leaves the
  // queue, one in flight is dropped once no other request waits on it (`CachedReadOptions.signal`)
  const gaveUp = new AbortController();
  // the head's too are the messages of the police and the Länder and the weather warnings: the first block says that nothing is
  // reported only when they too are quiet, and names the nearest report of all of them (`heard.ts`); the other parts of the
  // along answer are their cards' alone, so no first byte waits for them
  const messagesP = heads ? readBlock(cache, lang, ALONG, { road, needs: ALONG_OF_HEAD }, { ...wait, signal: gaveUp.signal }) : null;
  const weatherP = heads ? readBlock(cache, lang, "/v1/motorways/{road}/weather", { road }, { ...wait, signal: gaveUp.signal }) : null;
  const cardsP = cardReads(asked, own.list, gaveUp.signal);
  const giveUp = <A>(answer: A): A => {
    gaveUp.abort();
    cardsP.catch(() => undefined);
    return answer;
  };
  const [chosen, verdict, cond, list, exitWays, exitLamp, lines, crossings, messages, weather] = await Promise.all([own.chosen, o.verdict ?? "unlisted", own.cond, own.list, own.exit, own.exitLamp, linesP, crossingsP, messagesP, weatherP]).catch((err: unknown) => {
    // an own read that threw leaves no page either: the cards are given up, the error is the caller's
    giveUp(null);
    throw err;
  });
  // the register answered now and holds no such road (an address like /autobahn/a999), and nothing is reported on one: no
  // page. A road the site's own register holds is missing from a half-loaded one: nobody can say
  if (list !== null && !list.stale && junctionsOf(list, road) === null && !MOTORWAY_REGISTER.includes(road) && arr(isObj(cond?.data) ? cond.data["situations"] : null).length === 0) return giveUp({ kind: "not-found" });
  // a part of a road without a single junction: there is none, once the whole register says that the road has none
  const part = o.segment ?? o.choice?.stretch ?? o.choice?.towards ?? null;
  if (part !== null && list?.stale === false && (junctionsOf(list, road) ?? []).length === 0 && (await o.noExits?.()) === true) return giveUp({ kind: "not-found", part: true });
  // segments that name nothing of this road are no page, never the whole road in their place; an old copy of the register,
  // or one with no junction of the road, says nothing of them
  if (chosen?.nothing === true) return giveUp(list?.stale === true || (junctionsOf(list, road) ?? []).length === 0 ? { kind: "unavailable" } : { kind: "not-found", part: true });
  const render = ({ chargingCircle, ...cards }: CardReads): MotorwayApiAnswer => {
    const page = renderMotorwayPage(lang, road, { ...cards, cond, list, exitWays, exitLamp, lines, crossings, ...(heads ? { messages } : {}), weather, chargingBar: { filter: o.chargingFilter ?? NO_CHARGING_FILTER, circle: chargingCircle } }, o.segment, nowOf(), {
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
  // exit's ways and its lamp, the messages, the weather warnings, and the map's lines)
  const head = render(NO_CARD_READS);
  // an old copy of the register that lacks the exit says nothing of it
  if (head.kind !== "page") return giveUp(head.kind === "not-found" && list?.stale === true ? { kind: "unavailable" } : head);
  const page = cardsP.then((cards) => {
    const whole = render(cards);
    // the status was the head's: the same own reads cannot write another one with the cards
    if (whole.kind !== "page") throw new Error(`the motorway page's cards changed its answer to ${whole.kind}`);
    return whole;
  });
  return { kind: "stream", head, page };
}
