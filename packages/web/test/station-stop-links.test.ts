/**
 * #1043 (c), the prod finding of 2026-12-13: on 0.11.x the station page's "nearby" card linked each stop by its stop
 * place (`/v1/stop-boards`, `familyOf`) while the stop view asked the digest, whose keys are DELFI's root ids (a quay,
 * `de-13075-6431-1-2`, for 97 % of them): every linked view answered 404. Here both sides are one read of the API, and
 * this file holds the contract end to end: EVERY stop view the station page links answers its page, in every language,
 * on the recorded answer and on stop ids of the shapes prod carries (a quay under a stop place, a blank after the stop
 * place, a stop place of other characters or past the key's length); a key naming no stop of the walk is a 404.
 */
import { describe, expect, it } from "vitest";
import { all } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { familyOf, STOP_KEY } from "../src/features/station/stops.js";
import { resolveStationPageFromApi } from "../src/features/station/resolve.js";
import { resolveStationStop } from "../src/features/station/resolve-stop.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, UNRECORDED, createApiMock, snapshotOf, type MockReply } from "./api-mock.js";

const NOW = new Date("2026-12-01T18:45:00Z");
type Env = { data: { stops: Record<string, unknown>[] }; meta: Record<string, unknown> };
type Section = Record<string, unknown> & { id: string };
/** The recorded page answer with the proposal's SYNTHETIC header (its slug: the card links a stop view only under one). */
const stationPage = (): MockReply => {
  const s = snapshotOf<{ data: { sections: Section[] } }>("getStationPage");
  if (s === undefined) throw new Error("no recorded getStationPage");
  const header = (UNRECORDED.keys["getStationPage.stationId"]?.["x-example"] as { header: Record<string, unknown> }).header;
  return { status: 200, body: { ...s, data: { ...s.data, sections: s.data.sections.map((x) => (x.id === "header" ? { ...x, header: { ...header } } : x)) } } };
};
const setup = (respond: Readonly<Record<string, (url: URL) => MockReply>> = {}) => {
  const m = createApiMock({ fields: "all", respond: { getStationPage: stationPage, ...respond } });
  return { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 1000, now: () => NOW };
};

/** Every stop view the station page links (the map's letters and the list's names), as written. */
async function linkedStops(lang: Lang, slug: string, api: ReturnType<typeof setup>): Promise<string[]> {
  const page = await resolveStationPageFromApi(lang, slug, api);
  expect(page.kind, `${lang} ${slug}`).toBe("page");
  if (page.kind !== "page") return [];
  const prefix = `/${lang}/station/${slug}/stop/`;
  return [...new Set(all(page.html, "a").flatMap((a) => (a.attrs["href"] ?? "").startsWith(prefix) ? [a.attrs["href"] as string] : []))];
}

/** Each linked view, read as the stop route reads it: its page, at the very address linked. */
async function expectEveryLinkAnswers(lang: Lang, slug: string, api: ReturnType<typeof setup>, atLeast: number): Promise<string[]> {
  const links = await linkedStops(lang, slug, api);
  expect(links.length, `${lang}: stop links`).toBeGreaterThanOrEqual(atLeast);
  const prefix = `/${lang}/station/${slug}/stop/`;
  for (const href of links) {
    const a = await resolveStationStop(lang, slug, href.slice(prefix.length), api);
    expect(a.kind, href).toBe("page");
    if (a.kind === "page") expect(a.path, href).toBe(href);
  }
  return links;
}

describe("every stop view the station page links answers 200", () => {
  it.each(LIVE_LANGS)("%s: the recorded walk around Köln Hbf", async (lang) => {
    await expectEveryLinkAnswers(lang, "koeln-hbf", setup(), 2);
  });

  it("the stop ids prod carries: a quay, a blank after the stop place, other characters, past the key's length", async () => {
    const s = snapshotOf<Env>("listStopBoards");
    if (s === undefined) throw new Error("no recorded listStopBoards");
    const base = s.data.stops.find((x) => x["stopId"] === "de:05315:11212:2")!;
    const near = (stopId: string, name: string, distanceM: number) => ({ ...base, stopId, name, slug: null, distanceM });
    const stops = [
      ...s.data.stops,
      near("de:13075:6431:1:2", "Quay", 120), // DELFI's root id is the quay: the key is its stop place
      near("de:09676:99383 :0:1", "Blank", 130), // prod's one root with a blank after its stop place
      near("de:09676:Bahnhofstraße:1", "Umlaut", 140), // no key can name it: listed, never linked
      near(`de:09676:${"9".repeat(61)}`, "Long", 150), // past the key's 60 characters: listed, never linked
    ];
    const api = setup({ listStopBoards: () => ({ status: 200, body: { ...s, data: { ...s.data, stops } } }) });
    for (const lang of ["de", "en"] as const) {
      const links = await expectEveryLinkAnswers(lang, "koeln-hbf", api, 4);
      expect(links).toContain(`/${lang}/station/koeln-hbf/stop/de-13075-6431`);
      expect(links).toContain(`/${lang}/station/koeln-hbf/stop/de-09676-99383`);
      for (const h of links) expect(h, h).toMatch(/^\/[a-z]{2}\/station\/koeln-hbf\/stop\/[a-z]{2}-\d{5}-[A-Za-z0-9_.-]{1,60}$/u);
    }
  });

  it("a key naming no stop of the walk is a 404, as is a quay's four-part key; the 0.11 site's five-part quay key is gone (410)", async () => {
    for (const k of ["de-05315-99999", "de-05315-11212-2"]) expect((await resolveStationStop("de", "koeln-hbf", k, setup())).kind, k).toBe("missing");
    expect((await resolveStationStop("de", "koeln-hbf", "de-13075-6431-1-2", setup())).kind).toBe("gone");
  });

  it("every family folds to a key the stop view reads; a stop place no key can name has none", () => {
    for (const [id, f] of [
      ["de:05315:11211:1:11", "de:05315:11211"],
      ["de:05315:11201", "de:05315:11201"],
      ["de:05315:11901_G", "de:05315:11901_G"],
      ["de:09676:99383 :0:1", "de:09676:99383"],
      ["de:09676:Bahnhofstraße:1", null],
      [`de:09676:${"9".repeat(61)}`, null],
      ["000123", null],
    ] as const) {
      expect(familyOf(id), id).toBe(f);
      if (f !== null) expect(STOP_KEY.test(f.replaceAll(":", "-")), id).toBe(true);
    }
  });
});
