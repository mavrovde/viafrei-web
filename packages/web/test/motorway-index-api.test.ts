/**
 * #19: the motorway index from viafrei-api (`WEB_API_SOURCES=motorway`): every motorway with its counts, lamp and
 * connections, most affected first; the summary summed from the same rows and written as the page's description; a
 * number search; a town or junction search asked as `listMotorways` `q` (proposed), its junctions listed and linked.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { searchByNumber } from "../src/blocks/motorway-index.js";
import { resolveMotorwayIndex } from "../src/lib/motorway-page.js";
import { API_BASE, createApiMock, exampleOf, type ApiMock, type MockReply } from "./api-mock.js";

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const zero = { closures: 0, jams: 0, warnings: 0, roadworks: 0 };
const list = (): MockReply => {
  const ex = exampleOf<{ data: Record<string, unknown>[]; meta: Record<string, unknown> }>("listMotorways");
  const row = ex.data[0] ?? {};
  ex.data = [
    { ...row, road: "A1", counts: zero, worstDelayS: null, lamp: "green", meets: [] },
    { ...row, road: "A3", counts: { closures: 2, jams: 1, warnings: 0, roadworks: 4 }, worstDelayS: 900, lamp: "red", meets: ["A1"] },
    { ...row, road: "A30", counts: { closures: 0, jams: 0, warnings: 1, roadworks: 2 }, worstDelayS: null, lamp: "amber", meets: [] },
  ];
  ex.meta = { ...ex.meta, asOf: new Date().toISOString(), generatedAt: new Date().toISOString() };
  return { status: 200, body: ex };
};
const towns = (url: URL): MockReply => {
  const ex = exampleOf<{ data: Record<string, unknown>[]; meta: Record<string, unknown> }>("listMotorways");
  const row = ex.data[0] ?? {};
  const hit = { id: "58:1:10100", kind: "junction", name: "Kassel-Nord", number: "77", lat: 51.33, lon: 9.5, state: "06", km: 300.1, order: 70 };
  ex.data = url.searchParams.get("q") === "kassel" ? [
    { ...row, road: "A7", counts: zero, worstDelayS: null, lamp: "green", meets: [], hits: [hit] },
    { ...row, road: "A44", counts: zero, worstDelayS: null, lamp: "green", meets: [], hits: [{ ...hit, id: "58:1:10200", kind: "interchange", name: "Kassel-West", number: "68" }] },
  ] : [];
  ex.meta = { ...ex.meta, asOf: new Date().toISOString(), generatedAt: new Date().toISOString() };
  return { status: 200, body: ex };
};
const setup = (offered: readonly string[] = []) => {
  const m = createApiMock({ respond: { listMotorways: (url) => (url.searchParams.has("q") ? towns(url) : list()) }, offered });
  mocks.push(m);
  return { m, api: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 2_000 } };
};

describe("the motorway index from the API", () => {
  it("most affected first, each with its lamp, counts and connections; the summary is the description", async () => {
    const { api } = setup();
    const a = await resolveMotorwayIndex("de", new URLSearchParams(), api);
    expect(a.kind).toBe("page");
    if (a.kind !== "page") return;
    expect(a.variant).toBe(false);
    const html = a.html;
    expect(html.startsWith('<section class="motorways" id="motorway-index"')).toBe(true);
    const list = html.slice(html.indexOf('<ul class="motorway-index">'));
    expect(list.split("<li>").slice(1).map((li) => />(A\d+)</.exec(li)?.[1])).toEqual(["A3", "A30", "A1"]);
    expect(html).toContain("2 Sperrungen · 1 Stau · 4 Baustellen");
    expect(html).toContain("nichts gemeldet");
    expect(html).toContain("mw-lamp--red");
    expect(html).toContain('class="motorway-index__joins"');
    expect(html).toMatch(/data-description="[^"]*2 Sperrungen, 1 Stau und 6 Baustellen/);
  });

  it("a town search asks q and lists each motorway's matched junctions, linked to their exit pages; none found is said", async () => {
    const { m, api } = setup(["listMotorways.q"]);
    const a = await resolveMotorwayIndex("de", new URLSearchParams("q=kassel"), api);
    expect(m.calls.map((c) => c.url.searchParams.get("q"))).toEqual(["kassel"]);
    const html = a.kind === "page" ? a.html : "";
    expect(html).toContain("„kassel“ an diesen Autobahnen");
    expect(html).toContain('href="/de/autobahn/a7/exit-77-kassel-nord"');
    expect(html).toContain("AK Kassel-West");
    expect(html).toContain("2 Autobahnen zu „kassel“");
    const none = await resolveMotorwayIndex("de", new URLSearchParams("q=nirgendwo"), api);
    expect(none.kind === "page" ? none.html : "").toContain("Keine Autobahn, Anschlussstelle oder Ort „nirgendwo“ gefunden.");
  });

  it("a town search while the API does not offer q: the index is unavailable (503), never the whole list as a match", async () => {
    const { api } = setup();
    expect(await resolveMotorwayIndex("de", new URLSearchParams("q=kassel"), api)).toEqual({ kind: "unavailable" });
  });

  it("a number search lists its hits, the exact one first", async () => {
    expect(searchByNumber(["A1", "A3", "A30", "A33"], "a 3")).toEqual(["A3", "A30", "A33"]);
    const { api } = setup();
    const a = await resolveMotorwayIndex("de", new URLSearchParams("q=3&sort=number"), api);
    expect(a.kind === "page" && a.variant).toBe(true);
    expect(a.kind === "page" ? a.html : "").toContain("2 Autobahnen zu „3“");
  });
});
