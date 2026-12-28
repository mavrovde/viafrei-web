/**
 * The road page with its lasting facts (`getRoadFacts`, viafrei-web#358): it holds them with and without anything
 * reported, answers without them when they cannot be read, and is kept out of the index only where a source says that
 * the road is not lasting.
 */
import { all, text } from "@viafrei/design/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { resolveRoadPageFromApi, roadIsIndexable } from "../src/blocks/road-page.js";
import { clearHeldRoads } from "../src/lib/road-list.js";
import { API_BASE, createApiMock, exampleOf, problem, type ApiMock, type MockReply } from "./api-mock.js";

type Json = Record<string, unknown>;
type Ex = { data: Json; meta: Json };
const ok = (operation: string, data: Json): MockReply => {
  const ex = exampleOf<Ex>(operation);
  return { status: 200, body: { ...ex, data: { ...ex.data, ...data } } };
};
let mocks: ApiMock[] = [];
beforeEach(() => clearHeldRoads());
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const catalogue = (items: readonly Json[]): MockReply => ok("listCatalogue", { kind: "roads", total: items.length, items });
const entry = (slug: string, o: Json = {}): Json => ({ slug, lastModified: null, ...o });
const page = async (respond: Readonly<Record<string, () => MockReply>> = {}, listed = false) => {
  const m = createApiMock({ respond });
  mocks.push(m);
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
  const a = await resolveRoadPageFromApi("de", "b51", cache, { now: () => new Date("2026-12-01T18:45:25Z"), ...(listed ? { catalogue: cache } : {}) });
  if (a.kind !== "page") throw new Error(`no page: ${a.kind}`);
  return { m, head: a.head };
};
const QUIET = { listRoadSituations: () => ok("listRoadSituations", { items: [], more: false }) };
const facts = (o: Json) => ({ getRoadFacts: () => ok("getRoadFacts", o) });
const ids = (html: string): string[] => all(html, "h2").flatMap((h) => h.attrs["id"] ?? []);

describe("a road page's lasting content", () => {
  it("asks the facts of the same road in the page's language, beside its reports", async () => {
    const { m } = await page();
    const call = m.calls.find((c) => c.url.pathname.endsWith("/facts"))!;
    expect([call.url.pathname, call.url.search]).toEqual(["/v1/roads/B51/facts", "?lang=de"]);
  });

  it("stands with nothing reported: the towns, the course, the junctions, the stations, the stored messages and every line", async () => {
    const { head } = await page(QUIET);
    expect(ids(head.html)).toEqual(expect.arrayContaining(["road-places", "road-course", "road-motorways", "road-fuel", "road-messages"]));
    expect(all(head.html, "ul.roadpage__places li").map(text)).toEqual(["Gemeinde 07", "Gemeinde 10"]);
    expect(head.robots).toBe("index, follow");
    const sources = text(all(head.html, ".roadpage__sources")[0]!);
    // the lists the facts are read from; the stations' line stands beside the stations alone
    expect(sources).toContain("Location Code List");
    expect(sources).toContain("Verwaltungseinheiten");
    expect(sources).not.toContain("family gamma");
    // every jump of the first block has its target, also in a copy without the stations
    const targets = all(head.html, "#page-first a").map((a) => a.attrs["href"] ?? "").filter((h) => h.startsWith("#"));
    expect(targets).toContain("#road-motorways");
    expect(targets).not.toContain("#road-fuel");
    for (const t of targets) expect(head.html, t).toContain(`id="${t.slice(1)}"`);
  });

  it("the road's towns come first, then a town only a report names, each once", async () => {
    const { head } = await page(facts({ towns: [{ ags: "05334002", name: "Aachen", slug: "aachen" }, { ags: "05515000", name: "Münster", slug: "muenster" }] }));
    expect(all(head.html, "ul.roadpage__places li").map(text).slice(0, 2)).toEqual(["Aachen", "Münster"]);
    expect(all(head.html, "ul.roadpage__places li").map(text).filter((x) => x === "Münster")).toHaveLength(1);
  });

  it.each([["503", () => problem(503, "unavailable")], ["404", () => problem(404, "not-found")], ["no facts", () => ok("getRoadFacts", { towns: null })]] as const)("facts not read (%s): the page still answers with its reports and their source", async (_, reply) => {
    const { head } = await page({ getRoadFacts: reply });
    expect(ids(head.html)).toContain("road-now");
    expect(ids(head.html)).toContain("road-places");
    expect(ids(head.html)).not.toContain("road-course");
    expect(text(all(head.html, ".roadpage__sources")[0]!)).toContain("Straßen.NRW");
    expect(head.html).not.toMatch(/undefined|null/u);
  });
});

describe("whether a road page may be indexed", () => {
  it("lasting by the list or by its facts is yes, whatever the other says; no only when one says no and none yes", () => {
    const three = [true, false, null];
    expect(three.map((listed) => three.map((permanent) => roadIsIndexable(listed, permanent)))).toEqual([
      [true, true, true],
      [true, false, false],
      [true, false, true],
    ]);
  });

  const LISTED = { listCatalogue: () => catalogue([entry("b51", { permanent: true })]) };
  const PASSING = { listCatalogue: () => catalogue([entry("b51"), entry("b1", { permanent: true })]) };
  it.each([
    ["listed, facts not read", { ...QUIET, ...LISTED, getRoadFacts: () => problem(503, "unavailable") }, "index, follow"],
    ["listed, nothing reported", { ...QUIET, ...LISTED, ...facts({ permanent: null }) }, "index, follow"],
    ["in the catalogue for a passing report alone", { ...PASSING, ...facts({ permanent: false }) }, "noindex, follow"],
    ["the list not read, its facts lasting", { ...QUIET, listCatalogue: () => problem(503, "unavailable"), ...facts({ permanent: true }) }, "index, follow"],
    ["the list without one lasting road, its facts not known", { listCatalogue: () => catalogue([entry("b51")]), ...facts({ permanent: null }) }, "index, follow"],
    ["the list not read, its facts not lasting though something is reported", { listCatalogue: () => problem(503, "unavailable"), ...facts({ permanent: false }) }, "noindex, follow"],
    ["the list not read, a 404 that is not the API's own word", { ...QUIET, listCatalogue: () => problem(503, "unavailable"), getRoadFacts: () => ({ status: 404, body: { status: 404 } }) }, "index, follow"],
    ["the list not read, the API knows nothing lasting of it", { ...QUIET, listCatalogue: () => problem(503, "unavailable"), getRoadFacts: () => problem(404, "not-found") }, "noindex, follow"],
  ] as const)("%s", async (_, respond, robots) => {
    expect((await page(respond, true)).head.robots).toBe(robots);
  });
});
