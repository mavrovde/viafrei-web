/**
 * Which place's cards the island asks for and shows: the ladder at a visit's start, the newest ask that wins, what an
 * answer must be, the radius of a motorway page, and what the pill says meanwhile. The mutation check asks these first of
 * `src/location/island/start.ts`, `src/location/island/cards.ts`, `src/location/island/pill.ts`,
 * `src/location/island/motorway.ts`, `src/location/island/state.ts`, `src/location/island/run.ts`,
 * `src/location/island/page.ts`, `src/location/island/words.ts`.
 */
import { describe, expect, it } from "vitest";
import { RETRY_WAITS_MS } from "../src/lib/fragment-retry.js";
import { CARDS, cardsOf, exact, GUESS, held, KOELN, MONTH, NOBODY, openVisit, visit, WORDS, type Reply, type Visit } from "./island-visit-335.js";

const BONN = { at: "ags:05314000", label: "Bonn", how: "manual", m: MONTH };
const AREA = { at: "pt:50.95,6.915", label: "Köln-Ehrenfeld", how: "browser", m: MONTH };
const GERMANY = { at: null, label: "", how: "germany", m: MONTH };
const shows = (v: Visit): string => v.el("place-slot").innerHTML;
const isHeld = (v: Visit): boolean => v.el("place-slot").getAttribute("data-pending") !== null;
const bodies = (v: Visit): readonly Readonly<Record<string, unknown>>[] => v.asks.map((a) => a.body);

describe("a visit begins", () => {
  it("with nothing kept and no grant as the server sent it: nothing asked, written or read", async () => {
    const v = await visit({ server: GUESS });
    expect([v.asks, v.writes, v.positions, v.pill()]).toEqual([[], [], [], ["Vom Server", "wie vom Server", "/de/place/server"]]);
    expect(shows(v)).toContain("from-server");
    expect(v.document.documentElement.getAttribute("data-vf-location")).toBe("ip");
    expect(v.told("vf:location")).toEqual([{ source: "ip" }]);
  });

  it("with a kept place: it is named and the server's cards held at once, then its cards alone are shown", async () => {
    const answer = held<Reply>();
    const v = openVisit({ server: GUESS, kept: BONN, reply: () => answer.given });
    expect([isHeld(v), v.el("place-slot").getAttribute("aria-busy")]).toEqual([true, "true"]);
    expect(v.pill()).toEqual(["Bonn", WORDS.chosen, "/de?at=ags:05314000"]);
    await v.settle();
    expect(v.el("place-slot").classList.contains("is-updating")).toBe(true);
    await answer.give(cardsOf(BONN.at, "Bonn", { "place-slug": "bonn" }));
    expect([shows(v), isHeld(v), v.el("place-slot").getAttribute("aria-busy"), v.el("place-slot").classList.contains("is-updating")]).toEqual([CARDS, false, null, false]);
    expect(v.pill()).toEqual(["Bonn", WORDS.chosen, "/de/place/bonn"]);
    expect([v.text("place-live"), v.el("place-kept").hidden]).toEqual([WORDS.loaded.replace("{place}", "Bonn"), false]);
    expect(bodies(v)).toEqual([{ at: BONN.at, lang: "de", how: "saved" }]);
    expect([v.told("vf:location"), v.told("vf:loaded"), v.told("vf:fill").length]).toEqual([[{ source: "saved" }], [{ ok: true }], 1]);
  });

  it("with the kept place the server's own: nothing is held or asked, and the line says that it is kept", async () => {
    const v = await visit({ server: { source: "ip", at: BONN.at, label: "Bonn" }, kept: BONN });
    expect([isHeld(v), v.asks, v.el("place-kept").hidden, v.pill()]).toEqual([false, [], false, ["Bonn", WORDS.chosen, "/de?at=ags:05314000"]]);
    expect(v.told("vf:location")).toEqual([{ source: "saved" }]);
  });

  it("with all of Germany kept: no cards, no position read, and the way back is the place it was kept with", async () => {
    const v = await visit({ server: GUESS, kept: { ...GERMANY, back: { at: BONN.at, label: "Bonn", how: "manual" } }, permission: "granted", position: exact(50.95, 6.915) });
    expect([shows(v), v.asks, v.positions, v.el("place-kept").hidden, v.pill()]).toEqual(["", [], [], false, ["Bonn", WORDS.choose, "/de"]]);
    await v.fire("place-pill");
    expect(v.places()).toEqual([BONN.at]);
    const alone = await visit({ server: GUESS, kept: GERMANY });
    await alone.fire("place-pill");
    expect([alone.places(), alone.kept()]).toEqual([[KOELN.at], null]);
  });

  it("on an address that names Germany: the kept place is where the pill leads back to, asked for on its click alone", async () => {
    const v = await visit({ server: { source: "germany", at: null, label: null }, kept: BONN });
    expect([v.asks, v.pill()[0], v.el("place-kept").hidden]).toEqual([[], "Bonn", false]);
    expect(v.told("vf:place").at(-1)).toMatchObject({ label: null, how: "none" });
    await v.fire("place-pill");
    expect([v.places(), v.kept()]).toEqual([[BONN.at], BONN]);
    const twice = await visit({ server: { source: "germany", at: null, label: null }, kept: { ...GERMANY, back: { at: BONN.at, label: "Bonn", how: "manual" } } });
    await twice.fire("place-pill");
    expect(twice.places()).toEqual([BONN.at]);
  });

  it("on a place's own page: the pill is the visitor's place, all of Germany where that is kept, else the page's", async () => {
    const page = (kept?: unknown): Promise<Visit> => visit({ server: { source: "page", ...KOELN }, path: "/de/place/koeln", kept, permission: "granted", position: exact(50, 7) });
    const [bonn, germany, none] = [await page(BONN), await page(GERMANY), await page()];
    expect([bonn.pill(), germany.told("vf:place"), none.pill()]).toEqual([["Bonn", WORDS.chosen, "/de?at=ags:05314000"], [{ label: null, how: "none", outside: null }], ["Vom Server", "wie vom Server", "/de/place/server"]]);
    expect([bonn, germany, none].map((v) => [v.asks.length, v.positions.length, v.el("place-kept").hidden, isHeld(v), shows(v).includes("from-server")])).toEqual([[0, 0, false, false, true], [0, 0, false, false, true], [0, 0, true, false, true]]);
    expect(none.told("vf:location")).toEqual([{ source: "manual" }]);
  });

  it("with an address that names a place: neither the kept one nor a position takes its place", async () => {
    const v = await visit({ server: { source: "chosen", ...KOELN }, kept: BONN, permission: "granted", position: exact(50, 7) });
    expect([v.asks, v.positions, v.pill()[0], isHeld(v), v.el("place-kept").hidden]).toEqual([[], [], "Vom Server", false, false]);
  });

  it("with a permission that is never told: the rung is told once its time is up, and once only", async () => {
    const v = await visit({ server: GUESS, permission: new Promise(() => undefined) });
    expect(v.told("vf:location")).toEqual([]);
    expect(await v.pass(v.config.settleMs)).toBe(1);
    expect(v.told("vf:location")).toEqual([{ source: "ip" }]);
    const soon = await visit({ server: GUESS });
    await soon.pass(soon.config.settleMs);
    expect(soon.told("vf:location")).toHaveLength(1);
  });

  it("a kept position goes when the browser's is blocked, a kept choice stays; either is stamped with this month", async () => {
    const [area, chosen] = [await visit({ server: GUESS, kept: AREA, permission: "denied" }), await visit({ server: GUESS, kept: { ...BONN, m: MONTH - 1 }, permission: "denied" })];
    expect([area.kept(), area.asks, area.pill(), isHeld(area), area.el("place-kept").hidden]).toEqual([null, [], ["Vom Server", "wie vom Server", "/de/place/server"], false, true]);
    expect([chosen.kept(), chosen.places()]).toEqual([BONN, [BONN.at]]);
  });

  it("the header alone names the kept place: nothing is asked, read or told of where the visitor is", async () => {
    const page = (kept?: unknown): Promise<Visit> => visit({ config: { header: true }, path: "/de/news", kept, permission: "granted", position: exact(50, 7) });
    const [bonn, germany, none] = [await page(BONN), await page(GERMANY), await page()];
    expect([bonn, germany, none].map((v) => [v.asks.length, v.positions.length, v.told("vf:location").length, v.el("place-kept").hidden, isHeld(v)])).toEqual([[0, 0, 0, false, false], [0, 0, 0, false, false], [0, 0, 0, true, false]]);
    expect([bonn.pill(), bonn.text("place-live")]).toEqual([["Bonn", WORDS.chosen, "/de?at=ags:05314000"], WORDS.loaded.replace("{place}", "Bonn")]);
    // Germany alone names no place, and the page's own cards further down are not the header's
    expect(germany.pill()).toEqual([WORDS.choose, WORDS.choose, "/de"]);
    expect(shows(germany)).toContain("from-server");
  });
});

describe("what a visit's start leaves alone", () => {
  const nothingKept = { server: { source: "germany", at: null, label: null } } as const;

  it("a kept place the server showed is not hidden for a moment; one's own area is, until the permission is known", async () => {
    const hides = (kept: typeof BONN, permission: "prompt" | "granted"): Visit => openVisit({ server: { source: "ip", at: kept.at, label: "x" }, kept, permission });
    const [chosen, area] = [hides(BONN, "prompt"), hides(AREA, "prompt")];
    expect([isHeld(chosen), isHeld(area)]).toEqual([false, true]);
    await area.settle();
    expect([isHeld(area), area.asks, area.pill(), area.told("vf:location")]).toEqual([false, [], [AREA.label, WORDS.exact, "/de"], [{ source: "saved" }]]);
  });

  it("an address that names Germany, with nothing kept, has no place to go back to", async () => {
    const v = await visit(nothingKept);
    expect([v.el("place-kept").hidden, v.told("vf:location"), v.told("vf:place")]).toEqual([true, [{ source: "none" }], [{ label: null, how: "none", outside: null }]]);
    await v.fire("place-pill");
    expect([v.asks, v.told("vf:search").length]).toEqual([[], 1]);
    // Germany alone was kept: no place either
    const kept = await visit({ ...nothingKept, kept: GERMANY });
    expect([kept.el("place-kept").hidden, kept.told("vf:location")]).toEqual([false, [{ source: "none" }]]);
  });

  it("an address that names a place keeps it in the pill where Germany is kept; a place's own page says Germany", async () => {
    const back = { at: BONN.at, label: "Bonn", how: "manual" };
    const chosen = await visit({ server: { source: "chosen", ...KOELN }, kept: { ...GERMANY, back } });
    expect([chosen.told("vf:place"), chosen.pill()[0]]).toEqual([[], "Vom Server"]);
    const page = await visit({ server: { source: "page", ...KOELN }, path: "/de/place/koeln", kept: { ...GERMANY, back }, html: (h) => h.replace('href="/de?scope=de"', 'href="/de/place/koeln?scope=de"') });
    expect(page.pill()).toEqual(["Köln", WORDS.choose, "/de/place/koeln"]);
    // another place has its address on the home, not on that place's page
    const other = await visit({ server: { source: "page", ...KOELN }, path: "/de/place/koeln", kept: BONN, html: (h) => h.replace('href="/de?scope=de"', 'href="/de/place/koeln?scope=de"') });
    expect(other.pill()[2]).toBe("/de?at=ags:05314000");
  });

  it("the choice of all of Germany told as no place, and asked for as none", async () => {
    const v = await visit({ server: GUESS, kept: GERMANY });
    expect([v.told("vf:location"), v.asks, v.recent()]).toEqual([[{ source: "none" }], [], null]);
  });

  it("the recent places when a blocked position ends the kept area", async () => {
    const recent = [{ at: BONN.at, label: "Bonn", m: MONTH, k: "area" }];
    const v = await visit({ server: GUESS, kept: AREA, recent, permission: "denied" });
    expect([v.kept(), v.recent()]).toEqual([null, recent]);
  });

  it("the header's pill, long after a hold would have ended", async () => {
    const v = await visit({ config: { header: true }, path: "/de/news", kept: BONN });
    await v.pass(v.config.holdMs);
    expect(v.pill()[0]).toBe("Bonn");
  });

  it("a choice made before the permission was known: neither the kept place nor a position takes its place", async () => {
    for (const how of ["pick", "place-geo"]) {
      const known = held<"granted">();
      const v = await visit({ server: GUESS, kept: AREA, permission: known.given });
      await v.fire(how);
      await known.give("granted");
      expect([v.positions.length, v.places()], how).toEqual(how === "pick" ? [0, [BONN.at]] : [1, []]);
      // told once what is shown is settled: a position nobody answers is not waited for longer than the beginning may last
      expect(v.told("vf:location"), how).toEqual(how === "pick" ? [{ source: "manual" }] : []);
      await v.pass(v.config.settleMs);
      expect(v.told("vf:location"), how).toEqual([{ source: how === "pick" ? "manual" : "ip" }]);
    }
  });
});

describe("the hold of the server's cards", () => {
  it("ends when its time is up, with the pill as it was; the kept place's cards are shown when they come after all", async () => {
    const answer = held<Reply>();
    const v = await visit({ server: GUESS, kept: BONN, reply: () => answer.given });
    expect(await v.pass(v.config.holdMs)).toBe(1);
    expect([isHeld(v), v.el("place-slot").getAttribute("aria-busy"), v.pill()]).toEqual([false, null, ["Vom Server", "wie vom Server", "/de/place/server"]]);
    expect(v.told("vf:place").at(-1)).toEqual({ label: "Vom Server", how: "ip", outside: null });
    await answer.give(cardsOf(BONN.at, "Bonn"));
    expect([shows(v), v.pill()[0]]).toEqual([CARDS, "Bonn"]);
  });

  it("that has ended ends no second time", async () => {
    const v = await visit({ server: GUESS, kept: BONN });
    await v.pass(v.config.holdMs);
    expect(v.pill()[0]).toBe("Bonn");
  });

  it("that ended without the kept place's cards leaves the server's place as the one shown and gone back to", async () => {
    const v = await visit({ server: GUESS, kept: BONN, reply: () => ({ status: 404 }) });
    await v.fire("place-scope-de");
    expect([v.pill()[0], v.kept()]).toEqual(["Vom Server", GERMANY]);
  });

  it("puts back the link the pill had, or the page itself for one without, and the words the filler has none for", async () => {
    const v = await visit({ kept: BONN, html: (h) => h.replace(' href="/de/place/server"', ""), reply: () => new Promise(() => undefined) });
    await v.fire(null, "vf:filled", { detail: { id: "place-cards", label: "Aachen" } });
    await v.pass(v.config.holdMs);
    expect(v.pill()).toEqual(["Aachen", "wie vom Server", "/de"]);
    const plain = await visit({ kept: BONN, html: (h) => h.replace(' href="/de/place/server"', ""), reply: () => ({ status: 404 }) });
    expect(plain.pill()).toEqual(["Vom Server", "wie vom Server", "/de"]);
  });

  it("without a place of the server's says so to the page when it ends", async () => {
    const v = await visit({ kept: BONN, reply: () => ({ status: 404 }) });
    expect([isHeld(v), v.told("vf:place").at(-1), v.el("place-kept").hidden]).toEqual([false, { label: null, how: "none", outside: null }, false]);
    expect(v.told("vf:location")).toEqual([{ source: "none" }]);
  });

  it("the filler's late name of the server's cards is what the pill goes back to", async () => {
    const answer = held<Reply>();
    const v = await visit({ server: GUESS, kept: BONN, reply: () => answer.given });
    await v.fire(null, "vf:filled", { detail: { id: "place-cards", label: "Köln-Mitte", key: "ags:05315000", slug: "koeln" } });
    expect(v.pill()[0]).toBe("Bonn");
    await v.pass(v.config.holdMs);
    expect(v.pill()).toEqual(["Köln-Mitte", WORDS.approx, "/de/place/koeln"]);
  });
});

describe("the filler names the place", () => {
  const filled = async (detail: unknown, o: Parameters<typeof visit>[0] = {}): Promise<Visit> => {
    const v = await visit({ server: GUESS, ...o });
    await v.fire(null, "vf:filled", { detail });
    return v;
  };

  it("in the pill, with its link: its page, its key, or the page itself for a key that is none", async () => {
    const said = { id: "place-cards", label: "Aachen", key: "ags:05334002" };
    expect((await filled({ ...said, slug: "aachen" })).pill()).toEqual(["Aachen", WORDS.approx, "/de/place/aachen"]);
    expect((await filled({ ...said, slug: 5 })).pill()[2]).toBe("/de?at=ags:05334002");
    expect((await filled({ ...said, key: "Aachen" })).pill()).toEqual(["Aachen", WORDS.approx, "/de"]);
  });

  it("only for the place cards and with a name, and never on a place's own page", async () => {
    const before = ["Vom Server", "wie vom Server", "/de/place/server"];
    for (const detail of [null, { id: "other", label: "Aachen" }, { id: "place-cards", label: "" }, { id: "place-cards", label: 5 }]) expect((await filled(detail)).pill(), JSON.stringify(detail)).toEqual(before);
    expect((await filled({ id: "place-cards", label: "Aachen", key: "ags:05334002" }, { server: { source: "page", ...KOELN } })).pill()).toEqual(before);
  });

  it("which is then the place shown: chosen again there, it is known", async () => {
    const v = await filled({ id: "place-cards", label: "Aachen", key: "ags:05334002" });
    await v.fire("place-scope-de");
    expect(v.kept()).toEqual(GERMANY);
    await v.fire("place-pill");
    expect(v.places()).toEqual(["ags:05334002"]);
    // a key that is none leaves the place that was
    const other = await filled({ id: "place-cards", label: "Aachen", key: "Aachen" }, { kept: BONN });
    for (const id of ["place-scope-de", "place-pill"]) await other.fire(id);
    expect(other.places()).toEqual([BONN.at, BONN.at]);
  });
});

describe("an answer", () => {

  it("to an older ask shows and tells nothing, whether it came, failed or was cut off", async () => {
    for (const late of [cardsOf(BONN.at, "Bonn"), { status: 404 }, "none", { body: "<p>no cards</p>" }] as const) {
      const answer = held<Reply>();
      const v = await visit({ server: GUESS, reply: (_, n) => (n === 0 ? answer.given : cardsOf("ags:05111000", "Düsseldorf")) });
      const picks = [v.el("pick"), v.el("other")];
      await v.fire(picks[0]!);
      await v.fire(picks[1]!);
      const loaded = v.told("vf:loaded").length;
      await answer.give(late);
      expect([v.pill()[0], v.told("vf:loaded").length - loaded, v.text("place-live"), v.places()], JSON.stringify(late)).toEqual(["Düsseldorf", 0, WORDS.loaded.replace("{place}", "Düsseldorf"), [BONN.at, "ags:05111000"]]);
    }
  });

  it("whose text comes after a newer ask was made shows nothing either", async () => {
    const [text, second] = [held<string>(), held<Reply>()];
    const slow = { status: 200, headers: { "place-key": BONN.at }, body: text.given as unknown as string };
    const v = await visit({ server: GUESS, reply: (_, n) => (n === 0 ? slow : second.given) });
    const picks = [v.el("pick"), v.el("other")];
    await v.fire(picks[0]!);
    await v.fire(picks[1]!);
    await text.give(CARDS);
    expect([shows(v).includes("from-server"), v.told("vf:loaded")]).toEqual([true, []]);
    await second.give(cardsOf("ags:05111000", "Düsseldorf"));
    expect([shows(v), v.pill()[0]]).toEqual([CARDS, "Düsseldorf"]);
  });

  it("that is no answer is asked for again, and said to have failed when the waits are over", async () => {
    const v = await visit({ server: GUESS, reply: () => ({ status: 503 }) });
    await v.fire("pick");
    for (const ms of RETRY_WAITS_MS) await v.pass(ms);
    expect([v.places().length, v.text("place-live"), v.told("vf:loaded"), v.kept()]).toEqual([1 + RETRY_WAITS_MS.length, WORDS.failed, [{ ok: false }], null]);
    expect([shows(v).includes("from-server"), v.el("place-slot").classList.contains("is-updating")]).toEqual([true, false]);
  });

  it("of another status is final, and one that is no cards is not put into the page", async () => {
    const [gone, wrong] = [await visit({ server: GUESS, reply: () => ({ status: 404 }) }), await visit({ server: GUESS, reply: () => ({ body: "<p>Wartung</p>" }) })];
    for (const v of [gone, wrong]) await v.fire("pick");
    expect([gone, wrong].map((v) => [v.places().length, shows(v).includes("from-server"), v.told("vf:loaded"), v.kept()])).toEqual([[1, true, [{ ok: false }], null], [1, true, [{ ok: false }], null]]);
  });

  it("that does not come is asked for no longer than until a newer ask was made", async () => {
    const v = await visit({ server: GUESS, reply: (a) => (a.body["at"] === BONN.at ? { status: 503 } : cardsOf("ags:05111000", "Düsseldorf")) });
    await v.fire("pick");
    await v.fire("other");
    for (const ms of RETRY_WAITS_MS) await v.pass(ms);
    // the one whose wait had begun is the last
    expect([v.places(), v.pill()[0]]).toEqual([[BONN.at, "ags:05111000", BONN.at], "Düsseldorf"]);
  });

  it("without the place's name is named as the visitor chose it, and as that place alone", async () => {
    const v = await visit({ server: GUESS, kept: BONN, reply: (a) => cardsOf(String(a.body["at"]), "") });
    expect(v.pill()[0]).toBe("Bonn");
    await v.fire("other");
    expect(v.pill()[0]).toBe("");
  });

  it("far outside Germany puts away the hold and the line about a position that did not come", async () => {
    const far = (a: { readonly body: Readonly<Record<string, unknown>> }): Reply => cardsOf(String(a.body["at"]), "x", { "place-outside": "far" });
    const v = await visit({ server: GUESS, kept: AREA, permission: "granted", position: exact(48.86, 2.355), reply: far });
    expect([isHeld(v), shows(v), v.el("place-kept").hidden]).toEqual([false, CARDS, true]);
    const failed = await visit({ server: GUESS, position: 1, reply: far });
    await failed.fire("place-geo");
    expect(failed.el("place-geo-msg").hidden).toBe(false);
    await failed.fire("pick");
    expect(failed.el("place-geo-msg").hidden).toBe(true);
  });

  it("far outside Germany is all of Germany; beside the border it is the nearest place, and the pill's line hears it", async () => {
    const of = async (where: string): Promise<Visit> => visit({ server: GUESS, permission: "granted", position: exact(48.86, 2.355), reply: (a) => cardsOf(String(a.body["at"]), "Kehl", { "place-outside": where }) });
    const [far, border] = [await of("far"), await of("border")];
    expect([shows(far), far.pill(), far.text("place-live"), far.told("vf:location"), far.told("vf:loaded")]).toEqual([CARDS, ["Köln", WORDS.choose, "/de"], WORDS.germany, [{ source: "none" }], [{ ok: true }]]);
    expect([border.pill().slice(0, 2), border.told("vf:place").at(-1)]).toEqual([["Kehl", WORDS.exact], { label: "Kehl", how: "browser", outside: "border" }]);
  });

  it("without a key is the server's placeholder: the pick keeps its name, and the slot waits for the filler", async () => {
    const v = await visit({ server: GUESS, reply: () => ({ body: '<div class="place-fill place-fill--loading"></div>' }) });
    const before = v.pill();
    await v.fire("pick");
    expect([v.pill(), v.told("vf:fill").length, v.kept()]).toEqual([before, 1, BONN]);
    // it is the place shown all the same: its chip is marked, and it is the one Germany goes back to, by its own name
    expect(v.chips().map((a) => a.getAttribute("aria-current"))).toEqual(["true"]);
    await v.fire("place-scope-de");
    expect([v.pill()[0], v.kept()]).toEqual(["Bonn", { ...GERMANY, back: { at: BONN.at, label: "Bonn", how: "manual" } }]);
  });

  it("fades in anew each time, for a visitor who did not ask for less motion", async () => {
    for (const motion of [true, false]) {
      const v = await visit({ server: GUESS, motion });
      const done: string[] = [];
      Object.defineProperty(v.el("place-slot"), "classList", { value: { add: (n: string) => void done.push(`+${n}`), remove: (n: string) => void done.push(`-${n}`) } });
      await v.fire("pick");
      expect(done.filter((x) => x.endsWith("is-new"))).toEqual(motion ? ["-is-new", "+is-new"] : []);
    }
  });
});

describe("a motorway page's radius", () => {
  /** Its own for each page: the island sets the radius in it. */
  const roadOf = (more: object = {}) => ({ around: { road: "A7", r: 10 }, rd: 25, rMin: 5, rMax: 50, ...more });
  const around = (a: { readonly body: Readonly<Record<string, unknown>> }): Reply => ({ body: '<section class="mwa" id="motorway-around"></section>', headers: { "place-key": String(a.body["at"]), "place-label": "Kassel" } });
  const road = (o: Parameters<typeof visit>[0] = {}): Promise<Visit> => visit({ path: "/de/autobahn/a7", reply: around, ...o, config: roadOf(o.config) });
  const own = { permission: "granted", position: exact(51.31, 9.4875) } as const;
  const radius = (v: Visit, r: unknown): Promise<boolean> => v.fire(null, "vf:radius", { detail: { r } });

  it("is the page's for the visitor's own position, and the settings' for a place, which leaves the main block alone", async () => {
    expect(bodies(await road(own))).toEqual([{ at: "pt:51.31,9.4875", lang: "de", how: "browser", road: "A7", r: 10 }]);
    expect(bodies(await road({ kept: BONN }))).toEqual([{ at: BONN.at, lang: "de", how: "saved", road: "A7", r: 25, main: false }]);
    expect((await road(own)).asks.map((a) => a.url)).toEqual(["/fragment/motorway-around"]);
    expect(bodies(await road({ kept: AREA }))).toEqual([{ at: AREA.at, lang: "de", how: "saved", road: "A7", r: 10 }]);
  });

  it("asked anew counts from the smallest to the largest, as a number, and for one's own position alone", async () => {
    const v = await road(own);
    for (const r of [4, 51, "x", undefined, 5, 50, "20"]) await radius(v, r);
    expect(bodies(v).map((b) => b["r"])).toEqual([10, 5, 50, 20]);
    expect(bodies(v).at(-1)).toEqual({ at: "pt:51.31,9.4875", lang: "de", how: "browser", road: "A7", r: 20 });
    const chosen = await road({ kept: BONN });
    await radius(chosen, 5);
    expect(chosen.asks).toHaveLength(1);
    const home = await visit({ ...own });
    await radius(home, 5);
    expect(home.asks).toHaveLength(1);
  });

  it("the page's control is told whether the position is one's own, and may ask", async () => {
    const [v, chosen] = [await road(own), await road({ kept: BONN })];
    for (const [x, on] of [[v, true], [chosen, false]] as const) {
      expect([x.told("vf:pos")[0], x.told("vf:pos").at(-1)]).toEqual([{ on: false }, { on }]);
      const n = x.told("vf:pos").length;
      await x.fire(null, "vf:pos-ask");
      expect(x.told("vf:pos").slice(n)).toEqual([{ on }]);
    }
    const home = await visit({ ...own });
    await home.fire(null, "vf:pos-ask");
    expect(home.told("vf:pos")).toEqual([]);
  });

  it("the place shown by the server is one's own once the position says so: its block is asked at the page's radius, unless it was", async () => {
    const at = (r: number): Promise<Visit> => road({ ...own, server: { source: "ip", at: "pt:51.31,9.4875", label: "Kassel" }, config: { around: { road: "A7", r } } });
    expect(bodies(await at(10))).toEqual([{ at: "pt:51.31,9.4875", lang: "de", how: "browser", road: "A7", r: 10 }]);
    expect((await at(25)).asks).toEqual([]);
  });

  it("the main block of the server's own radius is asked once when the visit has settled, and the page never says how it knew", async () => {
    const config = { around: { road: "A7", r: 25, follow: true } };
    const v = await road({ ...own, server: { source: "ip", at: "pt:51.31,9.4875", label: "Kassel" }, config });
    expect([v.asks.length, v.told("vf:location"), v.document.documentElement.getAttribute("data-vf-location")]).toEqual([1, [], null]);
    expect((await road({ server: { source: "ip", at: "pt:51.31,9.4875", label: "Kassel" }, config })).asks).toEqual([]);
  });

  it("stays the one of a forgotten area while its block is shown, and is none for a place picked over it", async () => {
    const v = await road({ kept: AREA });
    await v.fire("place-forget");
    await radius(v, 5);
    expect(bodies(v).at(-1)).toEqual({ at: AREA.at, lang: "de", how: "saved", road: "A7", r: 5 });
    const picked = await road({ kept: AREA });
    await picked.fire("pick");
    expect(bodies(picked).at(-1)).toMatchObject({ at: BONN.at, r: 25, main: false });
  });

  it("of the area the server already showed is asked for as the kept one it is", async () => {
    for (const permission of ["prompt", "granted"] as const) {
      const v = await road({ server: { source: "ip", at: AREA.at, label: "Köln" }, kept: AREA, permission, position: 3 });
      expect(bodies(v), permission).toEqual([{ at: AREA.at, lang: "de", how: "saved", road: "A7", r: 10 }]);
    }
    // a place chosen by hand is no area of one's own
    expect((await road({ server: { source: "ip", at: BONN.at, label: "Bonn" }, kept: BONN })).asks).toEqual([]);
  });

  describe("and its main block", () => {
    const MAIN = '<div id="motorway-main"><b id="own"></b><p><a class="mw-in" id="gone" href="#row"></a><i id="row"></i></p><button id="in-main"></button></div>';
    const html = (h: string): string => `${h}${MAIN}`;
    const block = (main: string | null, whole = false) => (a: { readonly body: Readonly<Record<string, unknown>> }): Reply => ({ body: `<section class="mwa" id="motorway-around"${whole ? ' data-mw-whole=""' : ""}></section>${main === null ? "" : `<template id="mw-main-next">${main}</template>`}`, headers: { "place-key": String(a.body["at"]), "place-label": "Kassel" } });
    const mainOf = (v: Visit): string => v.el("motorway-main").innerHTML;

    it("is swapped in once at the visit's start, though the page follows the position", async () => {
      const v = await road({ ...own, html, reply: block("<b>10 km</b>"), config: { around: { road: "A7", r: 10, follow: true } } });
      expect([v.asks.length, mainOf(v)]).toEqual([1, "<b>10 km</b>"]);
    });

    it("not there yet takes nothing from the answer", async () => {
      const v = await road({ ...own, reply: block("<b>10 km</b>") });
      expect([v.told("vf:loaded"), v.pill()[0], v.told("vf:main")]).toEqual([[{ ok: true }], "A7 · Kassel", []]);
    });

    it("stays when an answer says nothing of it, and goes when the radius holds no junction", async () => {
      const replies = [block("<b>10 km</b>"), block(null), block(null, true)];
      const v = await road({ ...own, html, reply: (a, n) => replies[n]!(a) });
      await radius(v, 20);
      expect(mainOf(v)).toBe("<b>10 km</b>");
      await radius(v, 5);
      expect(mainOf(v)).toContain('id="own"');
    });

    it("changes under the visitor's focus for what they chose, a radius or a place, and for nothing else", async () => {
      const replies = [block("<b>10 km</b><button id=\"in-main\"></button>"), block("<b>5 km</b>"), block(null)];
      const v = await road({ ...own, html, reply: (a, n) => replies[n]!(a) });
      v.el("in-main").focus();
      await radius(v, 5);
      expect(mainOf(v)).toBe("<b>5 km</b>");
      v.document.focused = v.el("motorway-main");
      await v.fire("pick");
      expect([mainOf(v).includes('id="own"'), v.places().at(-1)]).toEqual([true, BONN.at]);
      // the server's place found to be one's own is the page's own ask
      const quiet = held<Reply>();
      const same = await road({ ...own, server: { source: "ip", at: "pt:51.31,9.4875", label: "Kassel" }, html, reply: () => quiet.given });
      same.el("in-main").focus();
      await quiet.give(block("<b>10 km</b>")({ body: {} }));
      expect([same.asks.length, mainOf(same).includes('id="own"')]).toEqual([1, true]);
    });
  });

  it("the pill names the road before the place, and the road alone without one", async () => {
    const v = await road(own);
    expect(v.pill()[0]).toBe("A7 · Kassel");
    await v.fire("place-scope-de");
    expect([v.text("place-pill-label"), v.told("vf:cleared").length]).toEqual(["A7", 1]);
  });
});

describe("the page's own automatic reload", () => {
  it("asks as one nobody asked for, until the visitor uses the bar; its mark leaves the address", async () => {
    const reload = (): Promise<Visit> => visit({ server: NOBODY, kept: BONN, search: "?r=auto&ev_kw=hpc" });
    const v = await reload();
    expect([v.location.search, bodies(v)]).toEqual(["?ev_kw=hpc", [{ at: BONN.at, lang: "de", how: "held", ev: "ev_kw=hpc" }]]);
    await v.fire("place-scope-de");
    await v.fire("place-pill");
    expect(bodies(v).at(-1)).toMatchObject({ how: "saved" });
    const located = await visit({ kept: BONN, search: "?r=auto", position: exact(50.95, 6.915, 900) });
    await located.fire("place-geo");
    expect(bodies(located).map((b) => b["how"])).toEqual(["held", "browser"]);
    expect((await visit({ search: "?x=1" })).replaced).toEqual([]);
  });
});
