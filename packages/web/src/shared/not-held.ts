/**
 * The parts of a page no copy the site keeps of it may carry (the filling stations of a road page: their source is read
 * for each view and never stored). The writer marks them, and what holds pages (`lib/page-held.ts`) cuts them out.
 */
const OPEN = "<!--not-held-->";
const CLOSE = "<!--/not-held-->";

export const notHeld = (html: string): string => `${OPEN}${html}${CLOSE}`;

/** The page without its marked parts; a mark without its end takes the rest with it. */
export const withoutNotHeld = (page: string): string =>
  page
    .split(OPEN)
    .map((part, i) => (i === 0 ? part : part.split(CLOSE).slice(1).join(CLOSE)))
    .join("");
