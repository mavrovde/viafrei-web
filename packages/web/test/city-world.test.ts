/**
 * The browser suites' one town with the surroundings blocks (`e2e/api-world-city.ts`), without a browser: its answers hold
 * to the API's schemas, its page carries every block, no other place's bundle has any of them, and two reads within a
 * quarter hour are the same answer (a screenshot does not depend on the minute it was taken).
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { CITY_BLOCKS, CITY_SLUG, COACH_REMARK, LOADING_RULE, forecastAt, withCityCards, type CityMode } from "../e2e/api-world-city.js";
import { FROZEN_AT } from "../scripts/visual.js";
import { createApiCache, SITE_CACHE_RULES } from "../src/api/cache.js";
import { NEW_PLACE_CARDS } from "../src/api/place-cards.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { resolvePlacePageFromApi } from "./place-page-api.js";
import { violationsOf, type Schema } from "./schema-violations.js";

const contract = (JSON.parse(readFileSync(new URL("./fixtures/api-openapi.json", import.meta.url), "utf8")) as { readonly components: { readonly schemas: Readonly<Record<string, Schema>> } }).components;
const SCHEMA = { cityTraffic: "CityTrafficEnvelope", roadContext: "RoadContextEnvelope", coaches: "CoachesEnvelope" } as const;
type Bundle = { data: Record<string, { status: number; answer: { data: Record<string, unknown>[] } }>; meta: Record<string, unknown> };

const city: { mode: CityMode; clock?: number } = { mode: "answer" };
let api: Awaited<ReturnType<typeof startApiStandIn>>;
beforeAll(async () => {
  api = await startApiStandIn({ city });
});
afterAll(async () => {
  await api.close();
});
const bundle = async (place: string, at: string): Promise<Bundle> => (await (await fetch(`${api.url}/v1/place-cards?at=${at}&place=${place}&lang=de`)).json()) as Bundle;
const BONN_AT = "50.73700,7.09800";

describe("the world's town with the surroundings blocks", () => {
  it("its cards and its forecast hold to the API's schemas", async () => {
    const b = await bundle(CITY_SLUG, BONN_AT);
    for (const k of NEW_PLACE_CARDS) expect(violationsOf(b.data[k]?.answer, contract.schemas[SCHEMA[k]]!, contract.schemas), k).toEqual([]);
    const forecasts = b.data["parking"]!.answer.data.flatMap((x) => (x["forecast"] === undefined ? [] : [x["forecast"]]));
    expect(forecasts.length).toBeGreaterThan(0);
    const bays = (b.data["parking"]!.answer as unknown as { meta: { around: { roadContext: unknown[] } } }).meta.around.roadContext;
    expect(bays).toHaveLength(2);
    for (const x of bays) expect(violationsOf(x, contract.schemas["ParkingContextItem"]!, contract.schemas)).toEqual([]);
    for (const f of forecasts) expect(violationsOf(f, contract.schemas["ParkingForecast"]!, contract.schemas)).toEqual([]);
  });
  it("no other place has any of them", async () => {
    const b = await bundle("koeln", "50.94130,6.95830");
    for (const k of NEW_PLACE_CARDS) expect(b.data).not.toHaveProperty(k);
    expect(JSON.stringify(b)).not.toContain("forecast\":");
  });
  it("another place's bundle, and any other read, is handed on untouched", () => {
    const body = { data: { parking: { status: 200, answer: { data: [] } } } };
    expect(withCityCards(body, "/v1/place-cards", new URLSearchParams({ place: "koeln" }), "answer")).toBe(body);
    expect(withCityCards(body, "/v1/nearby", new URLSearchParams({ place: CITY_SLUG }), "answer")).toBe(body);
  });
  it("two reads within a quarter hour are the same answer, and the forecast is for the hour of the read", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const at = (iso: string): string => {
        vi.setSystemTime(new Date(iso));
        return JSON.stringify(withCityCards({ data: { parking: { status: 200, answer: { data: [{ kind: "park_and_ride", occupancy: null }], meta: {} } } } }, "/v1/place-cards", new URLSearchParams({ place: CITY_SLUG }), "answer"));
      };
      expect(at("2026-10-03T08:14:59Z")).toBe(at("2026-10-03T08:00:00Z"));
      expect(at("2026-10-03T08:15:00Z")).not.toBe(at("2026-10-03T08:00:00Z"));
    } finally {
      vi.useRealTimers();
    }
    expect((forecastAt(Date.parse("2026-10-03T21:30:00Z"))["bands"] as unknown[])[0]).toEqual({ class: "yellow", fromTime: "23:00", toTime: "00:00" });
  });
  it.each([["de", "the real clock", undefined], ["ru", "the real clock", undefined], ["de", "the visual gate's clock", FROZEN_AT.getTime()], ["ru", "the visual gate's clock", FROZEN_AT.getTime()]] as const)("its page carries every block (%s, %s)", async (lang, _clock, at) => {
    if (at === undefined) delete city.clock;
    else city.clock = at;
    const cache = createApiCache({ baseUrl: api.url, fetchImpl: fetch, env: {}, rules: SITE_CACHE_RULES });
    const page = await resolvePlacePageFromApi(lang, CITY_SLUG, { cache, now: () => new Date(), cardsBundle: true });
    if (page?.kind !== "page") throw new Error(`no page: ${String(page?.kind)}`);
    const html = page.place.html;
    for (const b of CITY_BLOCKS) {
      expect(first(html, `#pcard-${b.card} #${b.id}`), b.id).not.toBeNull();
      expect(html.split(`aria-labelledby="${b.id}"`)[1]?.split("</ul>")[0]?.split("<li>").length, b.id).toBe(b.rows + 1);
    }
    expect(first(html, "#pcard-parking [data-forecast]")).not.toBeNull();
    // the bays: each rule and remark, the ban with its times, and what the on-street list leaves out
    const sp = BLOCKS_COPY[lang].place.rc.streetParking;
    const parking = text(first(html, "#pcard-parking")!);
    expect(parking).toContain(`${sp.rule.no_stopping} ${sp.days.mon_fri} 06:00–09:00`);
    expect(parking).toContain(sp.partial.slice(1));
    expect(parking).toContain(COACH_REMARK);
    expect(text(first(html, "#pcard-roads")!)).toContain(LOADING_RULE);
    if (lang === "ru") expect(all(html, 'q[lang="de"]').map((q) => text(q))).toEqual(expect.arrayContaining([COACH_REMARK, LOADING_RULE]));
    if (lang === "de") expect(text(first(html, "#pcard-parking")!)).toMatch(/12.*Prognose des Herausgebers/su);
    expect(html).not.toContain("NaN");
  });
});
