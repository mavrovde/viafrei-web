import type { APIRoute } from "astro";
import { lateScriptsFile } from "../../lib/late-scripts.js";
import { onlyMethod } from "../../shared/answers.js";

/** GET `/fragment/late.js?v=<version>` — the page's scripts below the late sheet's hold, as a file (`lib/late-scripts.ts`). */
export const GET: APIRoute = ({ request }) => lateScriptsFile(request);
export const ALL: APIRoute = onlyMethod("GET");
