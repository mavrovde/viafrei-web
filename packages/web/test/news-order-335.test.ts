/** What of the News is shown and in what order, and what an entry's text in the feed is made of, at the edges. */
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { t } from "../src/i18n/index.js";
import { atomFeed, berlinDay } from "../src/news/atom.js";
import { entriesFor, homeNewsFor, newestNewsDate } from "../src/news/entries.js";
import { draftTextsFor, newsTextsFor, NEWS_TEXTS } from "../src/news/i18n/index.js";
import type { NewsEntry } from "../src/news/types.js";
import { sourceCredits } from "../src/site/source-list.js";

const entry = (id: string, more: Partial<NewsEntry> = {}): NewsEntry => ({ id, kind: "new", date: "2026-03-01", release: "2.0", issue: 1, credits: [], tool: "find_parking", text: { de: { title: id, body: `${id} ist da.`, ask: `Wo ist ${id}?` } }, ...more });
const ids = (list: readonly NewsEntry[]): string => list.map((e) => e.id).join(" ");

describe("the order of the entries", () => {
  it("of one day the later issue comes first, and of one issue the first by its name, however they were given", () => {
    const given = [entry("b", { issue: 7 }), entry("late", { date: "2026-03-02" }), entry("c", { issue: 9 }), entry("a", { issue: 7 })];
    for (const list of [given, [...given].reverse()]) expect(ids(entriesFor("de", list))).toBe("late c a b");
  });

  it("the home's strip names a ranked entry once", () => {
    expect(ids(homeNewsFor("de", [entry("a"), entry("b"), entry("c")], ["b"]))).toBe("b a c");
  });

  it("the newest day is found wherever it stands", () => {
    const [old, young] = [entry("old"), entry("young", { date: "2026-04-01" })];
    expect([newestNewsDate([old, young]), newestNewsDate([young, old])]).toEqual(["2026-04-01", "2026-04-01"]);
  });
});

describe("the words of an entry", () => {
  it("are there in the languages that have them, and in no other", () => {
    const [id = "", german] = Object.entries(NEWS_TEXTS.de)[0] ?? [];
    expect(newsTextsFor(id).de).toBe(german);
    expect(Object.keys(newsTextsFor(id)).sort()).toEqual(Object.keys(NEWS_TEXTS).filter((l) => id in NEWS_TEXTS[l as "de"]).sort());
    expect(Object.keys(newsTextsFor("no such entry"))).toEqual([]);
    expect(draftTextsFor("no such entry")).toEqual({});
  });
});

describe("the feed", () => {
  const summary = (e: NewsEntry): string => all(atomFeed("de", [e]), "summary").map(text).join();

  it("a new entry says what is there, what to ask and by whose data; a source it does not know is left out", () => {
    const [known] = sourceCredits();
    const says = summary(entry("p", { credits: ["no such source", known?.id ?? ""] }));
    expect(says.startsWith(`p ist da. ${t("de", "newsPage.askLabel")}: Wo ist p? — ${t("de", "newsPage.sources")}: `)).toBe(true);
    const named = says.split(`${t("de", "newsPage.sources")}: `)[1] ?? "";
    expect(named.length).toBeGreaterThan(0);
    expect(named).not.toMatch(/undefined|^;|; $/u);
    expect(summary(entry("p", { credits: [known?.id ?? ""] }))).toBe(says);
  });

  it("a plan says that it is one, and names no source", () => {
    const says = summary(entry("p", { kind: "plan", release: null }));
    expect(says).toBe(`${t("de", "newsPage.badgePlan")}, ${t("de", "newsPage.plannedNote")}. p ist da. ${t("de", "newsPage.askLabelPlan")}: Wo ist p?`);
  });

  it("a day no calendar has is refused, and so is a text that is no day", () => {
    expect(() => berlinDay("2026-02-30")).toThrow("2026-02-30");
    expect(() => berlinDay("soon")).toThrow("not a day: soon");
  });
});
