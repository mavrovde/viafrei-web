/**
 * #19: the motorway index from viafrei-api (`WEB_API_SOURCES=motorway`): every motorway with its counts, lamp and
 * connections, most affected first; the summary summed from the same rows and written as the page's description; a
 * number search; a town search left to the digest's path.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { indexQueryOf, renderMotorwayIndexFromApi, searchByNumber } from "../src/blocks/motorway-index.js";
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
const DIGEST = { baseUrl: "http://digest.invalid", timeoutMs: 2_000 };
const setup = () => {
  const m = createApiMock({ respond: { listMotorways: list } });
  mocks.push(m);
  return { m, api: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 2_000 } };
};

describe("the motorway index from the API", () => {
  it("most affected first, each with its lamp, counts and connections; the summary is the description", async () => {
    const { api } = setup();
    const a = await resolveMotorwayIndex("de", DIGEST, new URLSearchParams(), api);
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

  it("a number search lists its hits, the exact one first; a town search is the digest's", async () => {
    expect(searchByNumber(["A1", "A3", "A30", "A33"], "a 3")).toEqual(["A3", "A30", "A33"]);
    const { api } = setup();
    const a = await resolveMotorwayIndex("de", DIGEST, new URLSearchParams("q=3&sort=number"), api);
    expect(a.kind === "page" && a.variant).toBe(true);
    expect(a.kind === "page" ? a.html : "").toContain("2 Autobahnen zu „3“");
    expect(renderMotorwayIndexFromApi("de", { list: null, map: null }, indexQueryOf(new URLSearchParams("q=kassel")))).toBeUndefined();
  });
});
