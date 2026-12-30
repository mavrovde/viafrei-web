/**
 * The road page with its lasting facts (`getRoadFacts`, viafrei-web#358): it holds them with and without anything
 * reported, answers without them when they cannot be read, and is kept out of the index only where a source says that
 * the road is not lasting.
 */
import { all, text } from "@viafrei/design/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { SITE_CACHE_RULES } from "../src/api/cache/site-rules.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { resolveRoadPageFromApi, ROAD_FACTS_READ_MS, roadIsIndexable } from "../src/blocks/road-page.js";
import { withAgentClass } from "../src/lib/agent-class.js";
import { apiProblemsOf, inApiProblems, newApiProblems } from "../src/lib/api-problems.js";
import { clearHeldRoads } from "../src/lib/road-list.js";
import { API_BASE, createApiMock, exampleOf, problem, type ApiMock, type MockReply } from "./api-mock.js";

type Json = Record<string, unknown>;
const UNREAD = BLOCKS_COPY.de.road.facts.unread;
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
  if (a.state !== "current") throw new Error(`no page: ${a.state}`);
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

  it("stands with nothing reported: the towns, the course, the junctions, the stored messages and every line", async () => {
    const { head } = await page(QUIET);
    expect(ids(head.html)).toEqual(expect.arrayContaining(["road-places", "road-course", "road-motorways", "road-messages"]));
    expect(all(head.html, "ul.roadpage__places li").map(text)).toEqual(["Gemeinde 07", "Gemeinde 10"]);
    expect(head.robots).toBe("index, follow");
    // what the facts say of it leads the page, in the first block
    expect(all(head.html, "#page-first p.pagelead").map(text).join("")).not.toBe("");
    const sources = text(all(head.html, ".roadpage__sources")[0]!);
    // the lists the facts are read from, and no fuel source: the page names no filling station
    expect(sources).toContain("Location Code List");
    expect(sources).toContain("Verwaltungseinheiten");
    expect(sources).not.toContain("family gamma");
    expect(head.html).not.toMatch(/Autobahn Tankstelle|Rastbrand|tankerkoenig|\/fuel\//u);
    // every jump of the first block has its target
    const targets = all(head.html, "#page-first a").map((a) => a.attrs["href"] ?? "").filter((h) => h.startsWith("#"));
    expect(targets).toContain("#road-motorways");
    for (const t of targets) expect(head.html, t).toContain(`id="${t.slice(1)}"`);
  });

  it("the road's towns come first, then a town only a report names, each once", async () => {
    const { head } = await page(facts({ towns: [{ ags: "05334002", name: "Aachen", slug: "aachen" }, { ags: "05515000", name: "Münster", slug: "muenster" }] }));
    expect(all(head.html, "ul.roadpage__places li").map(text).slice(0, 2)).toEqual(["Aachen", "Münster"]);
    expect(all(head.html, "ul.roadpage__places li").map(text).filter((x) => x === "Münster")).toHaveLength(1);
  });

  it.each([["503", () => problem(503, "unavailable")], ["a 404 that may be anybody's", () => ({ status: 404, body: { status: 404 } })], ["no facts", () => ok("getRoadFacts", { towns: null })]] as const)("facts not read (%s): the page answers with its reports, says so in one sentence and counts it", async (_, reply) => {
    const count = newApiProblems();
    const { head } = await inApiProblems(count, () => page({ getRoadFacts: reply }));
    expect(head.html.split(UNREAD)).toHaveLength(2);
    expect(apiProblemsOf(count)).toMatchObject({ road_facts_unread: 1 });
    expect(ids(head.html)).toContain("road-now");
    expect(ids(head.html)).toContain("road-places");
    expect(ids(head.html)).not.toContain("road-course");
    expect(text(all(head.html, ".roadpage__sources")[0]!)).toContain("Straßen.NRW");
    expect(head.html).not.toMatch(/undefined|null/u);
  });
});

describe("what a road page waits for beside its reports", () => {
  it("the API's own 404 is an answer: no sentence, no count, no slot for the stations", async () => {
    const count = newApiProblems();
    const { head } = await inApiProblems(count, () => page({ getRoadFacts: () => problem(404, "not-found") }));
    expect(head.html).not.toContain(UNREAD);
    expect(head.html).not.toContain("roadpage__fuel");
    expect(apiProblemsOf(count)).toBeUndefined();
  });
  it("facts read: nothing is counted, and the slot names the road for the person's script", async () => {
    const count = newApiProblems();
    const { head } = await inApiProblems(count, () => page());
    expect(apiProblemsOf(count)).toBeUndefined();
    expect(all(head.html, ".roadpage__fuel").map((x) => x.attrs["data-road"])).toEqual(["b51"]);
    expect(head.html).not.toContain(UNREAD);
  });

  /** A road page whose facts and road list never come, for a request of the class: when it answered, and with what. */
  const slow = (cls: "search" | null): { readonly answered: () => string | null; readonly give: () => void } => {
    const m = createApiMock({ respond: { listCatalogue: () => catalogue([entry("b51", { permanent: true })]) } });
    mocks.push(m);
    let give = (): void => undefined;
    const gate = new Promise<void>((resolve) => (give = resolve));
    const held = createApiCache({ baseUrl: API_BASE, fetchImpl: async (u, i) => (/facts|catalogue/u.test(u) ? gate.then(() => m.fetch(u, i)) : m.fetch(u, i)), env: {} });
    let html: string | null = null;
    void withAgentClass(cls, () => resolveRoadPageFromApi("de", "b51", held, { now: () => new Date("2026-12-01T18:45:25Z"), catalogue: held, timeoutMs: 1900 })).then((a) => (html = a.state === "current" ? a.head.html : a.state));
    return { answered: () => html, give };
  };
  const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
  it("a person's page waits its setting and answers without them; a verified crawler's waits for them", async () => {
    expect(ROAD_FACTS_READ_MS).toBe(600);
    const [person, crawler] = [slow(null), slow("search")];
    await wait(450);
    expect([person.answered(), crawler.answered()]).toEqual([null, null]);
    await vi.waitFor(() => expect(person.answered()).not.toBeNull(), { timeout: 1000 });
    expect(person.answered()).toContain(UNREAD);
    expect(crawler.answered()).toBeNull();
    crawler.give();
    person.give();
    await vi.waitFor(() => expect(crawler.answered()).toContain('id="road-course"'), { timeout: 1000 });
  });
});

describe("when the facts are from", () => {
  const HOUR = 3_600_000;
  const T0 = Date.parse("2026-12-01T10:00:00Z");
  /** The page `ageMs` after its facts were read; the answer says it was written at `T0`, its sources' data are older. */
  const aged = async (ageMs: number, generatedAt = new Date(T0).toISOString()) => {
    let t = T0;
    const ex = exampleOf<Ex>("getRoadFacts");
    const m = createApiMock({ respond: { getRoadFacts: () => (t === T0 ? { status: 200, body: { ...ex, meta: { ...ex.meta, generatedAt } } } : problem(503, "unavailable")) } });
    mocks.push(m);
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES, now: () => t });
    const load = async () => {
      const a = await resolveRoadPageFromApi("de", "b51", cache, { now: () => new Date(t) });
      if (a.state !== "current") throw new Error(a.state);
      return a;
    };
    const first = await load();
    t += ageMs;
    const a = ageMs === 0 ? first : await load();
    const times = all(a.head.html, "time").filter((x) => x.attrs["datetime"] === new Date(T0).toISOString());
    return { copyMaxAgeMs: a.copyMaxAgeMs, said: times.map(text), marks: all(a.head.html, ".fresh--stale").map(text), html: a.head.html };
  };
  it("fresh: the time of the answer they were kept from, and no mark", async () => {
    expect(await aged(0)).toMatchObject({ said: ["Stand 11:00"], marks: [], copyMaxAgeMs: 24 * HOUR });
    expect(await aged(HOUR / 2)).toMatchObject({ said: ["Stand 11:00"], marks: [], copyMaxAgeMs: 23.5 * HOUR });
  });
  it("two hours old: the same time with the site's mark of old data, whatever a source's own data time is", async () => {
    expect(await aged(2 * HOUR)).toMatchObject({ said: ["Stand 11:00, möglicherweise veraltet"], marks: ["Stand 11:00, möglicherweise veraltet"], copyMaxAgeMs: 22 * HOUR });
  });
  it("kept over midnight: the day with it", async () => {
    expect((await aged(20 * HOUR)).said).toEqual([expect.stringMatching(/^Stand 1\. Dez\..* 11:00, möglicherweise veraltet$/u)]);
  });
  it("an answer whose time is no date is no answer: the page says it could not read the facts", async () => {
    expect((await aged(0, "never")).html).toContain(`>${UNREAD}<`);
  });
  it("a page without the facts states no time of them, and its copy has no end", async () => {
    const m = createApiMock({ respond: { getRoadFacts: () => problem(404, "not-found") } });
    mocks.push(m);
    const a = await resolveRoadPageFromApi("de", "b51", createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), { now: () => new Date(T0) });
    if (a.state !== "current") throw new Error(a.state);
    expect(a).not.toHaveProperty("copyMaxAgeMs");
    expect(all(a.head.html, "p.roadpage__note time")).toEqual([]);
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
