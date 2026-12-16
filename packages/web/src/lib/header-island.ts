/**
 * The header's own location island (`location/island.ts`, ~20 KB of script): written after the page's H1, not in the
 * header, so the H1 and the lead the first screen shows are not behind it in the HTML. `Header.astro` leaves it here;
 * the first `PageHead` or `Hero` writes it right after its H1, and `HeaderIslandRest` at the end of `<main>` writes it on
 * a page with neither. Taken once: never two islands. The location line it swaps keeps its box (`site.css`, "the
 * location line is a fixed box"), so the swap moves nothing whenever it runs.
 */
type Held = { headerIsland?: string | null; sheet?: string | null; sheetLate?: boolean; sheetGate?: boolean };

export function leaveHeaderIsland(locals: Held, script: string | null): void {
  locals.headerIsland = script;
}

/**
 * The whole sheet's address (`Base.astro`), linked right after the page's head the same way: a stylesheet in the body
 * holds back only what comes after it, so the H1 and the lead paint on the inline first-screen rules while the streamed
 * cards below wait for the sheet and never paint unstyled. Taken once; `Base` links it at the body's end when no head
 * took it.
 */
export function leaveSheet(locals: Held, href: string, late = false, gate = false): void {
  locals.sheet = href;
  locals.sheetLate = late;
  locals.sheetGate = gate;
}

export function takeSheet(locals: Held): string | null {
  const href = locals.sheet ?? null;
  locals.sheet = null;
  return href;
}

export function takeHeaderIsland(locals: Held): string | null {
  const script = locals.headerIsland ?? null;
  locals.headerIsland = null;
  return script;
}
