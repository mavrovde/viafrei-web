/**
 * The visitor's position (`src/location/island/locate.ts`, `src/location/island/fix.ts`): when it is read, what of it leaves the device, what
 * is kept of it, and that a later choice or a newer click always wins over one still on its way.
 */
import { describe, expect, it } from "vitest";
import { fixOf, judge } from "../src/location/island/fix.js";
import { cardsOf, exact, GUESS, held, KOELN, MONTH, NOBODY, visit, WORDS, type Reply, type Visit } from "./island-visit-335.js";

const BONN = { at: "ags:05314000", label: "Bonn", how: "manual", m: MONTH };
const AREA = { at: "pt:50.95,6.915", label: "Köln-Ehrenfeld", how: "browser", m: MONTH };
const HERE = exact(51.312345, 9.487654);
const CELL = "pt:51.31,9.4875";
const busy = (v: Visit): boolean => v.el("place-pill").getAttribute("aria-busy") !== null;
const isHeld = (v: Visit): boolean => v.el("place-slot").getAttribute("data-pending") !== null;
const shown = (v: Visit): boolean => !v.el("place-slot").innerHTML.includes("from-server");
const pillOf = (v: Visit): readonly string[] => [v.text("place-pill-label"), v.text("place-pill-how")];
const STATION = { status: 200, headers: { "spot-href": "/de/station/kassel-hbf", "spot-label": "Kassel%20Hbf" } };
/** A server at which the visitor stands at `spot`. */
const at = (spot: Reply | Promise<Reply>) => (a: { readonly url: string; readonly body: Readonly<Record<string, unknown>> }): Reply | Promise<Reply> => (a.url === "/fragment/spot" ? spot : cardsOf(String(a.body["at"]), "Kassel"));

describe("a click on 'use my location'", () => {
  it("is offered once the island runs, and until it nothing is read", async () => {
    const v = await visit({ server: GUESS, position: HERE });
    expect([v.positions, v.el("place-geo").hidden]).toEqual([[], false]);
    for (const [i, id] of ["place-geo", "place-cgeo"].entries()) {
      await v.fire(id);
      expect(v.positions).toHaveLength(i + 1);
    }
  });

  it("reads a fresh precise position, and says so until it is there", async () => {
    const v = await visit({ server: GUESS });
    await v.fire("place-geo");
    expect(v.positions.map((p) => p.options)).toEqual([{ enableHighAccuracy: true, maximumAge: 0, timeout: v.config.geoPreciseMs }]);
    expect([busy(v), v.el("place-pill").getAttribute("aria-busy"), v.text("place-pill-how")]).toEqual([true, "true", WORDS.locating]);
    v.positions[0]!.ok(HERE);
    await v.settle();
    expect([busy(v), ...pillOf(v)]).toEqual([false, `Name ${CELL}`, WORDS.exact]);
  });

  it("sends the exact position to the one question where it is, and keeps its cell", async () => {
    const v = await visit({ position: HERE });
    await v.fire("place-geo");
    expect(v.asks).toEqual([
      { url: "/fragment/spot", body: { lat: HERE.latitude, lon: HERE.longitude, acc: 20, lang: "de" } },
      { url: "/fragment/place", body: { at: CELL, lang: "de", how: "browser" } },
    ]);
    expect([v.kept(), v.recent(), v.writes, v.location.search]).toEqual([{ at: CELL, label: `Name ${CELL}`, how: "browser", m: MONTH }, null, ["set viafrei.place"], ""]);
    expect([v.el("place-kept").hidden, v.el("place-geo-msg").hidden, v.told("vf:loaded")]).toEqual([false, true, [{ ok: true }]]);
  });

  it("does not ask where it is with a position too vague for it, or on a page that wants none", async () => {
    const [vague, unwanted, just] = [await visit({ position: exact(51.31, 9.4875, 151) }), await visit({ position: HERE, config: { spot: false } }), await visit({ position: exact(51.31, 9.4875, 150) })];
    for (const v of [vague, unwanted, just]) await v.fire("place-geo");
    expect([vague, unwanted, just].map((v) => v.asks.map((a) => a.url))).toEqual([["/fragment/place"], ["/fragment/place"], ["/fragment/spot", "/fragment/place"]]);
  });

  it("whose position is coarse says that it is, in the pill and in its own line, and keeps it", async () => {
    const v = await visit({ position: exact(51.31, 9.4875, 3_000) });
    await v.fire("place-geo");
    expect([v.text("place-pill-how"), v.el("place-geo-msg").hidden, v.text("place-geo-msg"), v.kept()]).toEqual([WORDS.rough, false, WORDS.geoApprox, expect.objectContaining({ at: CELL })]);
    // a place picked afterwards is no rough one, and a new fix is as good as it is
    await v.fire("pick");
    expect([v.el("place-geo-msg").hidden, v.text("place-pill-how")]).toEqual([true, WORDS.chosen]);
  });

  it("whose position does not come says why and what stays, and keeps nothing", async () => {
    for (const [code, why] of [[1, WORDS.geoDenied], [2, WORDS.geoUnavailable], [3, WORDS.geoTimeout]] as const) {
      const v = await visit({ server: GUESS, position: code });
      await v.fire("place-geo");
      expect([v.text("place-geo-msg"), v.el("place-geo-msg").hidden, v.text("place-live"), busy(v), v.asks, v.writes], String(code)).toEqual([WORDS.geoNo.replace("{why}", why).replace("{place}", "Vom Server"), false, WORDS.noGeo, false, [], []]);
      expect(v.pill()).toEqual(["Vom Server", WORDS.approx, "/de/place/server"]);
      // the next click puts the line away before it knows
      const again = v.positions.length;
      await v.fire("place-geo");
      expect(v.positions).toHaveLength(again + 1);
    }
  });

  it("in a browser that knows no position, or one that gives no reason, says that there is none", async () => {
    const none = await visit({ server: GUESS, noGeolocation: true });
    await none.fire("place-geo");
    expect([none.text("place-geo-msg").includes(WORDS.geoUnavailable), busy(none)]).toEqual([true, false]);
    const silent = await visit({ server: GUESS });
    await silent.fire("place-geo");
    silent.positions[0]!.no();
    await silent.settle();
    expect(silent.text("place-geo-msg")).toContain(WORDS.geoUnavailable);
  });

  it("without any place names Germany as what stays, and offers the choice again", async () => {
    const v = await visit({ server: NOBODY, position: 1, html: (h) => h.replace(' id="place-pill-label">Vom Server', ' id="place-pill-label">') });
    await v.fire("place-geo");
    expect([v.text("place-pill-how"), v.told("vf:place").at(-1)]).toEqual([WORDS.choose, { label: null, how: "none", outside: null }]);
    expect(v.text("place-geo-msg")).toContain(WORDS.choose);
    const bare = await visit({ position: 1, html: (h) => h.replace('id="place-pill-label"', 'id="no-label"') });
    await bare.fire("place-geo");
    expect(bare.text("place-geo-msg")).toContain(WORDS.germany);
  });

  it("takes the address's own place off, for a position has none there", async () => {
    const v = await visit({ position: exact(51.31, 9.4875, 900), search: "?at=plz:34121&ev_kw=hpc" });
    await v.fire("place-geo");
    expect(v.location.search).toBe("?ev_kw=hpc");
  });

  it("offers the star before the cards have come, for the place is known", async () => {
    const v = await visit({ position: exact(51.31, 9.4875, 900), reply: () => ({ body: '<div class="place-fill place-fill--loading"></div>' }) });
    await v.fire("place-geo");
    expect([v.el("place-mine").hidden, (v.kept() as { at: string }).at]).toEqual([false, CELL]);
  });

  it("during the silent reading goes back to the kept area when it fails, whatever the silent one says later", async () => {
    const v = await visit({ server: GUESS, kept: AREA, permission: "granted" });
    expect(isHeld(v)).toBe(true);
    await v.fire("place-geo");
    v.positions[1]!.no({ code: 1 });
    await v.settle();
    expect([isHeld(v), pillOf(v)[0]]).toEqual([false, `Name ${AREA.at}`]);
    v.positions[0]!.ok(HERE);
    await v.settle();
    expect(v.places()).toEqual([AREA.at]);
  });

  it("overtaken while its cards load leaves the pill and the held cards to the newer choice", async () => {
    const answers = [held<Reply>(), held<Reply>(), held<Reply>()];
    const v = await visit({ server: GUESS, kept: BONN, position: exact(51.31, 9.4875, 900), reply: (_, n) => answers[n]!.given });
    await v.fire("place-geo");
    await v.fire("other");
    await answers[1]!.give(cardsOf(CELL, "Kassel"));
    expect([isHeld(v), v.kept(), v.text("place-pill-how")]).toEqual([true, BONN, WORDS.chosen]);
    await answers[2]!.give(cardsOf("ags:05111000", "Düsseldorf"));
    expect([isHeld(v), pillOf(v)]).toEqual([false, ["Düsseldorf", WORDS.chosen]]);
  });

  it("goes back to nothing else once all of Germany was left again", async () => {
    const v = await visit({ server: GUESS });
    await v.fire("place-scope-de");
    await v.fire("place-geo");
    await v.fire("place-pill");
    v.positions[0]!.ok(HERE);
    await v.settle();
    expect(v.places()).toEqual([KOELN.at]);
  });

  it("that nobody answers ends after its time; what comes later changes nothing, and a new click asks again", async () => {
    const v = await visit({ server: GUESS });
    await v.fire("place-geo");
    expect(await v.pass(v.config.giveUpMs)).toBe(1);
    expect([v.text("place-geo-msg").includes(WORDS.geoTimeout), busy(v), v.text("place-pill-how")]).toEqual([true, false, WORDS.approx]);
    v.positions[0]!.ok(HERE);
    await v.settle();
    expect([v.asks, v.kept()]).toEqual([[], null]);
    await v.fire("place-geo");
    expect([v.positions.length, busy(v), v.el("place-geo-msg").hidden]).toEqual([2, true, true]);
    v.positions[1]!.ok(HERE);
    await v.settle();
    expect(await v.pass(v.config.giveUpMs)).toBe(1);
    expect([v.el("place-geo-msg").hidden, v.places()]).toEqual([true, [CELL]]);
  });

  it("made anew takes the first one's place: the first answer is nobody's, whichever way it comes", async () => {
    const v = await visit({ server: GUESS });
    await v.fire("place-geo");
    await v.fire("place-geo");
    v.positions[0]!.ok(HERE);
    v.positions[0]!.no({ code: 1 });
    await v.settle();
    expect([busy(v), v.asks, v.el("place-geo-msg").hidden]).toEqual([true, [], true]);
    v.positions[1]!.ok(exact(50.95, 6.915));
    await v.settle();
    expect(v.places()).toEqual(["pt:50.95,6.915"]);
  });

  it("is overtaken by a later choice: a place, all of Germany, 'forget'", async () => {
    for (const later of ["pick", "place-scope-de", "place-forget"]) {
      const v = await visit({ server: GUESS });
      await v.fire("place-geo");
      await v.fire(later);
      expect(busy(v), later).toBe(false);
      const [asks, kept] = [v.asks.length, v.kept()];
      v.positions[0]!.ok(HERE);
      await v.settle();
      expect([v.asks.length, v.kept()], later).toEqual([asks, kept]);
    }
  });

  it("whose cards do not come leaves the pill as it was, and keeps nothing", async () => {
    const v = await visit({ server: GUESS, position: HERE, reply: (a) => ({ status: a.url === "/fragment/spot" ? 204 : 404 }) });
    await v.fire("place-geo");
    expect([pillOf(v), v.kept(), shown(v), v.el("place-kept").hidden, v.text("place-live")]).toEqual([["Vom Server", WORDS.approx], null, false, true, WORDS.failed]);
  });

  it("outside Germany shows what the answer says and keeps nothing", async () => {
    const v = await visit({ position: exact(48.57, 7.75), reply: (a) => (a.url === "/fragment/spot" ? { status: 204 } : cardsOf("ags:08317057", "Kehl", { "place-outside": "border" })) });
    await v.fire("place-geo");
    expect([v.text("place-pill-label"), v.kept(), v.el("place-kept").hidden, v.location.search, shown(v)]).toEqual(["Kehl", null, true, "", true]);
  });

  it("on a place's own page goes to the page of the position, or home, and shows nothing under the old heading's name", async () => {
    const page = (reply: Reply): Promise<Visit> => visit({ server: { source: "page", ...KOELN }, path: "/de/place/koeln", position: exact(51.31, 9.4875, 900), reply: () => reply });
    const [named, bare, abroad] = [await page(cardsOf("slug:kassel", "Kassel")), await page(cardsOf(CELL, "Kassel")), await page(cardsOf("ags:08317057", "Kehl", { "place-outside": "border" }))];
    for (const v of [named, bare, abroad]) await v.fire("place-geo");
    expect([named.jumps, bare.jumps, abroad.jumps]).toEqual([["/de/place/kassel"], ["/de"], ["/de"]]);
    expect([named.kept(), abroad.kept()]).toEqual([expect.objectContaining({ at: "slug:kassel", how: "browser" }), null]);
    const home = await visit({ position: exact(51.31, 9.4875, 900) });
    await home.fire("place-geo");
    expect(home.jumps).toEqual([]);
  });
});

describe("a click at one of our objects", () => {
  it("opens its page, with the cell kept under the object's name", async () => {
    const v = await visit({ position: HERE, reply: at(STATION) });
    await v.fire("place-geo");
    expect([v.jumps, v.places(), v.recent()]).toEqual([["/de/station/kassel-hbf"], [], null]);
    expect(v.kept()).toEqual({ at: CELL, label: "Kassel Hbf", how: "browser", m: MONTH, k: "station", p: "kassel-hbf" });
  });

  it("on that object's own page shows the cell's cards there", async () => {
    const v = await visit({ position: HERE, reply: at(STATION), path: "/de/station/kassel-hbf" });
    await v.fire("place-geo");
    expect([v.jumps, v.places()]).toEqual([[], [CELL]]);
  });

  it("is an ordinary place when the question fails, or is not answered in its time", async () => {
    const failed = await visit({ position: HERE, reply: at("none") });
    await failed.fire("place-geo");
    expect([failed.jumps, failed.places()]).toEqual([[], [CELL]]);
    const answer = held<Reply>();
    const slow = await visit({ position: HERE, reply: at(answer.given) });
    await slow.fire("place-geo");
    expect(slow.places()).toEqual([]);
    expect(await slow.pass(slow.config.spotMs)).toBe(1);
    expect(slow.places()).toEqual([CELL]);
    await answer.give(STATION);
    expect([slow.jumps, slow.places()]).toEqual([[], [CELL]]);
  });

  it("opens nothing on a motorway page whose radius was changed meanwhile", async () => {
    const answer = held<Reply>();
    const around = (a: { readonly url: string; readonly body: Readonly<Record<string, unknown>> }): Reply | Promise<Reply> => (a.url === "/fragment/spot" ? answer.given : { body: '<section class="mwa" id="motorway-around"></section>', headers: { "place-key": String(a.body["at"]), "place-label": "Kassel" } });
    const v = await visit({ config: { around: { road: "A7", r: 10 } }, path: "/de/autobahn/a7", permission: "granted", position: HERE, reply: around });
    await v.fire("place-geo");
    await v.fire(null, "vf:radius", { detail: { r: 20 } });
    const places = v.places().length;
    await answer.give(STATION);
    expect([v.jumps, v.places().length]).toEqual([[], places]);
  });

  it("whose page's name is longer than a kept one may be is a plain position to the recent places", async () => {
    const slug = "a".repeat(95);
    const v = await visit({ position: HERE, path: `/de/station/${slug}`, reply: at({ status: 200, headers: { "spot-href": `/de/station/${slug}`, "spot-label": "Lang" } }) });
    await v.fire("place-geo");
    await v.fire("place-mine");
    expect(v.recent()).toEqual([{ at: CELL, label: "Kassel", m: MONTH, k: "point" }]);
  });

  it("opens nothing once the visitor has chosen or clicked again", async () => {
    for (const later of ["pick", "place-geo"]) {
      const answers = [held<Reply>(), held<Reply>()];
      let n = 0;
      const v = await visit({ position: HERE, reply: (a) => (a.url === "/fragment/spot" ? answers[n++]!.given : cardsOf(String(a.body["at"]), "Bonn")) });
      await v.fire("place-geo");
      await v.fire(later);
      const before = [v.kept(), v.places()];
      await answers[0]!.give(STATION);
      expect([v.jumps.filter((j) => j.includes("station")), [v.kept(), v.places()]], later).toEqual([[], before]);
    }
  });

  it("gives its name to the recent places when the visitor adds the position", async () => {
    // on the object's page the header's star keeps the object
    const v = await visit({ position: HERE, reply: at(STATION), path: "/de/station/kassel-hbf" });
    await v.fire("place-geo");
    expect(v.el("place-mine").hidden).toBe(false);
    await v.fire("place-mine");
    expect(v.recent()).toEqual([{ at: CELL, label: "Kassel Hbf", m: MONTH, k: "station", p: "kassel-hbf" }]);
  });
});

describe("a position read on a standing grant", () => {
  const silent = (o: Parameters<typeof visit>[0]): Promise<Visit> => visit({ permission: "granted", ...o });

  it("is a cheap one, sends its cell alone and keeps nothing", async () => {
    const v = await silent({ position: HERE });
    expect(v.positions.map((p) => p.options)).toEqual([{ enableHighAccuracy: false, maximumAge: v.config.geoMaxAgeMs, timeout: v.config.geoCoarseMs }]);
    expect([v.asks, v.writes, v.el("place-kept").hidden, v.told("vf:location")]).toEqual([[{ url: "/fragment/place", body: { at: CELL, lang: "de", how: "browser" } }], [], true, [{ source: "browser" }]]);
  });

  it("that does not come leaves the server's cards, without a line about it", async () => {
    const v = await silent({ server: GUESS, position: 1 });
    expect([v.asks, pillOf(v), v.el("place-geo-msg").hidden, v.told("vf:location")]).toEqual([[], ["Vom Server", "wie vom Server"], true, [{ source: "ip" }]]);
  });

  it("that does not come leaves the kept area: its cards, or the ones shown when they are its own", async () => {
    const [other, same] = [await silent({ server: GUESS, kept: AREA, position: 3 }), await silent({ server: { source: "ip", at: AREA.at, label: "Köln" }, kept: AREA, position: 3 })];
    expect([other.places(), pillOf(other), other.told("vf:location")]).toEqual([[AREA.at], [`Name ${AREA.at}`, WORDS.exact], [{ source: "saved" }]]);
    expect([same.places(), pillOf(same)]).toEqual([[], [AREA.label, WORDS.exact]]);
    expect(same.told("vf:location")).toEqual([{ source: "saved" }]);
    for (const v of [other, same]) expect([v.el("place-kept").hidden, isHeld(v), v.writes]).toEqual([false, false, []]);
  });

  it("that fails long after the hold has ended names the kept area again", async () => {
    const v = await silent({ server: { source: "ip", at: AREA.at, label: "Köln" }, kept: AREA });
    await v.pass(v.config.holdMs);
    expect(pillOf(v)[0]).toBe("Vom Server");
    v.positions[0]!.no({ code: 3 });
    await v.settle();
    expect(pillOf(v)).toEqual([AREA.label, WORDS.exact]);
  });

  it("that does not come, with a kept area whose cards do not come either: the server's again, and the line, for the area is still kept", async () => {
    const v = await silent({ server: GUESS, kept: AREA, position: 3, reply: () => ({ status: 404 }) });
    expect([isHeld(v), pillOf(v), v.told("vf:location"), v.el("place-kept").hidden]).toEqual([false, ["Vom Server", "wie vom Server"], [{ source: "ip" }], false]);
  });

  it("somewhere else replaces the kept area; the line stays for the kept one alone", async () => {
    const v = await silent({ server: GUESS, kept: AREA, position: HERE });
    expect([v.places(), v.el("place-kept").hidden, isHeld(v), v.kept()]).toEqual([[CELL], true, false, AREA]);
    const near = await silent({ server: GUESS, kept: AREA, position: exact(50.951, 6.916) });
    expect([near.places(), near.el("place-kept").hidden]).toEqual([[AREA.at], false]);
    const late = await silent({ server: GUESS, kept: AREA, position: exact(50.951, 6.916), reply: () => ({ status: 404 }) });
    // asked for once: the kept area is what has just failed
    expect([late.places(), late.el("place-kept").hidden]).toEqual([[AREA.at], false]);
  });

  it("whose cards do not come leaves the server's", async () => {
    const v = await silent({ server: GUESS, kept: AREA, position: HERE, reply: () => ({ status: 404 }) });
    expect([isHeld(v), pillOf(v), shown(v)]).toEqual([false, ["Vom Server", "wie vom Server"], false]);
  });

  it("where the cards shown are reloads nothing: the pill says that the position found them, and how well", async () => {
    const of = (accuracy: number): Promise<Visit> => silent({ server: { source: "ip", at: AREA.at, label: "Köln" }, position: exact(50.95, 6.915, accuracy) });
    const [good, vague] = [await of(20), await of(1_500)];
    expect([good, vague].map((v) => [v.asks, ...pillOf(v), v.told("vf:location")])).toEqual([[[], "Vom Server", WORDS.exact, [{ source: "browser" }]], [[], "Vom Server", WORDS.rough, [{ source: "browser" }]]]);
  });

  it("where the kept area is, which the server showed: its cards are no longer held", async () => {
    const v = await silent({ server: { source: "ip", at: AREA.at, label: "Köln" }, kept: AREA, position: exact(50.95, 6.915) });
    expect([isHeld(v), v.asks, pillOf(v)]).toEqual([false, [], [AREA.label, WORDS.exact]]);
  });

  it("too coarse to be one asks for nothing", async () => {
    const v = await silent({ server: GUESS, position: exact(51.31, 9.4875, 5_000) });
    expect([v.asks, pillOf(v)]).toEqual([[], ["Vom Server", "wie vom Server"]]);
  });

  it("overtaken by a choice loads nothing and leaves its cards held for the newer ones", async () => {
    const answer = held<Reply>();
    const v = await silent({ server: GUESS, kept: AREA, reply: () => answer.given });
    await v.fire("pick");
    v.positions[0]!.ok(HERE);
    await v.settle();
    expect([v.places(), isHeld(v)]).toEqual([["ags:05314000"], true]);
    await answer.give(cardsOf("ags:05314000", "Bonn"));
    expect([isHeld(v), v.text("place-pill-label")]).toEqual([false, "Bonn"]);
  });

  it("whose fallback a choice overtakes leaves the held cards to the newer ask", async () => {
    const [first, second] = [held<Reply>(), held<Reply>()];
    const v = await silent({ server: GUESS, kept: AREA, position: 3, reply: (_, n) => (n === 0 ? first.given : second.given) });
    await v.fire("pick");
    await first.give(cardsOf(AREA.at, "Köln"));
    expect([isHeld(v), shown(v)]).toEqual([true, false]);
    await second.give(cardsOf("ags:05314000", "Bonn"));
    expect([isHeld(v), v.text("place-pill-label")]).toEqual([false, "Bonn"]);
  });

  it("is never read over a place chosen by hand", async () => {
    const v = await silent({ server: GUESS, kept: BONN, position: HERE });
    expect([v.positions, v.places()]).toEqual([[], [BONN.at]]);
  });
});

describe("what a position is worth", () => {
  const M = 111_320;
  /** A fix so many metres north and east of the point 60,10, where a degree east is half as long as one north. */
  const off = (north: number, east: number, accuracy = 20) => fixOf({ latitude: 60 + north / M, longitude: 10 + east / (M * Math.cos(((60 + north / M) * Math.PI) / 180)), accuracy });
  const KEY = "pt:60,10";

  it("the way is measured on the ground, north, east and across", () => {
    const same = (north: number, east: number): boolean => judge(off(north, east), KEY, null).same_ === true;
    expect([same(0, 399), same(0, -399), same(0, 401), same(0, -401), same(-399, 0), same(-401, 0)]).toEqual([true, true, false, false, true, false]);
    expect([same(280, 280), same(285, 285)]).toEqual([true, false]);
  });

  it("with nothing kept a fix of up to two kilometres is one", () => {
    expect([judge(off(5_000, 0, 2_000), KEY, null).at_, judge(off(5_000, 0, 2_001), KEY, null)]).toEqual(["pt:60.045,9.9975", { at_: null, rough_: true }]);
    expect([judge(off(5_000, 0, 1_000), KEY, null).rough_, judge(off(5_000, 0, 1_001), KEY, null).rough_]).toEqual([false, true]);
  });

  it("a kept area gives way to one that is precise and farther than twice its own doubt", () => {
    const leaves = (north: number, accuracy: number): boolean => judge(off(north, 0, accuracy), null, KEY).at_ !== null && judge(off(north, 0, accuracy), null, KEY).at_ !== KEY;
    expect([leaves(401, 200), leaves(401, 201), leaves(499, 250), leaves(501, 250), leaves(5_000, 251)]).toEqual([true, false, false, true, false]);
    // as far as twice its doubt to the metre is not farther
    const zero = fixOf({ latitude: 500 / M, longitude: 0, accuracy: 250 });
    expect(judge(zero, null, "pt:0,0").at_).toBeNull();
    expect(judge(off(300, 0, 5_000), null, KEY)).toEqual({ at_: KEY, rough_: false });
    expect(judge(off(5_000, 0, 5_000), null, KEY)).toEqual({ at_: null, rough_: true });
  });

  it("the cards shown are the fix's when it is near them, but a vague one says that it is unless they are the kept area", () => {
    expect(judge(off(0, 0, 1_500), KEY, null)).toEqual({ at_: KEY, rough_: true, same_: true });
    expect(judge(off(0, 0, 1_500), KEY, KEY)).toEqual({ at_: KEY, rough_: false, same_: true });
    expect([judge(off(0, 0, 250), KEY, "pt:50,10").same_, judge(off(0, 0, 251), KEY, "pt:50,10").same_]).toEqual([true, undefined]);
  });
});
