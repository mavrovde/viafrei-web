/** The address and waits of a motorway card the browser asks again (`lib/motorway-retry.ts`), apart so the page's blocks import no route. */
import type { Lang } from "../site/pages.js";
import { EXIT_SEGMENT } from "./motorway.js";
import { SETTINGS } from "./settings.js";

export const CARD_RETRY_ROUTE = "/fragment/motorway-card";
/** The cards asked again: the two live lists a motorway page reads beside its own reads. */
export const CARD_RETRY_KINDS = ["parking", "charging"] as const;
export type CardRetryKind = (typeof CARD_RETRY_KINDS)[number];
/** Whether a failed card is asked again (`WEB_CARD_RETRY`, on at 1). */
export const CARD_RETRY_ON = SETTINGS.cardRetry;

/** The waits before each ask, ms: the first, then each the one before times the backoff, percent. */
export function cardRetryWaitsOf(firstMs: number, tries: number, backoffPercent: number): readonly number[] {
  return Array.from({ length: tries }, (_, i) => Math.round(firstMs * (backoffPercent / 100) ** i));
}
/** The waits the page writes on a card (`WEB_CARD_RETRY_FIRST_WAIT_MS`, `_TRIES`, `_BACKOFF_PERCENT`): 1500 then 3750 ms by default. */
export const CARD_RETRY_WAITS_MS: readonly number[] = cardRetryWaitsOf(SETTINGS.cardRetryFirstWaitMs, SETTINGS.cardRetryTries, SETTINGS.cardRetryBackoffPercent);

/** The card's fragment address on a road page (`exit` null) or an exit page; a road outside `A<n>` has none, nor any card with the retry off. */
export function motorwayRetryHref(lang: Lang, road: string, exit: string | null, card: CardRetryKind, on: boolean = CARD_RETRY_ON === 1): string | null {
  if (!on || !/^A[1-9][0-9]{0,2}$/u.test(road) || (exit !== null && !EXIT_SEGMENT.test(exit))) return null;
  return `${CARD_RETRY_ROUTE}?lang=${lang}&road=${road}&card=${card}${exit === null ? "" : `&exit=${encodeURIComponent(exit)}`}`;
}

