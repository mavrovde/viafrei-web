/** The service alerts on a place's stops card: one entry per message, what its line says, when the whole list folds out, and whose it is. */
import { describe, expect, it } from "vitest";
import { alertsOf, cutHeadline, stopAlertsHtml } from "../src/blocks/place-alerts.js";
import type { Lang } from "../src/site/pages.js";
import { answer, each, hours, NOON } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const alert = (o: Row = {}): Row => ({ header: "Aufzug defekt", lines: [], sourceFamilies: ["a"], ...o });
const stop = (name: string | null, ...alerts: readonly unknown[]): Row => ({ name, alerts });
const card = (stops: readonly unknown[], { lang = "de" as Lang, total = undefined as unknown, href = null as string | null } = {}) => stopAlertsHtml(lang, answer({ stops, alertsTotal: total }), NOON, href);
const notes = (html: string): string[] => each(html.replace(/<details[\s\S]*<\/details>/u, ""), "p");
const fold = (html: string): { readonly head: string; readonly rows: string[]; readonly more: string[] } | null => {
  const d = /<details[\s\S]*<\/details>/u.exec(html)?.[0];
  return d === undefined ? null : { head: each(d, "summary")[0]!, rows: each(d, "li"), more: each(d, "p") };
};

describe("one entry for each message", () => {
  it("the lines, stops and sources of every stop that carries it joined, each once", () => {
    const [m, ...rest] = alertsOf({ stops: [stop("Markt", alert({ lines: ["10", "2"], namesStop: true })), stop("Rathaus", alert({ lines: ["2", "1"], namesStop: true, sourceFamilies: ["b", "a"] })), stop("Markt", alert({ namesStop: true })), stop("Bahnhof", alert())] });
    expect(rest).toEqual([]);
    expect(m).toMatchObject({ header: "Aufzug defekt", lines: ["1", "2", "10"], stops: ["Markt", "Rathaus"], families: ["a", "b"], until: null });
  });
  it("the same words with another end are another message", () => {
    expect(alertsOf({ stops: [stop("M", alert({ until: hours(1) }), alert({ until: hours(2) }), alert({ until: "bald" }), alert())] }).map((m) => m.until?.toISOString() ?? null)).toEqual([hours(1), hours(2), null]);
  });
  it("what names nothing is left out: no words, no stop's name, no list", () => {
    expect(alertsOf({ stops: [null, stop("", alert({ namesStop: true, header: " Umleitung " }), null, alert({ header: " " }), alert({ header: 5 }))] })).toMatchObject([{ header: "Umleitung", stops: [] }]);
    expect([alertsOf(null), alertsOf({}), alertsOf({ stops: [{ name: "M" }] })]).toEqual([[], [], []]);
  });
});

it("a headline is cut at a word, one that just fits is not", () => {
  expect([cutHeadline("eins zwei drei", 14), cutHeadline("eins zwei drei vier", 12)]).toEqual(["eins zwei drei", "eins zwei …"]);
});

describe("on the German page", () => {
  it("one short alert is its line alone; with no alert there is nothing", () => {
    const x = card([stop("M", alert())]);
    expect([notes(x.html), fold(x.html), x.families]).toEqual([["⚠ Aufzug defekt"], null, ["a"]]);
    expect(card([stop("M")])).toEqual({ html: "", families: [] });
  });
  it.each<[string, Row, string]>([
    ["its lines", { lines: ["1", "2"] }, "Aufzug defekt · Linie 1, 2"],
    ["its stops", { namesStop: true }, "Aufzug defekt · an Markt"],
    ["its end", { until: hours(3) }, "Aufzug defekt · bis 15:00"],
    ["all of them", { lines: ["1"], namesStop: true, until: hours(3) }, "Aufzug defekt · Linie 1 · an Markt · bis 15:00"],
  ])("the line is the headline; the fold says %s", (_, o, said) => {
    const { html } = card([stop("Markt", alert(o))]);
    expect(notes(html)).toEqual(["⚠ Aufzug defekt"]);
    expect(fold(html)).toEqual({ head: "Alle Meldungen (1)", rows: [said], more: [] });
  });
  it("a headline longer than a line is cut there and whole in the fold", () => {
    const words = (n: number): string => `${"a".repeat(n - 4)} bcd`;
    expect(fold(card([stop("M", alert({ header: words(90) }))]).html)).toBeNull();
    const { html } = card([stop("M", alert({ header: words(91) }))]);
    expect(notes(html)).toEqual([`⚠ ${"a".repeat(87)} …`]);
    expect(fold(html)?.rows).toEqual([words(91)]);
  });
  it("twelve at most, and how many more there are; their sources alone are credited", () => {
    const many = Array.from({ length: 13 }, (_, i) => alert({ header: `Meldung ${String(i)}`, sourceFamilies: [`f${String(i)}`] }));
    const x = card([stop("M", ...many)]);
    expect([fold(x.html)?.head, fold(x.html)?.rows.length, fold(x.html)?.more]).toEqual(["Alle Meldungen (13)", 12, ["Weitere Meldungen: 1"]]);
    expect(x.families).toHaveLength(12);
  });
  it("the answer's own number, never less than those listed", () => {
    const two = [stop("M", alert(), alert({ header: "Umleitung" }))];
    const head = (total: unknown): string | undefined => fold(card(two, { total }).html)?.head;
    expect([head(5), head(1), head(null), head("9")]).toEqual(["Alle Meldungen (5)", "Alle Meldungen (2)", "Alle Meldungen (2)", "Alle Meldungen (2)"]);
    expect(fold(card(two, { total: 2 }).html)?.more).toEqual([]);
    expect(fold(card([stop("M", alert())], { total: 2 }).html)).toEqual({ head: "Alle Meldungen (2)", rows: ["Aufzug defekt"], more: ["Weitere Meldungen: 1"] });
  });
});

describe("on another language's page", () => {
  const translated = (text: string, language = "en"): Row => alert({ headerTranslation: { state: "done", language, text, machine: true }, lines: ["1"], until: hours(3) });
  const en = (a: Row, href: string | null = null) => card([stop("Markt", a)], { lang: "en", href }).html;
  it("the facts in the page's words, and the translation where there is one", () => {
    expect(notes(en(alert({ lines: ["1"], namesStop: true, until: hours(3) })))[0]).toMatch(/^⚠ [\w ]+ · [\w ]*1 · at Markt · until 15:00$/u);
    expect(notes(en(translated("Lift out of order")))[0]).toMatch(/^⚠ [\w ]+ · Automatic translation: Lift out of order · [\w ]*1 · until 15:00$/u);
  });
  it("a short one has said all in its line, whatever its facts; a longer one folds out whole", () => {
    expect([fold(en(translated("Lift out of order"))), fold(en(alert({ header: "x ".repeat(60) })))]).toEqual([null, null]);
    const long = `${"a".repeat(88)} bcd`;
    expect(notes(en(translated(long)))[0]).toContain(`${"a".repeat(88)} …`);
    expect(fold(en(translated(long)))?.rows[0]).toContain(long);
  });
  it("the way to the German originals", () => expect(en(translated("Lift out of order"), "/de/x#stops")).toContain('href="/de/x#stops"'));
});
