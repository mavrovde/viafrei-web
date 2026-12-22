/**
 * Owner 2026-12-21: an object page's around cards arrive in a person's browser (`lib/place-cards-later.ts`): the
 * document carries their frames (`section.place--later[data-vf-cards]`) and the page's script swaps the cards in once
 * the block is in view. A browser test of what a person ends with waits for that swap (`cardsArrived`); a measure of
 * what a person loads weighs the fragment beside the document (`cardsFragment`).
 */
import type { Page } from "playwright";

/** The frames' section, before the swap. */
export const FRAMES = "section.place--later[data-vf-cards]";

/**
 * Brings the frames into view, waits until the cards stand in their place (no frames left) and the page's own scripts
 * have run on them (`vf:loaded`), then scrolls back where the page was. A page without frames returns at once.
 */
export async function cardsArrived(page: Page, timeout = 15_000): Promise<void> {
  if ((await page.locator(FRAMES).count()) === 0) return;
  const y = await page.evaluate(() => {
    const at = window.scrollY;
    (window as unknown as { vfCardsLoaded?: boolean }).vfCardsLoaded = false;
    document.addEventListener("vf:loaded", () => ((window as unknown as { vfCardsLoaded?: boolean }).vfCardsLoaded = true), { once: true });
    return at;
  });
  await page.locator(FRAMES).first().evaluate((s) => s.scrollIntoView({ block: "start" }));
  await page.waitForFunction((sel) => document.querySelector(sel) === null && (window as unknown as { vfCardsLoaded?: boolean }).vfCardsLoaded === true, FRAMES, { timeout });
  // the fragment answers its sentence to anything but a person's view (a crawler's or an automation's agent, #1221)
  if ((await page.locator("section#place-cards.is-error").count()) > 0) throw new Error("the cards' fragment refused this browser: give its context a person's agent (PERSON_UA)");
  await page.evaluate((to) => window.scrollTo(0, to), y);
}

/** A person's browser's agent: a headless one declares automation (`HeadlessChrome`), which the person-gated fragments refuse (#1221). */
export const PERSON_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/** A person's script's request for the cards: same-origin, cors, empty destination, a browser's agent. */
export const PERSON_FETCH = { "user-agent": PERSON_UA, "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty", accept: "text/html" } as const;

/** The fragment a person's script asks for the document's frames (`data-vf-cards`), as text; null when the document has no frames. */
export async function cardsFragment(base: string, html: string): Promise<string | null> {
  const ask = /<section class="place place--later"[^>]*\bdata-vf-cards="([^"]+)"/u.exec(html)?.[1];
  if (ask === undefined) return null;
  const res = await fetch(`${base}/fragment/place-cards?${ask.replaceAll("&amp;", "&")}`, { headers: PERSON_FETCH });
  if (res.status !== 200) throw new Error(`the cards' fragment answered ${String(res.status)}`);
  return res.text();
}

/**
 * The edge's markers of a verified crawler: nginx's `search` class and the edge's verified-bot mark
 * (`overload/verified-class.ts` `requestAgentClass`). The class alone, on an agent nginx does not range-check, reads on
 * the crawler lane, which gets the frames as any unverified crawler does.
 */
export const VERIFIED_CRAWLER = { "x-vf-agent-class": "search", "x-vf-verified-bot": "1" } as const;
