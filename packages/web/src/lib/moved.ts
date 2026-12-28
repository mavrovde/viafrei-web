/** The 301 of an address that moved: an old one (`legacy-redirects.ts`), a stop whose page stands at another key, a charging or fuel page whose slug changed. */
import { SETTINGS } from "./settings.js";

/** The 301's max-age (`WEB_LEGACY_REDIRECT_MAX_AGE_S`). */
const LEGACY_REDIRECT_MAX_AGE_S = SETTINGS.legacyRedirectMaxAgeS;
/** A 301 a browser keeps for that time only: one without it is kept for good, and an address that changes its direction later would send it in a circle. */
export const moved = (to: string): Response => new Response(null, { status: 301, headers: { location: to, "cache-control": `public, max-age=${String(LEGACY_REDIRECT_MAX_AGE_S)}` } });
