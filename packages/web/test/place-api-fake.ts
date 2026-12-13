/**
 * The site's place reads against the mock API (`api-mock.ts`, Release A offered): the location of a point answers the
 * Gemeinde a test names (or none: a point far from Germany), every other read its contract example. `calls` lists the
 * operations and the query each was asked with, so a test can show what reached the API (and that nobody's address
 * did).
 */
import { createApiCache, type ApiCache } from "../src/api/cache.js";
import { API_BASE, RELEASE_A, createApiMock, exampleOf, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

export type FakeGemeinde = { readonly name: string; readonly slug: string; readonly code: string; readonly inside: boolean } | null;

const ok = (body: unknown): MockReply => ({ status: 200, body });

/** GET /v1/location's recorded answer with its Gemeinde replaced by `g` (null: none, the position may lie outside Germany). */
export function locationWith(g: FakeGemeinde): unknown {
  const base = structuredClone(snapshotOf<{ data: Record<string, unknown>; meta: unknown }>("describeLocation") ?? exampleOf<{ data: Record<string, unknown>; meta: unknown }>("describeLocation"));
  base.data["gemeinde"] = g === null ? null : { name: g.name, code: g.code, slug: g.slug, inside: g.inside, kreis: g.name, bezirk: null, sourceFamily: "bkg_gvisys" };
  if (g === null) base.data["mayLieOutsideGermany"] = true;
  return base;
}

export function placeApi(o: { readonly gemeinde?: FakeGemeinde; readonly respond?: Readonly<Record<string, (url: URL) => MockReply>> } = {}): { readonly mock: ApiMock; readonly cache: ApiCache; readonly api: { readonly cache: ApiCache; readonly timeoutMs: number } } {
  const g = o.gemeinde === undefined ? { name: "Köln", slug: "koeln", code: "05315000", inside: true } : o.gemeinde;
  const mock = createApiMock({ offered: RELEASE_A, fields: "all", respond: { describeLocation: () => ok(locationWith(g)), ...o.respond } });
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: mock.fetch, env: {} });
  return { mock, cache, api: { cache, timeoutMs: 2_000 } };
}

/** The place catalogue (GET /v1/catalogue/places, Release A `min_population=0`): `[slug, name, Gemeinde key]` rows, one page. */
export function catalogueOf(rows: readonly (readonly [string, string, string | null])[]): (url: URL) => MockReply {
  return (url) => {
    const e = structuredClone(exampleOf<{ data: Record<string, unknown>; meta: Record<string, unknown> }>("listCatalogue"));
    if (url.pathname.endsWith("/places")) e.data = { kind: "places", total: rows.length, items: rows.map(([slug, name, code]) => ({ slug, lastModified: null, name, town: null, category: null, land: null, municipalityCode: code, sourceFamily: "bkg_gvisys" })) };
    // one page: the recorded example's cursor (hasMore) would ask a second page the rows do not have
    if (url.pathname.endsWith("/places")) delete e.meta["page"];
    return ok(e);
  };
}
