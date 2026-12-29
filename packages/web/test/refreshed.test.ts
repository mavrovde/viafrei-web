/**
 * The time of our own last check (`shared/refreshed.ts`): what the server writes, in every language, and what the page's
 * one clock (`AGES_JS`) makes of it at every border: the minute, the hour, Berlin's midnight, the year, the two nights
 * of the clock change, a time to come and none; one timer, asleep while the tab is hidden.
 */
import { createContext, Script } from "node:vm";
import { describe, expect, it } from "vitest";
import { freshAgesScript } from "../src/lib/motorway-filter.js";
import { t } from "../src/i18n/index.js";
import { dayInSentence } from "../src/lib/dates.js";
import { olderPricesText, refreshedHtml, refreshedOn, refreshedWords } from "../src/shared/refreshed.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";

const NOW = "2026-12-29T12:33:00Z"; // 13:33 in Berlin

type Time = { readonly at: string | null; title: string; text: string; exact: string | null; writes: number };

/** The clock on a page with these times. */
function page(lang: Lang, now: string, ats: readonly (string | null)[], o: { readonly loading?: boolean; readonly intl?: unknown } = {}) {
  let clock = Date.parse(now);
  const times: Time[] = [];
  const elements: object[] = [];
  const add = (at: string | null): Time => {
    const t: Time = { at, title: "exact", text: "server", exact: null, writes: 0 };
    times.push(t);
    elements.push({
      getAttribute: () => t.at,
      title: t.title,
      get textContent() { return t.text; },
      set textContent(x: string) { Object.assign(t, { text: x, exact: null, writes: t.writes + 1 }); },
      appendChild: (e: { readonly className: string; readonly textContent: string }) => void (t.exact = `${e.className}:${e.textContent}`),
    });
    return t;
  };
  ats.forEach(add);
  const handlers = new Map<string, (() => void)[]>();
  const waits = new Map<number, { readonly f: () => void; readonly ms: number }>();
  let id = 0;
  const document = {
    readyState: o.loading === true ? "loading" : "complete",
    hidden: false,
    querySelectorAll: (sel: string) => (sel === "time.refreshed" ? elements : []),
    addEventListener: (ev: string, f: () => void) => void handlers.set(ev, [...(handlers.get(ev) ?? []), f]),
    createElement: () => ({ className: "", textContent: "" }),
  };
  const window: { vfAges?: () => void } = {};
  const context = createContext({
    document, window, Intl: o.intl ?? Intl,
    Date: { now: () => clock, parse: (s: string) => Date.parse(s) },
    setTimeout: (f: () => void, ms: number) => (waits.set((id += 1), { f, ms }), id),
    clearTimeout: (n: number) => void waits.delete(n),
  });
  const run = (): unknown => new Script(freshAgesScript(lang)).runInContext(context);
  run();
  return {
    times, add, run, document, window,
    fire: (ev: string) => (handlers.get(ev) ?? []).forEach((f) => f()),
    /** What the clock waits for: every timer that is set. */
    waits: () => [...waits.values()].map((w) => w.ms),
    /** The next look, at its time. */
    next: () => {
      const [[n, w] = [0, undefined]] = waits;
      waits.delete(n);
      clock += w?.ms ?? 0;
      w?.f();
    },
    later: (ms: number) => void (clock += ms),
  };
}
const said = (at: string | null, now = NOW, lang: Lang = "en"): string => page(lang, now, [at]).times[0]!.text;

describe("the clock's words by age", () => {
  it.each([
    ["the same second", "2026-12-29T12:33:00Z", "refreshed just now"],
    ["1 s", "2026-12-29T12:32:59Z", "refreshed 1 second ago"],
    ["59 s", "2026-12-29T12:32:01Z", "refreshed 59 seconds ago"],
    ["60 s", "2026-12-29T12:32:00Z", "refreshed 1 minute ago"],
    ["12 min", "2026-12-29T12:21:00Z", "refreshed 12 minutes ago"],
    ["59 min 59 s", "2026-12-29T11:33:01Z", "refreshed 59 minutes ago"],
    ["60 min", "2026-12-29T11:33:00Z", "refreshed today at 12:33"],
    ["the first minute of today", "2026-12-28T23:00:00Z", "refreshed today at 00:00"],
    ["the last minute of yesterday", "2026-12-28T22:59:59Z", "refreshed yesterday at 23:59"],
    ["the first minute of yesterday", "2026-12-27T23:00:00Z", "refreshed yesterday at 00:00"],
    ["older: the server's own words", "2026-12-27T22:59:59Z", "server"],
    ["a time to come", "2026-12-29T12:35:00Z", "refreshed just now"],
    ["none", null, "server"],
    ["none that can be read", "soon", "server"],
  ])("%s", (_, at, text) => expect(said(at)).toBe(text));

  it("across Berlin's midnight, the change of the year and the two nights of the clock change", () => {
    expect(said("2026-12-31T22:50:00Z", "2026-12-31T23:10:00Z")).toBe("refreshed 20 minutes ago");
    expect(said("2026-12-31T22:50:00Z", "2027-01-01T00:10:00Z")).toBe("refreshed yesterday at 23:50");
    // 2026-03-29, 23 h long; 2026-10-25, 25 h long
    expect(said("2026-03-29T00:50:00Z", "2026-03-29T01:10:00Z")).toBe("refreshed 20 minutes ago");
    expect(said("2026-03-28T23:30:00Z", "2026-03-29T21:30:00Z")).toBe("refreshed today at 00:30");
    expect(said("2026-03-28T23:30:00Z", "2026-03-29T22:30:00Z")).toBe("refreshed yesterday at 00:30");
    expect(said("2026-10-25T00:50:00Z", "2026-10-25T01:10:00Z")).toBe("refreshed 20 minutes ago");
    expect(said("2026-10-24T22:30:00Z", "2026-10-25T22:30:00Z")).toBe("refreshed today at 00:30");
    expect(said("2026-10-24T22:30:00Z", "2026-10-25T23:30:00Z")).toBe("refreshed yesterday at 00:30");
  });

  it("the golden: every language's forms, the server's and the clock's", async () => {
    const now = new Date(NOW);
    const lines = LIVE_LANGS.map((l) => [
      l, said(NOW, NOW, l),
      ...["2026-12-29T12:32:20Z", "2026-12-29T12:32:00Z", "2026-12-29T12:31:00Z", "2026-12-29T12:28:00Z", "2026-12-29T12:12:00Z", "2026-12-29T12:11:00Z", "2026-12-29T08:15:00Z", "2026-12-28T17:40:00Z"].map((at) => said(at, NOW, l)),
      refreshedOn(l, new Date("2026-11-19T10:23:00Z"), now), refreshedOn(l, new Date("2025-11-19T10:23:00Z"), now),
    ].join("\t"));
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("./__golden__/refreshed.tsv");
  });
});

describe("the words around the time, language by language", () => {
  const now = new Date(NOW);
  const at = (l: Lang, iso: string): string => refreshedOn(l, new Date(iso), now);
  it("a language that declines its months, which Intl does not, writes the date in figures; the others in words", () => {
    expect(at("sr", "2026-11-19T10:23:00Z")).toBe("ажурирано 19. 11. у 11:23");
    expect(at("sr", "2025-05-02T10:23:00Z")).toBe("ажурирано 2. 5. 2025. у 12:23");
    expect(at("lv", "2026-11-19T10:23:00Z")).toBe("atjaunināta 19.11. plkst. 11:23");
    expect(at("lv", "2025-05-02T10:23:00Z")).toBe("atjaunināta 2.05.2025. plkst. 12:23");
    // Where a date's month is the dictionary's own form, the language does not decline it, or the date is in figures.
    const month = (l: Lang, o: Intl.DateTimeFormatOptions): string | undefined => new Intl.DateTimeFormat(l === "sr" ? "sr-Cyrl-RS" : l, { ...o, month: "long", timeZone: "UTC" }).formatToParts(new Date("2026-11-19T12:00:00Z")).find((p) => p.type === "month")?.value;
    const same = LIVE_LANGS.filter((l) => month(l, {}) === month(l, { day: "numeric" }));
    expect(same.filter((l) => !/\p{L}/u.test(dayInSentence(new Date("2026-11-19T10:23:00Z"), l, false))).sort()).toEqual(["lv", "sr"]);
    expect(same.filter((l) => /\p{L}/u.test(dayInSentence(new Date("2026-11-19T10:23:00Z"), l, false))).sort()).toEqual(["bg", "da", "de", "el", "en", "es", "fr", "hu", "it", "nl", "pt", "ro", "tr"]);
  });
  it("Ukrainian says об before eleven and о before every other hour, the server's words and the clock's", () => {
    expect([at("uk", "2026-11-19T10:23:00Z"), at("uk", "2026-11-19T09:23:00Z"), at("uk", "2026-11-19T00:11:00Z")]).toEqual(["оновлено 19 листопада об 11:23", "оновлено 19 листопада о 10:23", "оновлено 19 листопада о 01:11"]);
    expect([said("2026-12-29T10:23:00Z", NOW, "uk"), said("2026-12-28T10:00:00Z", NOW, "uk"), said("2026-12-29T09:59:00Z", NOW, "uk"), said("2026-12-28T11:11:00Z", NOW, "uk")]).toEqual(["оновлено сьогодні об 11:23", "оновлено учора об 11:00", "оновлено сьогодні о 10:59", "оновлено учора о 12:11"]);
    expect(refreshedHtml("uk", new Date("2026-11-19T10:23:00Z"), now)).toMatch(/title="19 листопада 2026 (?:р\. )?об 11:23"/u);
    expect(LIVE_LANGS.filter((l) => refreshedWords(l).eleven !== undefined)).toEqual(["uk"]);
  });
  it("and in every text of the page's catalogue, at the head of a sentence too", () => {
    const trains = (t1: string, t2: string): string => t("uk", "connectPage.askAnswers.train", { t1, t2, l1: "RE 1", l2: "RE 2", d1: "A", d2: "B", p1: "1", p2: "2" });
    expect(trains("11:05", "11:23")).toBe("Об 11:05 — RE 1 до A з колії 1, об 11:23 — RE 2 до B з колії 2; обидва вчасно.");
    expect(trains("10:11", "12:11")).toBe("О 10:11 — RE 1 до A з колії 1, о 12:11 — RE 2 до B з колії 2; обидва вчасно.");
  });
  it("just now in Dutch stands before the verb; the Latvian price is feminine", () => {
    expect([said(NOW, NOW, "nl"), said(NOW, NOW, "lv")]).toEqual(["zojuist bijgewerkt", "atjaunināta tikko"]);
  });
});

describe("the clock", () => {
  it("one timer for every time of the page, at the next change of the youngest, the setting at most", () => {
    const p = page("en", NOW, ["2026-12-29T12:32:18.500Z", "2026-12-29T12:21:00Z", "2026-12-28T17:40:00Z"]);
    expect(p.waits()).toEqual([500]);
    p.next();
    expect([p.times[0]!.text, p.waits()]).toEqual(["refreshed 42 seconds ago", [1000]]);
    expect(page("en", NOW, ["2026-12-29T12:20:50Z"]).waits()).toEqual([30_000]);
    expect(page("en", NOW, ["2026-12-29T12:20:10Z"]).waits()).toEqual([10_000]);
    expect(page("en", NOW, []).waits()).toEqual([30_000]);
  });

  it("writes only what changed, and gives the exact time to who cannot hover", () => {
    const p = page("en", NOW, ["2026-12-29T12:21:00Z"]);
    expect(p.times[0]).toMatchObject({ exact: "visually-hidden: (exact)", writes: 1 });
    p.next();
    expect(p.times[0]!.writes).toBe(1);
  });

  it("yesterday's becomes the server's own words again at the next midnight", () => {
    const p = page("en", "2026-12-29T22:59:50Z", ["2026-12-28T17:40:00Z"]);
    expect(p.times[0]!.text).toBe("refreshed yesterday at 18:40");
    p.later(20_000);
    p.next();
    expect(p.times[0]).toMatchObject({ text: "server", exact: null });
  });

  it("sleeps while the tab is hidden, and is right at once when it is shown", () => {
    const p = page("en", NOW, ["2026-12-29T12:21:00Z"]);
    p.document.hidden = true;
    p.fire("visibilitychange");
    expect(p.waits()).toEqual([]);
    p.later(5 * 60_000);
    p.document.hidden = false;
    p.fire("visibilitychange");
    expect([p.times[0]!.text, p.waits().length]).toEqual(["refreshed 17 minutes ago", 1]);
  });

  it("a second copy of the script starts no second clock; prices put in later are told when it is called", () => {
    const p = page("en", NOW, []);
    p.run();
    expect(p.waits()).toHaveLength(1);
    const t = p.add("2026-12-29T12:21:00Z");
    p.window.vfAges?.();
    expect([t.text, p.waits().length]).toEqual(["refreshed 12 minutes ago", 1]);
  });

  it("a page still being read is told again once it is whole", () => {
    const p = page("en", NOW, [], { loading: true });
    const t = p.add("2026-12-29T12:21:00Z");
    p.fire("DOMContentLoaded");
    expect(t.text).toBe("refreshed 12 minutes ago");
  });

  it("a browser without the language keeps the server's words, never another language's", () => {
    const none = { ...{ DateTimeFormat: Intl.DateTimeFormat }, RelativeTimeFormat: Object.assign(function () { throw new Error("built"); }, { supportedLocalesOf: () => [] }) };
    const p = page("lv", NOW, ["2026-12-29T12:21:00Z"], { intl: none });
    expect([p.times[0]!.text, p.waits()]).toEqual(["server", []]);
  });
});

describe("what the server writes", () => {
  it("the date and the time, the instant for the clock, the exact time on hover, and no announcement of the clock's text", () => {
    expect(refreshedHtml("en", new Date("2026-12-29T12:21:00Z"), new Date(NOW))).toBe(
      '<time class="refreshed" datetime="2026-12-29T12:21:00.000Z" title="29 December 2026 at 13:21" aria-live="off">refreshed on 29 December at 13:21</time>',
    );
  });
  it("that older prices may have changed, only where one is older", () => {
    expect([olderPricesText("en", []), olderPricesText("en", [{ current: true }]), olderPricesText("en", [{ current: true }, { current: false }])]).toEqual([null, null, "Older prices may have changed since then."]);
  });
});
