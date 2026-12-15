/**
 * The header's own location island (`location/island.ts`, ~20 KB of script): written after the page's H1, not in the
 * header, so the H1 and the lead the first screen shows are not behind it in the HTML. `Header.astro` leaves it here;
 * the first `PageHead` or `Hero` writes it right after its H1, and `HeaderIslandRest` at the end of `<main>` writes it on
 * a page with neither. Taken once: never two islands. The location line it swaps keeps its box (`site.css`, "the
 * location line is a fixed box"), so the swap moves nothing whenever it runs.
 */
type Held = { headerIsland?: string | null };

export function leaveHeaderIsland(locals: Held, script: string | null): void {
  locals.headerIsland = script;
}

export function takeHeaderIsland(locals: Held): string | null {
  const script = locals.headerIsland ?? null;
  locals.headerIsland = null;
  return script;
}
