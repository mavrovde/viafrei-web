/**
 * The place page's stations card linking a stop whose station page the OpenStreetMap match alone decided, shaped
 * like the live case of /de/place/hannover (its stop Steintor, a matched underground station). The place itself is
 * the recorded Cologne frame of the API mock; only the stop (Steintor, its slug and its catalogue entry) is the live
 * case. The stop's page is linked and the card's foot carries the match's ODbL notice, exactly
 * once. Before the card read the held station catalogue it linked such a page with no notice.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import type { Attribution } from "../src/home/germany-now.js";
import { resolvePlacePageFromApi } from "./place-page-api.js";
import { API_BASE, createApiMock, snapshotOf, type ApiMock } from "./api-mock.js";
import { appReference } from "./app-reference.js";
const { osmStationAttribution } = await appReference(import.meta.url, "digest:src/presentation/osm-station-notice.js");

type Env = { data: unknown; meta: Record<string, unknown> & { generatedAt: string; attribution: Attribution[] } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const ok = (body: unknown) => ({ status: 200, body });

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});

const SLUG = "hannover-steintor";
const TODAY_OSM = osmStationAttribution() as { text: string; url: string | null };
const OSM: Attribution = {
  family: "osm_underground_stations",
  domain: "transit",
  publisher: "OpenStreetMap-Mitwirkende",
  text: TODAY_OSM.text,
  licence: "ODbL 1.0",
  licenceUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
  shareAlike: true,
  shareAlikeOffer: "https://viafrei.de/impressum",
  termsUrl: null,
  sourceUrl: TODAY_OSM.url,
};

/** The recorded stop boards, the first stop renamed Steintor with its page (SYNTHETIC: the live case's slug). */
const stopBoards = (): Env => {
  const s = snap("listStopBoards");
  const d = s.data as { stops: Record<string, unknown>[] };
  d.stops = [{ ...d.stops[0], name: "Steintor", slug: SLUG }];
  return s;
};
/** The held catalogue marking Steintor as the match's and crediting the match. */
const catalogue = (): Env => {
  const e = snap("getStationPage");
  const item = { slug: SLUG, name: "Steintor", town: "Hannover", category: null, land: "Niedersachsen", municipalityCode: "03241001", sourceFamily: "delfi_static", odblDatabases: ["OpenStreetMap"] };
  return { data: { kind: "stations", total: 1, items: [item] }, meta: { ...e.meta, attribution: [...e.meta.attribution, OSM] } };
};

describe("the live Steintor stop (/de/place/hannover), on the recorded Cologne place frame: a matched stop linked from the stations card", () => {
  it("the stop's page linked, the match's notice exactly once, in the card's foot", async () => {
    const m = createApiMock({ fields: ["StopBoard.slug"], respond: { listStopBoards: () => ok(stopBoards()), listCatalogue: () => ok(catalogue()) } });
    mocks.push(m);
    const now = new Date(snap("listStopBoards").meta.generatedAt);
    const a = await resolvePlacePageFromApi("de", "koeln", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => now, cardsBundle: false });
    if (a?.kind !== "page") throw new Error(`no place page: ${String(a?.kind)}`);
    const card = first(a.place.html, "#pcard-stations");
    if (card === null) throw new Error("no stations card");
    expect(all(card, ".pcard__stop a").map((x) => x.attrs["href"])).toEqual([`/de/station/${SLUG}`]);
    expect(all(card, "footer.pcard__foot [data-osm-stations]")).toHaveLength(1);
    expect(a.place.html.match(/data-osm-stations/gu)).toHaveLength(1);
  });
});
