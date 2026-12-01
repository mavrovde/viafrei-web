/**
 * `releaseDateOf`, apart from the catalogue generator (viafrei-web#53): the lastmod gate's test reads it, and the
 * generator imports the main app's packages, so the rule lives here, with no import beyond the lastmod map.
 */
import { berlinDay } from "../src/site/lastmod-map.js";

/**
 * The release's day: its CHANGELOG heading's date; else the date this version's
 * catalogue was FIRST regenerated with (the committed `catalogue.json` when it is
 * for the same version); else the Berlin day of this regeneration. A patch of a
 * line carries no CHANGELOG block until the milestone closes (owner 2026-10-26),
 * and the regeneration runs in the release commit, so that first day IS the
 * release day — the rule the lastmod map applies to a moved page. Kept, not
 * recomputed: a date taken from the clock on every build made the drift test
 * (`pages-content.test.ts`) pass only on the day of the cut (2.4.1 review B1).
 * Never null: `site/lastmod.ts` falls back to it for a build without APP_BUILT_AT.
 */
export function releaseDateOf(changelog: string, version: string, now: Date, committed?: { readonly version?: unknown; readonly date?: unknown } | null): string {
  const m = new RegExp(`^## \\[${version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\] — (\\d{4}-\\d{2}-\\d{2})`, "m").exec(changelog);
  if (m !== null) return m[1]!;
  if (committed?.version === version && typeof committed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(committed.date)) return committed.date;
  return berlinDay(now);
}
