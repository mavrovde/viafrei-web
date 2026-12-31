/**
 * viafrei-api as the site's tests see it (viafrei-web#13): every operation of the contract
 * (`fixtures/api-openapi.json`, viafrei-api's own document) and of the site's proposals (`fixtures/api-proposed.json`,
 * each marked `x-proposed`). An operation answers its RECORDED production answer (`fixtures/api-snapshots/`, read-only
 * recordings of the production API, their request and date in `RECORDED.json`) and, where none was recorded, its
 * synthetic answer from `fixtures/api-unrecorded.json` (an operation the contract took from the proposals after the
 * recording), else its contract's first 200 example (synthetic; every proposed operation's are).
 *
 * The rules are the API's own, so a page that asks for something the API does not offer fails its test:
 *  - a request no operation matches is recorded in `unhandled` and answered with a thrown error; the site's client
 *    swallows a failed read into its error state, so `assertClean()` (every test's `afterEach`) is what makes it red;
 *  - a query parameter the operation does not declare, or one sent empty, is answered 400 as the API's parameter check
 *    answers it, and recorded in `refused`;
 *  - a proposed operation is answered 404, as today's API answers it, unless the test lists it in `offered`.
 *
 * It is a fetch the client takes (`ApiFetch`), not a network interceptor: the client and the cache already take one,
 * and the site needs no new dependency for it. A test overrides one operation only for its special case.
 */
import { NEW_PLACE_CARDS } from "../src/api/place-cards.js";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import type { ApiFetch, ApiResponse } from "../src/api/client.js";

export const API_BASE = "http://api.test";

type Param = { readonly name?: string; readonly in?: string; readonly $ref?: string; readonly schema?: { readonly type?: string; readonly enum?: readonly unknown[]; readonly items?: { readonly enum?: readonly unknown[] } } };
type Content = { readonly example?: unknown; readonly examples?: Readonly<Record<string, { readonly value: unknown }>> };
type OpDoc = { readonly operationId?: string; readonly parameters?: readonly Param[]; readonly responses?: Readonly<Record<string, { readonly content?: Readonly<Record<string, Content>> }>>; readonly "x-proposed"?: boolean };
type Doc = {
  readonly info?: { readonly version?: string };
  readonly components?: { readonly parameters?: Readonly<Record<string, Param>>; readonly schemas?: Readonly<Record<string, unknown>> };
  readonly paths: Readonly<Record<string, Readonly<Record<string, OpDoc | readonly Param[]>>>>;
};

const read = (name: string): Doc => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8")) as Doc;
/** The API's own document (`api/openapi.json`), at the commit `src/generated/api-operations.ts` names. */
export const RELEASED: Doc = read("api-openapi.json");
/** The site's proposals: operations and fields no released API has yet. */
export const PROPOSED: Doc = read("api-proposed.json");
/** The contract the mock answers: the released document with the proposals merged in. */
export const SPEC: Doc = {
  ...RELEASED,
  paths: { ...RELEASED.paths, ...PROPOSED.paths },
  components: { ...RELEASED.components, schemas: { ...RELEASED.components?.schemas, ...PROPOSED.components?.schemas } },
};

/** The recordings' frame: when, from which API version, and the request each answer was recorded for. */
export type Recorded = { readonly recordedAt: string; readonly apiVersion: string; readonly contractVersion: string; readonly requests: Readonly<Record<string, string>>; readonly notRecorded: Readonly<Record<string, string>>; /** The operations recorded later than the frame, each with its own instant and API version (scripts/api-snapshots-record.ts). */ readonly operations?: Readonly<Record<string, { readonly recordedAt: string; readonly apiVersion: string; readonly recorderVersion: number }>> };
export const RECORDED: Recorded = JSON.parse(readFileSync(new URL("./fixtures/api-snapshots/RECORDED.json", import.meta.url), "utf8")) as Recorded;
const snapshots = new Map<string, unknown>();
/** The recorded production answer of an operation, deep-copied; undefined when none was recorded. */
export function snapshotOf<T = { data: unknown; meta: Record<string, unknown> }>(id: string): T | undefined {
  if (!(id in RECORDED.requests)) return undefined;
  if (!snapshots.has(id)) {
    const file = new URL(`./fixtures/api-snapshots/${id}.json`, import.meta.url);
    if (!existsSync(file)) throw new Error(`api mock: RECORDED.json names ${id}, but its answer is missing`);
    snapshots.set(id, JSON.parse(readFileSync(file, "utf8")));
  }
  return structuredClone(snapshots.get(id)) as T;
}

/** A field's SYNTHETIC example: its value by the row's `by` property; `otherwise` for any other row, or no field there when absent. */
type FieldExample = { readonly summary: string; readonly operationId: string; readonly rows: "data" | "data.stops" | "data.punctuality" | "data.window"; readonly by: string; readonly values: Readonly<Record<string, unknown>>; readonly otherwise?: unknown };

/** The rows a proposed field's example names: `data` itself, or a list inside it (`data.stops`); an object there is one row; none otherwise. */
export function rowsOf(body: unknown, rows: FieldExample["rows"]): Record<string, unknown>[] {
  let v: unknown = body;
  for (const k of rows.split(".")) v = typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>)[k] : undefined;
  if (Array.isArray(v)) return v as Record<string, unknown>[];
  return typeof v === "object" && v !== null ? [v as Record<string, unknown>] : [];
}
type ProposedField = { readonly description: string; readonly "x-example"?: FieldExample };
/** The fields the site proposes for released schemas (`x-proposed-fields`), each with its marked SYNTHETIC example where one is given. */
export const PROPOSED_FIELDS = ((PROPOSED as unknown as { "x-proposed-fields"?: Readonly<Record<string, ProposedField>> })["x-proposed-fields"] ?? {}) as Readonly<Record<string, ProposedField>>;

/**
 * What the contract serves that the recorded answers predate (`fixtures/api-unrecorded.json`): the synthetic answers
 * of operations it took from the proposals, and the fields it declares that the recorded rows lack, each with its
 * synthetic example. Each entry leaves once the answers are recorded again.
 */
export const UNRECORDED = JSON.parse(readFileSync(new URL("./fixtures/api-unrecorded.json", import.meta.url), "utf8")) as {
  readonly answers: Readonly<Record<string, Readonly<Record<string, { readonly summary: string; readonly value: unknown }>>>>;
  readonly fields: Readonly<Record<string, ProposedField>>;
  /** By `<operationId>.<path parameter>`: a stable key the contract takes that the recordings were not asked with, and its synthetic answer. */
  readonly keys: Readonly<Record<string, { readonly description: string; readonly "x-example": unknown }>>;
};
/** The fields a test may add to the recorded rows: the proposed ones and the contract's unrecorded ones. */
export const ADDED_FIELDS: Readonly<Record<string, ProposedField>> = { ...PROPOSED_FIELDS, ...UNRECORDED.fields };

/**
 * An answer as the API gives it with the added fields (`ADDED_FIELDS`: proposed, or served after the recording): each
 * row (`data`, or the list the example's `rows` names inside it) gets each such field of that operation (all, or only
 * `keys`) from the field's example, keyed by the row's `by` property, its `otherwise` for a row the example does not
 * name (none when the example has no `otherwise`). The recorded rows stay as recorded; only those fields are added.
 */
export function withAddedFields<T>(operationId: string, body: T, keys?: readonly string[]): T {
  for (const [k, f] of Object.entries(ADDED_FIELDS)) {
    const ex = f["x-example"];
    if (ex === undefined || ex.operationId !== operationId || (keys !== undefined && !keys.includes(k))) continue;
    const field = k.split(".").pop() ?? "";
    for (const row of rowsOf(body, ex.rows)) {
      const key = String(row[ex.by]);
      if (Object.hasOwn(ex.values, key)) row[field] = structuredClone(ex.values[key]);
      else if (Object.hasOwn(ex, "otherwise")) row[field] = structuredClone(ex.otherwise);
    }
  }
  return body;
}

/**
 * `proposedQuery`: the query parameters the site proposes for a released operation (`x-proposed-parameters`), part of
 * `query`; today's API answers one 400 unless a test offers it (`offered: ["<operationId>.<name>"]`).
 */
export type MockOp = { readonly operationId: string; readonly path: string; readonly query: readonly string[]; readonly proposedQuery: readonly string[]; readonly examples: Readonly<Record<string, unknown>>; readonly proposed: boolean; readonly enums: Readonly<Record<string, { readonly values: readonly string[]; readonly list: boolean }>> };

/** The proposed query parameters by operation id (`x-proposed-parameters`, `<operationId>.<name>`). */
const PROPOSED_PARAMS: Readonly<Record<string, readonly string[]>> = Object.keys((PROPOSED as unknown as { "x-proposed-parameters"?: Readonly<Record<string, unknown>> })["x-proposed-parameters"] ?? {}).reduce<Record<string, string[]>>((acc, k) => {
  const [id = "", name = ""] = k.split(".");
  (acc[id] ??= []).push(name);
  return acc;
}, {});

/**
 * Release A's changes to parameters released operations already declare (`x-proposed-changes`, `<operationId>.<name>`):
 * a wider enum (`values`, the 22 site languages on the message operations) or other bounds. The mock answers the
 * released bounds unless a test offers `<operationId>.<name>`.
 */
export const PROPOSED_CHANGES = ((PROPOSED as unknown as { "x-proposed-changes"?: Readonly<Record<string, { readonly values?: readonly string[] }>> })["x-proposed-changes"] ?? {}) as Readonly<Record<string, { readonly values?: readonly string[]; readonly description: string }>>;

/**
 * Everything Release A proposes (owner 2026-12-10: the site reads no digest route), as `offered` entries: the proposed
 * operations marked `x-release: "A"`, the proposed parameters and the parameter changes. A test of a page that
 * renders from Release A offers these (`createApiMock({ offered: RELEASE_A, fields: "all" })`).
 */
export const RELEASE_A: readonly string[] = [
  ...Object.values(PROPOSED.paths).flatMap((item) => {
    const op = item["get"] as (OpDoc & { readonly "x-release"?: string }) | undefined;
    return op?.operationId !== undefined && op["x-release"] === "A" ? [op.operationId] : [];
  }),
  ...Object.keys((PROPOSED as unknown as { "x-proposed-parameters"?: Readonly<Record<string, unknown>> })["x-proposed-parameters"] ?? {}),
  ...Object.keys(PROPOSED_CHANGES),
];

/**
 * The language parameter's widening (Release A: every message read takes the site's 22 languages). The site passes
 * its page's language to every read since the move off the digest, so every mock serves it — a test of the narrower
 * contract offers nothing else of Release A, and keeps its own `offered` list for the rest.
 */
export const RELEASE_A_LANGS: readonly string[] = Object.keys(PROPOSED_CHANGES).filter((k) => k.endsWith(".lang"));

const resolve = (p: Param): Param => (p.$ref === undefined ? p : (SPEC.components?.parameters?.[p.$ref.split("/").pop() ?? ""] ?? p));

/** Every GET operation of the contract, with its declared query parameters and its 200 examples by name (its unrecorded synthetic answers where it has some). */
export const OPS: readonly MockOp[] = Object.entries(SPEC.paths).flatMap(([path, item]) => {
  const op = item["get"] as OpDoc | undefined;
  if (op?.operationId === undefined) return [];
  const shared = (item["parameters"] ?? []) as readonly Param[];
  const params = [...shared, ...(op.parameters ?? [])].map(resolve).filter((p) => p.in === "query");
  const query = params.map((p) => p.name ?? "");
  // the values a query parameter's schema enumerates (a list's items, comma-separated as explode: false sends them)
  const enums = Object.fromEntries(
    params.flatMap((p) => {
      const list = p.schema?.type === "array";
      const values = (list ? p.schema?.items?.enum : p.schema?.enum)?.map(String);
      return values === undefined || p.name === undefined ? [] : [[p.name, { values, list }]];
    }),
  );
  const content = op.responses?.["200"]?.content?.["application/json"];
  const unrecorded = UNRECORDED.answers[op.operationId];
  const examples =
    unrecorded !== undefined
      ? Object.fromEntries(Object.entries(unrecorded).map(([k, v]) => [k, v.value]))
      : content?.example !== undefined
        ? { example: content.example }
        : Object.fromEntries(Object.entries(content?.examples ?? {}).map(([k, v]) => [k, v.value]));
  const proposedQuery = (PROPOSED_PARAMS[op.operationId] ?? []).filter((n) => !query.includes(n));
  return [{ operationId: op.operationId, path, query: [...query, ...proposedQuery], proposedQuery, examples, proposed: op["x-proposed"] === true, enums }];
});

export function opById(id: string): MockOp {
  const op = OPS.find((o) => o.operationId === id);
  if (op === undefined) throw new Error(`api mock: no operation ${id} in the contract`);
  return op;
}

/** One example of an operation (its unrecorded synthetic answer where it has one), deep-copied so a test may change it (its first when `name` is not given). */
export function exampleOf<T = { data: unknown; meta: Record<string, unknown> }>(id: string, name?: string): T {
  const ex = opById(id).examples;
  const v = name === undefined ? Object.values(ex)[0] : ex[name];
  if (v === undefined) throw new Error(`api mock: ${id} has no example ${name ?? "at all"}`);
  return structuredClone(v) as T;
}

/** What a motorway's page reads beside its conditions, each answered and with nothing in it: the messages of the police and the Länder, and the weather warnings. */
export const NOTHING_BESIDE: Readonly<Record<string, () => MockReply>> = {
  listMotorwayAlong: () => {
    const x = exampleOf<{ data: Record<string, unknown> }>("listMotorwayAlong");
    return { status: 200, body: { ...x, data: { ...x.data, messages: { outcome: "empty", items: [], policeSight: [], toldByLand: 0, truncated: false } } } };
  },
  listMotorwayWeatherWarnings: () => {
    const x = exampleOf<{ data: Record<string, unknown> }>("listMotorwayWeatherWarnings");
    return { status: 200, body: { ...x, data: { ...x.data, warnings: [] } } };
  },
};

const matcher = (path: string): RegExp => new RegExp(`^${path.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{[^}]+\}/g, "[^/]+")}$`);
const MATCHERS = OPS.map((o) => ({ op: o, re: matcher(o.path) }))
  // a literal segment before a parameter: /v1/places/coverage before /v1/places/{placeId}
  .sort((a, b) => (a.op.path.match(/\{/g)?.length ?? 0) - (b.op.path.match(/\{/g)?.length ?? 0));

/**
 * The query each card of `listPlaceCards` asks its own operation (the contract's `PlaceCardsData` descriptions), as
 * `[path, params]` for the bundle's `at`, `place` and `city`.
 */
export const PLACE_CARD_QUERIES: Readonly<Record<string, (at: string, place: string, city: string | null) => readonly [string, Readonly<Record<string, string>>]>> = {
  // the bundle names the town to the road read, as the page's own read names its place (viafrei-api 2.10.2-53)
  roads: (at, _place, city) => ["/v1/road-conditions", { at, radius_m: "5000", limit: "20", horizon_days: "1", ...(city === null ? {} : { place: city }) }],
  weather: (at) => ["/v1/weather-risk", { at }],
  parking: (at) => ["/v1/parking-options", { at, radius_m: "5000", limit: "20" }],
  lorryParks: (at) => ["/v1/parking-options", { at, radius_m: "15000", limit: "3", kind: "truck" }],
  restAreas: (at) => ["/v1/parking-options", { at, radius_m: "15000", limit: "3", kind: "rest_area" }],
  charging: (at) => ["/v1/charging-options", { at, radius_m: "5000", limit: "5" }],
  nearby: (at) => ["/v1/nearby", { at, radius_m: "15000", categories: "junction,groceries,health,money,food,lodging,garage,police,toilets" }],
  stops: (at) => ["/v1/stop-boards", { at, radius_m: "5000" }],
  speed: (at) => ["/v1/speed-cameras", { at, radius_m: "5000", limit: "50" }],
  bays: (at) => ["/v1/parking-bays", { at, kind: "disabled", radius_m: "1000", limit: "3" }],
  rules: (at, _place, city) => ["/v1/driving-rules", { topic: "lez", at, ...(city === null ? {} : { city }) }],
  neighbours: (_at, place) => [`/v1/places/${encodeURIComponent(place)}/neighbours`, {}],
};

/**
 * The cards the contract's `PlaceCardsData` names; each has its query above, or the mock is broken. The mock is an API that
 * does not offer the `NEW_PLACE_CARDS`: a test puts its own in.
 */
const PLACE_CARD_NAMES: readonly string[] = Object.keys((SPEC.components?.schemas?.["PlaceCardsData"] as { readonly properties?: Readonly<Record<string, unknown>> } | undefined)?.properties ?? {});
/** What `PlaceCardsData` holds beside its cards: the texts of the cards in the language asked, which the site does not read. */
const NO_CARD: ReadonlySet<string> = new Set(["cardTexts"]);
for (const name of PLACE_CARD_NAMES) if (!NO_CARD.has(name) && !(NEW_PLACE_CARDS as readonly string[]).includes(name) && PLACE_CARD_QUERIES[name] === undefined) throw new Error(`api mock: no query for listPlaceCards' card ${name}`);

export type MockReply = { readonly status: number; readonly body: unknown; readonly headers?: Readonly<Record<string, string>> };
export type MockCall = { readonly operationId: string; readonly url: URL; readonly headers: Readonly<Record<string, string>> };

export type ApiMock = {
  readonly fetch: ApiFetch;
  readonly calls: MockCall[];
  readonly unhandled: string[];
  readonly refused: string[];
  /** Fails when a request matched no operation or carried a parameter the operation does not declare. */
  readonly assertClean: () => void;
};

const reply = (r: MockReply): ApiResponse => {
  const headers: Record<string, string> = { "content-type": r.status >= 400 ? "application/problem+json" : "application/json", ...r.headers };
  return { status: r.status, headers: { get: (n: string) => headers[n.toLowerCase()] ?? null }, json: () => Promise.resolve(structuredClone(r.body)) };
};

export const problem = (status: number, code: string, detail = code): MockReply => ({
  status,
  body: { type: `https://api.viafrei.de/problems/${code}`, title: code, status, detail, code, retryable: status === 429 || status >= 500 },
});

/**
 * `listMotorwayAlong` asked for some parts (`needs`): every other part is null, as the API answers it, and a source that
 * only those name is not credited.
 */
export function partsAsked<T>(body: T, needs: string | null): T {
  const b = body as { readonly data?: Readonly<Record<string, unknown>>; readonly meta?: { readonly attribution?: readonly { readonly family: string }[] } } | undefined;
  if (needs === null || b?.data === undefined) return body;
  const asked = new Set(needs.split(",").map((k) => k.replace(/_(\w)/gu, (_, c: string) => c.toUpperCase())));
  const [kept, left] = [true, false].map((want) => Object.entries(b.data ?? {}).filter(([k]) => asked.has(k) === want)) as [[string, unknown][], [string, unknown][]];
  const names = (parts: readonly [string, unknown][], family: string): boolean => JSON.stringify(parts).includes(`"${family}"`);
  const attribution = b.meta?.attribution?.filter((a) => names(kept, a.family) || !names(left, a.family));
  return { ...b, data: Object.fromEntries([...kept, ...left.map(([k]) => [k, null])]), ...(b.meta === undefined ? {} : { meta: { ...b.meta, ...(attribution === undefined ? {} : { attribution }) } }) } as T;
}

/** `listStopBoards` asked with `stop_key`: the one stop that holds the key (`pageKeys`) in place of the list, as the API answers it. */
const keyedStop = (r: MockReply, key: string | null): MockReply => {
  const body = r.body as { readonly data?: { readonly stops?: readonly { readonly pageKeys?: readonly string[] }[] } } | undefined;
  if (key === null || body?.data?.stops === undefined) return r;
  return { ...r, body: { ...body, data: { ...body.data, stops: body.data.stops.filter((s) => s.pageKeys?.includes(key) === true).slice(0, 1) } } };
};

/**
 * A mock API. `offered`: the proposed operations this API serves (none, as today's), and its proposed parameters as
 * `<operationId>.<name>`. `fields`: the proposed fields of
 * released operations it carries, proposed or served after the recording (`withAddedFields`; none, as recorded, or `"all"`). `respond`: a test's own answer
 * for one operation, by id; it runs after the parameter check, as the API's own handler would.
 */
export function createApiMock(given: { readonly offered?: readonly string[]; readonly fields?: readonly string[] | "all"; readonly respond?: Readonly<Record<string, (url: URL) => MockReply>> } = {}): ApiMock {
  const o = { ...given, offered: [...(given.offered ?? []), ...RELEASE_A_LANGS] };
  const calls: MockCall[] = [];
  const unhandled: string[] = [];
  const refused: string[] = [];
  const fetchImpl: ApiFetch = (raw, init) => {
    const url = new URL(raw);
    const hit = url.origin === API_BASE ? MATCHERS.find((m) => m.re.test(url.pathname)) : undefined;
    if (hit === undefined) {
      unhandled.push(raw);
      return Promise.reject(new Error(`api mock: no operation answers GET ${raw}`));
    }
    calls.push({ operationId: hit.op.operationId, url, headers: init.headers });
    return answerOf(hit.op, url).then(reply);
  };
  // `listPlaceCards`, as the API builds it: each card is what its own operation answers the card's query (the same
  // fixture, the same `respond` override, the same parameter check), status and body; its cards are no calls of their
  // own. A city outside 2 to 60 characters refuses the whole request (400 invalid-parameter, no card). Otherwise a
  // 200: max-age=60 while no card failed for a passing cause, at most 15 s (`cache.cards_failed_max_age`'s default)
  // while one did (a 5xx, 429 or 408); a card refused for good (another 4xx) keeps 60. no-store when every card failed
  // or an answered card has no validator (a reply whose `etag` header is ""; else its validator is its `etag` header,
  // or its body's hash). The ETag stands for every card's own validator and each failed card's status; meta.attribution
  // every family the answered cards credit, once. A card the contract does not name, or a card query its operation
  // does not declare, is a broken mock: it throws.
  const bundleOf = async (url: URL): Promise<MockReply> => {
    const q = url.searchParams;
    const at = q.get("at") ?? "";
    const place = q.get("place");
    const city = q.get("city");
    if (city !== null && ([...city].length < 2 || [...city].length > 60)) {
      refused.push("listPlaceCards: city");
      return { status: 400, body: { type: "https://api.viafrei.de/problems/invalid-parameter", title: "Invalid parameter", status: 400, errors: [{ parameter: "query.city", code: "invalid" }] } };
    }
    const cards: Record<string, { readonly status: number; readonly answer: unknown }> = {};
    const tags: string[] = [];
    let unversioned = false;
    for (const [card, ask] of Object.entries(PLACE_CARD_QUERIES)) {
      if (!PLACE_CARD_NAMES.includes(card)) throw new Error(`api mock: listPlaceCards names no card ${card}`);
      if (card === "neighbours" && place === null) continue;
      const [path, params] = ask(at, place ?? "", city);
      const single = new URL(`${API_BASE}${path}`);
      for (const [k, v] of Object.entries(params)) single.searchParams.set(k, v);
      const op = MATCHERS.find((m) => m.re.test(single.pathname))?.op;
      if (op === undefined) throw new Error(`api mock: card ${card} asks ${path}, which no operation answers`);
      // a card reads in the bundle's language where its operation takes it (Release A's 22 for message reads), else in
      // the API's own two (German for German, English otherwise), as the site's own card-by-card read asks it
      const lang = q.get("lang");
      if (lang !== null) single.searchParams.set("lang", PROPOSED_CHANGES[`${op.operationId}.lang`] !== undefined || lang === "de" || lang === "en" ? lang : "en");
      const unknown = [...single.searchParams.keys()].filter((k) => !op.query.includes(k));
      if (unknown.length > 0) throw new Error(`api mock: card ${card} asks ${op.operationId} with ${unknown.join(", ")}, which it does not declare`);
      const r = await answerOf(op, single);
      cards[card] = { status: r.status, answer: r.body };
      if (r.status === 200) {
        const etag = r.headers?.["etag"] ?? createHash("sha256").update(JSON.stringify(r.body)).digest("hex").slice(0, 16);
        if (etag === "") unversioned = true;
        tags.push(`${card}=${etag}`);
      } else tags.push(`${card}:${r.status}`);
    }
    const statuses = Object.values(cards).map((c) => c.status);
    const passing = statuses.some((s) => s >= 500 || s === 429 || s === 408);
    const cacheControl = unversioned || statuses.every((s) => s !== 200) ? "no-store" : passing ? "private, max-age=15" : "private, max-age=60";
    const etag = `"${createHash("sha256").update(tags.join(";")).digest("hex").slice(0, 32)}"`;
    // meta.attribution: every family an answered card credits in its own meta.attribution, once, in the order of the
    // cards and of each card's list (the API's cardsAttribution); a failed card credits nothing
    const seen = new Set<string>();
    const attribution: unknown[] = [];
    for (const c of Object.values(cards)) {
      if (c.status !== 200) continue;
      const credits = (c.answer as { readonly meta?: { readonly attribution?: readonly { readonly family?: string }[] } } | null)?.meta?.attribution ?? [];
      for (const a of credits) {
        if (a.family === undefined || seen.has(a.family)) continue;
        seen.add(a.family);
        attribution.push(a);
      }
    }
    const meta = { requestId: "mock-request", generatedAt: new Date(0).toISOString(), language: q.get("lang") ?? "de", attribution };
    return { status: 200, body: { data: cards, meta, links: { self: `${API_BASE}${url.pathname}` } }, headers: { "cache-control": cacheControl, etag } };
  };
  const answerOf = async (op: MockOp, url: URL): Promise<MockReply> => {
    const r = await wholeAnswerOf(op, url);
    return op.operationId === "listMotorwayAlong" && r.status === 200 ? { ...r, body: partsAsked(r.body, url.searchParams.get("needs")) } : r;
  };
  const wholeAnswerOf = (op: MockOp, url: URL): Promise<MockReply> => {
    const keys = [...new Set(url.searchParams.keys())];
    // lesson §345, a fake refuses what it does not know: a value outside the contract's enum is answered 400, as the API's check answers it
    const outside = (k: string): boolean => {
      const changed = (o.offered ?? []).includes(`${op.operationId}.${k}`) ? PROPOSED_CHANGES[`${op.operationId}.${k}`]?.values : undefined;
      const e = changed === undefined ? op.enums[k] : { values: changed, list: false };
      return e !== undefined && url.searchParams.getAll(k).some((v) => (e.list ? v.split(",") : [v]).some((x) => x !== "" && !e.values.includes(x)));
    };
    const bad = [...keys.filter((k) => !op.query.includes(k)), ...keys.filter((k) => url.searchParams.getAll(k).some((v) => v === "")), ...keys.filter(outside)];
    if (bad.length > 0) {
      refused.push(`${op.operationId}: ${bad.join(", ")}`);
      return Promise.resolve({ status: 400, body: { type: "https://api.viafrei.de/problems/invalid-parameter", title: "Invalid parameter", status: 400, errors: bad.map((n) => ({ parameter: `query.${n}`, code: "invalid" })) } });
    }
    // a proposed parameter: today's API refuses it as undeclared, which the page reads as its error state; not a breach
    const notYet = keys.filter((k) => op.proposedQuery.includes(k) && !(o.offered ?? []).includes(`${op.operationId}.${k}`));
    if (notYet.length > 0) return Promise.resolve({ status: 400, body: { type: "https://api.viafrei.de/problems/invalid-parameter", title: "Invalid parameter", status: 400, errors: notYet.map((n) => ({ parameter: `query.${n}`, code: "invalid" })) } });
    const stopKey = op.operationId === "listStopBoards" ? url.searchParams.get("stop_key") : null;
    const own = o.respond?.[op.operationId];
    if (own !== undefined) return Promise.resolve(keyedStop(own(url), stopKey));
    if (op.operationId === "listPlaceCards") return bundleOf(url);
    if (op.proposed && !(o.offered ?? []).includes(op.operationId)) return Promise.resolve({ status: 404, body: { type: "about:blank", status: 404, title: "Not Found", detail: `no operation at ${url.pathname}` } });
    const recorded = snapshotOf<unknown>(op.operationId);
    const body = recorded === undefined ? Object.values(op.examples)[0] : o.fields === undefined ? recorded : withAddedFields(op.operationId, recorded, o.fields === "all" ? undefined : o.fields);
    return Promise.resolve(body === undefined ? problem(500, "no_example") : keyedStop({ status: 200, body }, stopKey));
  };
  return {
    fetch: fetchImpl,
    calls,
    unhandled,
    refused,
    assertClean: () => {
      if (unhandled.length > 0 || refused.length > 0) throw new Error(`api mock: unmatched ${JSON.stringify(unhandled)}, refused ${JSON.stringify(refused)}`);
    },
  };
}
