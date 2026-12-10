/**
 * viafrei-api over HTTP for a harness that boots the BUILT shell (`VIAFREI_API_URL`): the unit suites' contract mock
 * (`test/api-mock.ts`: the recorded answers, the contract's examples, every proposed operation and field offered),
 * each answer `delayMs` late, or never (`hang`: the request is held until the client gives up). Loopback only.
 *
 * The suites' world (`api-world.ts`) answers the requests it keys with the digest fixture's values in the contract's
 * shape, inside the mock's frame; every other request gets the mock's answer.
 *
 * `hits` lists every request line it was asked (path and query), in order, so a suite can say what the shell read.
 * `spots` (#1171) plants the objects `POST /v1/spot` finds at their point (within ~50 m): a hit answers
 * `{ data: { kind, slug, label } }`, anything else 204; `spotBodies` keeps each body that endpoint was sent.
 */
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { API_BASE, RELEASE_A, createApiMock } from "../test/api-mock.js";
import { worldAnswer } from "./api-world.js";

/** An object the stand-in's `POST /v1/spot` finds at its point, and its page path under the language (`<kind>/<slug>`). */
export type StandInSpot = { readonly lat: number; readonly lon: number; readonly path: string; readonly label: string };

export type ApiStandIn = { readonly url: string; readonly hits: string[]; readonly spotBodies: string[]; close(): Promise<void> };

/** How near a position must be to a planted spot to find it, in degrees (~50 m). */
const SPOT_NEAR_DEG = 0.0005;

const bodyOf = (req: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c));
    req.on("end", () => resolve(Buffer.concat(parts).toString("utf8")));
    req.on("error", reject);
  });

export async function startApiStandIn(o: { readonly delayMs?: number; readonly hang?: boolean; readonly spots?: readonly StandInSpot[] } = {}): Promise<ApiStandIn> {
  const m = createApiMock({ offered: RELEASE_A, fields: "all" });
  const hits: string[] = [];
  const spotBodies: string[] = [];
  const server = createServer((req, res) => {
    hits.push(req.url ?? "/");
    if (o.hang === true) {
      req.on("close", () => res.destroy());
      return;
    }
    if (req.method === "POST" && (req.url ?? "").split("?")[0] === "/v1/spot") {
      void bodyOf(req).then((text) => {
        spotBodies.push(text);
        const b = JSON.parse(text) as { lat: number; lon: number };
        const hit = (o.spots ?? []).find((s) => Math.abs(s.lat - b.lat) < SPOT_NEAR_DEG && Math.abs(s.lon - b.lon) < SPOT_NEAR_DEG);
        if (hit === undefined) {
          res.writeHead(204).end();
          return;
        }
        const [kind, slug] = hit.path.split("/");
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: { kind, slug, label: hit.label } }));
      });
      return;
    }
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers[k] = v;
    const answer = (): void => {
      m.fetch(`${API_BASE}${req.url ?? "/"}`, { headers, signal: AbortSignal.timeout(10_000) }).then(
        async (r) => {
          const body = (await r.json()) as { data?: unknown; meta?: Record<string, unknown> };
          const url = new URL(req.url ?? "/", API_BASE);
          const keyed = r.status === 200 ? worldAnswer(url.pathname, url.searchParams) : undefined;
          if (keyed?.status === 404) {
            res.writeHead(404, { "content-type": "application/problem+json" }).end(JSON.stringify({ type: "about:blank", title: "not found", status: 404 }));
            return;
          }
          if (keyed !== undefined) {
            body.data = keyed.data;
            if (keyed.page !== undefined && body.meta !== undefined) body.meta["page"] = keyed.page;
            if (keyed.meta !== undefined) body.meta = { ...body.meta, ...keyed.meta };
          }
          res.writeHead(r.status, { "content-type": r.headers.get("content-type") ?? "application/json" });
          res.end(JSON.stringify(body));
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
    hits,
    spotBodies,
    close: () =>
      new Promise<void>((r) => {
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}
