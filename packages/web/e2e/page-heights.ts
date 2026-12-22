/**
 * The height a page may have: what GitHub's Linux run measured on the fixture, plus a small margin, per page, language and
 * width. The owner's rule of 2026-12-22 (every card shows its first page of rows, only its next pages fold) outranks the
 * old caps (eight desktop screens, #1180 AC 5; 18, 25 and 10 phone screens, #1177). A page that grows by itself is still
 * caught: a new figure is written here only with the change that is meant to grow the page, from that change's own run.
 */
export const HEIGHT_MARGIN = 1.05;

/** Document heights in px, as served (run 51078956715). The news page keeps the old cap: it stands in one screen. */
export const PAGE_HEIGHTS = {
  "de road": { 1440: 9518, 1280: 10382, 1024: 13207 },
  "en road": { 1440: 9562, 1280: 10272, 1024: 13136 },
  "de place": { 1440: 9536, 1280: 10180, 1024: 13411 },
  "en place": { 1440: 9368, 1280: 9906, 1024: 13081 },
  "de station": { 1440: 10181, 1280: 10753, 1024: 12367 },
  "en station": { 1440: 10160, 1280: 10644, 1024: 12259 },
  "de home": { 1440: 6794, 1280: 7106, 1024: 8946 },
  "en home": { 1440: 6727, 1280: 7049, 1024: 8581 },
  "de home+place": { 1440: 11214, 1280: 12058, 1024: 13976 },
  "en home+place": { 1440: 11010, 1280: 11927, 1024: 13693 },
  "de connect": { 1440: 5756, 1280: 5991, 1024: 6603 },
  "en connect": { 1440: 5680, 1280: 5944, 1024: 6596 },
} as const satisfies Readonly<Record<string, Readonly<Record<1440 | 1280 | 1024, number>>>>;

/** At 375 px: the home with Köln (the whole page, where "connect" starts, the place's block) and the station page. */
export const PHONE_HEIGHTS = { page: 35576, start: 29710, place: 17714, station: 5292 } as const;

/** The most px `page` ("de road") may stand tall at `width`; a page without a figure here is refused. */
export function heightCap(page: string, width: number): number {
  const px = (PAGE_HEIGHTS as Readonly<Record<string, Readonly<Record<number, number>>>>)[page]?.[width];
  if (px === undefined) throw new Error(`no measured height for ${page} at ${String(width)} px (page-heights.ts)`);
  return Math.ceil(px * HEIGHT_MARGIN);
}
export const phoneCap = (what: keyof typeof PHONE_HEIGHTS): number => Math.ceil(PHONE_HEIGHTS[what] * HEIGHT_MARGIN);
