/**
 * What the site takes of an answer's own words about itself, at the edges: which meta counts, which instant is the
 * newest, in which language a note is said, and what stands under translated texts.
 */
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { metaOf, newestOf, standOf, UNSEEN, type NowSeen } from "../src/shared/answer-meta.js";
import { noteHtml, noteLang } from "../src/shared/credit-notes.js";
import { landName } from "../src/shared/lands.js";
import { duration } from "../src/shared/moments.js";
import { foreignNotes, type MessageTranslation } from "../src/shared/translation.js";
import { isUsed } from "../src/site/source-used.js";

const SOURCE = { family: "alpha", publisher: "Alpha", text: "Alpha says", licence: "CC BY 4.0", licenceUrl: "https://example.org/l", shareAlike: false, sourceUrl: null };
const META = { generatedAt: "2026-12-25T09:00:00Z", attribution: [SOURCE], notes: { condition: ["c"], purpose: ["p"] } };

describe("an answer's meta", () => {
  it("counts with a date, whole sources and both kinds of notes, and what it leaves out is empty", () => {
    expect(metaOf(META)).toEqual({ ...META, requestId: "", language: "", asOf: null, warnings: [], notesByFamily: {} });
    for (const sourceUrl of [undefined, "https://example.org"]) expect(metaOf({ ...META, attribution: [{ ...SOURCE, sourceUrl }] }), String(sourceUrl)).not.toBeNull();
  });

  it("is refused as a whole when one part of it does not hold", () => {
    const wrong = [
      null, "text", [META],
      { ...META, generatedAt: 5 }, { ...META, generatedAt: "soon" },
      { ...META, attribution: undefined }, { ...META, attribution: [SOURCE, "text"] }, { ...META, attribution: [SOURCE, null] },
      ...["family", "publisher", "text", "licence", "licenceUrl", "shareAlike", "sourceUrl"].map((k) => ({ ...META, attribution: [{ ...SOURCE, [k]: 5 }] })),
      { ...META, notes: undefined }, { ...META, notes: { condition: "c", purpose: [] } }, { ...META, notes: { condition: [], purpose: [5] } },
    ];
    for (const w of wrong) expect(metaOf(w), JSON.stringify(w)).toBeNull();
  });

  it("carries what else the answer says of itself, each only in its own form", () => {
    const more = { requestId: "r-1", language: "en", asOf: "2026-12-25T08:00:00Z", warnings: [{ code: "x", detail: "y" }], notesByFamily: { alpha: { condition: ["c"], purpose: [] } }, statements: [{ family: "alpha", text: "c", textLanguage: "de" }], around: { km: 5 }, related: ["A1"] };
    expect(metaOf({ ...META, ...more })).toEqual({ ...META, ...more });
    const none = metaOf({ ...META, requestId: 1, language: 2, asOf: 3, warnings: "w", notesByFamily: [], statements: "s", freshness: "f", around: ["a"], related: "r" });
    expect(none).toEqual({ ...META, requestId: "", language: "", asOf: null, warnings: [], notesByFamily: {} });
    expect(metaOf({ ...META, statements: [{ family: "alpha", text: "c" }, { family: 1, text: "c", textLanguage: "de" }, { family: "alpha", text: 1, textLanguage: "de" }, null] })?.statements).toEqual([]);
  });

  it("reads of a source's freshness what is a time, a number or a yes, and nothing of an entry without a source", () => {
    const whole = { family: "alpha", dataAsOf: "2026-12-25T08:00:00Z", ageS: 60, stale: true, lastCheckedAt: "2026-12-25T08:59:00Z" };
    const read = metaOf({ ...META, freshness: [whole, "text", null, { dataAsOf: whole.dataAsOf }, { family: "beta", dataAsOf: 5, ageS: "60", stale: "yes", lastCheckedAt: 5 }] });
    expect(read?.freshness).toEqual([whole, { family: "beta", dataAsOf: null }]);
  });

  it("makes its sources known as credited ones", () => {
    expect(isUsed("decisions-answers")).toBe(false);
    metaOf({ ...META, attribution: [{ ...SOURCE, family: "decisions-answers" }] });
    expect(isUsed("decisions-answers")).toBe(true);
  });
});

describe("the newest of several instants", () => {
  const seen = (at: string | null): NowSeen => ({ at, ageS: null, staleAfterS: 0, stale: false });
  const [old, young, never, broken] = [seen("2026-12-25T08:00:00Z"), seen("2026-12-25T09:00:00Z"), seen(null), seen("soon")];

  it("is found wherever it stands, before one never seen and one that names no time", () => {
    for (const list of [[old, young], [young, old], [never, old, young], [young, never, old], [broken, young], [young, broken]]) expect(newestOf(list), JSON.stringify(list)).toBe(young);
  });

  it("is compared as a time, not as a text, and the first of two alike stays", () => {
    expect(newestOf([seen("2026-12-25T09:30:00+02:00"), old])).toBe(old);
    expect(newestOf([young, seen("2026-12-25T10:00:00+01:00")])).toBe(young);
    expect([newestOf([never, broken]), newestOf([broken, never]), newestOf([])]).toEqual([never, broken, UNSEEN]);
    expect(newestOf([never, seen(null)])).toBe(never);
  });

  it("an answer's own instant stands only where no source names one", () => {
    const fresh = (family: string, dataAsOf: string | null, stale = false) => ({ family, dataAsOf, stale });
    const asOf = "2026-12-25T07:00:00Z";
    expect(standOf({ asOf, freshness: [fresh("a", null), fresh("b", "soon")] })).toEqual({ at: asOf, stale: false });
    expect([standOf({ asOf: null }), standOf({ asOf: "soon" })]).toEqual([null, null]);
    expect(standOf({ asOf, freshness: [fresh("a", old.at), fresh("b", young.at, true)] })).toEqual({ at: old.at, stale: false });
    expect(standOf({ asOf, freshness: [fresh("a", old.at, true), fresh("b", young.at, true)] })).toEqual({ at: young.at, stale: true });
    expect(standOf({ asOf, freshness: [fresh("a", old.at, true), fresh("b", young.at)] }, "a")).toEqual({ at: old.at, stale: true });
  });
});

describe("the language of a note", () => {
  it("two words of a language are enough, one is not, and a capital does not hide one", () => {
    expect([noteLang("Nur zur Information"), noteLang("Zur Information"), noteLang("Not for navigation"), noteLang("For navigation")]).toEqual(["de", null, "en", null]);
    expect([noteLang("nur NUR Nur"), noteLang("the The THE")]).toEqual([null, null]);
  });

  it("a source's own statement keeps the language the answer names for it", () => {
    const statements = [{ family: "alpha", text: "Nur zur Information", textLanguage: "nl" }];
    expect(all(noteHtml({ lang: "fr", meta: { statements } }, "Nur zur Information"), '.credit__note[lang="nl"]').map(text)).toEqual(["Nur zur Information"]);
    expect(all(noteHtml({ lang: "fr", meta: { statements } }, "Nur zum Test"), '.credit__note[lang="de"]')).toHaveLength(1);
  });

  it("our own speed-camera notice is said in the page's words, by whichever of its two texts it comes", () => {
    for (const note of [BLOCKS_COPY.de.place.speed.notice, BLOCKS_COPY.en.place.speed.notice]) {
      const [span] = all(noteHtml({ lang: "fr", meta: {} }, note), '.credit__note[lang="fr"]');
      expect(span === undefined ? null : text(span)).toBe(BLOCKS_COPY.fr.place.speed.notice);
    }
    expect(all(noteHtml({ lang: "en", meta: {} }, BLOCKS_COPY.en.place.speed.notice), '.credit__note[lang="en"]').map(text)).toEqual([BLOCKS_COPY.en.place.speed.notice]);
  });
});

describe("under a list of German texts", () => {
  const done: MessageTranslation = { state: "done", language: "en", machine: true, text: "Closed" };
  const o = { href: "/de/x", of: "Reports", germanOnly: "Some are in German only." };
  const [translated, german] = [{ original: "Gesperrt", translation: done }, { original: "Gesperrt", translation: null }];

  it("a page says which are translated and which are not, each only when there is one", () => {
    const notes = (list: Parameters<typeof foreignNotes>[1], more: Partial<typeof o> = {}): string[] => foreignNotes("en", list, { ...o, ...more }).map((n) => (n.includes(o.germanOnly) ? "german" : n.includes('href="/de/x"') ? "translated, with the way back" : "translated"));
    expect(notes([translated])).toEqual(["translated, with the way back"]);
    expect(notes([translated, german])).toEqual(["translated, with the way back", "german"]);
    expect(notes([german])).toEqual(["german"]);
    expect(foreignNotes("en", [german], { ...o, germanOnly: "" })).toEqual([]);
    const links = (href: string | null): (string | undefined)[] => all(foreignNotes("en", [translated], { ...o, href }).join(""), "a").map((a) => a.attrs["href"]);
    expect([links("/de/x").includes("/de/x"), links(null).some((h) => h?.startsWith("/de") === true)]).toEqual([true, false]);
    expect(foreignNotes("en", [], o)).toEqual([]);
    expect(foreignNotes("de", [translated, german], o)).toEqual([]);
  });
});

describe("numbers in words", () => {
  it("a span takes the next unit at ninety seconds, ninety minutes and two days", () => {
    expect([89, 90, 5_399, 5_400, 172_799, 172_800].map((s) => duration("en", s))).toEqual(["89 s", "2 min", "90 min", "1.5 h", "48.0 h", "2.0 d"]);
    expect([duration("de", 5_400), duration("en", -5)]).toEqual(["1,5 h", "0 s"]);
  });

  it("a Land nobody knows is its code", () => expect([landName("de", "05"), landName("de", "99")]).toEqual(["Nordrhein-Westfalen", "99"]));
});
