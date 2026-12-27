/**
 * What a choice in the place bar does: which place is shown, what the device keeps of it, where a click leads, and what
 * "forget" leaves behind. The mutation check asks these first of
 * `src/location/island/choose.ts`, `src/location/island/chips.ts`, `src/location/island/memory.ts`,
 * `src/location/island/suggest.ts`, `src/location/island/kept.ts`, `src/location/island/address.ts`.
 */
import { describe, expect, it } from "vitest";
import { askBody, outsideIn } from "../src/location/island/answer.js";
import { chargingIn, pageOf, placeHref } from "../src/location/island/links.js";
import { backAfter, stateOf } from "../src/location/island/state.js";
import { cardsOf, exact, GUESS, held, KOELN, MONTH, visit, WORDS, type Reply, type Visit } from "./island-visit-335.js";

const BONN = { at: "ags:05314000", label: "Bonn", how: "manual", m: MONTH };
const AREA = { at: "pt:50.95,6.915", label: "Köln-Ehrenfeld", how: "browser", m: MONTH };
const GERMANY = { at: null, label: "", how: "germany", m: MONTH };
const PAGE = { server: { source: "page", ...KOELN }, path: "/de/place/koeln" } as const;
const HEADER = { config: { header: true }, path: "/de/news" } as const;
const ROAD = { config: { around: { road: "A7", r: 10 } }, path: "/de/autobahn/a7", html: (h: string) => h.replace('href="/de?scope=de"', 'href="/de/autobahn/a7?scope=de"'), reply: (a: { readonly body: Readonly<Record<string, unknown>> }): Reply => ({ body: '<section class="mwa" id="motorway-around"></section>', headers: { "place-key": String(a.body["at"]), "place-label": "Kassel" } }) } as const;
const named = (key: string, label: string, headers: Readonly<Record<string, string>> = {}) => (): Reply => cardsOf(key, label, headers);
/** A page whose bar holds one more link, which the tests click by its id. */
const withLink = (link: string) => (h: string): string => h.replace("<input", `${link}<input`);
const chipsOf = (v: Visit): readonly string[] => v.chips().map((a) => `${a.textContent} ${String(a.getAttribute("href"))}`);

describe("a place chosen on the home", () => {
  it("is shown, kept with the name its cards have, put first among the recent ones and into the address", async () => {
    const v = await visit({ server: GUESS, search: "?ev_kw=hpc&at=plz:52477", reply: named(BONN.at, "Bonn (Stadt)"), recent: [{ at: "plz:34121", label: "34121", m: MONTH, k: "area" }] });
    expect(await v.fire("pick")).toBe(true);
    expect(v.asks.map((a) => a.body)).toEqual([{ at: BONN.at, lang: "de", how: "manual", ev: "ev_kw=hpc" }]);
    expect([v.kept(), v.location.search, v.el("place-kept").hidden, v.jumps]).toEqual([{ ...BONN, label: "Bonn (Stadt)" }, "?ev_kw=hpc&at=ags:05314000", false, []]);
    expect(v.recent()).toEqual([{ at: BONN.at, label: "Bonn (Stadt)", m: MONTH, k: "area" }, { at: "plz:34121", label: "34121", m: MONTH, k: "area" }]);
    expect([v.writes, v.text("place-chips-l")]).toEqual([["set viafrei.place", "set viafrei.place.recent"], WORDS.recent]);
    // the focus goes on in the bar, at the chip of the place just chosen
    expect([v.document.activeElement.getAttribute("data-at"), v.chips().map((a) => a.getAttribute("aria-current"))]).toEqual([BONN.at, ["true", "false"]]);
  });

  it("whose cards name no place keeps the name it was picked by; one whose cards do not come is not kept", async () => {
    const [bare, gone] = [await visit({ reply: named(BONN.at, "") }), await visit({ reply: () => ({ status: 404 }) })];
    for (const v of [bare, gone]) await v.fire("pick");
    expect([bare.kept(), gone.kept(), gone.recent(), gone.location.search]).toEqual([BONN, null, null, ""]);
  });

  it("is kept with its page when the answer names a town's, and a district is not kept as its town", async () => {
    const pick = async (key: string): Promise<Visit> => {
      const v = await visit({ html: withLink(`<a class="place-opt" id="more" data-at="${key}" href="#">Ort</a>`), reply: named(key, "Ort", { "place-slug": "bonn" }) });
      await v.fire("more");
      return v;
    };
    expect((await pick("ags:05314000")).recent()?.[0]).toMatchObject({ k: "place", p: "bonn" });
    expect((await pick("slug:bonn")).recent()?.[0]).toMatchObject({ k: "place", p: "bonn" });
    const district = (await pick("dst:2891122")).recent()?.[0];
    expect([district?.["k"], district?.["p"]]).toEqual(["area", undefined]);
    const station = await visit({ html: withLink('<a class="place-opt" id="more" data-at="ags:05314000" data-kind="poi" href="#">Ort</a>'), reply: named(BONN.at, "Ort", { "place-slug": "bonn" }) });
    await station.fire("more");
    expect(station.recent()?.[0]).toMatchObject({ k: "poi" });
    expect(station.recent()?.[0]).not.toHaveProperty("p");
    const nameless = await visit({ reply: named(BONN.at, "Bonn", { "place-slug": "../x" }) });
    await nameless.fire("pick");
    expect(nameless.recent()?.[0]).toEqual({ at: BONN.at, label: "Bonn", m: MONTH, k: "area" });
  });

  it("goes with the signature of its own suggestion, and without one that another link had", async () => {
    const v = await visit({ html: withLink('<a class="place-opt" id="signed" data-at="pt:50.95,6.915" data-g="sig" href="#">Zoo</a><a class="place-opt" id="plain" data-at="pt:50.95,6.915" data-g="" href="#">Zoo</a>') });
    for (const id of ["signed", "plain"]) await v.fire(id);
    expect(v.asks.map((a) => a.body["g"])).toEqual(["sig", undefined]);
  });

  it("closes the suggestions it was picked from, and leaves them when it was picked elsewhere", async () => {
    const html = (h: string): string => h.replace('<div id="place-hresults"></div><p id="place-hstatus"></p>', '<div id="place-hresults"><a class="place-opt" id="hit" href="?at=plz:34121"><i>PLZ</i><b class="place-opt__name">34121</b></a></div><p id="place-hstatus">1</p>');
    const [inside, beside] = [await visit({ html, reply: named("plz:34121", "") }), await visit({ html })];
    await inside.fire("hit");
    await beside.fire("pick");
    expect([inside, beside].map((v) => [v.find("hit") === null, v.text("place-hstatus")])).toEqual([[true, ""], [false, "1"]]);
    expect(inside.kept()).toMatchObject({ at: "plz:34121", label: "34121" });
  });

  it("is only taken from a link that names one: any other click is the browser's", async () => {
    const v = await visit({ html: withLink('<a class="place-opt" id="road" href="/de/autobahn/a7">A7</a><a class="place-opt" id="bad" data-at="Köln" href="/de/place/koeln">Köln</a><a id="plain" href="?at=ags:05314000">Bonn</a>') });
    for (const id of ["road", "bad", "plain", "place-bar"]) expect(await v.fire(id), id).toBe(false);
    expect([v.asks, v.writes, v.jumps]).toEqual([[], [], []]);
  });

  it("is chosen by the space bar too, and by no other key", async () => {
    const v = await visit();
    const clicked: string[] = [];
    Object.assign(v.el("pick"), { click: () => void clicked.push("pick") });
    expect([await v.fire("pick", "keydown", { key: "Enter" }), clicked]).toEqual([false, []]);
    expect([await v.fire("pick", "keydown", { key: " " }), clicked]).toEqual([true, ["pick"]]);
    expect(await v.fire("place-bar", "keydown", { key: " " })).toBe(false);
  });
});

describe("a place chosen where its cards are not", () => {
  it("on another place's page is that place's page, or home for one without: kept first, nothing asked", async () => {
    const go = async (link: string): Promise<Visit> => {
      const v = await visit({ ...PAGE, html: withLink(`<a class="place-opt" id="more" ${link}>Ort</a>`) });
      await v.fire("more");
      return v;
    };
    const [town, key, slug, point] = [await go('href="/de/place/bonn"'), await go('href="?at=ags:05314000"'), await go('data-at="slug:bonn" href="#"'), await go('data-at="pt:50.95,6.915" href="#"')];
    expect([town, key, slug, point].map((v) => v.jumps)).toEqual([["/de/place/bonn"], ["/de"], ["/de/place/bonn"], ["/de"]]);
    expect([town, key, slug, point].map((v) => [v.asks.length, v.location.search, (v.kept() as { at: string }).at])).toEqual([[0, "", "slug:bonn"], [0, "", "ags:05314000"], [0, "", "slug:bonn"], [0, "", "pt:50.95,6.915"]]);
    expect([town.recent()?.[0], point.recent()?.[0]]).toEqual([{ at: "slug:bonn", label: "Ort", m: MONTH, k: "place", p: "bonn" }, { at: "pt:50.95,6.915", label: "Ort", m: MONTH, k: "point" }]);
  });

  it("on its own page, by its key or its link, changes nothing", async () => {
    const v = await visit({ ...PAGE, html: withLink('<a class="place-opt" id="key" href="?at=ags:05315000">Köln</a><a class="place-opt" id="link" href="/de/place/koeln">Köln</a>') });
    for (const id of ["key", "link"]) await v.fire(id);
    expect([v.jumps, v.writes, v.asks]).toEqual([[], [], []]);
    // the home is no place's page: a place without one leads there, though it is open
    const home = await visit({ server: PAGE.server });
    await home.fire("pick");
    expect([home.jumps, home.kept()]).toEqual([["/de"], BONN]);
  });

  it("in the header is named and kept there; the page stays", async () => {
    const v = await visit(HEADER);
    await v.fire("pick");
    expect([v.asks, v.jumps, v.kept(), v.pill(), v.el("place-kept").hidden, v.location.search]).toEqual([[], [], BONN, ["Bonn", WORDS.chosen, "/de?at=ags:05314000"], false, ""]);
    expect([v.text("place-live"), v.recent()?.length, v.document.activeElement.tag]).toEqual([WORDS.loaded.replace("{place}", "Bonn"), 1, "body"]);
  });
});

describe("a recent place's chip", () => {
  const RECENT = [
    { at: "poi:7", label: "Kassel Hbf", m: MONTH, k: "station", p: "kassel-hbf" },
    { at: "pt:50.95,6.915", label: "Zuhause", m: MONTH },
    { at: "plz:34121", label: "34121", m: MONTH, k: "area" },
    { at: "slug:bonn", label: "Bonn", m: MONTH, k: "place", p: "bonn" },
  ];

  it("leads where its place is: its page, the home for a position, the home's address for a key", async () => {
    const v = await visit({ recent: RECENT });
    expect(chipsOf(v)).toEqual(["Kassel Hbf /de/station/kassel-hbf", "Zuhause /de", "34121 /de?at=plz:34121", "Bonn /de/place/bonn"]);
    expect(v.chips().map((a) => a.getAttribute("data-kind"))).toEqual(["station", "point", "area", "place"]);
    const [first] = v.el("place-recent").children;
    expect(first?.querySelector("button")?.getAttribute("aria-label")).toBe(WORDS.drop.replace("{place}", "Kassel Hbf"));
    const road = await visit({ ...ROAD, recent: RECENT });
    expect(chipsOf(road)).toEqual(["Kassel Hbf /de/autobahn/a7?at=poi:7", "Zuhause /de/autobahn/a7", "34121 /de/autobahn/a7?at=plz:34121", "Bonn /de/autobahn/a7?at=slug:bonn"]);
  });

  it("with a page opens it from everywhere but a road; without one its cards come here, or on the home from elsewhere", async () => {
    const click = async (n: number, o: Parameters<typeof visit>[0]): Promise<Visit> => {
      const v = await visit({ recent: RECENT, ...o });
      await v.fire(v.chips()[n]!);
      return v;
    };
    const home = [await click(0, {}), await click(1, {}), await click(2, {})];
    expect(home.map((v) => [v.jumps, v.places()])).toEqual([[["/de/station/kassel-hbf"], []], [[], ["pt:50.95,6.915"]], [[], ["plz:34121"]]]);
    const news = [await click(0, HEADER), await click(1, HEADER), await click(2, HEADER)];
    expect(news.map((v) => v.jumps)).toEqual([["/de/station/kassel-hbf"], ["/de"], ["/de?at=plz:34121"]]);
    expect([news[1]?.kept(), news[1]?.recent()?.[0]]).toEqual([{ at: "pt:50.95,6.915", label: "Zuhause", how: "manual", m: MONTH }, { at: "pt:50.95,6.915", label: "Zuhause", m: MONTH, k: "point" }]);
    const page = await click(2, PAGE);
    expect([page.jumps, page.kept()]).toEqual([["/de?at=plz:34121"], expect.objectContaining({ at: "plz:34121" })]);
    const road = [await click(0, ROAD), await click(1, { ...ROAD, search: "?r=10" })];
    expect(road.map((v) => [v.jumps, v.places()])).toEqual([[[], ["poi:7"]], [[], ["pt:50.95,6.915"]]]);
    const popular = await visit(ROAD);
    await popular.fire("popular");
    expect([popular.jumps, popular.places()]).toEqual([[], ["slug:bonn"]]);
  });

  it("to the page already open goes nowhere", async () => {
    const v = await visit({ ...HEADER, path: "/de/station/kassel-hbf", recent: RECENT });
    await v.fire(v.chips()[0]!);
    expect([v.jumps, v.kept()]).toEqual([[], expect.objectContaining({ at: "poi:7", label: "Kassel Hbf" })]);
    const home = await visit({ config: { header: true }, path: "/de", search: "?at=plz:34121", recent: RECENT });
    await home.fire(home.chips()[2]!);
    expect(home.jumps).toEqual([]);
  });

  it("that opens a page overtakes a position still on its way", async () => {
    const v = await visit({ recent: RECENT });
    await v.fire("place-geo");
    await v.fire(v.chips()[0]!);
    v.positions[0]!.ok(exact(50, 7));
    await v.settle();
    expect([v.asks, v.jumps, v.kept()]).toEqual([[], ["/de/station/kassel-hbf"], expect.objectContaining({ at: "poi:7" })]);
  });

  it("keeps what it was picked as, whatever a link beside it says", async () => {
    const v = await visit({ config: { header: true }, path: "/de/news", recent: RECENT, html: withLink('<a class="place-opt" id="same" data-at="poi:7" data-kind="area" href="#">Kassel Hbf</a><a class="place-opt" id="zip" data-at="plz:34121" data-kind="poi" href="#">34121</a>') });
    await v.fire("same");
    expect(v.recent()?.[0]).toEqual({ at: "poi:7", label: "Kassel Hbf", m: MONTH, k: "station", p: "kassel-hbf" });
    await v.fire("zip");
    expect(v.recent()?.[0]).toEqual({ at: "plz:34121", label: "34121", m: MONTH, k: "area" });
    // an entry without a kind says nothing of it
    const old = await visit({ ...HEADER, recent: [{ at: "plz:34121", label: "34121", m: MONTH }], html: withLink('<a class="place-opt" id="zip" data-at="plz:34121" data-kind="poi" href="#">34121</a>') });
    await old.fire("zip");
    expect(old.recent()?.[0]).toMatchObject({ k: "poi" });
  });

  it("is marked when its place is shown, by its key or by its name", async () => {
    const marks = (v: Visit): readonly (string | null)[] => v.chips().map((a) => a.getAttribute("aria-current"));
    expect(marks(await visit({ recent: RECENT }))).toEqual(["false", "false", "false", "false"]);
    expect(marks(await visit({ recent: RECENT, server: { source: "ip", at: "plz:34121", label: "Kassel" } }))).toEqual(["false", "false", "true", "false"]);
    expect(marks(await visit({ recent: RECENT, server: GUESS, html: (h) => h.replace("Vom Server", "Bonn") }))).toEqual(["false", "false", "false", "true"]);
    expect(marks(await visit({ recent: RECENT, html: (h) => h.replace("Vom Server", "Bonn") }))).toEqual(["false", "false", "false", "false"]);
    // one of the server's own, whose markup may hold blanks
    expect(marks(await visit({ server: GUESS, html: (h) => h.replace("Vom Server", "Bonn").replace('<b class="place-opt__name">Bonn</b>', ' <b class="place-opt__name">Bonn</b> ') }))).toEqual(["true"]);
  });

  it("goes with its ×, and the server's popular ones are there again after the last", async () => {
    const v = await visit({ recent: [RECENT[2], null, { at: "slug:bonn", label: "Bonn", m: MONTH }] });
    const cross = (): ReturnType<Visit["el"]> => v.el("place-recent").querySelector("button.chip__x")!;
    expect(await v.fire(cross())).toBe(true);
    expect([v.recent()?.map((r) => r["at"]), v.document.activeElement.id, v.asks, v.jumps]).toEqual([["slug:bonn"], "place-hq", [], []]);
    await v.fire(cross());
    expect([v.recent(), chipsOf(v), v.text("place-chips-l"), v.writes]).toEqual([null, ["Bonn /de/place/bonn"], "Beliebt", ["set viafrei.place.recent", "del viafrei.place.recent"]]);
  });

  it("is rendered again when another script of the page gave the entries their kinds", async () => {
    const v = await visit({ recent: RECENT });
    v.el("place-recent").innerHTML = "";
    await v.fire(null, "vf:recent");
    expect(v.chips()).toHaveLength(4);
  });
});

describe("all of Germany, and back", () => {
  it("empties the cards, keeps the choice with the place to go back to, and the pill leads there", async () => {
    const v = await visit({ server: GUESS, kept: BONN, reply: named(BONN.at, "Bonn") });
    expect(await v.fire("place-scope-de")).toBe(true);
    expect([v.el("place-slot").innerHTML, v.kept(), v.location.search, v.text("place-live"), v.el("place-kept").hidden]).toEqual(["", { ...GERMANY, back: { at: BONN.at, label: "Bonn", how: "manual" } }, "?scope=de", WORDS.germany, false]);
    expect([v.told("vf:cleared").length, v.pill()]).toEqual([1, ["Bonn", WORDS.choose, "/de"]]);
    expect(await v.fire("place-pill")).toBe(true);
    expect([v.places(), v.kept(), v.location.search, v.recent()?.length]).toEqual([[BONN.at, BONN.at], BONN, "?at=ags:05314000", 1]);
    expect(v.asks.at(-1)?.body["how"]).toBe("saved");
  });

  it("back to a guess keeps nothing, and asks for it as the guess it is", async () => {
    const v = await visit({ server: GUESS });
    await v.fire("place-scope-de");
    expect(v.kept()).toEqual(GERMANY);
    await v.fire("place-pill");
    expect([v.kept(), v.asks.map((a) => a.body["how"]), v.el("place-kept").hidden, v.recent()]).toEqual([null, ["ip"], true, null]);
    // a place that was forgotten while it is shown is a guess from then on, and the recent places are the visitor's
    const recent = [{ at: "plz:34121", label: "34121", m: MONTH, k: "area" }];
    const forgotten = await visit({ kept: BONN });
    for (const id of ["place-kept-forget", "place-scope-de", "place-pill"]) await forgotten.fire(id);
    expect(forgotten.kept()).toBeNull();
    const others = await visit({ server: GUESS, recent });
    for (const id of ["place-scope-de", "place-pill"]) await others.fire(id);
    expect([others.kept(), others.recent()]).toEqual([null, recent]);
  });

  it("back to one's own area keeps it as one", async () => {
    const v = await visit({ server: GUESS, kept: AREA, reply: named(AREA.at, AREA.label) });
    await v.fire("place-scope-de");
    expect((v.kept() as { back: unknown }).back).toEqual({ at: AREA.at, label: AREA.label, how: "browser" });
    await v.fire("place-pill");
    expect([v.kept(), v.recent()]).toEqual([AREA, null]);
    // a position read silently was never kept, and is one's own all the same
    const silent = await visit({ server: GUESS, permission: "granted", position: exact(50.95, 6.915) });
    await silent.fire("place-scope-de");
    expect((silent.kept() as { back: unknown }).back).toMatchObject({ at: AREA.at, how: "browser" });
  });

  it("says on the first choice that it is kept, and marks no chip", async () => {
    const v = await visit({ server: { source: "ip", ...BONN }, recent: [{ at: BONN.at, label: "Bonn", m: MONTH }] });
    expect([v.el("place-kept").hidden, v.chips()[0]?.getAttribute("aria-current")]).toEqual([true, "true"]);
    await v.fire("place-scope-de");
    expect([v.el("place-kept").hidden, v.chips()[0]?.getAttribute("aria-current")]).toEqual([false, "false"]);
  });

  it("back to a place whose cards are still loading marks its chip", async () => {
    const v = await visit({ server: { source: "ip", ...BONN }, recent: [{ at: BONN.at, label: "Bonn", m: MONTH }], reply: () => ({ body: '<div class="place-fill place-fill--loading"></div>' }) });
    for (const id of ["place-scope-de", "place-pill"]) await v.fire(id);
    expect(v.chips()[0]?.getAttribute("aria-current")).toBe("true");
  });

  it("on a place's own page leaves its address", async () => {
    const v = await visit({ ...PAGE, search: "?ev_kw=hpc" });
    await v.fire("place-scope-de");
    expect([v.location.search, v.replaced, v.kept()]).toEqual(["?ev_kw=hpc", [], { ...GERMANY, back: { at: KOELN.at, label: "Vom Server", how: "manual" } }]);
  });

  it("chosen twice still knows the way back", async () => {
    const v = await visit({ server: GUESS, kept: BONN });
    for (const id of ["place-scope-de", "place-scope-de", "place-pill"]) await v.fire(id);
    expect(v.places()).toEqual([BONN.at, BONN.at]);
  });

  it("back to a place whose cards do not come stays where it is", async () => {
    const v = await visit({ server: GUESS, reply: () => ({ status: 404 }) });
    await v.fire("place-scope-de");
    await v.fire("place-pill");
    expect([v.location.search, v.text("place-live")]).toEqual(["?scope=de", WORDS.failed]);
  });

  it("ends the hold of the server's cards, and nothing puts them back", async () => {
    const answer = held<Reply>();
    const v = await visit({ server: GUESS, kept: BONN, reply: () => answer.given });
    await v.fire("place-scope-de");
    expect(v.el("place-slot").getAttribute("data-pending")).toBeNull();
    await v.pass(v.config.holdMs);
    expect([v.el("place-slot").innerHTML, v.pill()[2]]).toEqual(["", "/de"]);
  });

  it("the pill of a place shown, of no place, or of a road page opens the search", async () => {
    for (const [name, o] of [["shown", { server: GUESS }], ["none", {}], ["road", { ...ROAD, server: { source: "germany", at: null, label: null }, kept: BONN }]] as const) {
      const v = await visit(o);
      const asks = v.asks.length;
      expect(await v.fire("place-pill"), name).toBe(true);
      expect([v.told("vf:search").length, v.document.activeElement.id, v.asks.length], name).toEqual([1, "place-hq", asks]);
    }
  });

  it("in the header changes what is kept and named, and asks for nothing", async () => {
    const v = await visit({ ...HEADER, kept: BONN });
    await v.fire("place-scope-de");
    expect([v.kept(), v.location.search]).toEqual([{ ...GERMANY, back: { at: BONN.at, label: "Bonn", how: "manual" } }, ""]);
    await v.fire("place-pill");
    expect([v.kept(), v.asks, v.pill(), v.el("place-kept").hidden]).toEqual([BONN, [], ["Bonn", WORDS.chosen, "/de?at=ags:05314000"], false]);
  });
});

describe("the star", () => {
  const starred = (v: Visit): boolean => !v.el("place-mine").hidden;

  it("offers one's own position until it is a recent place, and adds it without changing the choice", async () => {
    const v = await visit({ permission: "granted", position: exact(50.95, 6.915) });
    expect([starred(v), v.writes]).toEqual([true, []]);
    await v.fire("place-mine");
    expect([starred(v), v.kept(), v.recent()]).toEqual([false, null, [{ at: AREA.at, label: `Name ${AREA.at}`, m: MONTH, k: "point" }]]);
    const known = await visit({ permission: "granted", position: exact(50.95, 6.915), recent: [null, { at: AREA.at, label: "Zuhause" }] });
    expect(starred(known)).toBe(false);
  });

  it("offers a place page's own place while another one, or none, is kept, and keeps it with its page", async () => {
    const [other, none, same] = [await visit({ ...PAGE, kept: BONN }), await visit(PAGE), await visit({ ...PAGE, kept: { ...BONN, at: KOELN.at, label: "Köln" } })];
    expect([other, none, same].map(starred)).toEqual([true, true, false]);
    await other.fire("place-mine");
    expect([other.kept(), other.recent()?.[0], other.pill(), other.el("place-kept").hidden, starred(other)]).toEqual([{ ...BONN, at: KOELN.at, label: "Köln" }, { at: KOELN.at, label: "Köln", m: MONTH, k: "place", p: "koeln" }, ["Köln", WORDS.chosen, "/de?at=ags:05315000"], false, false]);
    expect([other.asks, other.jumps]).toEqual([[], []]);
    const first = await visit(PAGE);
    await first.fire("place-mine");
    expect([first.el("place-kept").hidden, starred(first)]).toEqual([false, false]);
    const nameless = async (html: (h: string) => string): Promise<unknown> => {
      const v = await visit({ ...PAGE, server: { source: "page", at: KOELN.at, label: null }, html });
      await v.fire("place-mine");
      return v.kept();
    };
    expect([await nameless((h) => h), await nameless((h) => h.replace('id="place-pill-label"', 'id="no-label"'))]).toEqual([{ ...BONN, at: KOELN.at, label: "Vom Server" }, { ...BONN, at: KOELN.at, label: "" }]);
  });

  it("is not offered for a guess, a kept place or a road's, and one left standing writes nothing", async () => {
    const pages = [await visit({ server: GUESS }), await visit({ server: GUESS, kept: BONN }), await visit({ ...ROAD, permission: "granted", position: exact(51.31, 9.4875) }), await visit({ server: { source: "page", at: null, label: null } })];
    expect(pages.map(starred)).toEqual([false, false, false, false]);
    for (const v of pages) {
      v.el("place-mine").hidden = false;
      const writes = v.writes.length;
      await v.fire("place-mine");
      expect([v.writes.length, starred(v)]).toEqual([writes, false]);
    }
  });

  it("overtakes a position still on its way", async () => {
    const v = await visit(PAGE);
    await v.fire("place-geo");
    await v.fire("place-mine");
    v.positions[0]!.ok(exact(50, 7));
    await v.settle();
    expect([v.asks, v.kept()]).toEqual([[], expect.objectContaining({ at: KOELN.at })]);
  });

  it("knows the object a kept position was found at on that object's page alone", async () => {
    const at = { at: "pt:51.31,9.4875", label: "Kassel Hbf", how: "browser", m: MONTH, k: "station", p: "kassel-hbf" };
    const [here, elsewhere, chosen] = [await visit({ ...HEADER, path: "/de/station/kassel-hbf", kept: at }), await visit({ ...HEADER, kept: at }), await visit({ ...HEADER, path: "/de/station/kassel-hbf", kept: { ...at, how: "manual" } })];
    expect([here, elsewhere, chosen].map(starred)).toEqual([true, false, false]);
    // another place shown there is not that object
    await here.fire(null, "vf:filled", { detail: { id: "place-cards", label: "Kassel", key: "ags:06611000" } });
    expect(starred(here)).toBe(false);
    await here.fire(null, "vf:filled", { detail: { id: "place-cards", label: "Kassel Hbf", key: at.at } });
    await here.fire("place-mine");
    expect(here.recent()).toEqual([{ at: at.at, label: "Kassel Hbf", m: MONTH, k: "station", p: "kassel-hbf" }]);
  });
});

describe("what the device keeps", () => {
  it("'forget' takes the choice and the recent places, and says so; the page stays", async () => {
    for (const id of ["place-forget", "place-kept-forget"]) {
      const v = await visit({ kept: BONN, recent: [{ at: "slug:bonn", label: "Bonn", m: MONTH }] });
      await v.fire(id);
      expect([v.kept(), v.recent(), v.el("place-kept").hidden, v.text("place-live"), v.text("place-chips-l"), v.places().length], id).toEqual([null, null, true, WORDS.germany, "Beliebt", 1]);
    }
    const page = await visit({ ...PAGE, kept: { ...BONN, at: KOELN.at } });
    await page.fire("place-forget");
    expect(page.el("place-mine").hidden).toBe(false);
  });

  it("a visit ends what nobody used for a year, stamps what has no month, and writes nothing else", async () => {
    const old = MONTH - 12;
    const v = await visit({ kept: { ...BONN, m: old }, recent: [{ at: "plz:34121", label: "alt", m: old }, { at: "plz:34123", label: "neu" }, null], stored: { "viafrei.place.asked": "1" } });
    expect([v.kept(), v.asks, v.recent(), v.writes]).toEqual([null, [], [{ at: "plz:34123", label: "neu", m: MONTH }, null], ["del viafrei.place.asked", "del viafrei.place", "set viafrei.place.recent"]]);
    const gone = await visit({ recent: [{ at: "plz:34121", label: "alt", m: old }] });
    expect(gone.writes).toEqual(["del viafrei.place.recent"]);
    const auto = await visit({ kept: { ...BONN, how: "auto" } });
    expect([auto.kept(), auto.writes]).toEqual([null, ["del viafrei.place"]]);
    const fresh = await visit({ kept: BONN, recent: [{ at: "plz:34123", label: "neu", m: MONTH - 11 }] });
    expect(fresh.writes).toEqual([]);
    const lastMonth = await visit({ kept: { ...BONN, m: MONTH - 1 } });
    expect([lastMonth.kept(), lastMonth.writes]).toEqual([BONN, ["set viafrei.place"]]);
    const unstamped = await visit({ ...PAGE, kept: { at: BONN.at, label: "Bonn", how: "manual" } });
    expect(unstamped.kept()).toEqual(BONN);
  });

  it("what is stored in another shape is nothing, and shows no place", async () => {
    const v = await visit({ server: GUESS, kept: { at: "Bonn", label: "Bonn", how: "manual" }, recent: { at: "plz:34123" } });
    expect([v.asks, v.text("place-chips-l"), v.el("place-kept").hidden]).toEqual([[], "Beliebt", true]);
  });
});

describe("the suggestions", () => {
  const LIST = '<div class="place-suggest"><a class="place-opt" href="?at=plz:34121">34121</a><a class="place-opt" href="?at=plz:34123">34123</a></div>';
  const suggesting = (...answers: readonly (Reply | Promise<Reply>)[]): Promise<Visit> => visit({ reply: (_, n) => answers[Math.min(n, answers.length - 1)]! });
  const listed = (v: Visit): number => v.el("place-hresults").querySelectorAll("a.place-opt").length;
  /** Types each text and lets the field rest. */
  const search = async (v: Visit, ...texts: readonly string[]): Promise<void> => {
    for (const text of texts) {
      await v.type(text);
      await v.pass(v.config.suggestMs);
    }
  };

  it("are asked for once the field has rested, for what it says then", async () => {
    const v = await suggesting({ body: LIST });
    await v.type("kas");
    await v.type(" kassel ");
    expect(await v.pass(v.config.suggestMs)).toBe(1);
    expect(v.asks).toEqual([{ url: "/fragment/suggest", body: { q: "kassel", lang: "de" } }]);
    expect([listed(v), v.text("place-hstatus"), v.told("vf:suggested"), v.text("place-live")]).toEqual([2, WORDS.found.replace("{n}", "2"), [{ n: 2 }], ""]);
    // the same text again is no new question
    await search(v, "kassel");
    expect(v.asks).toHaveLength(1);
  });

  it("close with a field of less than two letters, and are asked for anew after it", async () => {
    const v = await suggesting({ body: LIST });
    for (const text of ["ka", " k ", "ka"]) {
      await search(v, text);
      expect([listed(v), v.text("place-hstatus") !== ""], text).toEqual(text === "ka" ? [2, true] : [0, false]);
    }
    await search(v, "x".repeat(81));
    expect(v.asks).toHaveLength(2);
  });

  it("that come late, fail, or are no list of ours show nothing of themselves", async () => {
    const answer = held<Reply>();
    const late = await suggesting(answer.given, { body: LIST });
    await search(late, "kas", "kass");
    await answer.give({ body: '<div class="place-suggest"></div>' });
    expect([listed(late), late.told("vf:suggested")]).toEqual([2, [{ n: 2 }]]);
    for (const wrong of [{ body: '<p><a class="place-opt" href="#">x</a></p>' }, { status: 503, body: LIST }]) {
      const v = await suggesting({ body: LIST }, wrong);
      await search(v, "kas", "kass");
      expect([listed(v), v.text("place-hstatus"), v.told("vf:suggested")]).toEqual([0, "", [{ n: 2 }, { n: 0 }]]);
    }
    const broken = await suggesting({ body: LIST }, "none");
    await search(broken, "kas", "kass");
    expect([listed(broken), broken.told("vf:suggested")]).toEqual([2, [{ n: 2 }]]);
  });
});

describe("the values behind it", () => {
  it("Germany goes back to a place without any name as one, never by another place's", () => {
    const s = { ...stateOf(GUESS, "", false), shown_: "ags:05314000", source_: "manual" };
    expect(backAfter(s, null)).toEqual({ at: "ags:05314000", how: "manual", label: "" });
    expect(backAfter(s, { at: "ags:05314000", label: "Bonn", how: "manual" })?.label).toBe("Bonn");
  });

  it("on a motorway page the place's name is the place's, without the road the pill names before it", async () => {
    const v = await visit({ ...ROAD, server: { source: "chosen", at: "ags:06611000", label: "Kassel" }, html: (h) => ROAD.html(h).replace("Vom Server", "A7 · Kassel") });
    await v.fire("place-scope-de");
    expect((v.kept() as { back: unknown }).back).toEqual({ at: "ags:06611000", label: "Kassel", how: "manual" });
  });

  it("a page's name is at most ninety letters long, and a key names its page where the answer named none", () => {
    expect([pageOf("de", "station", "a".repeat(90)) !== null, pageOf("de", "station", "a".repeat(91))]).toEqual([true, null]);
    expect([placeHref("de", false, "/de", "slug:bonn", null), placeHref("de", false, "/de", null, null)]).toEqual(["/de/place/bonn", "/de"]);
  });

  it("of an address's charging filter no more than sixty-four pairs go along", () => {
    const pairs = Array.from({ length: 65 }, () => "ev_kw=hpc");
    expect([chargingIn(`?${pairs.join("&")}`).split("&").length, chargingIn(`?${pairs.slice(1).join("&")}`).split("&").length]).toEqual([64, 64]);
  });

  it("an answer lies outside Germany when it says so, near the border or far", () => {
    const says = (where: string | null): string | null => outsideIn({ headers: { get: () => where } });
    expect([says("far"), says("border"), says("inside"), says(null)]).toEqual(["far", "border", null, null]);
  });

  it("a road's layers go along when it has some", () => {
    const ask = { at_: "pt:50,6", signed_: undefined, how_: "manual", charging_: "", own_: true, radius_: 25 };
    expect(JSON.parse(askBody("de", { road: "A7", r: 10, l: null }, ask))).not.toHaveProperty("l");
  });
});

describe("a page that lacks a part of the bar", () => {
  const without = (id: string) => (h: string): string => h.replace(`id="${id}"`, `id="no-${id}"`);

  it("without a pill has no island; without any other part it does the rest", async () => {
    const none = await visit({ server: GUESS, kept: BONN, html: without("place-pill") });
    expect([none.asks, none.el("place-slot").getAttribute("data-pending")]).toEqual([[], null]);
    for (const id of ["place-bar", "place-recent", "place-chips-l", "place-hq", "place-hresults", "place-hstatus", "place-mine", "place-kept", "place-live", "place-geo-msg", "place-kept-forget", "place-pill-label", "place-pill-how", "place-forget", "place-scope-de"]) {
      const v = await visit({ server: GUESS, kept: BONN, html: without(id) });
      expect([v.places(), v.el("place-slot").innerHTML.includes("place-cards")], id).toEqual([[BONN.at], true]);
    }
    const list = await visit({ html: without("place-hresults") });
    await list.type("kassel");
    expect(await list.pass(list.config.suggestMs)).toBe(0);
    const chips = await visit({ html: without("place-recent") });
    await chips.fire("pick");
    expect([chips.kept(), chips.places()]).toEqual([expect.objectContaining({ at: BONN.at }), [BONN.at]]);
    // without a slot it is the header's
    const slot = await visit({ kept: BONN, html: without("place-slot") });
    expect([slot.asks, slot.text("place-pill-label")]).toEqual([[], "Bonn"]);
  });
});
