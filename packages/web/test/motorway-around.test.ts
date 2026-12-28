/**
 * The shell half of "around you": the POST route the island calls, the radius of the address, the first render, and
 * the reads behind them: the road's junctions (`listMotorways`), the block's own figures (`getMotorwayAround`, read per
 * visitor and never kept), a place slug's Gemeinde (`getPlaceOverview`) and the main block for the radius's stretch.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { retiredAppFile } from "./app-source.js";
import { all } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import type { ApiFetch } from "../src/api/client.js";
import { AROUND_CHIPS_KM, AROUND_DEFAULT_KM, AROUND_MIN_MS, AROUND_MAX_KM, AROUND_MIN_KM, aroundFirstRender, aroundRadius, motorwayAroundOn, motorwayAroundRoute, type AroundReadOptions } from "../src/lib/motorway-around.js";
import { motorwayViewQuery } from "../src/lib/motorway.js";
import { API_BASE, createApiMock, exampleOf, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";
import { catalogueOf } from "./place-api-fake.js";
import { isFixed } from "../src/location/island/state.js";
import { ISLAND_SOURCE } from "./script-source.js";

const DIGEST = (): string => retiredAppFile("packages/digest/dist/src/analysis/motorway-around.js");

/** SYNTHETIC junctions of the road, in its order: the ids the around example names, and names to slug. */
const EXITS = ["Nordheim", "Nesselwang", "Kempten", "Mitte", "Pentling", "Suedheim"].map((name, i) => ({
  id: `58:1:${String(10518 + i)}`,
  number: String(i + 1),
  name: `AS ${name}`,
  kind: "junction",
  state: "09",
  lat: 49.1 - i * 0.03,
  lon: 12.05,
  km: i * 4,
  order: i,
}));
const ok = (body: unknown): MockReply => ({ status: 200, body });
const motorways = (): unknown => {
  const s = snapshotOf<{ data: Record<string, unknown>[]; meta: unknown }>("listMotorways");
  if (s === undefined) throw new Error("no recorded listMotorways");
  return { ...s, data: [{ ...s.data[0], road: "A7", name: "A7", exits: EXITS }] };
};
const AROUND = (): { data: Record<string, unknown>; meta: unknown } => exampleOf("getMotorwayAround", "a3");

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
/** The site's API, the around read offered; `around`: its answer (the contract's example by default). */
function api(around: (url: URL) => MockReply = () => ok(AROUND()), more: Parameters<typeof createApiMock>[0] = {}): { m: ApiMock; o: AroundReadOptions } {
  const m = createApiMock({ offered: ["getMotorwayAround", "getMotorwayAround.from_exit", "getMotorwayAround.to_exit", "getMotorwayAround.direction"], ...more, respond: { listMotorways: () => ok(motorways()), getMotorwayAround: around, ...more.respond } });
  mocks.push(m);
  return { m, o: { api: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 1_000 } };
}
const aroundCalls = (m: ApiMock): URL[] => m.calls.filter((c) => c.operationId === "getMotorwayAround").map((c) => c.url);
const post = (body: unknown): Request => new Request("http://shell/fragment/motorway-around", { method: "POST", headers: { "content-type": "application/json", "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1" }, body: JSON.stringify(body) });

describe("the radius constants are the digest's", () => {
  // cross-repo(old-app): asserts TypeScript source text (a type, a `readonly`/`as const` declaration) that the released app image ships compiled, so it cannot be decided here (viafrei-web#2, docs/moved-from-viafrei.md)
  it.skip("chips, default and bounds", () => {
    expect(DIGEST()).toContain(`RADIUS_CHIPS_KM = [${AROUND_CHIPS_KM.join(", ")}] as const`);
    expect(DIGEST()).toContain(`RADIUS_DEFAULT_KM = ${String(AROUND_DEFAULT_KM)};`);
    expect(DIGEST()).toContain(`RADIUS_MIN_KM = ${String(AROUND_MIN_KM)};`);
    expect(DIGEST()).toContain(`RADIUS_MAX_KM = ${String(AROUND_MAX_KM)};`);
  });
});

describe("the radius of the address (?r=)", () => {
  it("an integer 1–100, else 25; the raw value is passed on so the block can say it fell back", () => {
    expect(aroundRadius(new URLSearchParams("r=5"))).toEqual({ km: 5, raw: "5" });
    expect(aroundRadius(new URLSearchParams(""))).toEqual({ km: 25, raw: null });
    expect(aroundRadius(new URLSearchParams("r=abc"))).toEqual({ km: 25, raw: "abc" });
    expect(aroundRadius(new URLSearchParams("r=500"))).toEqual({ km: 25, raw: "500" });
  });

  it("is a view option a redirect keeps (and the canonical drops: the page is a variant)", () => {
    expect(motorwayViewQuery(new URLSearchParams("r=10"))).toBe("r=10");
    expect(motorwayViewQuery(new URLSearchParams("f=1&layer=parking&r=10"))).toBe("f=1&layer=parking&r=10");
    expect(motorwayViewQuery(new URLSearchParams("r=x"))).toBe("");
  });
});

describe("POST /fragment/motorway-around", () => {
  it("asks getMotorwayAround for the cell and the radius in metres, per visitor, and answers the block no-store", async () => {
    const { m, o } = api();
    const res = await motorwayAroundRoute(post({ at: "pt:51.31,9.4875", road: "A7", r: 10, how: "browser", lang: "de" }), o, true);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.text();
    expect(all(body, 'section.mwa[id="motorway-around"] svg.mwa__svg').length).toBe(1);
    const [u, ...rest] = aroundCalls(m);
    expect(rest).toEqual([]);
    expect(u?.pathname).toBe("/v1/motorways/A7/around");
    expect(u?.searchParams.get("at")).toBe("51.31,9.4875");
    expect(u?.searchParams.get("radius_m")).toBe("10000");
    // read per visitor: a second ask is a second read, never a kept answer
    await motorwayAroundRoute(post({ at: "pt:51.31,9.4875", road: "A7", r: 10, how: "browser", lang: "de" }), o, true);
    expect(aroundCalls(m)).toHaveLength(2);
  });

  it("passes the page's chosen stretch on as its two exit ids (a path segment, never a direction or anything else)", async () => {
    const { m, o } = api();
    await motorwayAroundRoute(post({ at: "pt:51.31,9.4875", road: "A7", r: 10, lang: "de", s: "nesselwang-to-kempten" }), o, true);
    const u = aroundCalls(m)[0]!;
    expect([u.searchParams.get("from_exit"), u.searchParams.get("to_exit")]).toEqual(["58:1:10519", "58:1:10520"]);
    for (const s of ["towards-wuerzburg", "x&y", 5]) {
      const x = api();
      await motorwayAroundRoute(post({ at: "pt:51.31,9.4875", road: "A7", r: 10, lang: "de", s }), x.o, true);
      expect(aroundCalls(x.m)[0]?.searchParams.has("from_exit")).toBe(false);
    }
  });

  it("refuses a body that is not one: no lang, no road, a road spelt otherwise, no key", async () => {
    for (const b of [{ at: "pt:51.31,9.4875", road: "A7" }, { at: "pt:51.31,9.4875", lang: "de" }, { at: "pt:51.31,9.4875", road: "A 7", lang: "de" }, { road: "A7", lang: "de" }]) {
      const { m, o } = api();
      const res = await motorwayAroundRoute(post(b), o, true);
      expect(res.status, JSON.stringify(b)).toBe(400);
      expect(m.calls).toEqual([]);
    }
  });

  it("an API that refused the around read is a 404 with no body", async () => {
    const { o } = api(() => problem(400, "invalid-parameter"));
    const res = await motorwayAroundRoute(post({ at: "pt:51.31,9.4875", road: "A7", lang: "de" }), o, true);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("");
  });

  it("a place slug is its Gemeinde, by the place catalogue's key (the overview names none); a slug it lists not is a 404", async () => {
    const { m, o } = api(undefined, { respond: { listCatalogue: catalogueOf([["kassel", "Kassel", "06611000"]]) } });
    const res = await motorwayAroundRoute(post({ at: "slug:kassel", road: "A7", lang: "de" }), o, true);
    expect(res.status).toBe(200);
    expect(m.calls.map((c) => c.operationId)).not.toContain("getPlaceOverview");
    expect(aroundCalls(m)[0]?.searchParams.get("at")).toBe("ags:06611000");
    // answered under the asked key: the island keeps the pick's own name (#1198)
    expect(res.headers.get("place-key")).toBe("slug:kassel");
    const none = api(undefined, { respond: { listCatalogue: catalogueOf([["kassel", "Kassel", "06611000"]]) } });
    expect((await motorwayAroundRoute(post({ at: "slug:nirgendwo", road: "A7", lang: "de" }), none.o, true)).status).toBe(404);
    expect(aroundCalls(none.m)).toEqual([]);
  });
});

describe("2.3.8: the page's main block follows the radius (owner 2026-10-21)", () => {
  it("the main block for the radius's stretch rides after the around block in an inert <template>, its head attributes and intro taken off (G5.4: the page keeps its own)", async () => {
    const { o } = api();
    const res = await motorwayAroundRoute(post({ at: "pt:51.31,9.4875", road: "A7", r: 10, how: "browser", lang: "de" }), o, true);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body.startsWith('<section class="mwa"')).toBe(true);
    expect(all(body, 'template[id="mw-main-next"] section.motorway[id="motorway"]').length).toBe(1);
    expect(body).not.toContain("data-title");
    expect(body).not.toContain("motorway__intro");
    expect(body.endsWith("</template>")).toBe(true);
  });

  it("no stretch in the answer: the block alone, no main read", async () => {
    const { m, o } = api(() => {
      const a = AROUND();
      return ok({ ...a, data: { ...a.data, stretch: null } });
    });
    const body = await (await motorwayAroundRoute(post({ at: "pt:51.31,9.4875", road: "A7", lang: "de" }), o, true)).text();
    expect(body).not.toContain("mw-main-next");
    expect(m.calls.map((c) => c.operationId).filter((x) => x !== "listMotorways" && x !== "getMotorwayAround")).toEqual([]);
    // #901 review 2: the lists are the whole road's (the island puts the page's own back): said once, no radius count
    expect(body).toContain("data-mw-whole");
    expect(body).toContain("liegt keine Anschlussstelle; die Listen unten zeigen die ganze A7.");
    expect(all(body, ".mwa__count")).toEqual([]);
  });

  it("the first render (no main asked) keeps its count line and claims no whole road", async () => {
    const { o } = api(() => {
      const a = AROUND();
      return ok({ ...a, data: { ...a.data, stretch: null } });
    });
    const { fetchMotorwayAround } = await import("../src/lib/motorway-around.js");
    const r = await fetchMotorwayAround("A7", "pt:51.31,9.4875", "25", "ip", "de", o, null, null, false);
    expect(r?.html).not.toContain("data-mw-whole");
    expect(all(r?.html ?? "", ".mwa__count")).not.toEqual([]);
  });

  it("the address's layers are validated, never a free string; the first render asks for no main block", async () => {
    const { addressLayers, fetchMotorwayAround } = await import("../src/lib/motorway-around.js");
    expect(addressLayers(new URLSearchParams("f=1&layer=parking&layer=evil&layer=parking"))).toEqual(["parking"]);
    expect(addressLayers(new URLSearchParams("layer=parking"))).toBeNull();
    const { m, o } = api();
    const r = await fetchMotorwayAround("A7", "pt:51.31,9.4875", "25", "ip", "de", o, null, null, false);
    expect(r?.main).toBeNull();
    expect(new Set(m.calls.map((c) => c.operationId))).toEqual(new Set(["listMotorways", "getMotorwayAround"]));
    // the position's source goes with the read (`how`; only ip changes the answer)
    expect(m.calls.find((c) => c.operationId === "getMotorwayAround")?.url.searchParams.get("how")).toBe("ip");
  });

  it("the API's road-weather rows (`roadWeather`) are the block's weather rows; a bare `weather` is no API kind", async () => {
    const { aroundOf, aroundJunctionsOf } = await import("../src/features/motorway/around.js");
    const a = exampleOf("getMotorwayAround", "a3");
    const list = exampleOf("listMotorways");
    const data = a.data as Record<string, unknown> & { items: Record<string, unknown>[] };
    const js = aroundJunctionsOf(list.data, "A3");
    const rw = data.items.filter((i) => i["kind"] === "roadWeather").length;
    expect(rw).toBeGreaterThan(0);
    expect(aroundOf("A3", data, js)?.items.filter((i) => i.kind === "weather")).toHaveLength(rw);
    const bare = { ...data, items: data.items.map((i) => (i["kind"] === "roadWeather" ? { ...i, kind: "weather" } : i)) };
    expect(aroundOf("A3", bare, js)?.items.filter((i) => i.kind === "weather")).toHaveLength(0);
  });

  it("#901: the answer's counts are keyed by the filter's kinds, so the type filter's count line drops a closure it hides", async () => {
    const { aroundOf, aroundJunctionsOf } = await import("../src/features/motorway/around.js");
    const a = exampleOf("getMotorwayAround", "a3");
    const list = exampleOf("listMotorways");
    const data = { ...(a.data as Record<string, unknown>), counts: { closure: 2, jam: 1, roadWeather: 3, parking: 4, service: 1, weather: 5 } };
    const got = aroundOf("A3", data, aroundJunctionsOf(list.data, "A3"))?.counts;
    expect(Object.fromEntries(got ?? new Map())).toEqual({ closures: 2, jams: 1, roadweather: 3, parking: 4, _: 6 });
  });

  it("each item keeps its id and its signed metres along the road", async () => {
    const { aroundOf, aroundJunctionsOf } = await import("../src/features/motorway/around.js");
    const a = exampleOf("getMotorwayAround", "a3");
    const data = a.data as Record<string, unknown> & { items: Record<string, unknown>[] };
    const items = aroundOf("A3", data, aroundJunctionsOf(exampleOf("listMotorways").data, "A3"))?.items ?? [];
    expect(items.length).toBeGreaterThan(0);
    const first = data.items.find((i) => i["kind"] !== "roadWeather" && i["kind"] !== "weather")!;
    expect(items.some((i) => i.id === (first["id"] ?? null) && i.along === first["along"])).toBe(true);
  });

  it("the page's scripts are run again when the main block is swapped (vf:main), so its buttons work", async () => {
    const { rebindOnMainSwap } = await import("../src/lib/motorway-around.js");
    let runs = 0;
    const listeners: (() => void)[] = [];
    const doc = { addEventListener: (k: string, f: () => void) => (k === "vf:main" ? listeners.push(f) : undefined) };
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- running the shipped wrapper is the point
    new Function("document", "hit", rebindOnMainSwap("hit();"))(doc, () => (runs += 1));
    expect(runs).toBe(1);
    listeners.forEach((f) => f());
    expect(runs).toBe(2);
    expect(rebindOnMainSwap("")).toBe("");
    // the main block is the page's late body (`MotorwayBody`), written once the card reads answered
    const page = readFileSync(join(import.meta.dirname, "..", "src", "layouts", "MotorwayPage.astro"), "utf8");
    expect(page).toContain("<MotorwayBody ");
    expect(readFileSync(join(import.meta.dirname, "..", "src", "components", "MotorwayBody.astro"), "utf8")).toContain('id="motorway-main"');
    expect(page).toMatch(/set:html=\{rebindOnMainSwap\(/);
  });
});

describe("G5.1: the switch, off unless VF_MOTORWAY_AROUND=1 (G5 as amended 2026-10-21)", () => {
  it("the switch is off unless VF_MOTORWAY_AROUND=1: no position bar, and the route answers 404 without asking the API", async () => {
    expect(motorwayAroundOn({})).toBe(false);
    expect(motorwayAroundOn({ VF_MOTORWAY_AROUND: "1" })).toBe(true);
    const { m, o } = api();
    expect(await aroundFirstRender(new Headers(), "A7", "de", new URLSearchParams(), { ...o, geoipFile: undefined }, false)).toBeNull();
    const res = await motorwayAroundRoute(post({ at: "pt:51.31,9.4875", road: "A7", lang: "de" }), o, false);
    expect(res.status).toBe(404);
    expect(m.calls).toEqual([]);
  });
});

describe("the view segments the around block is given", () => {
  it("a stretch, a direction or both; anything else is dropped whole", async () => {
    const { viewSegments } = await import("../src/lib/motorway-around.js");
    expect(viewSegments("a-to-b")).toEqual({ stretch: "a-to-b", towards: null });
    expect(viewSegments("towards-kassel")).toEqual({ stretch: null, towards: "towards-kassel" });
    expect(viewSegments("a-to-b/towards-kassel")).toEqual({ stretch: "a-to-b", towards: "towards-kassel" });
    expect(viewSegments("a-to-b/../x")).toEqual({ stretch: null, towards: null });
    expect(viewSegments("A&b=1")).toEqual({ stretch: null, towards: null });
    expect(viewSegments(7)).toEqual({ stretch: null, towards: null });
  });
});

/** An API that never answers, and honours the abort as fetch does; `asked` records each read. */
const hang = (asked: string[]): ApiFetch => (url, init) => {
  asked.push(url);
  return new Promise((_, reject) =>
    init.signal.addEventListener("abort", () => {
      const e = new Error("aborted");
      e.name = "AbortError";
      reject(e);
    }),
  );
};
const hangingApi = (asked: string[], timeoutMs: number): AroundReadOptions => ({ api: createApiCache({ baseUrl: API_BASE, fetchImpl: hang(asked), env: {} }), timeoutMs });

describe("the first render waits at most the tile deadline (review 2.3.6)", () => {
  it("MotorwayPage passes the 2 s tile deadline and the request's budget; the route reads under the same budget", () => {
    const page = readFileSync(join(import.meta.dirname, "..", "src", "layouts", "MotorwayPage.astro"), "utf8");
    const call = /const around =[^;]*aroundFirstRender\([^;]*\);/.exec(page)?.[0] ?? "";
    expect(call).toContain("timeoutMs: env.tileTimeoutMs");
    expect(call).not.toContain("placeTimeoutMs");
    expect(call).toContain("endsAt: Astro.locals.budgetEndsAt");
    expect(page).not.toContain("8 s");
    const route = readFileSync(join(import.meta.dirname, "..", "src", "pages", "[lang]", "autobahn", "[road]", "[...rest].astro"), "utf8");
    expect(route).toMatch(/const \{ timeoutMs \} = withinBudget\(\{[^}]*timeoutMs: env\.placeTimeoutMs[^}]*\}, Astro\.locals\.budgetEndsAt\);/);
    const read = /const api = [^;]*;/.exec(route)?.[0] ?? "";
    expect(read).toMatch(/catalogue: sitemapApiCache\(env\.apiUrl\), timeoutMs, /);
    expect(route).toContain("resolveMotorwayPageStreamed(lang, road, rest, Astro.url.searchParams, api)");
    // review of #200: the conditions' later pages share the request's budget too
    expect(read).toContain("{ endsAt: Astro.locals.budgetEndsAt }");
  });
  it("an API slower than the deadline: the page gets no block, in about the deadline, and the bar is still offered", async () => {
    const { execFileSync } = await import("node:child_process");
    const { mkdtempSync, rmSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "vf-around-slow-"));
    const geoFile = join(dir, "geoip.vfgeo");
    execFileSync(process.execPath, [join(import.meta.dirname, "..", "..", "..", "scripts", "geoip-build.mjs"), "--release", "2026-10", "--out", geoFile, "--min-de-ranges", "1"], { input: readFileSync(join(import.meta.dirname, "fixtures", "geoip-fixture.csv")), encoding: "utf8" });
    const asked: string[] = [];
    const t0 = Date.now();
    try {
      const r = await aroundFirstRender(new Headers({ "x-forwarded-for": "192.0.2.10" }), "A7", "de", new URLSearchParams(), { ...hangingApi(asked, 1_000), geoipFile: geoFile }, true);
      expect(r).not.toBeNull();
      // the IP rung found a cell, so the API WAS asked, and the page did not wait for its answer
      expect(r!.ip.at).toMatch(/^pt:/);
      expect(r!.block).toBeNull();
      expect(asked.length).toBeGreaterThan(0);
      expect(Date.now() - t0).toBeLessThan(1_800);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("2.4.6: a place the ADDRESS names wins over the IP guess (owner, the A4 with ?at=ags:14612000)", () => {
  const geoHeaders = new Headers({ "x-forwarded-for": "192.0.2.10" });
  const named = (): ReturnType<typeof api> =>
    api((u) => {
      const a = AROUND();
      return ok({ ...a, data: { ...a.data, place: { name: u.searchParams.get("at") === "ags:14612000" ? "Dresden" : "Kassel", picked: true, outside: false } } });
    });
  it("?at=ags:… is the block's place, chosen, asked as the person's pick and never looked up by IP", async () => {
    const { m, o } = named();
    const r = await aroundFirstRender(geoHeaders, "A7", "en", new URLSearchParams("at=ags:14612000"), { ...o, geoipFile: undefined }, true);
    expect(r?.ip).toEqual({ source: "chosen", at: "ags:14612000", usedGeoIp: false });
    expect(r?.block?.key).toBe("ags:14612000");
    expect(r?.block?.label).toBe("Dresden");
    const u = aroundCalls(m);
    expect(u).toHaveLength(1);
    expect(u[0]?.searchParams.get("at")).toBe("ags:14612000");
    // the address's place has no radius of the person's own: the page keeps its own main block
    expect(r?.block?.main).toBeNull();
  });
  it("a point never stands in a URL: ?at=pt:… is ignored and the page is what it was without it", async () => {
    const { m, o } = named();
    const r = await aroundFirstRender(new Headers(), "A7", "en", new URLSearchParams("at=pt:51.31,9.4875"), { ...o, geoipFile: undefined }, true);
    expect(r?.ip.source).not.toBe("chosen");
    expect(aroundCalls(m).every((u) => u.searchParams.get("at") !== "51.31,9.4875")).toBe(true);
  });
  it("?scope=de wins over ?at=: the whole road, nothing asked", async () => {
    const { m, o } = named();
    const r = await aroundFirstRender(geoHeaders, "A7", "en", new URLSearchParams("scope=de&at=ags:14612000"), { ...o, geoipFile: undefined }, true);
    expect(r?.ip.source).toBe("germany");
    expect(r?.block).toBeNull();
    expect(m.calls).toEqual([]);
  });
  it("MotorwayPage hands the chosen source to the island, which treats it as fixed (no IP, no remembered place, no fix replaces it)", () => {
    const page = readFileSync(join(import.meta.dirname, "..", "src", "layouts", "MotorwayPage.astro"), "utf8");
    expect(page).toContain('around.ip.source === "chosen" ? "chosen" : "ip"');
    const sources = ["ip", "page", "none", "chosen", "germany"] as const;
    expect(sources.filter(isFixed)).toEqual(["page", "chosen", "germany"]);
    expect(ISLAND_SOURCE).toContain("if (isFixed(i.cfg_.server.source)) return startFixed(i);");
  });
});

describe("the around block gets only what is left of the request's two seconds", () => {
  afterEach(() => vi.useRealTimers());
  const geo = new Headers();
  const settle = async <T>(p: Promise<T>, ms: number): Promise<{ done: boolean; value: T | undefined }> => {
    const out: { done: boolean; value: T | undefined } = { done: false, value: undefined };
    void p.then((v) => {
      out.done = true;
      out.value = v;
    });
    await vi.advanceTimersByTimeAsync(ms);
    return out;
  };
  it("the page's read took 1.5 s: the block's read is cut to the 0.5 s left, and the bar is still offered", async () => {
    vi.useFakeTimers();
    const asked: string[] = [];
    const endsAt = Date.now() + 500;
    const r = await settle(aroundFirstRender(geo, "A4", "de", new URLSearchParams("at=ags:14612000"), { ...hangingApi(asked, 2_000), geoipFile: undefined, endsAt }, true), 500);
    expect(r.done).toBe(true);
    expect(r.value?.block).toBeNull();
    expect(asked).toHaveLength(1);
  });
  it("less than AROUND_MIN_MS left: the block is not asked at all, the chosen place's read nor the fallback after it", async () => {
    vi.useFakeTimers();
    const asked: string[] = [];
    const r = await settle(aroundFirstRender(geo, "A4", "de", new URLSearchParams("at=ags:14612000"), { ...hangingApi(asked, 2_000), geoipFile: undefined, endsAt: Date.now() + AROUND_MIN_MS - 1 }, true), 0);
    expect(r.done).toBe(true);
    expect(r.value).not.toBeNull();
    expect(r.value?.block).toBeNull();
    expect(asked).toEqual([]);
  });
});
