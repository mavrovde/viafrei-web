// the main app's 2.6.60: moved here from the old MCP server (the MCP server's src/content/brand.ts (before its move to viafrei-mcp in the main app's 2.6.60)), which left this repository.
/**
 * The brand line (#935, owner 2026-10-22): the ONE English source of the
 * tagline and the pitch under it.
 *
 * "Mobility Context Platform" shares its initials with the Model Context
 * Protocol the product is built on, on purpose. The pitch names live data
 * only (departures, traffic, roadworks, fuel, charging, parking, weather), so
 * "real-time" never claims the reference data — the driving rules, places
 * and addresses — as live.
 *
 * Read by the server's `instructions` (their first sentence is the pitch's
 * first, `PITCH_LEAD_EN`) and by the server card; the copies that cannot
 * import it — the site's `en.json` `meta.tagline` / `meta.pitch`, the README
 * headline and the package descriptions — are held equal to it by
 * `brand.test.ts`, so an edit to one of them alone is red.
 */

/** The tagline, English, used verbatim. */
export const TAGLINE_EN = "The German Real-Time Mobility Context Platform for AI";

/** The pitch's first sentence without its full stop: the server instructions continue it with a colon. */
export const PITCH_LEAD_EN = "ViaFrei gives AI assistants real-time awareness of Germany";

/** The close of the pitch: the reason to connect now. */
export const PITCH_CLOSE_EN = "One MCP. No API key. No sign-up.";

/** The pitch, the line under the tagline. */
export const PITCH_EN = `${PITCH_LEAD_EN}. Trains and buses, traffic and roadworks, fuel, charging, parking and weather. ${PITCH_CLOSE_EN}`;

/**
 * The pitch for a field too short for it (owner rule 4 of #935): the full
 * pitch, else its first sentence and its close, else the tagline alone.
 */
export function brandWithin(max: number): string {
  for (const form of [PITCH_EN, `${PITCH_LEAD_EN}. ${PITCH_CLOSE_EN}`, TAGLINE_EN]) if (form.length <= max) return form;
  throw new Error(`no brand form fits ${String(max)} characters; the tagline is ${String(TAGLINE_EN.length)}`);
}
