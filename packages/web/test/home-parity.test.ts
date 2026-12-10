/**
 * The home from viafrei-api (`WEB_API_SOURCES=home`) renders what today's home renders: every heading in its order and
 * every panel of "Deutschland jetzt" in its order, in every live language (`fixtures/todays-home-outline.json`,
 * recorded from today's page, never typed by hand: `bash packages/web/scripts/record-todays-home-outline.sh`, its
 * `_about` naming the commit and the pinned digest it was recorded from). Each port has its own test below:
 *  - the fuel tile reads GET /v1/fuel/national (owner 2026-12-10): per grade the median and the cheapest with its
 *    station, the Tankerkönig credit and the MTS-K note in the tile; no answer is the tile's "not readable right now";
 *  - the transit slot is shown only when live, as today: its one state, "arriving", is not shown;
 *  - a motorway block that did not arrive is left out with the live map's loader, as today; every other missing
 *    answer says what today's page says (the error tiles, the station block's error state).
 * The pages are rendered whole (Astro's container, `pages-992.ts`): the place and the questions stay the digest's on
 * both paths (the pinned digest's own renderer over its fixture, `e2e/real-digest.ts`), and the API is the mock
 * (`api-mock.ts`) behind a loopback origin, every operation its RECORDED answer or its contract example, and
 * GET /v1/germany/now's example with one SYNTHETIC change: its jams part answers (two cities, one jam), so the jams
 * tile is in today's shape, as today's fixture's is.
 */
import { createServer as createHttp } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { first, text } from "@viafrei/design/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { motorwayTopForHome } from "../src/blocks/motorway-top.js";
import { pageFromApi } from "../src/home/from-api.js";
import { LIVE_LANGS, pathFor, type Lang } from "../src/site/pages.js";
import { API_BASE, RELEASE_A, createApiMock, exampleOf, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";
import { counts, homeOutline, sectionById, type HomeOutline } from "./home-outline.js";
import { HOME, startPages, type Pages } from "./pages-992.js";

const RECORDED = JSON.parse(readFileSync(new URL("./fixtures/todays-home-outline.json", import.meta.url), "utf8")) as { readonly _about: string; readonly outline: Readonly<Record<string, HomeOutline>> };

type Now = { data: { topics: Record<string, unknown> }; meta: Record<string, unknown> };
/** GET /v1/germany/now's contract example, its jams part SYNTHETIC: two cities with jams, one jam on the A100. */
const germanyNow = (): Now => {
  const e = structuredClone(exampleOf<Now>("getGermanyNow", "example"));
  const r = e.data.topics["reports"] as { seen: unknown; sources: string[] };
  e.data.topics["jams"] = {
    outcome: "ok",
    cadenceSeconds: 60,
    seen: r.seen,
    sources: r.sources,
    missingSources: [],
    figures: {
      current: true,
      radiusKm: 25,
      rvwd: false,
      cities: [{ key: "berlin", placeId: null, count: 2 }, { key: "hamburg", placeId: null, count: 1 }],
      longest: [{ origin: "autobahn", city: "berlin", distanceM: 9000, roads: ["A100"], where: "A100 Beispiel · Richtung Neukölln", direction: null, text: null, queueKm: 3, delaySeconds: 600, since: "2026-03-29T23:00:00Z", jamType: null, sourceFamily: r.sources[0], alsoSourceFamilies: [] }],
    },
  };
  return e;
};

type Summary = { data: { parking: { key: string; count: number; sourceFamily: string; spaces?: number | null }[] }; meta: unknown };
/**
 * The RECORDED GET /v1/germany, recorded before the contract's `SummaryCount.spaces` (required since): every parking row
 * carries it, SYNTHETIC, null but the two largest lorry sources' (twenty spaces a site), so the lorry fact has its
 * spaces, as today's fixture's has.
 */
const national = (): Summary => {
  const s = structuredClone(snapshotOf<Summary>("getNationalSummary"));
  if (s === undefined) throw new Error("no recorded getNationalSummary");
  for (const r of s.data.parking) r.spaces = r.key === "truck_parking" && r.count > 10 ? r.count * 20 : null;
  return s;
};

const ok = (body: unknown): MockReply => ({ status: 200, body });
const down = (): MockReply => ({ status: 503, body: { type: "about:blank", title: "Service Unavailable", status: 503 } });

let pages: Pages;
const mocks: ApiMock[] = [];
const servers: { close(): Promise<void> }[] = [];
/** The mock API behind a loopback origin, as the site's cache reads it in production. */
async function apiAt(respond: Readonly<Record<string, (url: URL) => MockReply>> = {}): Promise<{ readonly url: string; readonly mock: ApiMock }> {
  const mock = createApiMock({ offered: RELEASE_A, fields: "all", respond: { getGermanyNow: () => ok(germanyNow()), getNationalSummary: () => ok(national()), ...respond } });
  mocks.push(mock);
  const s = createHttp((req, res) => {
    void mock.fetch(`${API_BASE}${req.url ?? "/"}`, { headers: {}, signal: new AbortController().signal }).then(
      async (r) => res.writeHead(r.status, { "content-type": r.headers.get("content-type") ?? "application/json" }).end(JSON.stringify(await r.json())),
      (e: unknown) => res.writeHead(500).end(String(e)),
    );
  });
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", () => r()));
  servers.push({ close: () => new Promise<void>((r) => s.close(() => r())) });
  return { url: `http://127.0.0.1:${String((s.address() as AddressInfo).port)}`, mock };
}

const SWITCHES = ["WEB_API_SOURCES", "WEB_HOME_SOURCE", "VIAFREI_API_URL", "VIAFREI_API_KEY"] as const;
/** The home in `lang`: from the API at `api` (null: today's digest path), the digest at `digest` (default: the fixture's). */
async function home(lang: Lang, api: string | null, digest?: string): Promise<string> {
  // each render starts from nothing kept, so a render shows its own reads only
  const kept = await pages.load("/src/lib/home-kept.ts");
  (kept["clearHomeKept"] as () => void)();
  for (const k of SWITCHES) delete process.env[k];
  if (api !== null) Object.assign(process.env, { VIAFREI_API_URL: api, WEB_API_SOURCES: "home" });
  try {
    return await pages.render(HOME, lang, digest === undefined ? {} : { digest });
  } finally {
    for (const k of SWITCHES) delete process.env[k];
  }
}

const textOf = (html: string): string => {
  const el = first(html, "section");
  return el === null ? "" : text(el);
};
let api = "";
beforeAll(async () => {
  pages = await startPages();
  api = (await apiAt()).url;
}, 120_000);
afterAll(async () => {
  await pages.close();
  for (const s of servers) await s.close();
  for (const m of mocks) m.assertClean();
});

describe("today's outline, recorded", () => {
  it("names its recorder, the commit and the pinned digest, and holds every live language", () => {
    expect(RECORDED._about).toMatch(/record-todays-home-outline\.sh, never by hand/u);
    expect(RECORDED._about).toMatch(/at commit [0-9a-f]{40}/u);
    expect(RECORDED._about).toMatch(/images\.pin digest, version \d+\.\d+\.\d+, sha256:[0-9a-f]{64}/u);
    expect(Object.keys(RECORDED.outline).sort()).toEqual([...LIVE_LANGS].sort());
  });

  // the digest path the recording was taken from is gone (the site reads viafrei-api alone, owner 2026-12-10): the
  // recording stays the reference the API's home is held to below
});

describe("the home from the API: today's headings and panels, in their order", () => {
  it.each([...LIVE_LANGS])("%s", async (lang) => {
    const today = RECORDED.outline[lang];
    if (today === undefined) throw new Error(`no recorded outline for ${lang}`);
    const ours = homeOutline(await home(lang, api));
    expect(ours.panels).toEqual(today.panels);
    expect(ours.headings).toEqual(today.headings);
  });
});

describe("the fuel tile: GET /v1/fuel/national", () => {
  it("is the national figures with their credit and the MTS-K note; the link to every price stays beside it", async () => {
    const { url, mock } = await apiAt();
    for (const lang of ["de", "en", "tr"] as const) {
      const ours = await home(lang, url);
      const tile = sectionById(ours, "tile-fuel") ?? "";
      expect(tile, lang).toMatch(/^<section class="tile is-ok/u);
      expect(tile, lang).toMatch(/Tankerk/u);
      expect(tile, lang).toContain('class="fuel-nat__purpose" lang="de"');
      expect(first(sectionById(ours, "now-energy") ?? "", `a[href="${pathFor("fuel", lang)}"]`), lang).not.toBeNull();
    }
    expect(mock.calls.map((c) => c.url.pathname).filter((p) => /fuel/u.test(p))).toEqual(["/v1/fuel/national", "/v1/fuel/national", "/v1/fuel/national"]);
  });

  it("no answer: the tile says the figures are not readable right now, no figure and no fuel source", async () => {
    const { url } = await apiAt({ getFuelNational: down });
    const tile = sectionById(await home("de", url), "tile-fuel") ?? "";
    expect(tile).toMatch(/^<section class="tile is-error"/u);
    expect(textOf(tile)).not.toMatch(/\d,\d{3}/u);
  });
});

describe("the transit slot: shown only when live, as today", () => {
  it("is not on the page: its one state, arriving, carries no figure", async () => {
    const html = await home("de", api);
    expect(html).not.toContain('id="tile-transit"');
    expect(pageFromApi("de", null, null, null).pending.transit).toBeNull();
  });
});

describe("when an answer is missing: what today's page says", () => {
  it("no API and no digest: today's outline with every source dead — the error tiles, no motorway block, the station block's error state", async () => {
    const dead = pages.deadUrl;
    for (const lang of ["de", "en"] as const) {
      const today = await home(lang, null, dead);
      const ours = await home(lang, dead, dead);
      expect(homeOutline(ours), lang).toEqual(homeOutline(today));
      for (const html of [today, ours]) {
        expect(html).not.toContain('id="motorway-top"');
        expect(html).not.toContain('id="lmap-home-slot"');
        expect(first(html, "section#station-top.station-top.is-error")).not.toBeNull();
        expect(first(html, ".wrap.roadlinks")).not.toBeNull();
        // every tile that read nothing is its error tile, no figure, no credit; the facts are left out
        for (const id of ["reports", "jams", "punctuality", "station", "lifts", "charging", "fuel", "lorry", "carparks"]) expect(sectionById(html, `tile-${id}`), `${lang} ${id}`).toMatch(/^<section class="tile is-error"/u);
        expect(html).not.toMatch(/id="fact-/u);
      }
    }
  });

  it("an answer past its freshness: the tile says stale with its age, as today's stale tile does; the outline stands", async () => {
    const stale = (): MockReply => {
      const e = germanyNow();
      const seen = { at: "2026-03-29T22:00:00Z", ageS: 7_440, staleAfterS: 1_800, stale: true };
      (e.data.topics["reports"] as { seen: unknown }).seen = seen;
      return ok(e);
    };
    const { url } = await apiAt({ getGermanyNow: stale });
    const html = await home("de", url);
    expect(sectionById(html, "tile-reports")).toMatch(/^<section class="tile is-stale"/u);
    expect(homeOutline(html)).toEqual(RECORDED.outline["de"]);
  });

  it("only GET /v1/motorways missing: the motorway block is left out with the map's loader, the rest stands", async () => {
    const { url } = await apiAt({ listMotorways: down });
    const html = await home("de", url);
    expect(html).not.toContain('id="motorway-top"');
    expect(html).not.toContain('id="lmap-home-slot"');
    expect(html).not.toContain('{"lang":"de","v":');
    expect(first(html, "section#station-top")?.attrs.class).toBe("station-top");
    expect(sectionById(html, "tile-reports")).toMatch(/^<section class="tile is-ok"/u);
    const whole = await home("de", api);
    expect(whole).toContain('id="motorway-top"');
    expect(whole).toContain('{"lang":"de","v":');
  });

  it("the block's states: only an answer that did not arrive is left out", () => {
    expect(motorwayTopForHome({ state: "error", html: "<section>x</section>" })).toEqual({ kind: "failed" });
    for (const state of ["ok", "empty", "stale", "unavailable"] as const) expect(motorwayTopForHome({ state, html: "<section>x</section>" }), state).toEqual({ kind: "ok", html: "<section>x</section>" });
  });
});

describe("the lists and links of Deutschland jetzt (on the mock: the recorded answers, the contract's examples)", () => {
  it("every panel today's page holds carries its rows and links", async () => {
    const html = await home("de", api);
    for (const id of ["tile-reports", "tile-jams", "tile-punctuality", "tile-station", "tile-charging", "tile-lorry", "tile-carparks", "motorway-top", "station-top"]) {
      const c = counts(sectionById(html, id) ?? "");
      expect(c.li, id).toBeGreaterThan(0);
      expect(c.a, id).toBeGreaterThan(0);
    }
  });
});
