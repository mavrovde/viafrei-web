/**
 * The island file's address (`location/island.ts`, `islandScriptFile`), in a module of its own: robots.txt allows it
 * (`site/discovery.ts`) without loading the island and all it imports, which closed an import cycle back to the fuel
 * fragments' headers.
 */
export const ISLAND_SCRIPT_ROUTE = "/fragment/island.js";
