import type { APIRoute } from "astro";
import { readEnv } from "../../lib/env.js";
import { spotRoute } from "../../lib/spot.js";
import { onlyMethod } from "../../shared/answers.js";

/** POST `/fragment/spot` — is the precise position of a "use my location" click at one of our object pages (#1171)? */
export const POST: APIRoute = ({ request }) => spotRoute(request, { baseUrl: readEnv().apiUrl });
export const ALL: APIRoute = onlyMethod("POST", { "x-robots-tag": "noindex, nofollow" });
