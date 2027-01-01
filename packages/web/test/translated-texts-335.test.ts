/**
 * A publisher's German text on a page in another language: its translation, marked as an automatic one, with the way to
 * the German original and the models' credit; the general word alone while there is no translation. Asked of whole pages
 * from the stand-in, into whose answers the test plants SYNTHETIC translations as the contract gives them.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { createApiCache, SITE_CACHE_RULES } from "../src/api/cache.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import type { BlockRead } from "../src/blocks/common.js";
import { stopAlertsHtml } from "../src/blocks/place-alerts.js";
import { fetchTilesFromApi } from "../src/home/from-api.js";
import { resolveStationPageFromApi } from "../src/features/station/resolve.js";
import { OPUS_MT_CREDIT } from "../src/shared/translation.js";
import type { Lang } from "../src/site/pages.js";
import { resolvePlacePageFromApi } from "./place-page-api.js";
import { statePageOf } from "./state-page-of.js";

// as the infrastructure sets it: the settings are read when they are first imported
vi.hoisted(() => {
  process.env["WEB_API_OWN_LANGUAGE"] = "1";
});

const E = BLOCKS_COPY.en.entries;
const AT = new Date("2026-12-24T10:00:00Z");
const FIELDS = ["header", "position", "stateExplanation", "what", "text", "reservedWhen"] as const;
type Obj = Record<string, unknown>;
const CITY = "koeln";
const KVB_LIFT = { id: "kvb:011-51", sourceFamily: "kvb_aufzugsstoerung", equipmentNo: null, label: "011-51", descriptionShown: false, position: "SYNTHETIC: KVB's own words of a lift" };
const SHARED_LIFT = { id: "db:77", sourceFamily: "db_fasta", equipmentNo: "4711", nameShared: true, position: "SYNTHETIC: a name two units have" };
/** The words planted for a text, as a page prints them: escaped. */
/** A number of a text, another for every text: two names must not read the same. */
const signOf = (t: string): string => String([...t].reduce((n, c) => (n * 31 + (c.codePointAt(0) ?? 0)) % 1_000_003, 7));
const plantedFor = (field: string, original: string): string => `EN ${field} &lt;${signOf(original)}&gt;`;
const strings = (v: unknown): string => (typeof v === "string" ? v : typeof v === "object" && v !== null ? Object.values(v).map(strings).join("\n") : "");

let api: Awaited<ReturnType<typeof startApiStandIn>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: AT });
  api = await startApiStandIn({ city: { mode: "answer", clock: AT.getTime() } });
});
afterAll(async () => {
  vi.useRealTimers();
  await api.close();
});

/** A cache whose answers carry a translation of each such text, in `state`; the languages asked of each path. */
function planted(state: "done" | "pending" | "none"): { readonly cache: ReturnType<typeof createApiCache>; readonly asked: Map<string, Set<string>> } {
  const asked = new Map<string, Set<string>>();
  const plant = (v: unknown, lang: string): void => {
    if (typeof v !== "object" || v === null) return;
    const o = v as Obj;
    const inner = Object.values(o);
    for (const f of Array.isArray(v) ? [] : FIELDS) {
      if (typeof o[f] === "string") o[`${f}Translation`] = { language: lang, machine: f !== "reservedWhen", state, text: state === "done" ? `${lang.toUpperCase()} ${f} <${signOf(o[f] as string)}>` : null };
    }
    inner.forEach((x) => plant(x, lang));
  };
  /** SYNTHETIC rows where the stand-in has none: a Land's alert, a report the glossary does not hold, a lift out of service. */
  const rows = (path: string, data: unknown): void => {
    const d = data as Obj & { topics?: { reports?: { figures?: { items?: Obj[] } }; jams?: { figures?: { longest?: Obj[] } } }; facilities?: Obj[] };
    if (path.endsWith("/service-alerts")) Object.assign(d, { alerts: [{ header: "Linie 18 fährt nicht", lines: ["18"], until: null, sourceFamilies: [] }], total: 1 });
    for (const x of d.topics?.reports?.figures?.items ?? []) x["what"] = "Baumfällarbeiten am Hang";
    for (const x of d.topics?.jams?.figures?.longest ?? []) Object.assign(x, { origin: "police", where: "A1 · 4 km Stau", text: "4 km Stau", direction: null });
    for (const x of d.facilities ?? []) if (x["state"] === "inactive") x["stateExplanation"] = "Reparatur";
    // two lifts whose published name a page may not show: KVB's own description, and a name shared by several units
    const lift = { kind: "elevator", state: "unknown", stateExplanation: null, since: null, nameShared: false };
    d.facilities?.push({ ...lift, ...KVB_LIFT }, { ...lift, ...SHARED_LIFT });
  };
  const fetchImpl = async (url: string, init: unknown): Promise<Response> => {
    const u = new URL(url);
    const lang = u.searchParams.get("lang") ?? "de";
    asked.set(u.pathname, (asked.get(u.pathname) ?? new Set()).add(lang));
    const r = await fetch(url, init as RequestInit);
    const body = (await r.json()) as Obj;
    if (r.ok) rows(u.pathname, body["data"]);
    if (lang !== "de") plant(body["data"], lang);
    return new Response(JSON.stringify(body), { status: r.status, headers: { "content-type": "application/json" } });
  };
  return { cache: createApiCache({ baseUrl: api.url, fetchImpl: fetchImpl as never, env: {}, rules: SITE_CACHE_RULES }), asked };
}
type Page = (lang: Lang, cache: ReturnType<typeof createApiCache>) => Promise<string>;
const station: Page = async (lang, cache) => strings(await resolveStationPageFromApi(lang, "koeln-hbf", { cache }));
const state: Page = async (lang, cache) => strings(await statePageOf(lang, "nordrhein-westfalen", { cache }));
const city: Page = async (lang, cache) => strings(await resolvePlacePageFromApi(lang, CITY, { cache }));
const home: Page = async (lang, cache) => strings(await fetchTilesFromApi(lang, { cache, timeoutMs: 5000, fuel: true } as never));

describe("with a finished translation", () => {
  it.each([
    ["a station's disruptions", station, "#pcard-station-alerts", "EN header", "/de/station/koeln-hbf#pcard-station-alerts"],
    ["the stops around a station", station, "#pcard-station-nearby", "EN header", "/de/station/koeln-hbf#pcard-station-nearby"],
    ["a Land's alerts", state, "#state-rail", "EN header", "/de/state/nordrhein-westfalen#state-rail"],
    ["a city's stops", city, "#pcard-stations", "EN header", "/de/place/koeln#pcard-stations"],
    ["a station's own cards", station, "#pcard-stations", "EN header", "/de/station/koeln-hbf#pcard-stations"],
    ["the home's reports", home, "#tile-reports", "EN what", "/de#tile-reports"],
    ["the home's jams", home, "#tile-jams", "EN text", "/de#tile-jams"],
  ] as const)("%s: marked, credited, the German original one link away", async (_name, page, card, words, href) => {
    const html = await page("en", planted("done").cache);
    const block = first(html, card)!;
    expect(all(block, "q[lang=\"en\"]").map(text).some((q) => q.startsWith(words))).toBe(true);
    expect(all(block, ".entry__machine").map(text)).toContain(E.autoTranslation);
    // the API's text is text: its markup is written, never read
    expect(html).toMatch(new RegExp(`${words.trim()} &lt;[0-9]+&gt;`, "u"));
    expect(html).not.toMatch(/EN \w+ <\d/u);
    expect(text(block)).toContain(`${E.translatedNote} ${OPUS_MT_CREDIT}`);
    expect(all(block, 'a[hreflang="de"]').map((a) => a.attrs["href"])).toContain(href);
  });
  it("the German page prints the publishers' words and asks for no translation", async () => {
    const { cache, asked } = planted("done");
    const html = (await station("de", cache)) + (await state("de", cache));
    expect([...asked.values()].flatMap((l) => [...l])).not.toContain("en");
    expect(html).not.toContain("entry__machine");
  });
  it("a lift's place and reason stand plain in its row, said once under the list to be translated; one the publisher withholds stays its number", async () => {
    const html = await station("en", planted("done").cache);
    const lifts = first(html, "#pcard-station-lifts")!;
    expect(text(lifts)).toMatch(/EN position <\d+>: /u);
    expect(html).toMatch(/EN position &lt;\d+&gt;/u);
    expect(html).toContain(BLOCKS_COPY.en.station.live.liftReason.replace("{r}", plantedFor("stateExplanation", "Reparatur")));
    expect(all(lifts, "li q")).toEqual([]);
    // neither the words nor their translation, but the unit's own number
    for (const x of [KVB_LIFT, SHARED_LIFT]) {
      expect(html).not.toContain(plantedFor("position", x.position));
      expect(html).not.toContain(x.position);
    }
    expect(text(lifts)).toContain("011-51");
    expect(text(lifts)).toContain("4711");
    expect(all(lifts, ".pcard__note").map(text).filter((n) => n.startsWith(E.translatedNote))).toHaveLength(1);
  });
  it("each page is asked in its own language", async () => {
    const { cache, asked } = planted("done");
    await station("ru", cache);
    for (const [path, langs] of asked) if (/facilities|\/page$|stop-boards/u.test(path)) expect([...langs], path).toEqual(["ru"]);
  });
});

describe("without one", () => {
  it.each(["pending", "none"] as const)("%s: the general word, and that the words are on the German page; no German text", async (s) => {
    const { cache } = planted(s);
    for (const [page, card] of [[station, "#pcard-station-alerts"], [state, "#state-rail"]] as const) {
      const block = first(await page("en", cache), card)!;
      expect(text(block)).toContain(BLOCKS_COPY.en.state.alert.alert);
      expect(text(block)).toContain(BLOCKS_COPY.en.state.alert.germanOnly);
      expect(all(block, ".entry__machine")).toEqual([]);
    }
  });
});

describe("the alerts under a place's stops", () => {
  const read = (alerts: readonly Obj[]): BlockRead => ({ data: { stops: [{ name: "Dom", alerts }] }, meta: {} as BlockRead["meta"], heldMs: 0, stale: false });
  const alert = (o: Obj): Obj => ({ header: "Umleitung", lines: ["18"], namesStop: true, sourceFamilies: ["f"], ...o });
  const t = (words: string, language = "en"): Obj => ({ headerTranslation: { language, machine: true, state: "done", text: words } });
  it("one translated and one not: both notes, and a translation cut in the first line is whole in the fold", () => {
    const long = "Diversion because of works ".repeat(8).trim();
    const html = stopAlertsHtml("en", read([alert(t(long)), alert({ header: "Ausfall" })]), AT, null).html;
    expect(html).toContain(" …</q>");
    expect(html).toContain(`>${long}</q>`);
    expect(html).toContain(E.translatedNote);
    expect(html).toContain(BLOCKS_COPY.en.place.stations.germanOnly);
    expect(html).not.toMatch(/Umleitung|Ausfall|hreflang/u);
  });
  it("a translation that says the original again is the original: German, not called automatic, and nothing is missing", () => {
    const html = stopAlertsHtml("en", read([alert(t("Umleitung"))]), AT, "/de/x").html;
    expect(html).toContain('lang="de">Umleitung</span>');
    for (const no of [E.autoTranslation, E.translatedNote, BLOCKS_COPY.en.place.stations.germanOnly, "hreflang"]) expect(html, no).not.toContain(no);
  });
  it("a translation into another language is none", () => {
    const html = stopAlertsHtml("en", read([alert(t("Объезд", "ru"))]), AT).html;
    expect(html).not.toContain("Объезд");
    expect(html).toContain(BLOCKS_COPY.en.place.stations.germanOnly);
  });
});
