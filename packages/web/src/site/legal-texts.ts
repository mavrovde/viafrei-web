/**
 * The one source of truth for the legal pages' texts (viafrei-web#231 review): each legal page and the one component
 * that holds its words. `layouts/Legal.astro` renders a page's text from this map and imports no text itself;
 * `scripts/lastmod.ts` hashes a legal page's content as the page's own closure plus this component's, so a page's
 * own text is always hashed and no other legal text is.
 *
 * A path is relative to `src/`. Each component appears once: two pages never share a text component.
 */
import type { PageId } from "./pages.js";

export const LEGAL_TEXTS = {
  impressum: "components/LegalImpressum.astro",
  datenschutz: "components/LegalPrivacy.astro",
  terms: "components/LegalTerms.astro",
} as const satisfies Partial<Record<PageId, `components/${string}.astro`>>;

export type LegalPage = keyof typeof LEGAL_TEXTS;
