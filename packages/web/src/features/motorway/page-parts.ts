/** What the parts of a motorway page are written from: its reads, each cut to the page's stretch or position, and what the page is asked for. */
import type { Asked } from "../../blocks/asked.js";
import type { BlockRead } from "../../blocks/common.js";
import { pathsOf } from "../live-map/lines.js";
import type { CardPaging } from "../../blocks/motorway-card-pager.js";
import type { CardRetry } from "../../blocks/motorway-card.js";
import type { FormRadius } from "../../blocks/motorway-filter-form.js";
import type { BlockState } from "../../blocks/motorway-top.js";
import type { PageYou } from "../../blocks/motorway-you.js";
import type { MotorwayChoice } from "../../lib/motorway-choice.js";
import { CARD_RETRY_WAITS_MS, type CardRetryKind, motorwayRetryHref } from "../../lib/motorway-retry-href.js";
import type { ExitVerdict } from "../../lib/exit-list.js";
import type { Lang } from "../../site/pages.js";
import type { MotorwayChargingBar } from "./charging.js";
import type { Conditions } from "./conditions.js";
import type { Heard } from "./heard.js";
import type { NearCards } from "./near-exit.js";
import type { PlacedReport } from "./junctions.js";
import { stretchReadsOf, youReadsOf } from "./layer-rows.js";
import { type Junction, stretchIdsOf } from "./route.js";

/** The reads one page is written from; null where the API answered nothing usable (`lines`: the map's, absent: no map). */
export type MotorwayReads = { /** `more`: the API holds rows past those read (`readConditionsPages`). */ readonly cond: (BlockRead & { readonly more?: boolean }) | null; /** An exit page's own junction's conditions (its Ampel's scope), one row; undefined when they were not asked. */ readonly exitLamp?: BlockRead | null | undefined; readonly list: BlockRead | null; /** Today's hours; undefined where they were not asked, as on an exit's page. */ readonly timeline: Asked; readonly crossings: BlockRead | null; readonly weather: BlockRead | null; readonly roadWeather: BlockRead | null; readonly places: BlockRead | null; /** The messages of the police and the Länder (the along answer's part), which the head speaks for too. */ readonly messages?: BlockRead | null; /** The other parts of the along answer, the cards' own. */ readonly along?: BlockRead | null; readonly exitWays?: BlockRead | null; readonly ban?: BlockRead | null; readonly lines?: BlockRead | null; /** The map's towns (`getMapTowns`). */ readonly towns?: BlockRead | null; readonly parking?: BlockRead | null; readonly carParks?: BlockRead | null; readonly charging?: BlockRead | null; readonly speed?: BlockRead | null; readonly chargingBar?: MotorwayChargingBar };

export function pageState(cond: BlockRead, d: Conditions): BlockState {
  if (cond.stale) return "stale";
  return d.situations.length === 0 ? "empty" : "ok";
}

/** What a motorway page is written for beside its road, its reads and its segment. */
export type MotorwayPageView = {
  /** What the exit list says of an exit page: its robots and its canonical (`head.ts`). */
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

export const PLAIN_VIEW: MotorwayPageView = { verdict: "unlisted", find: "", layers: null, chosen: null, radius: null, you: null, paging: null };

/** What the parts of a page are written from: its reads, each cut to the page's stretch or position, and what they say. */
export type PageParts = {
  readonly lang: Lang;
  readonly road: string;
  readonly segment: string | undefined;
  readonly now: Date;
  readonly view: MotorwayPageView;
  readonly reads: MotorwayReads;
  /** On an exit page: what the cards of the road's lists hold (`near-exit.ts`). */
  readonly near: NearCards;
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
  /** What the page lists beside them. */
  readonly heard: Heard;
  readonly noCourse: boolean;
};

/**
 * The junctions a page lists the rows of. A page for a stretch (an exit page's junction, the address's from/to) lists
 * only the rows inside it, as today's `motorwayCardSpecs` does (#901's one rule); a render for a position keeps the
 * around answer's rows (null).
 */
export function pageStretchOf(reads: MotorwayReads, road: string, exit: Junction | null, view: MotorwayPageView): ReadonlySet<string> | null {
  if (view.you !== null) return null;
  return exit === null ? stretchIdsOf(reads.list, road, view.chosen) : new Set([exit.id]);
}

/** The parking and charging reads with the rows the page keeps: for a radius only those the around answer counts (#901), else the stretch's. */
export function siteReadsOf(reads: MotorwayReads, you: PageYou | null, stretch: ReadonlySet<string> | null, junctions: readonly Junction[]): Pick<PageParts, "parking" | "carParks" | "charging"> {
  const kept = youReadsOf(you, reads.parking ?? null, reads.carParks ?? null, reads.charging ?? null);
  return you === null ? stretchReadsOf(stretch, junctions, kept.parking, kept.carParks, kept.charging) : kept;
}

/**
 * 2.1.16 F4d (today's `motorwayCardSpecs`): a motorway the register records no course of (no junction, no line) has
 * no corridor — said once, plainly, and no card placed along it (parking, charging, cameras, speed, fuel, towns).
 */
export function hasNoCourse(road: string, junctions: readonly Junction[] | null, lines: BlockRead | null): boolean {
  return junctions?.length === 0 && (lines === null || (pathsOf(lines.data).get(road) ?? "") === "");
}

/**
 * A live card whose read failed with no copy held is asked again by the browser (`lib/motorway-retry.ts`): only on the
 * road page and its exit pages, whose card the fragment writes from the same reads; never for a choice, a layer
 * choice or a position, nor for a card opened by its no-script pager.
 */
export function cardRetryOf(p: PageParts, card: CardRetryKind): CardRetry | undefined {
  const { you, chosen, layers, paging } = p.view;
  if (you !== null || chosen !== null || layers !== null || (paging !== null && paging.open !== null)) return undefined;
  const href = motorwayRetryHref(p.lang, p.road, p.segment ?? null, card);
  return href === null ? undefined : { href, waitsMs: CARD_RETRY_WAITS_MS };
}

/** Whether the address chose a stretch or a direction. */
export const choosesPart = (c: MotorwayChoice | null): boolean => c !== null && (c.stretch !== null || c.dir !== null);
