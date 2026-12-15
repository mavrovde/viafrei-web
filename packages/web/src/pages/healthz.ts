import type { APIRoute } from "astro";
import { readEnv } from "../lib/env.js";
import { warmReady, warmSitemaps } from "../lib/sitemap-warm.js";

/**
 * `/healthz` — internal (#375 A4: no nginx location), the one address a
 * deploy probes. The only machine-shaped response this process gives, and it
 * says nothing but that the process answers: no version, no sha, no figure.
 *
 * It is also the readiness the deploy waits on: a fresh process answers 503 `{"status":"warming"}` until its boot
 * warm-up has built the sitemaps (`lib/sitemap-warm.ts`, at most `WEB_SITEMAP_WARM_READY_MS`), which the first
 * probe starts, so a roll never puts in service a process that holds no sitemap to answer a crawler with.
 */
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } as const;

export const GET: APIRoute = () => {
  warmSitemaps(readEnv().apiUrl);
  return warmReady()
    ? new Response('{"status":"ok"}', { status: 200, headers: JSON_HEADERS })
    : new Response('{"status":"warming"}', { status: 503, headers: JSON_HEADERS });
};
