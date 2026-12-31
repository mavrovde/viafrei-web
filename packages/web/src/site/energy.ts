/**
 * #1076: one fuel station's page `/<lang>/fuel/<slug>` and one charging site's `/<lang>/charging/<slug>` — English
 * route words in every language (#892). #1200: the slug is the description alone (`beispiel-beispielstadt-beispielweg`)
 * unless two pages of the kind share it, when each carries the shortest distinguishing key of at least four letters
 * (`canonicalPageSlugs` in `@viafrei/ingest`, `platform/page-slug.ts`). An address published before #1200 — the
 * description and a ten-letter key, `beispiel-beispielstadt-beispielweg-abcdefghij` — and a renamed page's previous slug
 * are still slugs the shell asks viafrei-api about; it answers them under the current slug, and the page moves there (301).
 *
 * The shell reads no ingest package (A2), so the address rule is stated here a second time; `test/energy-pages.test.ts`
 * holds it equal to the ingest's.
 *
 * The sitemaps name every filling station's page, by address and day alone, and no charging site's (`site/sitemaps.ts`).
 * Place pages link the charging sites near them, not every one; hardly any plain link leads to a filling station. `llms*.txt` names no `/<lang>/fuel/<slug>`, and the corpus crawlers stay off `/<lang>/fuel` in robots.txt.
 */
import type { Lang } from "./pages.js";
import { placePath } from "./places.js";
import { ROUTE_WORDS, hasInternalId, isSlug } from "./slug.js";

export type EnergyKind = "fuel" | "charging";

/** The length of the key an address published before #1200 ends with (the ingest's `PAGE_KEY_LEN`). */
export const ENERGY_KEY_LEN = 10;

/**
 * A slug a page could have (#1200): the slug shape with no internal id (no run of five digits — the slug table's CHECK).
 * A key is no longer required: the canonical slug of a description no other page shares carries none.
 */
export function isEnergySlug(s: string): boolean {
  return isSlug(s) && !hasInternalId(s);
}

export function energyPath(kind: EnergyKind, lang: Lang, slug: string): `/${string}` {
  return `/${lang}/${ROUTE_WORDS[kind]}/${slug}`;
}

/** The page on fuel or charging in a town (viafrei-web#358): under the town's own, `/<lang>/place/<town>/charging`. */
export const townEnergyPath = (kind: EnergyKind, lang: Lang, town: string): `/${string}` => `${placePath(lang, town)}/${ROUTE_WORDS[kind]}`;
