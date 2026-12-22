/**
 * Data-steward ruling FS-2026-11-06, addendum FS11: on the place page the shell lifts the digest's first block under the
 * `<h1>` (`liftPlaceFirst`), and its credits go WITH it — the names line and an `ALWAYS_SHOWN` source's full line stay
 * inside what is lifted (FS11a, FS11b); and the head reads no "now" from a statement on such a source (FS11d).
 */
import { readFileSync } from "node:fs";
import { all, text } from "@viafrei/design/testing";
import { describe, expect, it, vi } from "vitest";
import { fromGoldenText } from "./digest-support/golden.test.support.js";
import { liftPlaceFirst } from "../src/lib/place-head.js";
import { appReference, type AppAny } from "./app-reference.js";
const { buildPlaceCards } = await appReference(import.meta.url, "digest:src/analysis/place-cards.js");
const { renderPlace } = await appReference(import.meta.url, "digest:src/presentation/place-tiles.js");
type PlaceAmpel = AppAny;
const { DWD_SUMMARY_LINE } = await appReference(import.meta.url, "digest:src/cards/warnings/html.js");
const { placeFirstHtml } = await appReference(import.meta.url, "digest:src/presentation/place-first-html.js");

const AT = new Date("2026-11-05T20:59:00Z");
const amp = (o: Partial<PlaceAmpel>): PlaceAmpel => ({ lamp: "red", reasons: [], radiusM: 5000, asOf: AT, sight: [], rows: [], motorwayInRadius: true, ...o });
const dwd = { lamp: "yellow", signal: { kind: "dwd", level: 2, event: "STURMBÖEN", ref: { kind: "dwd", item: { event: "STURMBÖEN", level: 2 }, anchor: "pcard-warnings" } } };
/** Each card's footer as `cardFootHtml` writes it: with its FS11a anchor. */
const CREDITS: Readonly<Record<string, string>> = {
  warnings: `<footer class="pcard__foot" id="pcard-warnings-sources"><p class="credit">${DWD_SUMMARY_LINE}</p></footer>`,
  motorways: `<footer class="pcard__foot" id="pcard-motorways-sources"><p class="credit">Verkehrsdaten: Autobahn GmbH des Bundes</p></footer>`,
};
/** A home fragment as the digest writes it: the place's heading, its first block, its cards. */
const fragment = (a: PlaceAmpel): string =>
  fragmentOf(a, ["warnings", "motorways"]);
const fragmentOf = (a: PlaceAmpel, ids: readonly string[]): string =>
  `<section class="place" id="place-cards"><h2 class="place__title" id="place-title">Für Testort</h2>${placeFirstHtml("de", a, ids.map((id) => ({ id, items: [1] })) as never, (id) => String(id), () => true, (id) => CREDITS[id] ?? "")}<div class="place__cards">${ids.map((id) => `<article id="pcard-${id}">${CREDITS[id] ?? ""}</article>`).join("")}</div></section>`;

describe("FS11 on the place page: the block's credits are lifted with it", () => {
  it("the home fragment carries the names line inside the block; the place page's lifted block carries it too, and the rest none", () => {
    const html = fragment(amp({ lamp: "yellow", reasons: [dwd] as never }));
    const { html: rest, first } = liftPlaceFirst(html);
    expect(first).not.toBeNull();
    const names = all(first!, '.pagefirst__sources span[translate="no"]').map((e) => text(e));
    expect(names).toEqual(["Deutscher Wetterdienst", "Autobahn GmbH des Bundes"]);
    expect(new Set(names).size).toBe(names.length);
    expect(all(first!, ".pagefirst__lines .ampel__src").map((e) => text(e))).toEqual([DWD_SUMMARY_LINE]);
    expect(rest).not.toContain("pagefirst__sources");
    expect(rest).not.toContain("pagefirst__lines");
    // FS11a: every link of the names line lands on the footer that credits it, which the page holds
    const targets = [...first!.matchAll(/class="pagefirst__src" href="#([^"]+)"/gu)].map((m) => m[1]!);
    expect(targets).toEqual(["pcard-warnings-sources", "pcard-motorways-sources"]);
    for (const id of targets) expect(rest).toContain(`id="${id}"`);
  });
  it("FS11d on a green place: \"nothing reported\" read from the DWD's card is guarded (the head is evergreen since 2026-12-22 and reads no block)", () => {
    const green = amp({ lamp: "green" });
    const { first } = liftPlaceFirst(fragmentOf(green, ["warnings", "motorways"]));
    expect(all(first!, ".pagefirst__now[data-nosnippet] .statusline")).toHaveLength(1);
    // with only the Autobahn GmbH's card read, the zero is no ALWAYS_SHOWN statement: unguarded
    const plain = liftPlaceFirst(fragmentOf(green, ["motorways"])).first;
    expect(all(plain!, "[data-nosnippet]")).toHaveLength(0);
  });
});

describe("FS11d on a recorded green place: the lamp's cards judged clear stand in the ✓ list, and still guard the block", () => {
  it("nuernberg-full: the warnings and roads cards are clear; the block is guarded, names their publishers, and the head reads no now", () => {
    const input = fromGoldenText(readFileSync(new URL("./digest-support/nuernberg-full.input.json", import.meta.url), "utf8")) as AppAny;
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-23T10:00:00Z") });
    let html: string;
    try {
      html = renderPlace({ cards: buildPlaceCards(input), report: input.report, lang: "de" });
    } finally {
      vi.useRealTimers();
    }
    // the precondition: green, and the two lamp cards in the ✓ list, not among the cards
    const clear = all(html, ".place__clearlist footer").map((e) => e.attrs.id);
    expect(clear).toEqual(expect.arrayContaining(["pcard-warnings-sources", "pcard-roads-sources"]));
    expect(all(html, "article#pcard-warnings")).toHaveLength(0);
    const { first, html: rest } = liftPlaceFirst(html);
    expect(first).not.toBeNull();
    expect(all(first!, ".statusline--green")).toHaveLength(1);
    expect(all(first!, ".pagefirst__now[data-nosnippet] .statusline")).toHaveLength(1);
    const names = all(first!, '.pagefirst__sources span[translate="no"]').map((e) => text(e));
    expect(names).toEqual(expect.arrayContaining(["Deutscher Wetterdienst", "Autobahn GmbH des Bundes"]));
    // every name links to the footer of the ✓ row or the card that credits it, on the page
    for (const m of first!.matchAll(/class="pagefirst__src" href="#([^"]+)"/gu)) expect(rest).toContain(`id="${m[1]!}"`);
  });
});
