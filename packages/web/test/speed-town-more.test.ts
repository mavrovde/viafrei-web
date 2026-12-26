/**
 * A town's speed-check list past the card's read (viafrei-api#547, `cursor` of API 2.28.0): each further part behind a fold,
 * one read per opening, to the end of the list. Rows are SYNTHETIC on the recorded answer's shape.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import { townSpeedStep } from "../src/features/place/speed.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { heldPast, readTownSpeed, townFold, townMoreAskOf, townNextOf, townSizes, type TownRead } from "../src/blocks/speed-town.js";
import { cardMoreRoute } from "../src/lib/card-more.js";
import { API_BASE, snapshotOf } from "./api-mock.js";

type Row = Record<string, unknown>;
type Env = { data: Row; meta: Row };
const NOW = new Date("2026-12-23T11:00:00Z");
const AT = "50.73,7.1";
const AGS = "05314000";
const recorded = snapshotOf<Env>("listSpeedCameras")!;
const osm = (recorded.data["osm"] as Row[])[0]!;
const site = (i: number): Row => ({ ...osm, id: `se:${String(i)}`, kind: "measuring_site", street: `Weg ${String(i)}`, locationLabel: null, limitKmh: null, firstDay: null, lastDay: null, location: null });
/** An API whose list has `total` entries in parts of `size`; every address it is asked. */
function api(total: number, size: number, paged = true, more: (i: number) => Row = () => ({})) {
  const asked: URL[] = [];
  const fetchImpl = (url: string): Promise<Response> => {
    const u = new URL(url);
    asked.push(u);
    const from = Number((u.searchParams.get("cursor") ?? "c0").slice(1));
    const official = Array.from({ length: Math.max(0, Math.min(size, total - from)) }, (_, i) => ({ ...site(from + i), ...more(from + i) }));
    const page = paged ? { page: { limit: size, hasMore: true, nextCursor: from + size < total ? `c${String(from + size)}` : null } } : {};
    const body = { data: { official, officialTotal: total, osm: [], osmTotal: 0 }, meta: { ...recorded.meta, ...page } };
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }));
  };
  return { asked, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: fetchImpl as never, env: {} }) };
}
const NONE: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
const cardOf = (town: TownRead): string => renderPlaceCards("de", { ...NONE, speed: { ...town, data: { official: [], osm: [], officialTotal: 0, osmTotal: 0 } }, speedTown: town }, { label: "Beispielstadt", slug: "beispielstadt", now: NOW });
const urlOf = (html: string): URL => new URL(first(html, "details.pager[data-deps]")!.attrs["data-more"]!.replace(/&amp;/gu, "&"), "https://site.example");

describe("a town's whole speed-check list", () => {
  it("is reachable: the card's fold, then each part's, every entry once, to the end of the list", async () => {
    const a = api(25, 10);
    const town = (await readTownSpeed(a.cache, "de", AT, AGS))!;
    const page = cardOf(town);
    expect(text(first(page, "details.pager[data-deps] summary")!)).toBe("Nächste 15 (11–25 von 25)");
    expect(page).not.toContain("hier nicht aufgeführt");
    const seen = all(page, "li").map(text).filter((t) => t.includes("Weg "));
    let url = urlOf(page);
    let html = "";
    for (let i = 0; i < 2; i++) {
      const res = await cardMoreRoute(new Request(url), { cache: a.cache, timeoutMs: 1000, now: () => NOW });
      expect([res.status, res.headers.get("x-robots-tag"), res.headers.get("cache-control")]).toEqual([200, "noindex, nofollow", "no-store"]);
      html = await res.text();
      seen.push(...all(html, "li").map(text));
      if (i === 0) url = urlOf(html);
    }
    expect(seen.map((t) => /Weg \d+/u.exec(t)![0])).toEqual(Array.from({ length: 25 }, (_, i) => `Weg ${String(i)}`));
    expect(text(first(html, ".pager__end")!)).toBe("Ende der Liste (25 Einträge)");
    expect(first(html, "details")).toBeNull();
    // the same question each time, the cursor alone moved
    expect(a.asked.map((u) => u.searchParams.get("cursor"))).toEqual([null, "c10", "c20"]);
    expect(new Set(a.asked.map((u) => ["at", "ags", "limit", "radius_m"].map((k) => u.searchParams.get(k)).join())).size).toBe(1);
  });
  it("a part lists its rows with a place of their own too, and says how many are not shown: every entry is accounted for", async () => {
    const located = { location: { lat: 50.9, lon: 7.3 } };
    const over = { kind: "mobile_announced", firstDay: "2026-12-01", lastDay: "2026-12-02" };
    const a = api(30, 10, true, (i) => (i === 3 || i === 12 ? located : i === 14 || i === 25 ? over : {}));
    const page = cardOf((await readTownSpeed(a.cache, "de", AT, AGS))!);
    expect(page).toContain("hier nicht aufgeführt: 1<");
    const part = await (await cardMoreRoute(new Request(urlOf(page)), { cache: a.cache, timeoutMs: 1000, now: () => NOW })).text();
    expect(all(part, "li").map(text).filter((t) => t.includes("Weg "))).toHaveLength(9);
    expect(part).toContain("Weg 12");
    expect(part).toContain("hier nicht aufgeführt: 1<");
    const whole = cardOf((await readTownSpeed(api(5, 10, true, (i) => (i === 3 ? located : {})).cache, "de", AT, AGS))!);
    expect(whole).toContain("hier nicht aufgeführt: 1<");
  });
  it("a check the card lists by its own read stands in no later part again, and the part says how many it leaves out", async () => {
    const located = { location: { lat: 50.73, lon: 7.1 } };
    const a = api(30, 10, true, (i) => ([3, 12, 25].includes(i) ? located : {}));
    const town = (await readTownSpeed(a.cache, "de", AT, AGS))!;
    const ring = [3, 12, 25].map((i) => ({ ...site(i), ...located }));
    const page = renderPlaceCards("de", { ...NONE, speed: { ...town, data: { official: ring, osm: [], officialTotal: 3, osmTotal: 0 } }, speedTown: town }, { label: "Beispielstadt", slug: "beispielstadt", now: NOW });
    const step = async (u: URL): Promise<string> => (await cardMoreRoute(new Request(u), { cache: a.cache, timeoutMs: 1000, now: () => NOW })).text();
    // the row the first part holds itself is not asked for again
    expect(urlOf(page).searchParams.getAll("held")).toEqual(["se:12", "se:25"]);
    const second = await step(urlOf(page));
    expect(urlOf(second).searchParams.getAll("held")).toEqual(["se:25"]);
    const third = await step(urlOf(second));
    const seen = [page, second, third].flatMap((h) => all(h, "li").map(text).filter((t) => t.includes("Weg ")).map((t) => /Weg \d+/u.exec(t)![0]));
    expect(seen).toHaveLength(30);
    expect(new Set(seen).size).toBe(30);
    for (const part of [second, third]) expect(part).toContain("hier nicht aufgeführt: 1<");
    expect(page).not.toContain("hier nicht aufgeführt");
    const asked = (ids: string[]): unknown => townMoreAskOf(new URLSearchParams([...urlOf(second).searchParams].filter(([k]) => k !== "held").concat(ids.map((id) => ["held", id]))));
    expect(asked(Array.from({ length: 50 }, () => "x".repeat(128)))).not.toBeNull();
    for (const bad of [[""], ["x".repeat(129)], Array.from({ length: 51 }, () => "x")]) expect(asked(bad)).toBeNull();
    // a row with an overlong id costs the reader no fold: it is not named
    expect(heldPast(town, ["y".repeat(129), "se:3", "se:12"])).toEqual(["se:12"]);
  });
  it("an API without pages gives the number alone, a list that is whole neither", async () => {
    const old = (await readTownSpeed(api(25, 10, false).cache, "de", AT, AGS))!;
    expect(old.list.next).toBeNull();
    expect(cardOf(old)).toContain("hier nicht aufgeführt: 15");
    expect(first(cardOf(old), "details.pager[data-deps]")).toBeNull();
    const whole = cardOf((await readTownSpeed(api(5, 10).cache, "de", AT, AGS))!);
    expect(whole).not.toContain("hier nicht aufgeführt");
    expect(first(whole, "details.pager[data-deps]")).toBeNull();
  });
  it("the fold: a link for a page without a script, its words in the page's language, none past the end or for a bad cursor", async () => {
    const town = (await readTownSpeed(api(900, 10).cache, "en", AT, AGS))!;
    const html = townFold("en", townNextOf(town, 10, []));
    expect(first(html, "a")!.attrs["rel"]).toBe("nofollow");
    expect(first(html, "a")!.attrs["href"]).toBe(first(html, "details")!.attrs["data-more"]);
    expect(first(html, "details")!.attrs["data-loaded"]).toBe("200 more entries loaded");
    expect(text(first(html, "summary")!)).toBe("Next 200 (11–210 of 900)");
    expect(townNextOf(town, 900, [])).toBeNull();
    expect(townFold("en", null)).toBe("");
    for (const r of [null, undefined, { data: town.data, meta: town.meta, heldMs: 0, stale: false }]) expect(townNextOf(r, 1, [])).toBeNull();
    expect(townSizes(null)).toEqual({ here: 0, total: 0 });
    expect(townSizes(town)).toEqual({ here: 10, total: 900 });
  });
  it("a request that is malformed is refused, a failed read is said, an empty part ends the list", async () => {
    const good = { card: "speed", lang: "de", at: AT, ags: AGS, after: "c10", from: "10" };
    expect(townMoreAskOf(new URLSearchParams(good))).toEqual({ lang: "de", at: AT, ags: AGS, after: "c10", from: 10, held: [] });
    for (const o of [{ card: "x" }, { lang: "xx" }, { at: "1" }, { ags: "0531400" }, { ags: "053140000" }, { after: "" }, { after: "a b" }, { after: "a".repeat(513) }, { from: "0" }, { from: "1234567" }]) {
      expect(townMoreAskOf(new URLSearchParams({ ...good, ...o })), JSON.stringify(o)).toBeNull();
      const res = await cardMoreRoute(new Request(`https://site.example/fragment/more?${new URLSearchParams({ ...good, ...o }).toString()}`), { cache: api(25, 10).cache, timeoutMs: 1000 });
      expect(res.status).toBe(400);
    }
    const ask = townMoreAskOf(new URLSearchParams({ ...good, after: "c25" }))!;
    expect(await townSpeedStep(ask, { cache: api(25, 10).cache, timeoutMs: 1000 })).toBe('<p class="pcard__note pager__end">Ende der Liste (25 Einträge)</p>');
    const down = createApiCache({ baseUrl: API_BASE, fetchImpl: () => Promise.reject(new Error("down")), env: {} });
    const res = await cardMoreRoute(new Request(`https://site.example/fragment/more?${new URLSearchParams(good).toString()}`), { cache: down, timeoutMs: 1000 });
    expect(res.status).toBe(502);
    expect(BLOCKS_COPY.de.pager.listEnd).toContain("{n}");
  });
});
