/**
 * viafrei-web#110: the place cards from viafrei-api carry each card's question line
 * (`pcard__ask`) and, for a person's view, the live answers `lib/place-asks.ts` puts under it — read through the API's
 * released operations (owner 2026-12-05: never a call to the MCP from the site). The ACs:
 *  1. every card the digest's path gives a question line has the same line, in all languages, in the same place;
 *  2. `place-asks.ts` fills the warnings, roads, health, charging and parking answers on the API path;
 *  3. (`place-pick-103.test.ts`) a pick's API cards require the line;
 *  4. the renderer parity of `place`: the cards' headings, question lines and link kinds against the digest's.
 *
 * RECORDED: `DIGEST` is the main app's digest render of its card goldens (`cards/__golden__/*.de.html`/`.en.html`
 * at release 2.6.57), the place's name as `{place}`: each non-error card's heading, its question lines and the link
 * kinds of its note. The answers' reads are the recorded `api-snapshots/` at Köln; SYNTHETIC rows are marked.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import { NEEDS } from "../src/features/place/rules.js";
import { readPlaceCards } from "../src/features/place/reads.js";
import { answerCreditsHtml } from "../src/lib/answer-html.js";
import { answerParts } from "../src/lib/ask.js";
import { chargingAsk, parkingAsk, pharmacyAsk, PLACE_ASKS_RING_M, readPlaceAsks, registerIdOf, roadsAsk, spliceAnswers, weatherAsk, WEATHER_LOOKAHEAD_H } from "../src/lib/place-asks.js";
import { resolvePlacePageFromApi } from "./place-page-api.js";
import { LIVE_LANGS as LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, exampleOf, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";
import { placeCards } from "../src/features/place/register.js";

const PLACE_CARD_ORDER = placeCards().map((card) => card.id);

type Env = { data: unknown; meta: Record<string, unknown> & { generatedAt: string } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const AT = "50.94132,6.95795";
const NOW = new Date(snap("listRoadConditions").meta.generatedAt);

/** RECORDED from the digest's card goldens (2.6.57): heading, question lines, the note's link — per card, per language. */
const DIGEST: Readonly<Record<"de" | "en", Readonly<Record<string, readonly [string, readonly string[], string]>>>> = {
  de: {
    warnings: ["⛈ Unwetter", ["Fragen Sie Ihren KI-Assistenten: Gibt es gerade eine Unwetterwarnung für {place}?", "Fragen Sie Ihren KI-Assistenten: Sag mir hier im Chat Bescheid, sobald es für {place} eine Unwetterwarnung gibt."], "/de/connect#clients"],
    stations: ["🚆 Öffentlicher Verkehr", ["Fragen Sie Ihren KI-Assistenten: Was fährt als Nächstes in {place} ab, und ist es pünktlich?", "Fragen Sie Ihren KI-Assistenten: Sag mir hier im Chat Bescheid, wenn die nächsten Abfahrten in {place} Verspätung haben."], "/de/connect#clients"],
    fuel: ["⛽ Tanken", ["Fragen Sie Ihren KI-Assistenten: Wo tanke ich in {place} gerade am günstigsten?"], "/de/connect#clients"],
    parking: ["🅿 Parken", ["Fragen Sie Ihren KI-Assistenten: Wo kann ich in {place} parken?"], "/de/connect#clients"],
    roads: ["🚧 Straßen", ["Fragen Sie Ihren KI-Assistenten: Gibt es Sperrungen oder Staus bei {place}?", "Fragen Sie Ihren KI-Assistenten: Sag mir hier im Chat Bescheid, wenn sich die Verkehrslage bei {place} ändert."], "/de/connect#clients"],
    motorways: ["🛣 Autobahn", ["Fragen Sie Ihren KI-Assistenten: Gibt es gerade Stau oder Sperrungen auf der Autobahn bei {place}?", "Fragen Sie Ihren KI-Assistenten: Sag mir hier im Chat Bescheid, wenn auf den Autobahnen bei {place} eine Sperrung dazukommt."], "/de/connect#clients"],
    lorry: ["🚛 Lkw-Parken und Rastanlagen", ["Fragen Sie Ihren KI-Assistenten: Wo finde ich bei {place} einen Lkw-Parkplatz?"], "/de/connect#clients"],
    charging: ["🔌 Laden", ["Fragen Sie Ihren KI-Assistenten: Wo ist die nächste Ladesäule in {place}?", "Fragen Sie Ihren KI-Assistenten: Sag mir hier im Chat Bescheid, sobald an der nächsten Ladesäule in {place} ein Ladepunkt frei wird."], "/de/connect#clients"],
    toilets: ["🚻 Öffentliche Toiletten", ["Fragen Sie Ihren KI-Assistenten: Wo ist die nächste öffentliche Toilette in {place}?"], "/de/connect#clients"],
  },
  en: {
    warnings: ["⛈ Severe weather", ["Ask your AI assistant: Is there a severe-weather warning for {place} right now?", "Ask your AI assistant: Tell me here in this chat as soon as a severe-weather warning comes for {place}."], "/en/connect#clients"],
    stations: ["🚆 Public transport", ["Ask your AI assistant: What leaves next in {place}, and is it on time?", "Ask your AI assistant: Tell me here in this chat if the next departures in {place} run late."], "/en/connect#clients"],
    fuel: ["⛽ Fuel", ["Ask your AI assistant: Where is fuel cheapest in {place} right now?"], "/en/connect#clients"],
    parking: ["🅿 Parking", ["Ask your AI assistant: Where can I park in {place}?"], "/en/connect#clients"],
    roads: ["🚧 Roads", ["Ask your AI assistant: Are there closures or jams near {place}?", "Ask your AI assistant: Tell me here in this chat when the traffic situation near {place} changes."], "/en/connect#clients"],
    motorways: ["🛣 Motorways", ["Ask your AI assistant: Any jams or closures on the motorway near {place} right now?", "Ask your AI assistant: Tell me here in this chat when a closure appears on the motorways near {place}."], "/en/connect#clients"],
    lorry: ["🚛 Lorry parking and rest areas", ["Ask your AI assistant: Where is a lorry park near {place}?"], "/en/connect#clients"],
    charging: ["🔌 Charging", ["Ask your AI assistant: Where is the nearest charging station in {place}?", "Ask your AI assistant: Tell me here in this chat as soon as a charge point turns free at the nearest charging station in {place}."], "/en/connect#clients"],
    toilets: ["🚻 Public toilets", ["Ask your AI assistant: Where is the nearest public toilet in {place}?"], "/en/connect#clients"],
  },
};

/** SYNTHETIC: a DWD warning in force at the point (the recording had none). */
const WARNING = { id: "w1", hazard: "frost", headline: "Amtliche WARNUNG vor FROST", event: "FROST", level: 1, levelName: "minor", inForce: true, issuer: "DWD", sourceFamily: "dwd_warnings", textLanguage: "de", unaltered: true };
/** SYNTHETIC: a charging site with its address and a fresh status (the recorded rows carry neither). */
const SITE = { id: "s1", name: "Ladepunkt Dom", operator: "TankE GmbH", address: { street: "Trankgasse", number: "3", postcode: "50667", city: "Köln" }, location: { lat: 50.9418, lon: 6.9571 }, distanceM: 140, access: "public", summary: { chargePoints: 4, availableNow: 2, maxPowerKw: 150 }, chargePoints: [], place: { status: { free: 2, occupied: 2, outOfOrder: 0, total: 4, stale: false, observedAt: "2026-12-01T18:40:00Z" } }, sourceFamily: "bnetza_lsr" };

/** The road read per asked kind: SYNTHETIC counts (jam 2, closure 1, roadworks/restriction 7) in the recorded frame. */
const roadsBy = (counts: Readonly<Record<string, number>>) => (u: URL): MockReply => {
  const s = snap("listRoadConditions");
  const kinds = u.searchParams.get("kinds");
  if (kinds === null) return ok(s);
  const n = counts[kinds] ?? 0;
  return ok({ ...s, data: { ...(s.data as object), counts: n === 0 ? [] : [{ sourceFamily: "koeln_baustellen", situations: n }], situations: [] } });
};

/** The recorded `listNearby` with the released document's example of the needs (place-cards-13.test.ts's `nearby`), every need answered. */
const nearby = (): MockReply => {
  const s = snap("listNearby");
  const d = s.data as { junctions: unknown; junctionsFrom: unknown };
  const ex = (exampleOf<Env>("listNearby").data as { needs: { need: string }[] }).needs;
  // SYNTHETIC: a need the example does not hold answers as its first one does, so that no needs card is an error card
  const needs = NEEDS.map((n) => ex.find((x) => x.need === n) ?? { ...ex[0], need: n });
  return ok({ ...s, data: { stations: [], junctions: d.junctions, junctionsFrom: d.junctionsFrom, needs } });
};

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const cacheOf = (respond: Readonly<Record<string, (u: URL) => MockReply>> = {}) => {
  const m = createApiMock({ fields: ["StopBoard.slug"], respond: { listNearby: nearby, ...respond } });
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
};
const LIVE = {
  getWeatherRisk: () => {
    const s = snap("getWeatherRisk");
    return ok({ ...s, data: { ...(s.data as object), warnings: [WARNING] } });
  },
  listChargingOptions: () => ok({ ...snap("listChargingOptions"), data: [SITE] }),
  listRoadConditions: roadsBy({ jam: 2, closure: 1, "roadworks,restriction": 7 }),
};
const cardsOf = async (lang: Lang, respond: Readonly<Record<string, (u: URL) => MockReply>> = LIVE) => {
  const { m, cache } = cacheOf(respond);
  const reads = await readPlaceCards(cache, lang, AT, { placeId: "koeln" });
  return { m, cache, reads, html: renderPlaceCards(lang, reads, { label: "Köln", slug: "koeln", now: NOW }) };
};
const card = (html: string, id: string) => {
  const e = first(html, `#pcard-${id}`);
  if (e === null) throw new Error(`no card ${id}`);
  return e;
};
/** A card's own body: its fold's content on a card without rows past the first (#1176, folded on a phone), else the card itself. */
const bodyOf = (e: ReturnType<typeof card>) => first(e, "details.pcard__fold") ?? e;
const asks = (e: ReturnType<typeof card>): string[] => all(e, ".pcard__ask").map((p) => text(p));
const blockOf = (body: Env, stale = false): BlockRead => ({ data: body.data, meta: { ...(body.meta as unknown as BlockRead["meta"]), notesByFamily: {} }, heldMs: 0, stale });

describe("the place cards' question lines from the API (#110 AC1, AC4)", () => {
  it.each(["de", "en"] as const)("%s: every card the digest asks from has its heading, its question lines and its note's link kind", async (lang) => {
    const { html } = await cardsOf(lang);
    for (const [id, want] of Object.entries(DIGEST[lang])) {
      const [title, lines, link] = want;
      const e = card(html, id);
      expect(text(first(e, ".pcard__title") ?? e), id).toBe(title);
      expect(asks(e), id).toEqual(lines.map((l) => l.replace("{place}", "Köln")));
      expect([...new Set(all(e, "a.connect-note__link").map((a) => a.attrs["href"]))], id).toEqual([link]);
    }
  });

  it.each([...LANGS])("%s: every card that is no error card asks its question with the place's name, the watched ones a second line", async (lang) => {
    const { html } = await cardsOf(lang);
    const a = BLOCKS_COPY[lang].place.ask;
    for (const id of PLACE_CARD_ORDER) {
      const e = card(html, id);
      const want = [`${a.label}: ${fill(a.q[id], { place: "Köln" })}`];
      if (id in a.watch) want.push(`${a.label}: ${fill(a.watch[id as keyof typeof a.watch], { place: "Köln" })}`);
      expect(asks(e), `${lang} ${id}`).toEqual(want);
      // the place's name is the data's, never translated; the watch line is marked as one
      expect(all(e, ".pcard__q span[translate=no]").map((s) => text(s)).every((s) => s === "Köln"), id).toBe(true);
      expect(all(e, ".pcard__ask--watch").length, id).toBe(want.length - 1);
    }
  });

  it("stand after the card's rows and before its sources, as the digest places them", async () => {
    const { html } = await cardsOf("en");
    const roads = bodyOf(card(html, "roads"));
    const kinds = roads.children.filter((c) => typeof c !== "string").map((c) => (c as { attrs: Record<string, string> }).attrs["class"] ?? "");
    const ask = kinds.findIndex((k) => k === "pcard__ask");
    expect(ask).toBeGreaterThan(kinds.findIndex((k) => k === "pcard__list"));
    expect(kinds.slice(ask)).toEqual(["pcard__ask", "pcard__ask pcard__ask--watch", "connect-note", "pcard__foot"]);
  });

  it("are left out of an error card, which asks nothing", async () => {
    const fail = () => problem(500, "internal");
    const { html } = await cardsOf("de", Object.fromEntries(["listRoadConditions", "getWeatherRisk", "listChargingOptions"].map((k) => [k, fail])));
    for (const id of ["warnings", "roads", "charging"]) expect(asks(card(html, id)), id).toEqual([]);
    expect(asks(card(html, "parking"))).toHaveLength(1);
  });
});

describe("the place cards' live answers from the API (#110 AC2)", () => {
  it("answer the warnings, roads, health, charging and parking cards, each right under its question", async () => {
    const { m, cache, reads, html } = await cardsOf("en");
    const set = await readPlaceAsks(cache, "en", AT, Promise.resolve(reads));
    expect([...set.keys()].sort()).toEqual(["chargingNear", "parking", "poi", "roadsNear", "weather"]);
    const out = spliceAnswers(html, "en", set, NOW);
    const said = (id: string): string => {
      const e = card(out, id);
      const kids = bodyOf(e).children.filter((c) => typeof c !== "string") as { attrs: Record<string, string> }[];
      // the answer stands right after the card's first question line
      expect(kids[kids.findIndex((k) => k.attrs["class"] === "pcard__ask") + 1]?.attrs["class"], id).toContain("qa-answer");
      return text(first(e, ".qa-answer__text") ?? e);
    };
    expect(said("warnings")).toBe("Official warnings in force: 1, highest level 1 of 4, including “FROST”.");
    expect(said("roads")).toBe(`Within ${String(PLACE_ASKS_RING_M / 1000)} km – jams: 2, closures: 1, restrictions: 7.`);
    expect(said("health")).toBe("Dom Apotheke, Bahnhofsvorplatz 1 – 0.1 km away.");
    expect(said("charging")).toBe("TankE GmbH, Trankgasse 3, Köln: up to 150 kW, 0.1 km away – 2 of 4 charge points free.");
    expect(said("parking")).toMatch(/^.+: \d+ of \d+ spaces free, \d+(?:\.\d)? km away\.$/u);
    // every read through a released operation of the API, at the place's point, in the asks' ring
    const q = (op: string) => m.calls.filter((c) => c.operationId === op).map((c) => Object.fromEntries(c.url.searchParams));
    expect(q("listRoadConditions").filter((x) => x["kinds"] !== undefined).map((x) => x["kinds"]).sort()).toEqual(["closure", "jam", "roadworks,restriction"]);
    expect(q("listPois")).toEqual([{ name: "Apotheke", at: AT, radius_m: "5000", sort: "distance", limit: "1", lang: "en" }]);
    expect(q("listParkingOptions").some((x) => x["kind"] === "car_park" && x["free_min"] === "1")).toBe(true);
  });

  it("credit each answer through the register: the weather summary by its altered line, the others by their own", async () => {
    const { cache, reads, html } = await cardsOf("de");
    const out = spliceAnswers(html, "de", await readPlaceAsks(cache, "de", AT, Promise.resolve(reads)), NOW);
    const credits = (id: string) => all(card(out, id), ".qa-answer__credits li").map((li) => text(li));
    expect(credits("warnings").join(" ")).toContain("Datenbasis: Deutscher Wetterdienst, zusammengefasst");
    expect(credits("warnings").join(" ")).not.toMatch(/Quelle: Deutscher Wetterdienst|Straßenwetter/u);
    expect(credits("health").join(" ")).toContain("OpenStreetMap");
    // the OpenStreetMap answer carries the ODbL § 4.6 offer
    expect(all(card(out, "health"), ".qa-answer__offer")).toHaveLength(1);
    expect(credits("charging").join(" ")).toContain("Bundesnetzagentur");
  });

  it("say each answer's other variants: no warning, nothing on the roads, no pharmacy, a site without status, no free car park", () => {
    const w = snap("getWeatherRisk");
    const none = weatherAsk(blockOf(w));
    expect(none?.projection).toMatchObject({ variant: "none", values: { hours: WEATHER_LOOKAHEAD_H }, sources: ["dwd"], summarised: true });
    expect(weatherAsk(blockOf(w, true)), "a kept read never says no warning").toBeNull();
    const road = (n: number): BlockRead => blockOf({ ...snap("listRoadConditions"), data: { counts: n === 0 ? [] : [{ sourceFamily: "koeln_baustellen", situations: n }] } });
    expect(roadsAsk(road(0), road(0), road(0))?.projection.variant).toBe("clear");
    expect(roadsAsk(road(0), road(3), road(0))?.projection.variant).toBe("noJams");
    expect(roadsAsk(road(0), null, road(0)), "a failed read counts nothing").toBeNull();
    expect(pharmacyAsk(blockOf({ ...snap("listPois"), data: [] }))?.projection.variant).toBe("none");
    const bare = { ...SITE, operator: null, place: null };
    expect(chargingAsk(blockOf({ ...snap("listChargingOptions"), data: [bare] }))?.projection.variant).toBe("noStatusNoOp");
    expect(chargingAsk(blockOf({ ...snap("listChargingOptions"), data: [{ ...SITE, address: null, place: null }] })), "no address, no sentence").toBeNull();
    const p = snap("listParkingOptions");
    const noneFree = blockOf({ ...p, data: [] });
    expect(parkingAsk(noneFree, blockOf(p))?.projection.variant).toBe("none");
    expect(parkingAsk(noneFree, blockOf({ ...p, data: (p.data as { occupancy: unknown }[]).map((x) => ({ ...x, occupancy: null })) }))?.projection.variant).toBe("unpublished");
    for (const e of [none, pharmacyAsk(blockOf({ ...snap("listPois"), data: [] }))]) expect(e === null ? null : answerParts("en", e)).not.toBeNull();
  });

  it("name the register entry of each API family, the Mobilithek feeds by their prefixed id", () => {
    expect(registerIdOf("dwd_warnings")).toBe("dwd");
    expect(registerIdOf("dwd_road_forecast")).toBe("dwd_road");
    expect(registerIdOf("park_koeln_dyn")).toBe("mobilithek_park_koeln_dyn");
    expect(registerIdOf("koeln_baustellen")).toBe("koeln_baustellen");
    expect(registerIdOf("no_such_family")).toBeNull();
  });

  it("are left out where a read fails: that card keeps its question alone", async () => {
    const { cache, reads, html } = await cardsOf("en", { ...LIVE, listPois: () => problem(503, "upstream-unavailable") });
    const set = await readPlaceAsks(cache, "en", AT, Promise.resolve(reads));
    expect(set.has("poi")).toBe(false);
    const out = spliceAnswers(html, "en", set, NOW);
    expect(all(card(out, "health"), ".qa-answer")).toEqual([]);
    expect(asks(card(out, "health"))).toHaveLength(1);
  });
});

describe("the place page from the API (#110)", () => {
  const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "sec-fetch-site": "none", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
  const page = (method: string, headers: Readonly<Record<string, string>>) => new Request("http://shell/en/place/koeln", { method, headers });

  it("gives a person's view the cards' live answers under their questions", async () => {
    const { cache } = cacheOf(LIVE);
    const a = await resolvePlacePageFromApi("en", "koeln", { cache, now: () => NOW, request: page("GET", PERSON) });
    if (a?.state !== "current") throw new Error(`no page: ${String(a?.state)}`);
    expect(all(a.place.html, ".qa-answer").map((e) => e.attrs["data-ask"]).sort()).toEqual(["chargingNear", "parking", "poi", "roadsNear", "weather"]);
  });

  it("gives a crawler and a HEAD the questions alone, and asks the API nothing more for them", async () => {
    for (const [method, headers] of [["GET", { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }], ["HEAD", PERSON]] as const) {
      const { cache, m } = cacheOf(LIVE);
      const a = await resolvePlacePageFromApi("en", "koeln", { cache, now: () => NOW, request: page(method, headers) });
      if (a?.state !== "current") throw new Error(`no page: ${String(a?.state)}`);
      expect(all(a.place.html, ".qa-answer"), method).toEqual([]);
      expect(all(a.place.html, ".pcard__ask").length, method).toBeGreaterThan(0);
      expect(m.calls.some((c) => c.operationId === "listPois"), method).toBe(false);
    }
  });
});

describe("the language a live answer's note is marked with (viafrei-api#563)", () => {
  const SAID = "Die Stadt trägt Baustellen vor allem in der Innenstadt ein.";
  const notesOn = async (lang: Lang, meta: object): Promise<(string | undefined)[][]> => {
    const plain = roadsBy({ jam: 2 });
    const { cache } = cacheOf({
      ...LIVE,
      listRoadConditions: (u) => {
        const r = plain(u) as { body: Env };
        return ok({ ...r.body, meta: { ...(r.body.meta as object), ...meta } });
      },
    });
    const set = await readPlaceAsks(cache, lang, AT, readPlaceCards(cache, lang, AT, { placeId: "koeln" }));
    return all(answerCreditsHtml(lang, set.get("roadsNear")!), "p.qa-answer__note").filter((p) => !(p.attrs["class"] ?? "").includes("offer")).map((p) => [text(p), p.attrs["lang"]]);
  };
  const meta = (language: string, condition: string, said: string, textLanguage: string) => ({ language, notes: { condition: [condition, said], purpose: [] }, statements: [{ family: "koeln_baustellen", text: said, textLanguage, area: null }] });

  it("de: both in German; en: the condition English, a statement not translated German", async () => {
    expect(await notesOn("de", meta("de", "Eine Bedingung.", SAID, "de"))).toEqual([["Eine Bedingung.", "de"], [SAID, "de"]]);
    expect(await notesOn("en", meta("en", "A condition.", SAID, "de"))).toEqual([["A condition.", "en"], [SAID, "de"]]);
  });
  it("a translated page: the condition English, the statement in the language the answer names", async () => {
    expect(await notesOn("ro", meta("en", "A condition.", "Puține șantiere.", "ro"))).toEqual([["A condition.", "en"], ["Puține șantiere.", "ro"]]);
  });
  it("no mark where the answer does not say its language", async () => {
    expect(await notesOn("en", { language: undefined, notes: { condition: ["A condition."], purpose: [] } })).toEqual([["A condition.", undefined]]);
  });
});
