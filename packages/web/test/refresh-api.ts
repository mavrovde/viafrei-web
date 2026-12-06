/**
 * the main app's 2.6.60: the tests' stand-in for viafrei-api's `POST /v1/refreshes` — where the site's fuel refresh is asked since
 * 2.6.60 (the old MCP process's `/internal/fuel/refresh` until then). A test states the outcome; this writes it as
 * viafrei-api answers it: 201 when settled, 202 while pending, the outcome under `data`, `settledAt` an ISO instant.
 */
export { BUDGET_REASONS } from "../src/lib/fuel-refresh.js";

/** The refresh target a test hands the routes: an origin and a key (never a real one). */
export const API = { url: "http://api:8080", key: "test-site-key-0123456789" } as const;

/** What a test says the refresh did. `settledAt` in epoch ms for brevity; written as ISO. */
export type RefreshOutcome = { readonly state: string; readonly settledAt?: number | null; readonly queue?: unknown; readonly reused?: boolean; readonly reason?: string };

/** The header viafrei-api requires of the site: its key as a Bearer token (RFC 6750, the API's `bearerKey` scheme). */
export const BEARER = `Bearer ${API.key}`;

/**
 * viafrei-api's answer for an outcome — to a request that carries the site's key. A request without it (no
 * `authorization`, or another key) is answered 401 as viafrei-api answers it, so a site that stopped sending
 * its key is refused here as it would be there.
 */
export function apiAnswer(init: { readonly headers: Readonly<Record<string, string>> }, a: RefreshOutcome): { readonly status: number; json(): Promise<unknown> } {
  if (init.headers["authorization"] !== BEARER) return { status: 401, json: () => Promise.resolve({ type: "about:blank", title: "Unauthorized", status: 401 }) };
  const settled = a.state !== "pending";
  const data = {
    id: "00000000-0000-0000-0000-000000000001",
    source: "fuel-prices-de",
    state: a.state,
    createdAt: "2026-11-29T08:00:00.000Z",
    settledAt: typeof a.settledAt === "number" ? new Date(a.settledAt).toISOString() : null,
    reason: a.reason ?? null,
    reused: a.reused ?? false,
    queue: settled ? null : (a.queue ?? null),
  };
  return { status: settled ? 201 : 202, json: () => Promise.resolve({ data, meta: {}, links: {} }) };
}

/** The body the site sends for an area key (and its `snap`/`anchor`), as a test's recorded ask. */
export const askBody = (subject: Readonly<Record<string, unknown>>): string => JSON.stringify({ source: "fuel-prices-de", subject });
