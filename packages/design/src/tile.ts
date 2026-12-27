/**
 * THE TILE CONTRACT as code (#376 PR-02; prose in `design/components.md`),
 * shared by every module that draws a tile.
 *
 * Four states rendered from DATA, as class names on the tile element:
 * `tile is-ok | is-stale | is-empty | is-error`.
 *
 * Colour is never the only signal: each state has a WORD (`tile.ok|stale|
 * empty|error`) and a SHAPE on the age pill (pulsing dot, square, dash,
 * triangle), so a monochrome print or a forced-colours mode still tells them
 * apart.
 */
export const TILE_STATES = ["ok", "stale", "empty", "error"] as const;
export type TileState = (typeof TILE_STATES)[number];
