/**
 * What the place island decides, as values (`src/location/island/`): no browser, no page. How it does it to a page is
 * `location.test.ts`, which runs the shipped text.
 */
import { describe, expect, it } from "vitest";
import { askBody, isCards, nameIn, spotIn } from "../src/location/island/answer.js";
import { fixOf, isExact, isRough, judge } from "../src/location/island/fix.js";
import { aged, backFrom, germanyEntry, keptFrom, kindOf, placeEntry, recentsWith, shownRecents } from "../src/location/island/kept.js";
import { chargingIn, isAutomatic, keyIn, pageIn, pageOf, placeHref, queryAfter, withoutAutomatic } from "../src/location/island/links.js";
import { backAfter, newChoice, rungOf, stateOf } from "../src/location/island/state.js";
import { queryFor } from "../src/location/island/suggest.js";
import { fillIn, foundBy, pillName } from "../src/location/island/words.js";
import { islandLabels } from "../src/location/labels.js";

const KOELN = { at: "ags:05315000", label: "Köln", how: "manual", m: 24321 };

describe("links: which page a place has, and what an address carries on", () => {
  it("a kind has a page only by a slug of ours, at most 90 characters long", () => {
    expect(pageOf("de", "station", "koeln-hbf")).toBe("/de/station/koeln-hbf");
    expect(pageOf("de", "autobahn", "a7/exit/kassel")).toBe("/de/autobahn/a7/exit/kassel");
    for (const [k, p] of [["area", "x"], ["station", "Köln"], ["station", "../x"], ["station", undefined], ["place", "a".repeat(91)]] as const) expect(pageOf("de", k, p), String(p)).toBeNull();
    expect(pageIn("/de/fuel/a-b")).toEqual({ k: "fuel", p: "a-b" });
    expect(pageIn("/de/news/x")).toBeNull();
  });

  it("a link names a key by its hash, its ?at= or a place page's slug; a slug with a postcode is no Gemeinde's", () => {
    expect([keyIn("#pt:50.95,6.915"), keyIn("/de?at=plz:52477"), keyIn("/de/place/koeln"), keyIn("/de/place/dorf-52477"), keyIn("#nope"), keyIn("/de?at=pt:50,6")]).toEqual(["pt:50.95,6.915", "plz:52477", "slug:koeln", null, null, null]);
  });

  it("a place's link is its page, else ?at=, and a position is the page itself; on a road everything stays on it", () => {
    expect(placeHref("de", false, "/de", "ags:05315000", "koeln")).toBe("/de/place/koeln");
    expect(placeHref("de", false, "/de", "ags:05315000", null)).toBe("/de?at=ags:05315000");
    expect(placeHref("de", false, "/de", "pt:50.95,6.915", null)).toBe("/de");
    expect(placeHref("de", true, "/de/autobahn/a7", "slug:koeln", "koeln")).toBe("/de/autobahn/a7?at=slug:koeln");
  });

  it("the address after a choice carries the place, never a position, and keeps the page's other keys", () => {
    expect(queryAfter("?ev_kw=hpc&scope=de", "ags:05315000")).toBe("?ev_kw=hpc&at=ags:05315000");
    expect(queryAfter("?at=ags:05315000", null)).toBe("?scope=de");
    expect(queryAfter("?at=ags:05315000", "pt:50.95,6.915")).toBe("");
  });

  it("the automatic reload's mark is read and taken off; the charging filter rides along, only what is one", () => {
    expect([isAutomatic("?r=auto"), isAutomatic("?x=1&r=auto"), isAutomatic("?r=automatic"), isAutomatic("")]).toEqual([true, true, false, false]);
    expect([withoutAutomatic("?r=auto"), withoutAutomatic("?r=auto&x=1")]).toEqual(["", "?x=1"]);
    expect(chargingIn("?ev_kw=hpc&x=1&ev_bad=1&ev_plug=ccs2")).toBe("ev_kw=hpc&ev_plug=ccs2");
  });
});

describe("kept: what this device's entries are worth", () => {
  it("a choice counts with a key, a name and a way it was found; Germany counts without a key", () => {
    expect(keptFrom(KOELN)).toBe(KOELN);
    expect(keptFrom({ at: null, label: "", how: "germany" })).not.toBeNull();
    for (const bad of [null, 7, "text", [], { ...KOELN, at: "ags:1" }, { ...KOELN, label: 5 }, { ...KOELN, label: "x".repeat(201) }, { ...KOELN, label: [] }, { at: null, label: "", how: "manual" }, { ...KOELN, how: "ip" }, { at: "ags:05315000", label: "x", how: "germany" }]) expect(keptFrom(bad), JSON.stringify(bad)).toBeNull();
  });

  it("a name of two hundred letters is still one", () => expect(keptFrom({ ...KOELN, label: "x".repeat(200) })).not.toBeNull());

  it("Germany keeps the place it goes back to, but never an IP guess", () => {
    const kept = germanyEntry({ at: KOELN.at, label: "Köln", how: "manual" }, 24321);
    expect(kept).toEqual({ at: null, label: "", how: "germany", back: { at: KOELN.at, label: "Köln", how: "manual" }, m: 24321 });
    expect(backFrom(kept as Parameters<typeof backFrom>[0])).toEqual({ at: KOELN.at, label: "Köln", how: "manual" });
    expect(germanyEntry({ at: KOELN.at, label: "Köln", how: "ip" }, 1)).toEqual({ at: null, label: "", how: "germany", m: 1 });
  });

  it("an entry goes after twelve months, gets a stamp when it has none, and else is the same object", () => {
    expect([aged({ m: 1 }, 12), aged({ m: 1 }, 13), aged({ a: 1 }, 5), aged(null, 5), aged("text", 5)]).toEqual([{ m: 1 }, undefined, { a: 1, m: 5 }, null, "text"]);
  });

  it("a located place is kept with the object it was found at, a picked one is not", () => {
    const found = { at: "pt:50.95,6.915", l: "Köln Hbf", k: "station", p: "koeln-hbf" };
    expect(placeEntry("pt:50.95,6.915", "Köln Hbf", "browser", 1, found)).toEqual({ at: "pt:50.95,6.915", label: "Köln Hbf", how: "browser", m: 1, k: "station", p: "koeln-hbf" });
    expect(placeEntry("pt:50.95,6.915", "Köln Hbf", "manual", 1, found)).not.toHaveProperty("k");
    expect(placeEntry("pt:50.95,6.915", "Anders", "browser", 1, found)).not.toHaveProperty("k");
  });

  it("the recent places: five, the newest first, each once, each with its kind", () => {
    const six = Array.from({ length: 6 }, (_, n) => ({ at: `dst:${String(n + 1)}`, label: `Ort ${String(n)}` }));
    const list = recentsWith([...six, null], "dst:3", "neu", 9, { k: "area" }, null);
    expect(list.map((r) => r?.at)).toEqual(["dst:3", "dst:1", "dst:2", "dst:4", "dst:5"]);
    expect(list[0]).toEqual({ at: "dst:3", label: "neu", m: 9, k: "area" });
    expect(recentsWith([], "pt:50,6", "hier", 9, null, null)[0]).toMatchObject({ k: "point", label: "hier" });
    expect(recentsWith([], "pt:50,6", "hier", 9, null, { at: "pt:50,6", l: "Hbf", k: "station", p: "x" })[0]).toMatchObject({ k: "station", p: "x", label: "Hbf" });
    expect(shownRecents([null, { at: "bad", label: "x" }, { at: "dst:1", label: 3 as never }, ...six])).toEqual(six.slice(0, 5));
    // a place that is no position says nothing of its kind when nobody picked it
    expect(recentsWith([null, { at: "bad", label: "x" }], "ags:05315000", "Köln", 9, null, null)).toEqual([{ at: "ags:05315000", label: "Köln", m: 9 }]);
    expect([kindOf("ags:1", "station"), kindOf("poi:1", null), kindOf("pt:1,1", "zzz"), kindOf("ags:1", undefined), kindOf("ags:1", "poi")]).toEqual(["station", "poi", "point", "area", "poi"]);
  });
});

describe("fix: what a position is worth", () => {
  const at = (acc: number, latitude = 50.951, longitude = 6.916) => fixOf({ latitude, longitude, accuracy: acc });

  it("an accuracy the browser does not report is not trusted", () => {
    for (const acc of [Number.NaN, -1, undefined as never]) expect(at(acc).acc).toBe(Infinity);
    expect(at(0).acc).toBe(0);
    expect([isExact(at(150)), isExact(at(151)), isRough(at(1_000)), isRough(at(1_001))]).toEqual([true, false, false, true]);
  });

  it("the cards shown stay for a fix at the same place, and a coarse one never claims cards that are not the kept area", () => {
    expect(judge(at(20), "pt:50.95,6.915", null)).toEqual({ at_: "pt:50.95,6.915", rough_: false, same_: true });
    expect(judge(at(3_000), "pt:50.95,6.915", "pt:50.95,6.915")).toEqual({ at_: "pt:50.95,6.915", rough_: false, same_: true });
    expect(judge(at(900), "pt:50.95,6.915", "pt:52.52,13.4025")).toEqual({ at_: null, rough_: false });
    // with nothing kept, the cards shown are nobody's choice: a fix too coarse to move them still agrees with them
    expect(judge(at(900), "pt:50.95,6.915", null)).toEqual({ at_: "pt:50.95,6.915", rough_: false, same_: true });
    expect(judge(at(250), "pt:50.95,6.915", "pt:52.52,13.4025")).toMatchObject({ same_: true });
    // a key that is no point is nowhere near
    expect(judge(at(20), "ags:05315000", null)).toEqual({ at_: "pt:50.95,6.915", rough_: false });
  });
});

describe("fix: how near is the same place", () => {
  /** A fix due north of the key "pt:0,0". */
  const north = (metres: number) => fixOf({ latitude: metres / 111_320, longitude: 0, accuracy: 20 });

  it("four hundred metres still are, one more is not, for the cards shown and for the kept area", () => {
    expect([judge(north(400), "pt:0,0", null).same_, judge(north(401), "pt:0,0", null).same_]).toEqual([true, undefined]);
    expect([judge(north(400), null, "pt:0,0").at_, judge(north(401), null, "pt:0,0").at_]).toEqual(["pt:0,0", "pt:0.005,0"]);
  });
});

describe("state: the rungs, a choice, the way back", () => {
  it("the server's page starts as what it names", () => {
    const start = (source: "ip" | "page" | "none" | "chosen" | "germany", key: string | null) => stateOf({ source, at: key, label: key && "Köln" }, "Köln", false);
    expect(start("ip", KOELN.at)).toMatchObject({ shown_: KOELN.at, source_: "ip", back_: { how: "ip" } });
    expect(start("page", KOELN.at)).toMatchObject({ source_: "manual", back_: { how: "manual" } });
    expect(start("chosen", KOELN.at)).toMatchObject({ source_: "manual" });
    expect([start("germany", null).source_, start("none", null).source_, start("none", null).back_]).toEqual(["none", "none", null]);
  });

  it("Germany beats all, a fix is read on a standing permission alone and never over a choice by hand", () => {
    expect([rungOf("granted", { how: "germany" }), rungOf("granted", { how: "manual" }), rungOf("granted", { how: "browser" }), rungOf("granted", null)]).toEqual(["germany", "kept", "fix", "fix"]);
    expect([rungOf("prompt", null), rungOf("denied", { how: "manual" }), rungOf("prompt", { how: "browser" })]).toEqual(["server", "kept", "kept"]);
  });

  it("a choice retires the position and the cards on their way; Germany goes back to the place shown, an IP guess as a guess", () => {
    const s = stateOf({ source: "ip", at: KOELN.at, label: "Köln" }, "Köln", false);
    expect(newChoice({ ...s, locate_: 4, ask_: 7, going_: true })).toEqual({ locate_: 5, ask_: 8, going_: false, found_: null });
    expect(backAfter(s, null)).toEqual({ at: KOELN.at, how: "ip", label: "Köln" });
    expect(backAfter({ ...s, source_: "saved" }, { ...KOELN, how: "browser" })).toMatchObject({ how: "browser" });
    expect(backAfter({ ...s, shown_: null }, null)).toBe(s.back_);
    // while the cards are held it is the kept place the pill names; one forgotten or changed in another window is none
    const held = { ...s, pending_: true };
    expect(backAfter(held, { at: "ags:05314000", label: "Bonn", how: "manual", m: 1 })).toEqual({ at: "ags:05314000", label: "Bonn", how: "manual" });
    for (const other of [null, { at: null, label: "", how: "germany", m: 1 } as const]) expect(backAfter(held, other)?.at).toBe(KOELN.at);
  });
});

describe("words and answers", () => {
  it("the pill names the road first, the way back when there is no place, and how the place was found", () => {
    expect([pillName("Kassel", "A7", undefined, "?"), pillName("", "A7", undefined, "?"), pillName(null, "A7", "x", "?"), pillName(null, undefined, "Köln", "?"), pillName(null, undefined, "", "?"), pillName("", undefined, "Köln", "?")]).toEqual(["A7 · Kassel", "A7", "A7", "Köln", "?", ""]);
    const l = islandLabels("de");
    expect([foundBy(l, "saved", "browser"), foundBy(l, "saved", "manual"), foundBy(l, "ip", undefined), foundBy(l, "none", undefined)]).toEqual([l.exact, l.chosen, l.approx, undefined]);
    expect(fillIn("{place} da", "place", "Zoo $& Köln")).toBe("Zoo $& Köln da");
  });

  it("the ask carries the key in its body; the radius and the main block belong to the visitor's own position", () => {
    const ask = { at_: "pt:50,6", signed_: undefined, how_: "manual", charging_: "", own_: false, radius_: 25 };
    expect(askBody("de", undefined, ask)).toBe('{"at":"pt:50,6","lang":"de","how":"manual"}');
    expect(askBody("de", undefined, { ...ask, signed_: "s", charging_: "ev_kw=hpc" })).toBe('{"at":"pt:50,6","g":"s","lang":"de","how":"manual","ev":"ev_kw=hpc"}');
    expect(JSON.parse(askBody("de", { road: "A7", r: 10 }, ask))).toEqual({ at: "pt:50,6", lang: "de", how: "manual", road: "A7", r: 25, main: false });
    expect(JSON.parse(askBody("de", { road: "A7", r: 10, l: ["fuel"] }, { ...ask, own_: true, radius_: 10 }))).toEqual({ at: "pt:50,6", lang: "de", how: "manual", road: "A7", r: 10, l: ["fuel"] });
  });

  it("only our own markup, a name that decodes and a page of ours are taken from an answer", () => {
    const res = (h: Record<string, string>, status = 200) => ({ status, headers: { get: (n: string) => h[n] ?? null } });
    expect(isCards("<p>error</p>")).toBe(false);
    expect([nameIn(res({ x: "K%C3%B6ln" }), "x"), nameIn(res({ x: "%E0%A4%A" }), "x"), nameIn(res({}), "x")]).toEqual(["Köln", "", ""]);
    expect(spotIn(res({ "spot-href": "/de/station/x", "spot-label": "X" }))).toEqual({ href_: "/de/station/x", name_: "X" });
    for (const href of ["https://x.example/", "/de/place/x", "/de/autobahn/a7/exit/x", ""]) expect(spotIn(res({ "spot-href": href })), href).toBeNull();
    expect(spotIn(res({ "spot-href": "/de/station/x" }, 204))).toBeNull();
  });

  it("a text of two to eighty letters is a query", () => {
    expect([queryFor(" K "), queryFor(" Kö "), queryFor("x".repeat(80)), queryFor("x".repeat(81))]).toEqual(["", "Kö", "x".repeat(80), ""]);
  });
});
