/**
 * #1043 (c), the prod finding of 2026-12-13: on 0.11.x the station page's "nearby" card linked each stop by its stop
 * place while the stop view asked another list with other keys, so every linked view answered 404. Here both sides are
 * one read of the API, and this file holds the contract end to end: EVERY stop view the station page links answers its
 * page at that very address, in every language, on the recorded answer and on keys of the shapes production carries.
 */
import { describe, expect, it } from "vitest";
import { all } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { resolveStationPageFromApi } from "../src/features/station/resolve.js";
import { resolveStationStop } from "../src/features/station/resolve-stop.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, RELEASE_A, UNRECORDED, createApiMock, snapshotOf, withAddedFields, type MockReply } from "./api-mock.js";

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
  const m = createApiMock({ fields: "all", offered: RELEASE_A, respond: { getStationPage: stationPage, ...respond } });
  return { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 1000, now: () => NOW };
};

/** Every stop view the station page links (the map's letters and the list's names), as written. */
async function linkedStops(lang: Lang, slug: string, api: ReturnType<typeof setup>): Promise<string[]> {
  const page = await resolveStationPageFromApi(lang, slug, api);
  expect(page.state, `${lang} ${slug}`).toBe("current");
  if (page.state !== "current") return [];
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
    expect(a.state, href).toBe("current");
    if (a.state === "current") expect(a.path, href).toBe(href);
  }
  return links;
}

describe("every stop view the station page links answers 200", () => {
  it.each(LIVE_LANGS)("%s: the recorded walk around Köln Hbf", async (lang) => {
    await expectEveryLinkAnswers(lang, "koeln-hbf", setup(), 2);
  });

  it("a stop is linked by its own page key, the first; one whose key no address can carry, or without one, is listed and never linked", async () => {
    const s = snapshotOf<Env>("listStopBoards");
    if (s === undefined) throw new Error("no recorded listStopBoards");
    withAddedFields("listStopBoards", s);
    const base = s.data.stops.find((x) => x["stopId"] === "de:05315:11212:2")!;
    const near = (pageKeys: unknown, name: string, distanceM: number) => ({ ...base, pageKeys, name, slug: null, distanceM });
    const stops = [
      ...s.data.stops,
      near(["de-13075-6431", "de-13075-6432"], "Folded", 120),
      near(["de-08212-1003_G"], "Underscore", 130),
      near(["de-09676-Bahnhofstraße"], "Umlaut", 140),
      near([`de-09676-${"9".repeat(61)}`], "Long", 150),
      near([], "None", 160),
      near(undefined, "Absent", 170),
    ];
    const api = setup({ listStopBoards: () => ({ status: 200, body: { ...s, data: { ...s.data, stops } } }) });
    for (const lang of ["de", "en"] as const) {
      const links = await expectEveryLinkAnswers(lang, "koeln-hbf", api, 4);
      const under = links.map((h) => h.split("/").at(-1));
      expect(under).toEqual(expect.arrayContaining(["de-13075-6431", "de-08212-1003_G"]));
      expect(under).toHaveLength(4);
      const page = await resolveStationPageFromApi(lang, "koeln-hbf", api);
      const list = page.state === "current" ? page.html : "";
      for (const name of ["Folded", "Umlaut", "Long", "None", "Absent"]) expect(list, name).toContain(name);
    }
  });
});
