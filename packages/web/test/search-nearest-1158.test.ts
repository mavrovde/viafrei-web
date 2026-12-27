/**
 * 2.5.8 (AC 4) and #1158, on viafrei-api's reads alone: a search that found nothing lists the names nearest what was
 * typed (`listMotorways` `q`'s `suggestions`), each a search for that name, with its credits; and the header's station
 * lines carry their point and kind (`listStations`), so the location island keeps a picked station as a station.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all } from "@viafrei/design/testing";
import { headerSuggest } from "../src/features/search/header.js";
import { renderNone, searchHref } from "../src/features/search/print.js";
import { siteSearch } from "../src/features/search/search.js";
import { pointKey } from "../src/features/search/stations.js";
import { createSearchApiCache } from "../src/features/search/store.js";
import { API_BASE, RELEASE_A, createApiMock, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";
import { t } from "../src/i18n/index.js";

type Body = { data: unknown; meta: { generatedAt: string; attribution: { family: string }[] } & Record<string, unknown>; links?: unknown };
const snap = (id: string): Body => {
  const s = snapshotOf<Body>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const NOW = new Date(snap("listMotorways").meta.generatedAt);

/** FIXTURE, SYNTHETIC catalogue entries: the station pages, credited as the recorded station list is. */
const catalogue = (url: URL): MockReply => {
  const kind = url.pathname.split("/").pop() ?? "";
  const stations = snap("listStations");
  const meta = { ...stations.meta, attribution: kind === "stations" ? stations.meta.attribution : [] };
  const items = kind === "stations" ? [{ slug: "koeln-hbf", lastModified: null, name: "Köln Hbf", town: "Köln", category: 1, sourceFamily: "delfi_static" }] : [];
  return ok({ data: { kind, total: items.length, items }, meta, links: { self: url.toString() } });
};

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const apiOf = (respond: Readonly<Record<string, (url: URL) => MockReply>>) => {
  const m = createApiMock({ offered: RELEASE_A, fields: ["PlaceItem.slug", "Poi.id"], respond: { listCatalogue: catalogue, ...respond } });
  mocks.push(m);
  return { m, cache: createSearchApiCache(API_BASE, { fetchImpl: m.fetch, env: {}, now: () => NOW.getTime() }) };
};
/** `listMotorways`: the recorded list, and for a `q` no row, with `near` as its suggestions. */
const motorways = (near: readonly string[], asked: string[] = []) => (u: URL): MockReply => {
  const q = u.searchParams.get("q");
  if (q === null) return ok(snap("listMotorways"));
  asked.push(q);
  const s = snap("listMotorways");
  return ok({ ...s, data: [], ...(near.length === 0 ? {} : { suggestions: near }) });
};

describe("2.5.8 (AC 4) the nearest spellings", () => {
  it("nothing found: the API's suggestions, each a search for that name, with the read's credits", async () => {
    const asked: string[] = [];
    const none = (id: string) => (): MockReply => ok({ ...snap(id), data: [] });
    const { cache } = apiOf({ listMotorways: motorways(["Köln-Ost", "Köln-Mülheim"], asked), listPois: none("listPois"), listPlaces: none("listPlaces"), listAddresses: none("listAddresses") });
    const r = await siteSearch("de", "Xqzwv Ostt", { mode: "page", kind: null, page: 1 }, { cache });
    expect(r?.partial).toEqual([]);
    expect(r?.groups).toEqual([]);
    expect(asked).toContain("Xqzwv Ostt");
    const html = renderNone("de", "Xqzwv Ostt", r?.nearest ?? null);
    expect(html).toContain(t("de", "search.nearest"));
    expect(all(html, "a.place-opt").map((x) => x.attrs.href)).toEqual([searchHref("de", "Köln-Ost"), searchHref("de", "Köln-Mülheim")]);
    expect(r?.nearest?.credits).not.toBe("");
  });
  it("no suggestions given, or a number typed (never asked): no nearest", async () => {
    const { cache } = apiOf({ listMotorways: motorways([]) });
    expect((await siteSearch("de", "Xqzwv", { mode: "suggest" }, { cache }))?.nearest).toBeNull();
    const asked: string[] = [];
    const { cache: c2 } = apiOf({ listMotorways: motorways(["A 7"], asked) });
    expect((await siteSearch("de", "99999", { mode: "suggest" }, { cache: c2 }))?.nearest ?? null).toBeNull();
    expect(asked).not.toContain("99999");
  });
});

describe("#1158 the header's station lines carry their point", () => {
  it("pointKey: the island's key as 0.11.7's digest picked it, five decimals, off the cell grid; null out of range", () => {
    expect(pointKey(50.9430312345, 6.9587)).toBe("pt:50.94303,6.9587");
    expect(pointKey(50.94303, 6.958729)).toBe("pt:50.94303,6.95873");
    // a point on a cell's centre is nudged off it, so it names itself
    expect(pointKey(50.945, 6.9525)).toBe("pt:50.94501,6.9525");
    expect(pointKey(null, 6)).toBeNull();
    expect(pointKey(100, 6)).toBeNull();
  });
  it("a station listStations places: data-at and data-kind beside its page; a plain link when it is not answered", async () => {
    const list = snap("listStations");
    const row = { ...(list.data as Record<string, unknown>[])[0], name: "Köln Hbf", slug: "koeln-hbf", location: { lat: 50.943029, lon: 6.958729 } };
    const { m, cache } = apiOf({ listMotorways: motorways([]), listStations: () => ok({ ...list, data: [row] }) });
    const html = (await headerSuggest("de", "Köln Hbf", { cache })) ?? "";
    // the point has the header's 300 ms only: its read is the first to ask for a permit
    expect(m.calls[0]?.url.pathname).toBe("/v1/stations");
    // as 0.11.7's header: the stations' group links the page plainly, the places' group carries the station's point
    const lines = all(html, "a.place-opt").filter((x) => x.attrs.href === "/de/station/koeln-hbf");
    expect(lines.map((x) => x.attrs["data-at"] ?? null)).toEqual([null, "pt:50.94303,6.95873"]);
    expect(lines[1]?.attrs["data-kind"]).toBe("station");
    const { cache: down } = apiOf({ listMotorways: motorways([]), listStations: () => ({ status: 503, body: { type: "about:blank", title: "down", status: 503 } }) });
    const plain = all((await headerSuggest("de", "Köln Hbf", { cache: down })) ?? "", "a.place-opt").find((x) => x.attrs.href === "/de/station/koeln-hbf");
    expect(plain).toBeDefined();
    expect(plain?.attrs["data-at"]).toBeUndefined();
  });
});
