/**
 * Owner 2026-12-22: a full page within 1 s. A page's time without a queue is its longest chain of dependent reads, so
 * this file holds that chain per page type, each red on a revert:
 *  - a station's and a charging site's page take the description of their point from their own answer (`whereabouts`,
 *    viafrei-api 2.12.0) and never ask `/v1/location` for it: the cards wait for one answer, not for two;
 *  - the page is the same, byte for byte, as the one that asked, in every class and language compared here;
 *  - an answer without `whereabouts` (the API leaves it out when its own read failed), one whose licence notes are not
 *    split by source, or one that credits not every source the description names, asks once, as before, and the page's
 *    line counts it (`locationAsks`); a point in no Gemeinde is the page without a town, and asks nothing;
 *  - starting the bundle earlier holds no more permits at once than before.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiCache, createApiLimiter, type ApiCache } from "../src/api/cache.js";
import type { ApiFetch } from "../src/api/client.js";
import { readStationIndex } from "../src/blocks/station-index.js";
import { withAgentClass, type AgentClass } from "../src/lib/agent-class.js";
import { inApiProblems, newApiProblems } from "../src/lib/api-problems.js";
import { resolveChargingPageFromApi } from "../src/features/charging/resolve.js";
import { pageTimingOf } from "../src/lib/page-timing.js";
import { resolveStationPageStreamed } from "../src/features/station/resolve.js";
import { stationMeta } from "../src/site/meta.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, snapshotOf, SPEC, type ApiMock, type MockReply } from "./api-mock.js";

type Env = { data: Record<string, unknown>; meta: Record<string, unknown> };
const NOW = new Date("2026-12-10T10:00:00Z");
const SITE = "tanke-koeln-ludwigstr-6-qwertzuiop";
const STATION = "koeln-hbf";

/** The recorded description of the point, its Gemeinde with the slug of its place page (SYNTHETIC), as production answers it. */
const described = (): Env => {
  const s = snapshotOf<Env>("describeLocation")!;
  s.data["gemeinde"] = { name: "Köln", code: "05315000", inside: true, kreis: "Köln", bezirk: "Köln", sourceFamily: "bkg_gvisys", slug: "koeln" };
  return s;
};
/** The source each recorded page's licence note belongs to (the recordings, API 2.1.4, predate the split by family). */
const NOTED = { getChargingSite: null, getStationPage: "kvb_aufzugsstoerung" } as const;
/**
 * A page's recorded answer as the API states it since 2.12.0 (SYNTHETIC: the recordings are older): the description's
 * sources credited in the page's meta, its notes split by family; `told`: the description itself in it, `w`'s data.
 */
const answerOf = (id: "getChargingSite" | "getStationPage", told: boolean, w: Env): Env => {
  const s = snapshotOf<Env>(id)!;
  type Credit = { readonly family: string };
  const own = s.meta["attribution"] as readonly Credit[];
  const more = (w.meta["attribution"] as readonly Credit[]).filter((a) => !own.some((o) => o.family === a.family));
  s.meta["attribution"] = [...own, ...more];
  const notes = s.meta["notes"] as { readonly condition: readonly string[]; readonly purpose: readonly string[] };
  const noted = NOTED[id];
  if (noted === null) expect([...notes.condition, ...notes.purpose]).toEqual([]);
  else s.meta["notesByFamily"] = { [noted]: notes };
  if (id === "getChargingSite") s.data["slug"] = SITE;
  if (told) s.data["whereabouts"] = w.data;
  return s;
};

const mocks: ApiMock[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout", "performance"], now: NOW });
  // a person's cards are read in the browser, which needs the key their query is signed with (`cardsLater`)
  vi.stubEnv("WEB_FRAGMENT_KEY", "0f".repeat(32));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  for (const m of mocks.splice(0)) m.assertClean();
});

/** Every API answer takes this long on the held clock, so the stages of a page are the time it takes. */
const ANSWER_MS = 100;
type Page = { readonly page: unknown; readonly ops: readonly string[]; readonly stages: number; readonly locationAsks: number; readonly took: number; readonly peak: number };
type Render = (cache: ApiCache, lang: Lang) => Promise<unknown>;

async function rendered(run: Render, o: { readonly told: boolean; readonly cls: AgentClass | null; readonly lang?: Lang; readonly point?: Env; readonly patch?: (page: Env) => void }): Promise<Page> {
  const w = o.point ?? described();
  const pageOf = (id: "getChargingSite" | "getStationPage"): Env => {
    const s = answerOf(id, o.told, w);
    o.patch?.(s);
    return s;
  };
  const ok = (body: unknown) => (): MockReply => ({ status: 200, body });
  const m = createApiMock({ fields: "all", respond: { getChargingSite: ok(pageOf("getChargingSite")), getStationPage: ok(pageOf("getStationPage")), describeLocation: ok(w) } });
  mocks.push(m);
  const limiter = createApiLimiter(22);
  let peak = 0;
  let slow = false;
  const fetchImpl: ApiFetch = async (url, init) => {
    peak = Math.max(peak, limiter.stats().inFlight);
    if (slow) await new Promise((r) => setTimeout(r, ANSWER_MS));
    return m.fetch(url, init);
  };
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl, env: {}, limiter });
  // the station list the site holds for every page
  await readStationIndex(cache);
  m.calls.length = 0;
  peak = 0;
  slow = true;
  const req = newApiProblems();
  const from = performance.now();
  let took = 0;
  const p = withAgentClass(o.cls, () => inApiProblems(req, () => run(cache, o.lang ?? "de"))).finally(() => (took = performance.now() - from));
  await vi.advanceTimersByTimeAsync(ANSWER_MS * 6);
  const page = await p;
  return { page, ops: m.calls.map((c) => c.operationId), stages: pageTimingOf(req).stages, locationAsks: pageTimingOf(req).locationAsks, took, peak };
}

const station: Render = async (cache, lang) => {
  const a = await resolveStationPageStreamed(lang, STATION, { cache, now: () => NOW });
  return a.state === "current" ? { ...a, cards: await a.cards } : a;
};
const charging: Render = (cache, lang) => resolveChargingPageFromApi(lang, SITE, { cache, now: () => NOW });

const PAGES = [
  ["a station's page", station],
  ["a charging site's page", charging],
] as const;
const CLASSES = [
  ["a person", null],
  ["a verified crawler", "search"],
] as const;

describe.each(PAGES)("%s takes its point's description from its own answer", (_name, run) => {
  describe.each(CLASSES)("read by %s", (_who, cls) => {
    it("asks no location, and every card read starts once the page's own answer is in: two stages", async () => {
      const got = await rendered(run, { told: true, cls });
      expect(got.page).toMatchObject({ state: "current" });
      expect(got.ops).not.toContain("describeLocation");
      expect(got.stages).toBe(2);
      expect(got.took).toBe(2 * ANSWER_MS);
      expect(got.locationAsks).toBe(0);
    });

    it.each(LIVE_LANGS)("is the page that asked for it, unchanged (%s)", async (lang) => {
      const told = await rendered(run, { told: true, cls, lang });
      const asked = await rendered(run, { told: false, cls, lang });
      expect(told.page).toMatchObject({ state: "current" });
      expect(told.page).toEqual(asked.page);
      expect(JSON.stringify(told.page)).toContain("koeln");
      // one read fewer, no other read added, dropped or changed in number
      expect([...told.ops, "describeLocation"].sort()).toEqual([...asked.ops].sort());
    });

    it("an answer without it asks the location once, as before", async () => {
      const got = await rendered(run, { told: false, cls });
      expect(got.page).toMatchObject({ state: "current" });
      expect(got.ops.filter((x) => x === "describeLocation")).toHaveLength(1);
      // the crawler's bundle waits for it: a third stage
      expect(got.stages).toBe(cls === "search" ? 3 : 2);
      expect(got.locationAsks).toBe(1);
    });

    it.each(["gemeinde", "state", "junction"] as const)("the source of its %s without a credit in the page's meta: the location is asked, so no credit is dropped", async (fact) => {
      // a source of this fact alone, credited by the location's answer and not by the page's
      const FAMILY = "made_up_register";
      const point = described();
      point.data[fact] = { ...(point.data[fact] as object), sourceFamily: FAMILY };
      const credits = point.meta["attribution"] as readonly Record<string, unknown>[];
      point.meta["attribution"] = [...credits, { ...credits[0], family: FAMILY, text: "A made-up register" }];
      const uncredited = await rendered(run, {
        told: true,
        cls,
        point,
        patch: (s) => {
          s.meta["attribution"] = (s.meta["attribution"] as readonly { readonly family: string }[]).filter((a) => a.family !== FAMILY);
        },
      });
      expect(uncredited.page).toMatchObject({ state: "current" });
      expect(uncredited.ops.filter((x) => x === "describeLocation")).toHaveLength(1);
      expect(uncredited.locationAsks).toBe(1);
      // the Gemeinde is named on both pages, so its credit stands
      if (fact === "gemeinde") expect(JSON.stringify(uncredited.page)).toContain("A made-up register");
      // credited there, nothing is asked
      const credited = await rendered(run, { told: true, cls, point });
      expect(credited.ops).not.toContain("describeLocation");
      expect(credited.locationAsks).toBe(0);
    });

    it("a point in no Gemeinde: the page without a town, the same as when it asked, and nothing more is asked", async () => {
      const nowhere = (): Env => {
        const s = described();
        s.data["gemeinde"] = null;
        return s;
      };
      const told = await rendered(run, { told: true, cls, point: nowhere() });
      const asked = await rendered(run, { told: false, cls, point: nowhere() });
      expect(told.page).toMatchObject({ state: "current" });
      expect(told.page).toEqual(asked.page);
      expect(told.ops).not.toContain("describeLocation");
    });

    it("the search head names the town of the page's own record, never the whereabouts' one", async () => {
      const elsewhere = described();
      elsewhere.data["gemeinde"] = { ...(elsewhere.data["gemeinde"] as object), name: "Anderswo" };
      const headOf = (page: unknown): string => {
        const x = page as { readonly name?: string; readonly facts?: Parameters<typeof stationMeta>[2]; readonly head?: { readonly title: string; readonly description: string } };
        if (x.head !== undefined) return JSON.stringify({ title: x.head.title, description: x.head.description });
        return JSON.stringify(stationMeta(x.name ?? "", "de", x.facts));
      };
      const own = headOf((await rendered(run, { told: true, cls })).page);
      const other = await rendered(run, { told: true, cls, point: elsewhere });
      expect(JSON.stringify(other.page)).toContain("Anderswo");
      expect(own).toMatch(/title/u);
      expect(headOf(other.page)).toBe(own);
      expect(own).not.toContain("Anderswo");
    });

    it("licence notes not split by source: the location is asked, so no card prints a note its source does not owe", async () => {
      const got = await rendered(run, {
        told: true,
        cls,
        patch: (s) => {
          delete s.meta["notesByFamily"];
          s.meta["notes"] = { condition: ["A made-up condition."], purpose: [] };
        },
      });
      expect(got.page).toMatchObject({ state: "current" });
      expect(got.ops.filter((x) => x === "describeLocation")).toHaveLength(1);
    });
  });
});

describe("the contract's description of a page's point", () => {
  it("is describeLocation's own data shape on both answers, so it holds every field the pages read", () => {
    type Schema = { readonly $ref?: string; readonly properties?: Readonly<Record<string, Schema>> };
    const schemas = SPEC.components?.schemas as Readonly<Record<string, Schema>>;
    const data = schemas["LocationEnvelope"]?.properties?.["data"]?.$ref;
    expect(data).toBe("#/components/schemas/LocationData");
    expect(schemas["ChargingSitePage"]?.properties?.["whereabouts"]?.$ref).toBe(data);
    expect(schemas["StationPageEnvelope"]?.properties?.["data"]?.properties?.["whereabouts"]?.$ref).toBe(data);
    // what the pages read of it (`whereaboutsOf`, `gemeindeOf`): the Gemeinde, the Land and the junction
    expect(Object.keys(schemas["LocationData"]?.properties ?? {})).toEqual(expect.arrayContaining(["gemeinde", "state", "junction"]));
  });
});

describe("the permits a page holds at once", () => {
  it("a person's page holds one fewer, a verified crawler's as many as before", async () => {
    const peaks = async (run: Render, cls: AgentClass | null) => ({ asked: (await rendered(run, { told: false, cls })).peak, told: (await rendered(run, { told: true, cls })).peak });
    expect({ stationPerson: await peaks(station, null), stationCrawler: await peaks(station, "search"), chargingPerson: await peaks(charging, null), chargingCrawler: await peaks(charging, "search") }).toEqual({
      stationPerson: { asked: 10, told: 9 },
      // eight reads and the bundle's 4 permits (the default of WEB_PLACE_CARDS_BUNDLE_PERMITS)
      stationCrawler: { asked: 12, told: 12 },
      chargingPerson: { asked: 2, told: 1 },
      chargingCrawler: { asked: 4, told: 4 },
    });
  });
});
