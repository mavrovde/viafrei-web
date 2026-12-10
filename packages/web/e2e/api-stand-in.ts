/**
 * viafrei-api over HTTP for a harness that boots the BUILT shell (`VIAFREI_API_URL`): the unit suites' contract mock
 * (`test/api-mock.ts`: the recorded answers, the contract's examples, every proposed operation and field offered),
 * each answer `delayMs` late, or never (`hang`: the request is held until the client gives up). Loopback only.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { API_BASE, RELEASE_A, createApiMock } from "../test/api-mock.js";

export type ApiStandIn = { readonly url: string; close(): Promise<void> };

export async function startApiStandIn(o: { readonly delayMs?: number; readonly hang?: boolean } = {}): Promise<ApiStandIn> {
  const m = createApiMock({ offered: RELEASE_A, fields: "all" });
  const server = createServer((req, res) => {
    if (o.hang === true) {
      req.on("close", () => res.destroy());
      return;
    }
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers[k] = v;
    const answer = (): void => {
      m.fetch(`${API_BASE}${req.url ?? "/"}`, { headers, signal: AbortSignal.timeout(10_000) }).then(
        async (r) => {
          res.writeHead(r.status, { "content-type": r.headers.get("content-type") ?? "application/json" });
          res.end(JSON.stringify(await r.json()));
        },
        () => res.writeHead(404, { "content-type": "application/problem+json" }).end(JSON.stringify({ type: "about:blank", title: "not found", status: 404 })),
      );
    };
    if ((o.delayMs ?? 0) > 0) setTimeout(answer, o.delayMs).unref();
    else answer();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  server.unref();
  return {
    url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    close: () =>
      new Promise<void>((r) => {
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}
