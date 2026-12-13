/**
 * The API mock on loopback HTTP, for a test that renders a page as the site does (Astro's container), whose reads go
 * through the site's own cache to `VIAFREI_API_URL`: each request is answered by `createApiMock`'s contract check and
 * fixtures, as a unit test's `mock.fetch` is. No network beyond 127.0.0.1.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { API_BASE, createApiMock, RELEASE_A, type ApiMock } from "./api-mock.js";

/**
 * A catalogue's fixture is one page of an example that says more follow (`hasMore`, a total of thousands): a page
 * render that reads the whole held list would page forever. Here a catalogue answer is the whole list: its items, its
 * total their count, no next page.
 */
function wholeCatalogue(url: string, body: unknown): unknown {
  if (!url.startsWith("/v1/catalogue/") || typeof body !== "object" || body === null) return body;
  const b = body as { data?: { items?: unknown; total?: unknown }; meta?: { page?: Record<string, unknown> } };
  if (!Array.isArray(b.data?.items) || typeof b.data.total !== "number") return body;
  return { ...b, data: { ...b.data, total: b.data.items.length }, meta: { ...b.meta, page: { ...b.meta?.page, hasMore: false, nextCursor: null } } };
}

export type ApiMockServer = { readonly url: string; readonly mock: ApiMock; readonly close: () => Promise<void> };

/**
 * Every answer closes its connection (`connection: close`), so the client pools none. The client is the site's fetch in
 * this same process, and a page test renders under a held clock (`vi.useFakeTimers`): the fetch's idle expiry of a
 * pooled connection runs on the global `setTimeout`, so armed under that clock it never fires, and the client kept a
 * connection the stand-in had closed on its own idle time. Reused, it was reset (ECONNRESET): the read failed and the
 * page answered degraded, on a slow run only (the B 52 case of `road-page-render-1027.test.ts` in CI).
 */
export async function startApiMockServer(o: Parameters<typeof createApiMock>[0] = { offered: RELEASE_A, fields: "all" }): Promise<ApiMockServer> {
  const mock = createApiMock(o);
  const server: Server = createServer((req, res) => {
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers[k] = v;
    mock
      .fetch(`${API_BASE}${req.url ?? "/"}`, { headers, signal: AbortSignal.timeout(5_000) })
      .then(async (r) => {
        const body = JSON.stringify(wholeCatalogue(req.url ?? "/", await r.json()));
        const type = r.headers.get("content-type") ?? "application/json";
        const etag = r.headers.get("etag");
        res.writeHead(r.status, { "content-type": type, connection: "close", ...(etag === null || etag === "" ? {} : { etag }) });
        res.end(body);
      })
      .catch((e: unknown) => {
        res.writeHead(500, { "content-type": "text/plain", connection: "close" });
        res.end(String(e));
      });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, mock, close: () => new Promise<void>((ok) => server.close(() => ok())) };
}
