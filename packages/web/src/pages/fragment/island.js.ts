import type { APIRoute } from "astro";
import { islandScriptFile } from "../../location/island.js";

/** GET `/fragment/island.js?v=<version>` — the location island as a file; each page's loader adds it after its first paint. */
export const GET: APIRoute = ({ request }) => islandScriptFile(request);
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { allow: "GET", "cache-control": "no-store" } });
