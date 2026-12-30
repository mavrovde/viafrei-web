/**
 * What charging costs, in the charging block (viafrei-api#545, `ChargePoint.prices` of API 2.28.0): the fees beside the
 * price per kWh, the minutes counted from what the operator says, one point's prices on a card and every different one on
 * the site's page. Every site here is SYNTHETIC.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { OPUS_MT_CREDIT } from "../src/shared/translation.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { chargingBlockHtml } from "../src/features/charging/block.js";
import { siteOf } from "../src/features/charging/site.js";
import { pricesLine, pricesOf, type Prices, taxWords } from "../src/blocks/charging-prices.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";

const NOW = new Date("2026-12-25T08:00:00Z");
type Raw = Record<string, unknown>;
const eur = (amount: number, tax = "included"): Raw => ({ amount, currency: "EUR", tax, taxRate: null });
const fee = (o: Raw = {}): Raw => ({ perMinute: eur(0.1), capAmount: 20, fromMinute: 120, toMinute: null, countsFrom: "end_of_charging", hours: [], validFrom: "2026-04-09T10:00:00Z", validUntil: null, texts: [], ...o });
const raw = (o: Raw = {}): Raw => ({ perKwh: eur(0.62), perMinute: null, perSession: null, timeFees: [], updatedAt: null, ...o });
const point = (o: Raw = {}): { prices: Prices | null } => ({ prices: pricesOf(raw(o), false) });
const plain = (html: string): string => text(first(`<div id="t">${html}</div>`, "div")!).replace(/\u00a0/gu, " ");
const said = (o: Raw, lang: Lang = "de", whole = false): string => plain(pricesLine(lang, [point(o)], whole, NOW)).replace(" · Preisstand nicht angegeben", "");
const oneFee = (o: Raw): string => said({ timeFees: [fee(o)] }).replace("0,62 €/kWh inkl. USt, dazu 0,10 € je Minute", "").trim();

describe("a point's prices", () => {
  it("the blocking fee in a full sentence beside the price per kWh", () => {
    expect(said({ timeFees: [fee()] })).toBe("0,62 €/kWh inkl. USt, dazu 0,10 € je Minute ab 120 Minuten nach Ladeende, höchstens 20,00 €");
    expect(oneFee({ capAmount: null, toMinute: 240 })).toBe("ab 120 bis 240 Minuten nach Ladeende");
    expect(oneFee({ capAmount: null, countsFrom: "start_of_charging", fromMinute: null, toMinute: 240 })).toBe("bis 240 Minuten nach Ladebeginn");
    expect(oneFee({ capAmount: null, fromMinute: null })).toBe("nach Ladeende");
    // "after charging" is said only where the operator says so
    expect(oneFee({ countsFrom: "not_stated", fromMinute: 240 })).toBe("ab Minute 240, höchstens 20,00 €");
    expect(oneFee({ capAmount: null, countsFrom: "not_stated", toMinute: 240 })).toBe("ab Minute 120 bis Minute 240");
    expect(oneFee({ capAmount: null, countsFrom: "a_new_word", fromMinute: null, toMinute: 9 })).toBe("bis Minute 9");
    expect(oneFee({ capAmount: null, countsFrom: "not_stated", fromMinute: null })).toBe("");
  });
  it("what cannot be read is not said, and what is left stands", () => {
    expect(said({ updatedAt: "gestern" })).toBe("0,62 €/kWh inkl. USt");
    expect(said({ perSession: { ...eur(1), amount: null }, perMinute: { ...eur(1), currency: null } })).toBe("0,62 €/kWh inkl. USt");
    expect(said({ perKwh: null, timeFees: [fee({ capAmount: null })] })).toBe("0,10 € je Minute inkl. USt ab 120 Minuten nach Ladeende");
    expect(oneFee({ capAmount: null, hours: [{ to: "20:00" }, { from: "08:00", to: "20:00", days: [5, "monday"] }] })).toBe("ab 120 Minuten nach Ladeende, Mo 08:00–20:00");
    expect(pricesLine("de", [point({ timeFees: [fee({ texts: [{ text: "ohne Sprache" }] })] })], true, NOW)).not.toContain("ohne Sprache");
    expect([pricesOf(raw({ perKwh: null }), true), pricesOf(null, true)]).toEqual([null, null]);
  });
  it.each(LIVE_LANGS)("%s: no blank before a comma and none twice, whatever a fee leaves out", (lang) => {
    for (const countsFrom of ["end_of_charging", "start_of_charging", "not_stated"]) expect(pricesLine(lang, [point({ timeFees: [fee({ countsFrom, fromMinute: null })] })], false, NOW)).not.toMatch(/ {2}| ,/u);
  });
  it("start fee, price per minute and tax: as published, the tax again only where it changes", () => {
    expect(said({ perSession: eur(1), perMinute: eur(0.083333, "excluded"), timeFees: [fee({ perMinute: eur(0.2, "excluded"), capAmount: null }), fee({ perMinute: eur(0.3, "not_stated"), capAmount: null })] }))
      .toBe("0,62 €/kWh inkl. USt, dazu Startgebühr 1,00 €; 0,083333 € je Minute zzgl. USt; 0,20 € je Minute ab 120 Minuten nach Ladeende; 0,30 € je Minute (Steuer nicht angegeben) ab 120 Minuten nach Ladeende");
    expect(said({ perKwh: null, perSession: eur(2) })).toBe("Startgebühr 2,00 € inkl. USt");
    expect(said({ perKwh: { ...eur(0.5), currency: "Taler" } })).toBe("0,50 Taler/kWh inkl. USt");
    expect(said({})).toBe("0,62 €/kWh inkl. USt");
  });
  it("hours, validity and the price's date", () => {
    expect(oneFee({ capAmount: null, hours: [{ from: "08:00", to: "20:00", days: ["monday", "sunday", "holiday"], zone: "utc" }, { from: "20:00", to: "22:00", days: [], zone: "local" }, { from: "1" }] })).toBe("ab 120 Minuten nach Ladeende, Mo, So, holiday 08:00–20:00 UTC laut Betreiber; 20:00–22:00");
    expect(oneFee({ capAmount: null, validFrom: "2027-01-02T10:00:00Z", validUntil: "2027-02-02T10:00:00Z" })).toMatch(/, gilt ab .*2\. Jan.*, gilt bis .*2\. Feb/u);
    for (const validFrom of [null, NOW.toISOString()]) expect(oneFee({ validFrom })).not.toContain("gilt");
    expect(plain(pricesLine("de", [point({ updatedAt: "2026-12-23T02:21:00Z" })], false, NOW))).toMatch(/ · Preisstand .*03:21/u);
    expect(plain(pricesLine("de", [point()], false, NOW))).toContain("Preisstand nicht angegeben");
  });
  it.each(LIVE_LANGS)("%s: a fee the answer only says to exist is said to exist, on a card and on the site's page", (lang) => {
    const site = (furtherFee: unknown, o: Raw = {}): string[] => {
      const s = siteOf({ id: "s1", sourceFamily: "alpha", chargePoints: [{ furtherFee, prices: raw(o), connectors: [] }] })!;
      return [plain(chargingBlockHtml(lang, s, NOW, "")), plain(pricesLine(lang, s.points, true, NOW))];
    };
    const { further } = BLOCKS_COPY[lang].place.charging.prices;
    for (const html of site(true)) expect(html).toContain(`, ${further}`);
    // an amount that cannot be read is no fee that is named
    for (const html of site(true, { timeFees: [{ perMinute: null }] })) expect(html).toContain(further);
    for (const html of [...site(false), ...site(undefined), ...site(true, { perSession: eur(1) }), ...site(true, { perMinute: eur(1) }), ...site(true, { timeFees: [fee()] })]) expect(html).not.toContain(further);
  });
  it("points of one price, one with a further fee: said to differ", () => {
    const line = plain(pricesLine("de", [{ prices: pricesOf(raw(), false) }, { prices: pricesOf(raw(), true) }], false, NOW));
    expect(line).toContain(BLOCKS_COPY.de.place.charging.prices.differ);
  });
  it("a fee whose validity has ended is charged no more: not said, no difference, no line of its own", () => {
    const over = fee({ validUntil: NOW.toISOString() });
    expect(said({ timeFees: [over] })).toBe("0,62 €/kWh inkl. USt");
    expect(pricesLine("de", [point({ perKwh: null, timeFees: [over] })], false, NOW)).toBe("");
    expect(plain(pricesLine("de", [point(), point({ timeFees: [over] })], false, NOW))).toBe("0,62 €/kWh inkl. USt · Preisstand nicht angegeben");
    expect(all(pricesLine("de", [point(), point({ timeFees: [over] })], true, NOW), ".evst__price")).toHaveLength(1);
    expect(oneFee({ validUntil: "2026-12-25T08:00:01Z" })).toContain("gilt bis");
  });
  it("the operator's sentence: on a card where it alone says what counts, on the page always; the page's language, a translation, German, any", () => {
    const x = (language: string): Raw => ({ language, text: `said  ${language}` });
    const t = { state: "done", language: "en", text: "made", machine: true };
    const own = (o: Raw, lang: Lang = "en", whole = true): string => pricesLine(lang, [point({ timeFees: [fee(o)] })], whole, NOW);
    expect(own({ texts: [x("fr"), x("de"), x("en")], textTranslation: t })).toContain("in the operator’s words: said en");
    const made = own({ texts: [x("fr"), x("de")], textTranslation: t });
    expect(plain(made)).toContain(`words: ${BLOCKS_COPY.en.entries.autoTranslation}: made (${BLOCKS_COPY.en.entries.translatedNote} ${OPUS_MT_CREDIT}`);
    expect(all(made, "q").map((q) => q.attrs["lang"])).toEqual(["en"]);
    for (const textTranslation of [undefined, { ...t, state: "pending" }, { ...t, language: "ru" }]) expect(own({ texts: [x("fr"), x("de")], textTranslation })).toContain('words: <span lang="de">said de</span>');
    expect(own({ texts: [x("fr"), { language: "de" }] })).toMatch(/<span lang="fr">said fr</u);
    expect(own({ texts: [{ language: "de", text: "a <b>" }] }, "de")).toContain("laut Betreiber: a &lt;b&gt;");
    expect(own({ texts: [] })).not.toContain("words");
    expect(own({ texts: [x("en")] }, "en", false)).not.toContain("words");
    expect(own({ texts: [x("en")], countsFrom: "not_stated" }, "en", false)).toContain("said en");
  });
  it("in every language its own words, no slot left open", () => {
    const o = { perSession: eur(1), perMinute: eur(0.1, "excluded"), timeFees: [fee({ hours: [{ from: "08:00", to: "20:00", days: ["monday"], zone: "utc" }], validFrom: "2027-01-02T10:00:00Z", validUntil: "2027-02-02T10:00:00Z", texts: [{ language: "de", text: "x" }] }), fee({ countsFrom: "not_stated", perMinute: eur(1, "x") })], updatedAt: "2026-12-23T02:21:00Z" };
    const lines = LIVE_LANGS.map((l) => plain(pricesLine(l, [point(o), point({ perKwh: eur(0.7) })], false, NOW) + pricesLine(l, [point(o), point()], true, NOW)));
    expect(new Set(lines).size).toBe(LIVE_LANGS.length);
    for (const x of lines) expect(x).not.toMatch(/[{}\u0000]/u);
  });
});

describe("a site's prices", () => {
  it("a card says all prices of the point with the lowest price per kWh, \"ab\" and the other fees only where they differ", () => {
    const line = (...os: Raw[]): string => plain(pricesLine("de", os.map(point), false, NOW));
    expect(line({ perKwh: eur(0.7) }, { perSession: eur(1) })).toBe("ab 0,62 €/kWh inkl. USt, dazu Startgebühr 1,00 € · an anderen Ladepunkten andere Gebühren · Preisstand nicht angegeben");
    expect(line({}, {})).toBe("0,62 €/kWh inkl. USt · Preisstand nicht angegeben");
    expect(line({}, { perKwh: eur(0.7) })).toMatch(/^ab 0,62[^·]* · Preisstand/u);
    // a point without a price per kWh is no other price per kWh
    expect(line({ perKwh: null, perMinute: eur(0.1) }, {})).toMatch(/^0,62 .*andere Gebühren/u);
    expect(pricesLine("de", [{ prices: null }], false, NOW)).toBe("");
    expect(pricesLine("de", [], true, NOW)).toBe("");
  });
  it("the site's page says every different one with its number of points", () => {
    const lines = (ps: readonly { prices: Prices | null }[]): string[] => all(`<div>${pricesLine("de", ps, true, NOW)}</div>`, ".evst__price").map((e) => text(e).replace(/\u00a0/gu, " "));
    expect(lines([point(), point()])).toEqual(["0,62 €/kWh inkl. USt · Preisstand nicht angegeben"]);
    expect(lines([point({ perKwh: eur(0.7) }), point(), point()])).toEqual(["2 Ladepunkte: 0,62 €/kWh inkl. USt · Preisstand nicht angegeben", "1 Ladepunkt: 0,70 €/kWh inkl. USt · Preisstand nicht angegeben"]);
    expect(lines([point(), { prices: null }])).toEqual(["1 Ladepunkt: 0,62 €/kWh inkl. USt · Preisstand nicht angegeben"]);
  });
  it("stands in the block of a site whose answer carries prices, never with a word of free without one", () => {
    const block = (prices: unknown): string => chargingBlockHtml("de", siteOf({ id: "x", sourceFamily: "f", chargePoints: [{ id: "p", current: "ac", prices }] })!, NOW, "");
    expect(text(first(block(raw()), ".evst__price")!)).toContain("/kWh");
    for (const p of [undefined, null, "x", raw({ perKwh: null }), raw({ perKwh: { amount: "1" } }), raw({ perKwh: { amount: 1 } }), raw({ perKwh: null, timeFees: [{ perMinute: null }] })]) {
      expect(first(block(p), ".evst__price")).toBeNull();
      expect(block(p)).not.toMatch(/kostenlos|gebührenfrei|0,00/u);
    }
  });
});

describe("the tax of a price", () => {
  it.each(LIVE_LANGS)("%s: every value the API states has its words, and one it does not know is a tax not stated", (lang) => {
    const c = BLOCKS_COPY[lang].place.charging.prices;
    const said = Object.fromEntries(["included", "gross", "excluded", "net", "not_stated", "", "reduced"].map((x) => [x, taxWords(lang, x)]));
    expect(said).toEqual({ included: c.included, gross: c.included, excluded: c.excluded, net: c.excluded, not_stated: c.taxUnknown, "": c.taxUnknown, reduced: c.taxUnknown });
    expect(new Set([c.included, c.excluded, c.taxUnknown]).size).toBe(3);
  });
});
