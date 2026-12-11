/**
 * viafrei-api over HTTP for a harness that boots the BUILT shell (`VIAFREI_API_URL`): the unit suites' contract mock
 * (`test/api-mock.ts`: the recorded answers, the contract's examples, every proposed operation and field offered),
 * each answer `delayMs` late, or never (`hang`: the request is held until the client gives up; `hangOn`: only the
 * paths it matches), or a 500 for the paths `fail` matches, or a 200 whose body is not the operation's shape for the
 * paths `garble` matches. Loopback only.
 *
 * The suites' world (`api-world.ts`) answers the requests it keys with the digest fixture's values in the contract's
 * shape, inside the mock's frame; every other request gets the mock's answer.
 *
 * `hits` lists every request line it was asked (path and query), in order, so a suite can say what the shell read.
 * `spots` (#1171) plants the objects `POST /v1/spot` finds at their point (within ~50 m): a hit answers
 * `{ data: { kind, slug, label } }`, anything else 204; `spotBodies` keeps each body that endpoint was sent.
 * `equalData` (owner 2026-12-11): Köln's road messages, warnings, speed sites, stops, live answers and their freshness
 * as web 0.11.7's desktop cap suites measured them (`api-world-equal.ts`), for those suites alone.
 * `refreshAuth` (#1065) answers `POST /v1/refreshes` as viafrei-api does: 201 for a request carrying exactly that
 * `authorization`, 401 for any other (the site key is required); `refreshes` keeps each accepted body.
 */
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { API_BASE, PLACE_CARD_QUERIES, RELEASE_A, createApiMock } from "../test/api-mock.js";
import { worldAnswer } from "./api-world.js";
import { equalOver } from "./api-world-equal.js";
import { inGerman } from "./api-world-german.js";
import { setMotorwayScale } from "./api-world-motorway.js";
import { attributionOf, servedCredits, withRouteColours } from "./api-world-station.js";

/** An object the stand-in's `POST /v1/spot` finds at its point, and its page path under the language (`<kind>/<slug>`). */
export type StandInSpot = { readonly lat: number; readonly lon: number; readonly path: string; readonly label: string };

export type ApiStandIn = { readonly url: string; readonly hits: string[]; readonly spotBodies: string[]; readonly refreshes: string[]; close(): Promise<void> };

/** How near a position must be to a planted spot to find it, in degrees (~50 m). */
const SPOT_NEAR_DEG = 0.0005;

type Envelope = { data?: unknown; meta?: Record<string, unknown> };

/** The world's answer over the mock's body of a 200 to `path?q`: replaced, or merged where the world says so; null for its 404. */
function withWorld(body: Envelope, path: string, q: URLSearchParams): Envelope | null {
  const keyed = worldAnswer(path, q);
  if (keyed?.status === 404) return null;
  if (keyed === undefined) return body;
  const out: Envelope = { ...body };
  out.data = keyed.merge === true && typeof body.data === "object" && body.data !== null ? { ...(body.data as object), ...(keyed.data as object) } : keyed.data;
  if (keyed.page !== undefined && out.meta !== undefined) out.meta = { ...out.meta, page: keyed.page };
  if (keyed.meta !== undefined) out.meta = { ...out.meta, ...keyed.meta };
  if (keyed.credit !== undefined) {
    const had = (out.meta?.["attribution"] ?? []) as readonly Record<string, unknown>[];
    const add = (keyed.credit as readonly Record<string, unknown>[]).filter((a) => !had.some((b) => b["family"] === a["family"]));
    out.meta = { ...out.meta, attribution: [...had, ...add] };
  }
  return out;
}

/** The world's answer (`withWorld`), and under `equalData` the v0.11.7 harness's Köln over it (`api-world-equal.ts`). */
function answerOf(body: Envelope, path: string, q: URLSearchParams, equal: boolean): Envelope | null {
  const own = withWorld(body, path, q);
  return own === null || !equal ? own : equalOver(own, path, q, new Date());
}

/**
 * `listPlaceCards`: each answered card is the world's answer to the card's own query (`PLACE_CARD_QUERIES`, the
 * mock's), as the API builds the bundle from its own operations; the bundle credits every family its answered cards do.
 */
function bundleWithWorld(body: Envelope, q: URLSearchParams, equal: boolean): Envelope {
  if (typeof body.data !== "object" || body.data === null) return body;
  const cards: Record<string, unknown> = { ...(body.data as Record<string, unknown>) };
  const credits = new Map<string, unknown>();
  for (const [name, c] of Object.entries(cards)) {
    const ask = PLACE_CARD_QUERIES[name];
    const card = c as { readonly status: number; readonly answer: Envelope };
    if (ask === undefined || card.status !== 200) continue;
    const [path, params] = ask(q.get("at") ?? "", q.get("place") ?? "", q.get("city"));
    const include = RELEASE_B_INCLUDE[name];
    const more = RELEASE_B_CATEGORIES[name];
    const p0: Record<string, string> = include === undefined ? { ...params } : { ...params, include };
    if (more !== undefined) p0["categories"] = [p0["categories"] ?? "", more].filter((x) => x !== "").join(",");
    const own = answerOf(card.answer, path, new URLSearchParams(p0), equal);
    cards[name] = own === null ? { status: 404, answer: { type: "about:blank", title: "not found", status: 404 } } : { status: 200, answer: own };
    for (const a of (own?.meta?.["attribution"] ?? []) as readonly Record<string, unknown>[]) if (!credits.has(String(a["family"]))) credits.set(String(a["family"]), a);
  }
  return { ...body, data: cards, meta: { ...body.meta, attribution: [...credits.values()] } };
}

/**
 * Release B (viafrei-api release/b, `cards.go`): the bundle's road card asks the lorry networks, its parking card each
 * site's nearest charging site, its stops card each stop's step-free survey. The single operations' contract mock
 * (`PLACE_CARD_QUERIES`) is the released one; the stand-in's world answers the includes the API's next release adds.
 */
const RELEASE_B_INCLUDE: Readonly<Record<string, string>> = { roads: "lorry", parking: "nearest_charging", stops: "survey,facilities" };
/** Release B (96a85c80): the bundle's nearby carries the motorways' rows too (`listNearby` categories=motorways). */
const RELEASE_B_CATEGORIES: Readonly<Record<string, string>> = { nearby: "motorways" };

/**
 * A planted station spot is also a station of the catalogue and of `listStations` `q` (#1158, #1186 AC 3): the search
 * finds it by name with its point, as the API lists every railway station; the other answers are left as they are.
 */
function withSpots(body: Envelope, path: string, q: URLSearchParams, spots: readonly StandInSpot[]): Envelope {
  const stations = spots.filter((s) => s.path.startsWith("station/")).map((s) => ({ ...s, slug: s.path.slice("station/".length) }));
  if (stations.length === 0) return body;
  if (path === "/v1/catalogue/stations" && typeof body.data === "object" && body.data !== null) {
    const d = body.data as { items: readonly Record<string, unknown>[]; total: number };
    const add = stations.map((s) => ({ slug: s.slug, lastModified: null, name: s.label, town: null, category: 3, land: null, municipalityCode: null, sourceFamily: "db_stada", odblDatabases: [] }));
    const credited = ((body.meta?.["attribution"] ?? []) as readonly Record<string, unknown>[]).some((x) => x["family"] === "db_stada");
    return { ...body, data: { ...d, items: [...d.items, ...add], total: d.total + add.length }, ...(credited ? {} : { meta: { ...body.meta, attribution: [...((body.meta?.["attribution"] ?? []) as unknown[]), ...attributionOf({ sources: ["db_stada"] })] } }) };
  }
  const text = (q.get("q") ?? "").trim().toLowerCase();
  const named = stations.filter((s) => text !== "" && s.label.toLowerCase().startsWith(text));
  if (path === "/v1/stations" && named.length > 0)
    return {
      ...body,
      meta: { ...body.meta, attribution: attributionOf({ sources: ["db_stada"] }) },
      data: named.map((s) => ({ id: `stada:${s.slug}`, slug: s.slug, name: s.label, location: { lat: s.lat, lon: s.lon }, stopCode: null, eva: null, evaNumbers: [], districtCode: null, modes: ["rail"], distanceM: null, sourceFamily: "db_stada" })),
    };
  return body;
}

const bodyOf = (req: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c));
    req.on("end", () => resolve(Buffer.concat(parts).toString("utf8")));
    req.on("error", reject);
  });

/** GET /v1/germany/now with the named topics answered as a read that failed: `unavailable`, no figures, no sources. */
function withUnanswered(body: unknown, topics: readonly string[]): unknown {
  if (typeof body !== "object" || body === null) return body;
  const data = (body as { readonly data?: { readonly topics?: Record<string, Record<string, unknown>> } }).data;
  if (data?.topics === undefined) return body;
  const all = { ...data.topics };
  for (const k of topics) {
    const t = all[k];
    if (t === undefined) continue;
    const rest: Record<string, unknown> = { ...t };
    delete rest["figures"];
    all[k] = { ...rest, outcome: "unavailable", sources: [] };
  }
  return { ...body, data: { ...data, topics: all } };
}

/** The road reads (#1027): the road catalogue and each road's situations, both answered with nothing (`empty`) or a 503 (`down`). */
const ROAD_READ = /^\/v1\/(catalogue\/roads|roads\/[^/]+\/situations)$/u;

export async function startApiStandIn(o: { readonly delayMs?: number; readonly hang?: boolean; readonly spots?: readonly StandInSpot[]; readonly refreshAuth?: string; readonly roads?: "empty" | "down"; readonly scale?: "e2e" | "production"; readonly fail?: RegExp; readonly hangOn?: RegExp; readonly garble?: RegExp; readonly releaseB?: boolean; readonly nowUnanswered?: readonly string[]; readonly equalData?: boolean } = {}): Promise<ApiStandIn> {
  // the world's size: production's heaviest motorway pages (#1061, #1064), or the e2e scale every other suite reads
  setMotorwayScale(o.scale === "production");
  const m = createApiMock({ offered: RELEASE_A, fields: "all" });
  const hits: string[] = [];
  const spotBodies: string[] = [];
  const refreshes: string[] = [];
  const server = createServer((req, res) => {
    hits.push(req.url ?? "/");
    const pathname = (req.url ?? "/").split("?")[0] ?? "/";
    if (o.hang === true || o.hangOn?.test(pathname) === true) {
      req.on("close", () => res.destroy());
      return;
    }
    if (o.fail?.test(pathname) === true) {
      res.writeHead(500, { "content-type": "application/problem+json" }).end(JSON.stringify({ type: "about:blank", title: "internal error", status: 500 }));
      return;
    }
    if (o.garble?.test(pathname) === true) {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: "not a tile", meta: { attribution: [] } }));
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
    if (req.method === "POST" && (req.url ?? "").split("?")[0] === "/v1/refreshes" && o.refreshAuth !== undefined) {
      if (req.headers.authorization !== o.refreshAuth) {
        res.writeHead(401, { "content-type": "application/problem+json" }).end(JSON.stringify({ title: "Unauthorized", status: 401 }));
        return;
      }
      void bodyOf(req).then((text) => {
        refreshes.push(text);
        const at = new Date().toISOString();
        res.writeHead(201, { "content-type": "application/json" }).end(JSON.stringify({ data: { id: String(refreshes.length), source: "fuel-prices-de", state: "refreshed", createdAt: at, settledAt: at, reason: null, reused: false, queue: null } }));
      });
      return;
    }
    const roadRead = ROAD_READ.test((req.url ?? "").split("?")[0] ?? "");
    if (roadRead && o.roads === "down") {
      res.writeHead(503, { "content-type": "application/problem+json", "retry-after": "60" }).end(JSON.stringify({ type: "about:blank", title: "unavailable", status: 503 }));
      return;
    }
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers[k] = v;
    const answer = (): void => {
      m.fetch(`${API_BASE}${req.url ?? "/"}`, { headers, signal: AbortSignal.timeout(10_000) }).then(
        async (r) => {
          const mocked = (await r.json()) as Envelope;
          const url = new URL(req.url ?? "/", API_BASE);
          const world = r.status !== 200 ? mocked : url.pathname === "/v1/place-cards" ? bundleWithWorld(mocked, url.searchParams, o.equalData === true) : answerOf(mocked, url.pathname, url.searchParams, o.equalData === true);
          const spotted0 = world === null || r.status !== 200 ? world : withSpots(world, url.pathname, url.searchParams, o.spots ?? []);
          // `releaseB`: the API's next release (96a85c80), each departure row with its route's colours
          const spotted = spotted0 === null || o.releaseB !== true ? spotted0 : { ...spotted0, data: withRouteColours(spotted0.data) };
          // `roads: "empty"`: the API holds no road — an empty catalogue, and every road's situations an empty list
          const body = spotted === null || !roadRead || o.roads !== "empty" || typeof spotted.data !== "object" || spotted.data === null ? spotted : { ...spotted, data: { ...(spotted.data as object), items: [], ...("total" in (spotted.data as object) ? { total: 0 } : {}) } };
          if (body === null) {
            res.writeHead(404, { "content-type": "application/problem+json" }).end(JSON.stringify({ type: "about:blank", title: "not found", status: 404 }));
            return;
          }
          // the contract's examples credit with a stand-in licence address; the API serves its register's (`servedCredits`)
          const credits = body.meta?.["attribution"];
          const credited = Array.isArray(credits) ? { ...body, meta: { ...body.meta, attribution: servedCredits(credits) } } : body;
          // a German read: the API's own notes in German, as the contract's `lang` says (the recordings are English)
          const german = url.searchParams.get("lang") === "de" ? inGerman(credited) : credited;
          // `nowUnanswered`: the home's topics the API could not read this time (a failed read: `unavailable`, no figures)
          const served = pathname === "/v1/germany/now" && o.nowUnanswered !== undefined ? withUnanswered(german, o.nowUnanswered) : german;
          res.writeHead(r.status, { "content-type": r.headers.get("content-type") ?? "application/json" });
          res.end(JSON.stringify(served));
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
    refreshes,
    close: () =>
      new Promise<void>((r) => {
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}
