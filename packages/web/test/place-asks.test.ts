/**
 * The live answers under the place cards' questions (#745) and the credits
 * every live answer carries (#744), over PRODUCTION's own answers: the MCP
 * side's fixture of real local answers (Leipzig and Fulda), projected by the
 * MCP side's own code, then parsed and rendered by the shell's — so the wire
 * format between the two is checked from both ends, and the data-steward's
 * conditions of 2026-10-15 are pinned on what a visitor would actually see:
 * C1 the DWD summary line, C2 the ODbL offer, C4 every source credited from the
 * register, C5 no fuel answer, C6 the share-alike note verbatim.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { all, text as nodeText } from "@viafrei/design/testing";
import catalogue from "../src/generated/catalogue.json" with { type: "json" };
import { t } from "../src/i18n/index.js";
import { answerCreditsHtml, answerHtml, offerHtml } from "../src/lib/answer-html.js";
import { parseAsk, type AskEntry, type AskKey } from "../src/lib/ask.js";
import { PLACE_CARD_ASK, spliceAnswers } from "../src/lib/place-asks.js";
import { LIVE_LANGS, pathFor } from "../src/site/pages.js";
import { appSource } from "./app-source.js";
import { appReference, type AppAny } from "./app-reference.js";
const { projectSiteExample } = await appReference(import.meta.url, "digest:src/presentation/site-examples.js");
type SiteExampleKey = AppAny;
const { PLACE_CARD_IDS } = await appReference(import.meta.url, "digest:src/analysis/place.js");

const REPO = new URL("../../../", import.meta.url);
const read = (rel: string): string => appSource(rel) ?? readFileSync(new URL(rel, REPO), "utf8");
const fixture = JSON.parse(read("packages/digest/src/server/site-examples.fixture.json")) as { answers: Record<string, { structuredContent: unknown; _meta: unknown }> };
const TOOL: Readonly<Record<string, string>> = {
  weather: "check_weather_warnings",
  nearby: "find_nearby",
  poi: "find_poi",
  transit: "check_transit_disruption",
  roadsNear: "check_road_status",
  parking: "find_parking",
  chargingNear: "find_charging_station",
};
const AS_OF = "2026-10-15T00:50:00.000Z";
const NOW = new Date("2026-10-15T00:55:00.000Z");

/** One production answer, as the MCP process serves it and the shell parses it. */
function entry(id: string): AskEntry {
  const key = id.split(".")[1]!;
  const a = fixture.answers[id]!;
  const projection = projectSiteExample(key as SiteExampleKey, a.structuredContent, a._meta);
  expect(projection, id).not.toBeNull();
  const e = parseAsk(JSON.parse(JSON.stringify({ key, tool: TOOL[key], askedAt: AS_OF, projection })));
  expect(e, `${id} parses on the shell's side`).not.toBeNull();
  return e!;
}
const ids = Object.keys(fixture.answers);

describe("production's local answers, rendered (#745)", () => {
  it("every one of them renders in all seven languages", () => {
    expect(ids.length).toBe(14);
    for (const id of ids) for (const lang of LIVE_LANGS) expect(answerHtml(lang, entry(id), NOW, "place"), `${id} ${lang}`).toMatch(/^<div class="qa-answer live-ask__answer is-(?:ok|stale)" data-ask="/u);
  });

  it("C4: every source they carry is in the register's catalogue, so each is credited with its licence link — never the plain fallback", () => {
    const known = new Set(catalogue.credits.map((c) => c.id));
    for (const id of ids) {
      for (const s of entry(id).projection.sources) expect(known.has(s), `${id}: ${s}`).toBe(true);
      const html = answerCreditsHtml("de", entry(id));
      expect(all(html, "ul.credits.qa-answer__credits").length, id).toBeGreaterThan(0);
      expect(html, id).not.toContain("live-ask__credit");
    }
    // The BKG's GN250 links (the words "BKG" and "dl-de/by-2-0"), where the transit answer names a Gemeinde from it.
    const bkg = catalogue.credits.find((c) => c.id === "bkg_gvisys");
    if (bkg?.parts != null) for (const p of bkg.parts.filter((x) => x.href !== null)) expect(answerCreditsHtml("de", entry("leipzig.transit"))).toContain(`href="${p.href}"`);
  });

  it("C1: a weather answer is credited 'Datenbasis: Deutscher Wetterdienst, zusammengefasst' with the licence link, never 'Quelle:', and without the road-station note", () => {
    for (const at of ["leipzig", "fulda"]) {
      const html = answerHtml("de", entry(`${at}.weather`), NOW, "place")!;
      expect(html).toContain(">Datenbasis: Deutscher Wetterdienst, zusammengefasst</a>");
      expect(html).toContain('href="https://creativecommons.org/licenses/by/4.0/"');
      expect(html).not.toContain("Quelle: Deutscher Wetterdienst");
      expect(html).not.toContain("Glättemeldeanlagen");
      expect(html).not.toContain("BMVBS");
    }
  });

  it("C2: an answer from OpenStreetMap carries the ODbL § 4.6 offer in the page's language, linking that language's Impressum", () => {
    for (const id of ["leipzig.nearby", "fulda.nearby", "leipzig.poi", "fulda.poi"]) {
      for (const lang of LIVE_LANGS) {
        const html = answerHtml(lang, entry(id), NOW, "place")!;
        const link = `<a href="${pathFor("impressum", lang)}">`;
        expect(html, `${id} ${lang}`).toContain(link);
        expect(all(html, ".qa-answer__note.qa-answer__offer").length, `${id} ${lang}`).toBeGreaterThan(0);
        expect(html.replace(/<[^>]+>/gu, "").replace(/&#39;/gu, "'"), `${id} ${lang}`).toContain(t(lang, "ask.offerOsm", { link: t(lang, "ask.offerLink") }));
      }
    }
    // An answer with no ODbL source carries no offer.
    for (const id of ["leipzig.roadsNear", "fulda.chargingNear", "leipzig.weather"]) expect(answerHtml("de", entry(id), NOW, "place"), id).not.toContain("qa-answer__offer");
  });

  it("C2: Trucklounge's rows carry the offer naming its database, once for both of its feeds", () => {
    const html = offerHtml("en", ["autobahn", "mobilithek_park_trucklounge", "mobilithek_park_trucklounge_occ"]);
    expect(html.match(/qa-answer__offer/gu)).toHaveLength(1);
    expect(all(html, "span[translate=\"no\"]").map(nodeText)).toContain("Trucklounge Ecopark");
    expect(all(html, "a[href=\"/en/impressum\"]").map(nodeText)).toContain("imprint");
    expect(offerHtml("de", ["osm", "mobilithek_park_trucklounge"]).match(/qa-answer__offer/gu)).toHaveLength(2);
    expect(offerHtml("de", ["autobahn", "bnetza_lsr"])).toBe("");
  });

  it("the offers are the digest's own sentences, so a place card and its answer make the same offer", async () => {
    const { PLACE_COPY } = await appReference(import.meta.url, "digest:src/presentation/i18n-place.js");
    const { PLACE_MORE_COPY } = await appReference(import.meta.url, "digest:src/presentation/i18n-place-more.js");
    const tile = read("packages/digest/src/cards/parking/html.ts");
    expect(tile).toContain('const SHARE_ALIKE_DATABASE_NAME = { trucklounge: "Trucklounge Ecopark"');
    for (const lang of LIVE_LANGS) {
      expect(t(lang, "ask.offerOsm", { link: "L" })).toBe(PLACE_COPY[lang].odbl.offer.replace("{link}", "L"));
      expect(t(lang, "ask.offerDb", { db: "D", link: "L" })).toBe(PLACE_MORE_COPY[lang].shareAlike.offer.replace("{db}", "D").replace("{link}", "L"));
      expect(t(lang, "ask.offerLink")).toBe(PLACE_COPY[lang].odbl.offerLink);
    }
  });

  it("C6: DELFI's share-alike note (the adapter's licence) stands verbatim under a transit answer", () => {
    for (const at of ["leipzig", "fulda"]) {
      const note = (fixture.answers[`${at}.transit`]!.structuredContent as { shareAlikeNote: string }).shareAlikeNote;
      expect(note).toContain("CC BY-SA");
      const esc = note.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;").replace(/"/gu, "&quot;").replace(/'/gu, "&#39;");
      expect(all(answerHtml("de", entry(`${at}.transit`), NOW, "place") ?? "", "p.qa-answer__note[lang=\"de\"]").map(nodeText)).toContain(`${esc}`);
    }
  });

  it("C5: the shell refuses an answer that carries Tankerkönig, whatever the MCP side sent", () => {
    const e = JSON.parse(JSON.stringify({ key: "roadsNear", tool: "check_road_status", askedAt: AS_OF, projection: entry("leipzig.roadsNear").projection })) as { projection: { sources: string[] } };
    expect(parseAsk(e)).not.toBeNull();
    for (const id of ["tankerkoenig", "tankerkoenig_hist"]) expect(parseAsk({ ...e, projection: { ...e.projection, sources: [...e.projection.sources, id] } }), id).toBeNull();
    expect(parseAsk({ ...e, projection: { ...e.projection, summarised: "yes" } })).toBeNull();
  });
});

/** A place section in the digest's shape (`place-tiles.ts` `card()`), pinned to the digest's source below. */
function cards(...ids: readonly { readonly id: string; readonly ask: boolean }[]): string {
  return (
    '<section class="place" id="place-cards">' +
    ids
      .map(
        (c) =>
          `<article class="pcard pcard--ok" id="pcard-${c.id}" aria-labelledby="pcard-${c.id}-t"><header class="pcard__head"><h3 class="pcard__title" id="pcard-${c.id}-t">${c.id}</h3></header>` +
          `<p class="pcard__lead">lead</p>` +
          (c.ask ? `<p class="pcard__ask"><span class="pcard__asklabel">Fragen:</span> <q class="pcard__q">Q ${c.id}</q></p>` : "") +
          `<footer class="pcard__foot">credits</footer></article>`,
      )
      .join("") +
    "</section>"
  );
}
const local = (): ReadonlyMap<AskKey, AskEntry> => new Map(["weather", "roadsNear", "poi", "chargingNear", "parking"].map((k) => [k as AskKey, entry(`fulda.${k}`)]));

describe("spliceAnswers", () => {
  it("puts each answer directly after its card's question, inside that card, before its footer", () => {
    const html = spliceAnswers(cards({ id: "warnings", ask: true }, { id: "roads", ask: true }, { id: "health", ask: true }, { id: "charging", ask: true }, { id: "parking", ask: true }), "de", local(), NOW);
    for (const [card, key] of Object.entries(PLACE_CARD_ASK)) {
      const a = html.indexOf(`id="pcard-${card}"`);
      const end = html.indexOf("</article>", a);
      const q = html.indexOf(`<q class="pcard__q">Q ${card}</q></p>`, a);
      expect(html.slice(q + `<q class="pcard__q">Q ${card}</q></p>`.length), card).toMatch(new RegExp(`^<div class="qa-answer live-ask__answer is-(?:ok|stale)" data-ask="${key}">`, "u"));
      expect(html.indexOf('<footer class="pcard__foot">', a)).toBeGreaterThan(html.indexOf(`data-ask="${key}"`, a));
      expect(html.slice(a, end).match(/data-ask=/gu), card).toHaveLength(1);
    }
  });

  it("leaves a card alone that asks nothing (an error card), has no answer, or has no answering ask — and the whole HTML when there are none", () => {
    const html = cards({ id: "warnings", ask: false }, { id: "roads", ask: true }, { id: "stations", ask: true }, { id: "fuel", ask: true });
    const only = new Map<AskKey, AskEntry>([["poi", entry("fulda.poi")]]);
    expect(spliceAnswers(html, "de", only, NOW)).toBe(html);
    expect(spliceAnswers(html, "de", new Map(), NOW)).toBe(html);
    const w = spliceAnswers(html, "de", local(), NOW);
    expect(w).not.toContain('data-ask="weather"');
    expect(w).toContain('data-ask="roadsNear"');
    expect(w.match(/data-ask=/gu)).toHaveLength(1);
  });

  it("never asks for fuel, and answers only cards the digest renders", () => {
    expect(Object.keys(PLACE_CARD_ASK)).not.toContain("fuel");
    for (const card of Object.keys(PLACE_CARD_ASK)) expect(PLACE_CARD_IDS as readonly string[]).toContain(card);
  });

  it("relies on exactly the markup the digest's card renderer writes", () => {
    const tile = read("packages/digest/src/presentation/place-tiles.ts");
    expect(tile).toContain('`<article class="pcard pcard--${c.verdict}" id="pcard-${c.id}" aria-labelledby="pcard-${c.id}-t"${refreshData(lang, c.id, refresh)}>`');
    expect(tile).toContain('`<p class="pcard__ask"><span class="pcard__asklabel">${safe(copy.ask.label)}:</span> <q class="pcard__q">${fillHtml(cardAsk(lang, c.id), { place: nameHtml(place) })}</q></p>`');
    // The question line comes before the footer; the watch line (a second `pcard__ask`) after it.
    expect(tile.indexOf("    ask +\n    watch +")).toBeGreaterThan(0);
  });
});

// The listener's own read (`fetchLocalAsks`, the place fragment's and the first render's calls to it) is gone: the
// answers are read from the API with the cards (`readPlaceAsks`, `place-asks-110.test.ts`), and the person gate, the
// short and the fill deadlines are held there and in `place-api.ts` (`PLACE_ASKS_SSR_MS`, `PLACE_ASKS_FILL_MS`).
