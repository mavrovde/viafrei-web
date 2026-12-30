/**
 * #1077: the place pages' sitemap threshold — a Gemeinde of this many people or more is listed in the place sitemaps
 * (every Gemeinde has a page). The digest's `PLACE_PAGE_MIN_POPULATION` (`server/place-service.ts`), which the site may
 * not import; `test/discovery-1077.test.ts` holds the two equal.
 */
export const PLACE_SITEMAP_MIN_POPULATION = 10_000;
