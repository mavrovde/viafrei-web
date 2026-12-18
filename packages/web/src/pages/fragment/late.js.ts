import type { APIRoute } from "astro";
import { lateScriptsFile } from "../../lib/late-scripts.js";

/** GET `/fragment/late.js?v=<version>` — the page's scripts below the late sheet's hold, as a file (`lib/late-scripts.ts`). */
export const GET: APIRoute = ({ request }) => lateScriptsFile(request);
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { allow: "GET", "cache-control": "no-store" } });
