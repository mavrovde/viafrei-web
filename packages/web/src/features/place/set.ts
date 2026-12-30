/**
 * The set of a place's cards: the place page's own and the cards around a point of an object page (a station's, a
 * charging site's, an exit's), and their frames while the cards are read in the browser.
 */
import { packed } from "../../lib/card-pack.js";
import { hasRows } from "../../lib/card-rows.js";
import { esc, foldSummaryHtml, liftCredits, PAGE_HEAD_COPY } from "@viafrei/design";
import type { ApiCache } from "../../api/cache.js";
import { withDeadline } from "../../lib/fill.js";
import { logLine } from "../../lib/log.js";
import type { Lang } from "../../site/pages.js";
import { motorwayPath } from "../../site/motorways.js";
import { placePath } from "../../site/places.js";
import { atOf, mustShow, readBlock, type BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { distanceText, gemeindeOfPoint } from "../../blocks/place-fuel.js";
import type { ChargingFilter } from "../../blocks/charging-filter-bar.js";
import { keptByReader } from "../../lib/degraded.js";
import { areaError, areaLoading, type ObjectArea } from "../../lib/object-area.js";
import { readPlacePunctuality } from "../../blocks/place-punctuality.js";
import { readTownSpeed } from "../../blocks/speed-town.js";
import { t } from "../../i18n/index.js";
import { nameHtml } from "../../shared/html.js";
import { cardHtml, failedView, type CardContext, type CardView, type PlaceCard } from "./card.js";
import type { OwnSite } from "./charging.js";
import { placeChargingFilter, type PlaceChargingFilter, placeChargingReads } from "./charging-read.js";
import { placeCards } from "./register.js";
import { blockReads, type PlaceCardReads, NEIGHBOURS_PATH, ZONE_PATH, zoneQuery, readPlaceCards } from "./reads.js";
import { speedCellAt } from "./speed-read.js";
import { stationLinksOf } from "./station-links.js";
import { placeLeadHtml } from "./lead.js";
import { firstReason, placeAmpelHtml, rowsCountOf, placeFirstHtml, zoneHtml, quietHtml, type CardJump } from "../../blocks/place-cards.js";

/**
 * #1177/#1176 (owner 2026-11-05, decision 1), prod 0.11.7's `CARDS_OPEN`: on a phone a place's cards WITHOUT ROWS after the first stand
 * as their head, a legal notice if they carry one (#1040), and one "show" line; the rest of the card is a `.fold` that the
 * wide stylesheet opens from 601 px up with no script, and the whole card stays in the HTML (a crawler reads every row).
 * On a station page ({@link STATION_CARDS_OPEN}) the station's own block stands first and open, so every card of its area folds.
 */
const CARDS_OPEN = 1;
export const STATION_CARDS_OPEN = 0;

/** A card carrying a badge (a line's, a stop's): a class attribute that starts with `pcard__badge`. The quote is a
 * character class so the source never opens a class literal the class register would read (`class-vocabulary`). */
const BADGE_CLASS = /\bclass=["]pcard__badge/u;
const NOTICE = /<p class="[^"]*\bpcard__notice\b[^"]*"[^>]*>[\s\S]*?<\/p>/gu;

/**
 * A card after its head folded (the digest's `foldAround`). Data-steward ruling FS-2026-11-06: the card's credit lines fold
 * WITH its data in the same `<details>` (FS1); the summary names every publisher of those lines (FS3); when some of the
 * card's data stands outside the fold (its "attention" state, or the Ampel's link to it) the lines the sources component
 * keeps in view (`mustShow`) are lifted out under the fold (FS4); a line of a class the ruling did not read always is
 * (FS8). The fuel card, and any card carrying a Tankerkönig price line, never folds (FS5), and neither does a card with
 * rows (owner 2026-12-22, `hasRows`): its first rows stand in view at every width, the rest behind the list's own fold.
 */
function foldCard(lang: Lang, card: PlaceCard, html: string, outside: boolean): string {
  if (card.neverFolded === true || html.includes("credit--fuel") || hasRows(html)) return html;
  const head = html.indexOf("</header>");
  const end = html.lastIndexOf("</article>");
  if (!html.startsWith("<article") || head < 0 || end < head) return html;
  const top = html.slice(0, head + "</header>".length);
  const notices: string[] = [];
  const body = html.slice(top.length, end).replace(NOTICE, (n) => {
    notices.push(n);
    return "";
  });
  const { rest, lifted } = liftCredits(body, (b) => outside && mustShow(b));
  const label = esc(fill(PAGE_HEAD_COPY[lang].showCounted, { x: card.title(lang) }));
  const foot = lifted === "" ? "" : `<footer class="pcard__foot">${lifted}</footer>`;
  return `${top}${notices.join("")}<details class="fold pcard__fold"><summary class="fold__summary">${foldSummaryHtml(lang, label, body)}</summary>${rest}</details>${foot}</article>`;
}

// ---------------------------------------------------------------- the set

export type PlaceCardsOptions = {
  /** The place's name, for the heading and the Ampel. */
  readonly label: string;
  /** The place page's slug: the heading's link and the fuel fragment's place; null for a point (an exit). */
  readonly slug: string | null;
  readonly now: Date;
  /**
   * viafrei-web#103: the fuel card's body already read for this answer (a picked postcode's or district's island
   * cards, which carry their prices as the digest's do), in place of the slot the page's script fills by `slug`;
   * `""` leaves the card out (no station around the point). Absent: the slot.
   */
  readonly fuel?: string;
  /**
   * A point's cards (`slug` null): the page of the Gemeinde the point lies in, linked as the digest's point cards link
   * it (`place__page`, the digest's place-tiles.ts `page` when the point has an ags). The page's one script reads the
   * fuel card's prices for that place by this link, so without it a point's fuel card can only say it failed.
   */
  readonly pageSlug?: string;
  /** A charging site's own page: the site, left out of the charging card (the main app's `withoutOwnCharging`). */
  readonly ownCharging?: OwnSite;
  /** #1081: a place page's charging filter and the circle it filters (`PlaceChargingFilter`); absent: the card has no bar. */
  readonly chargingFilter?: PlaceChargingFilter;
  /** #1084: a station's own page: its slug, whose stop the stations card marks as this page ("dieser Bahnhof"). */
  readonly ownStation?: string;
  /** A point's cards: the name of the Gemeinde they resolved to, which the zone block asks about (today's `cards.place.name`). */
  readonly town?: string;
  /**
   * The held station catalogue (`stationLinksOf`): the stations card links a stop's station page only against it, and
   * credits the OpenStreetMap match of a page it decided. Absent or null: the stops are named, not linked.
   */
  readonly stations?: BlockRead | null;
  /** The place's official key, for its lead; absent where it is not known. */
  readonly ags?: string | null;
  /** How many cards stand open before the rest fold on a phone: {@link CARDS_OPEN}, or a station page's {@link STATION_CARDS_OPEN}. */
  readonly open?: number;
  /** #1070: the position lay outside Germany near its border; these are its nearest German town's cards, that far away. */
  readonly outside?: PlaceOutside;
};

/** #1070: one motorway border crossing near a position outside Germany (`describeLocation`'s `borderCrossings`). */
type BorderCrossing = { readonly road: string; readonly name: string; readonly metres: number };

/**
 * #1070: the nearest German town of a position outside Germany, and how far it lies; the motorway border crossings
 * near the position, and the credit line of the register they come from (HTML; empty when the answer credits none).
 */
export type PlaceOutside = { readonly place: string; readonly metres: number; readonly crossings?: readonly BorderCrossing[]; readonly credit?: string };

/**
 * #1070 (0.11.7's `outsideHtml`): the honest line over a border position's cards ("Außerhalb Deutschlands — nächster
 * deutscher Ort: Kehl, 4 km") and the nearest motorway border crossings, each linking its motorway page, under the
 * credit of the location code list they come from.
 */
export function outsideHtml(lang: Lang, o: PlaceOutside): string {
  const lead = `<p class="place__outside-lead"><strong>${esc(t(lang, "place.outsideLead", { place: "\u0000", d: distanceText(lang, o.metres) })).replace("\u0000", () => nameHtml(o.place))}</strong></p>`;
  const crossings = o.crossings ?? [];
  if (crossings.length === 0) return `<div class="place__outside">${lead}</div>`;
  const items = crossings
    .map((c) => `<li><a href="${esc(motorwayPath(lang, c.road))}" translate="no">${esc(c.road)}</a>${c.name === "" ? "" : ` · <span translate="no">${esc(c.name)}</span>`} · ${esc(distanceText(lang, c.metres))}</li>`)
    .join("");
  const foot = o.credit === undefined || o.credit === "" ? "" : `<footer class="place__outside-src">${o.credit}</footer>`;
  return `<div class="place__outside">${lead}<p class="place__outside-cross">${esc(t(lang, "place.outsideCrossings"))}</p><ul class="place__outside-list">${items}</ul>${foot}</div>`;
}

/** What a card makes, or `otherwise` where it throws: logged with the card's name, and the other cards stand. */
function madeBy<T>(card: PlaceCard, part: "title" | "view" | "marks" | "age" | "circle" | "frame", make: () => T, otherwise: T): T {
  try {
    return make();
  } catch (err) {
    logLine(50, { kind: "place_card_failed", key: `${card.id}/${part}`, err }, `the ${part} of a place's card threw; the other cards stand`);
    return otherwise;
  }
}

/** The card with its title read once for all who print it: its frame, its fold and its link in the first block; one that throws is called by its name. */
function titled(lang: Lang, card: PlaceCard): PlaceCard {
  const title = madeBy(card, "title", () => card.title(lang), card.id);
  return { ...card, title: () => title };
}

/**
 * A card written: its view and its markup. `threw`: its view or its frame failed, so it shows its error, and no age and
 * no mark of rows it does not show.
 */
type WrittenCard = { readonly view: CardView; readonly html: string; readonly threw: boolean };
/** A card of the page; null: the page has no such card now. */
function writtenCard(lang: Lang, card: PlaceCard, reads: PlaceCardReads, context: CardContext, chipHref: string | null): WrittenCard | null {
  const chip = (ringed: boolean): string => placeChipHtml(lang, card, context.label, chipHref, ringed);
  const failed = failedView(lang);
  const view = madeBy(card, "view", () => card.view(reads, context), failed);
  if (view === null) return null;
  const threw: WrittenCard = { view: failed, html: cardHtml(lang, card, failed, chip(true), null), threw: true };
  if (view === failed) return threw;
  const ringed = madeBy(card, "circle", () => card.unringed?.(reads, context) !== true, false);
  const age = madeBy(card, "age", () => card.fresh?.(reads, context) ?? "", "");
  return madeBy<WrittenCard>(card, "frame", () => ({ view, html: cardHtml(lang, card, view, chip(ringed) + age, context.label), threw: false }), threw);
}

/**
 * The whole set in the digest's root (`<section class="place" id="place-cards">`, the shape the place page and the
 * around block of an object page embed): the heading, the Ampel, then each card of the register, in its order.
 */
export function renderPlaceCards(lang: Lang, reads: PlaceCardReads, o: PlaceCardsOptions, register: readonly PlaceCard[] = placeCards()): string {
  const c = BLOCKS_COPY[lang].place;
  // the main app's two headings: a place's own cards ("Für Köln"), or the cards near a point ("In der Nähe von A2 …")
  const heading = esc(fill(o.slug === null ? c.headingNear : c.heading, { place: "\u0000" })).replace("\u0000", () => nameHtml(o.label));
  const page = o.slug ?? o.pageSlug ?? null;
  const share = page === null ? "" : `<p class="place__share"><a class="place__page" href="${esc(placePath(lang, page))}">${esc(c.pageLink)}</a></p>`;
  // #1088 AC 3: each card's head names the place it was read for (on a point's cards, the Gemeinde's page links it)
  const chipHref = o.slug !== null ? "#place" : o.pageSlug === undefined ? null : placePath(lang, o.pageSlug);
  // 0.11.7 paged a Gemeinde's own cards, first rows open (#1176); a point's cards stood whole (`cardList`)
  const context: CardContext = { ...o, lang, fold: o.slug !== null };
  const written = register.map((x) => titled(lang, x)).map((card) => ({ card, made: writtenCard(lang, card, reads, context, chipHref) }));
  const marks = written
    .flatMap(({ card, made }) => (card.map === undefined || made?.threw === true ? [] : [{ card, map: card.map }]))
    .sort((a, b) => a.map.rank - b.map.rank)
    .flatMap(({ card, map }) => madeBy(card, "marks", () => map.marks(reads, context), []));
  const ampel = placeAmpelHtml(lang, o.label, reads.roads, reads.weather, o.now, reads.at ?? null, marks);
  const open = o.open ?? CARDS_OPEN;
  const reason = firstReason(lang, reads.roads, reads.weather, o.now);
  const jumps: CardJump[] = [];
  const cards = written.flatMap(({ card, made }) => {
    if (made === null) return [];
    const { view, html } = made;
    const count = card.uncounted === true ? null : rowsCountOf(html);
    jumps.push({ id: card.id, title: card.title(lang), count });
    if (jumps.length <= open) return [{ card, html }];
    // the card's data stands outside its fold when it asks for attention, the Ampel links a reason to it, it carries a
    // badge (a line's, a stop's), or its count stands in the first block's jump links (FS4)
    const outside = (view.state !== "failed" && view.attention === true) || ampel.includes(`href="#pcard-${card.id}"`) || BADGE_CLASS.test(html) || (o.slug !== null && (count ?? 0) > 0);
    return [{ card, html: foldCard(lang, card, html, outside) }];
  });
  // the stops with their departure boards take the full width, and so does the card before them (`site.css`,
  // `.pcard__board`); in three columns a card may ask for it (`wideInThree`)
  const board = (i: number): boolean => cards[i]?.html.includes("pcard__board") ?? false;
  const body = packed(cards.map((x) => x.html), (i, columns) => board(i) || board(i + 1) || (columns === 3 && cards[i]?.card.wideInThree === true));
  return (
    `<section class="place" id="place-cards" aria-labelledby="place-title">${o.slug === null ? "" : placeFirstHtml(lang, ampel, reason?.text, reads.roads, jumps, o.now, reads.at ?? null, reason?.credits, placeLeadHtml(lang, reads, { ags: o.ags ?? null, ...(o.stations === undefined ? {} : { stations: o.stations }) }))}<h2 class="place__title" id="place-title">${heading}</h2>${o.outside === undefined ? "" : outsideHtml(lang, o.outside)}${share}` +
    ampel +
    (body === "" ? "" : `<div class="place__cards">${body}</div>`) +
    placeZoneHtml(lang, reads, o) +
    quietHtml(lang, reads.weather, o.now, reads.roads) +
    `</section>`
  );
}

/**
 * The set's frame when its cards are read in the browser (`lib/place-cards-later.ts`): the heading and the page link a
 * render of the cards carries, once for all of them the sentence a page without script keeps and the loading and error ones
 * the page's script shows while it asks the cards (`ask`, the fragment's address, on the section), then each card of the
 * order with its head alone (icon, title, the place and radius chip), no data. Nothing is read for it; a place's own cards (`placeOnly`: the
 * neighbouring towns) are none of an object's area.
 */
export function placeCardFramesHtml(lang: Lang, ask: string, o: { readonly label: string; readonly pageSlug?: string }, register: readonly PlaceCard[] = placeCards()): string {
  const c = BLOCKS_COPY[lang].place;
  const heading = esc(fill(c.headingNear, { place: "\u0000" })).replace("\u0000", () => nameHtml(o.label));
  const share = o.pageSlug === undefined ? "" : `<p class="place__share"><a class="place__page" href="${esc(placePath(lang, o.pageSlug))}">${esc(c.pageLink)}</a></p>`;
  const chipHref = o.pageSlug === undefined ? null : placePath(lang, o.pageSlug);
  const later = `<p class="pcard__note pcard__laterjs">${esc(c.laterNoScript)}</p><p class="pcard__note pcard__laterloading" hidden>${esc(t(lang, "tile.loading"))}</p><p class="pcard__note pcard__latererror" hidden>${esc(t(lang, "tile.errorNote"))}</p>`;
  const body = register
    .filter((card) => card.placeOnly !== true)
    .map((card) => cardHtml(lang, titled(lang, card), { state: "rows", body: "", credits: "" }, placeChipHtml(lang, card, o.label, chipHref), null))
    .join("");
  return `<section class="place place--later" id="place-cards" aria-labelledby="place-title" data-vf-cards="${esc(ask)}"><h2 class="place__title" id="place-title">${heading}</h2>${share}${later}<div class="place__cards">${body}</div></section>`;
}

/**
 * #1088 AC 3 (the main app's `placeChip`): the chip in a card's head, the place the card was computed for and, where the
 * card answers from a ring, its radius ("Köln · 5 km"), so a card seen alone still says what it is for. It links the
 * place headline on a place's cards, the Gemeinde's page on a point's, and is plain text with no page to name.
 * `ringed` false: the card holds rows of no known distance, so no radius is named.
 */
function placeChipHtml(lang: Lang, card: PlaceCard, at: string, href: string | null, ringed = true): string {
  const ring = ringed ? card.ringM : undefined;
  const inner = `<span class="pcard__atname" translate="no">${esc(at)}</span>${ring === undefined ? "" : ` · ${esc(distanceText(lang, ring))}`}`;
  return href === null ? `<span class="pcard__at">${inner}</span>` : `<a class="pcard__at" href="${esc(href)}">${inner}</a>`;
}

/**
 * The zone block of a set (none when the zone was not asked): a place's page asks it of the place's centre, under the
 * place's name; a point's area of the point, under its Gemeinde's name.
 */
function placeZoneHtml(lang: Lang, reads: PlaceCardReads, o: PlaceCardsOptions): string {
  if (reads.zone === undefined) return "";
  const centre = o.slug !== null;
  const town = centre ? o.label : (o.town ?? null);
  return zoneHtml(lang, reads.zone, town, centre);
}

/** The newest instant of the reads (the page is written at it), or `fallback` when none answered. */
export function placeCardsNow(reads: PlaceCardReads, fallback: Date): Date {
  const all = blockReads(reads).filter((x): x is BlockRead => x !== null && x !== undefined);
  return all.length === 0 ? fallback : new Date(Math.max(...all.map((x) => atOf(x).getTime())));
}

/** The Gemeinde a point's cards resolve to: its name, its place page's slug and its official key when named (`gemeindeOf`). */
export type PointGemeinde = { readonly label: string; readonly slug: string; readonly ags?: string };

/**
 * The cards around a point as an object page's area (a station's, a charging site's, an exit's, a picked postcode's):
 * every card read at `at`, rendered under `label`; the area's error when no read answered at all (nothing to show, no
 * credit). Today's cards of a point (today's site's `pt:` cards) also carry the neighbouring towns and the
 * low-emission zone: both are asked once the point's Gemeinde is known — the towns around that Gemeinde, the zone at
 * the point with the curated entry of that Gemeinde — beside the cards' own reads.
 */
export async function placeCardsArea(
  cache: ApiCache,
  lang: Lang,
  at: string,
  label: string,
  o: {
    readonly timeoutMs?: number;
    readonly now?: Date;
    readonly fuel?: string | Promise<string>;
    readonly place?: Promise<PointGemeinde | null> | PointGemeinde | null;
    readonly ownCharging?: OwnSite;
    /** #1084: a station's own page (its slug), marked in the stations card. */
    readonly ownStation?: string;
    /** The cards already read by the caller (the charging page's bundled read, `readPlaceCardsBundle`): nothing is read here. */
    readonly reads?: PlaceCardReads | Promise<PlaceCardReads>;
    /** How many cards stand open before the rest fold (`PlaceCardsOptions.open`). */
    readonly open?: number;
    /** #1070: the position lay outside Germany; its nearest German town (`PlaceCardsOptions.outside`). */
    readonly outside?: PlaceOutside;
    /** #1081: the charging filter the page's address names (a station's page): the charging card's bar and choice. */
    readonly chargingFilter?: ChargingFilter;
    /**
     * #1166: where the caller's one deadline for these cards ends (epoch ms): every read here gets what is left of it,
     * never a fresh `timeoutMs` of its own after the caller's earlier reads. Absent, each read has `timeoutMs`.
     */
    readonly endsAt?: number;
    /** The point's own card reads (`readPlaceCards` at `at`), already asked by the caller beside its earlier reads. */
    readonly cardReads?: Promise<PlaceCardReads>;
    /**
     * A place page's cards (a point's `pt:` page): the stations card's region lead and the rows by street of the
     * municipality's speed-check list (`readTownSpeed`) are read too, by the Gemeinde's key,
     * as on the place page by its slug. An object page's area (a station's, a charging site's, an exit's) reads none.
     */
    readonly regionLead?: boolean;
  } = {},
): Promise<ObjectArea> {
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  const left = (): { readonly timeoutMs?: number } => (o.endsAt === undefined ? t : { timeoutMs: Math.max(1, o.endsAt - Date.now()) });
  // the point's Gemeinde beside the cards' reads: the link by which the page's script reads the fuel card's prices, the
  // place whose neighbouring towns are listed and whose zone entry is read. `place`: the caller's own `describeLocation`
  // read of the same point (a station's, a charging site's), so the point is described once per page, or null for none;
  // else read here (a page's own point is kept, `SITE_CACHE_RULES`).
  const place: Promise<PointGemeinde | null> = Promise.resolve(o.place === undefined ? gemeindeOfPoint(cache, lang, at, { ...t, nearest: true }) : o.place);
  const singleReads = async (): Promise<PlaceCardReads> => {
    // the Gemeinde's own cards are asked once it is named, with what is left of the deadline then
    const aroundPoint = place.then((g) => {
      const l = left();
      // a place page's stations card's region lead (its Kreis and its Land) beside them, within the same deadline
      return Promise.all([g === null ? Promise.resolve(undefined) : readBlock(cache, lang, NEIGHBOURS_PATH, { placeId: g.slug }, l), readBlock(cache, lang, ZONE_PATH, zoneQuery(at, g?.label ?? null), l), o.regionLead === true ? readPlacePunctuality(cache, lang, g?.ags, l) : Promise.resolve(undefined), o.regionLead === true ? readTownSpeed(cache, lang, speedCellAt(at), g?.ags, l) : Promise.resolve(undefined)]);
    });
    const [cardReads, [neighbours, zone, punct, speedTown]] = await Promise.all([o.cardReads ?? readPlaceCards(cache, lang, at, left()), aroundPoint]);
    return { ...cardReads, ...(neighbours === undefined ? {} : { neighbours }), zone, ...(punct ?? {}), ...(speedTown === undefined ? {} : { speedTown }) };
  };
  const evReads = o.chargingFilter === undefined ? Promise.resolve(null) : placeChargingReads(cache, lang, at, o.chargingFilter, left());
  const [reads, fuel, g, ev] = await Promise.all([
    o.reads ?? singleReads(),
    o.fuel,
    place,
    evReads,
  ]);
  // no card answered inside the deadline (a 5xx, a refusal, the deadline): a person's page asks again; whoever keeps the
  // answer is told that the cards could not be read, for the page itself is whole without them (coordinator 2026-12-30)
  if (blockReads(reads).every((x) => x === null || x === undefined)) return keptByReader(undefined) ? { kind: "error", html: areaError(lang) } : { kind: "loading", html: areaLoading(lang) };
  // a read another page runs (joined) may end after this deadline: the stops are then named, not linked
  const links = stationLinksOf(cache, reads.stops, left().timeoutMs);
  const stations = await (o.endsAt === undefined ? links : withDeadline(links, Math.max(1, o.endsAt - Date.now()), null));
  return {
    kind: "ok",
    html: renderPlaceCards(lang, reads, { label, slug: null, now: placeCardsNow(reads, o.now ?? new Date()), ...(o.chargingFilter === undefined ? {} : { chargingFilter: placeChargingFilter(o.chargingFilter, reads.charging, ev) }), ...(o.open === undefined ? {} : { open: o.open }), ...(o.outside === undefined ? {} : { outside: o.outside }), ...(stations === undefined ? {} : { stations }), ...(fuel === undefined ? {} : { fuel }), ...(g === null ? {} : { pageSlug: g.slug, town: g.label }), ...(o.ownCharging === undefined ? {} : { ownCharging: o.ownCharging }), ...(o.ownStation === undefined ? {} : { ownStation: o.ownStation }) }),
  };
}
