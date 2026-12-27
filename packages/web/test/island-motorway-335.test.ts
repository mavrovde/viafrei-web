/**
 * The place island on a motorway page (#890, `src/location/island/motorway.ts`): the main block that follows the radius
 * around the visitor's own position, and the page's own block put back. And where the place bar's links lead. Run on the
 * shipped script and on its modules.
 */
import { describe, expect, it } from "vitest";
import type { IslandConfig } from "../src/location/island/config.js";
import { islandLabels } from "../src/location/labels.js";
import { FORMS, openIsland, type Answer, type Page } from "./script-page.js";

const AT = { latitude: 51.31, longitude: 9.4875, accuracy: 20 };
const bar = (scope: string): string =>
  `<a id="place-pill" href="/de"><b id="place-pill-label"></b><i id="place-pill-how"></i></a><div id="place-bar"><a id="place-scope-de" href="${scope}"></a><a class="place-opt" id="wahl" href="?at=ags:05315000"><b>Köln</b></a></div><p id="place-live"></p><p id="place-geo-msg" hidden=""></p><p id="place-kept" hidden=""></p>`;
const OWN = '<h2>Ganze A7</h2><b id="j1"></b><b id="j2"></b><p class="motorway__fuelout">1,79 Euro</p><button id="knopf"></button>';
const PAGE = `${bar("/de/autobahn/a7?scope=de")}<p><a class="mw-in" id="l1" href="#j1">1</a><a class="mw-in" id="l2" href="#j2">2</a><a class="mw-in" id="l3" href="/de/autobahn/a3">A3</a></p><div id="place-slot"></div><div id="motorway-main">${OWN}</div>`;
/** The answer of the around block: with the main block of the radius's stretch, or for one that holds no junction. */
const around = (main: string | null): Answer => ({
  headers: { "place-key": "pt:51.31,9.4875", "place-label": "Kassel" },
  body: `<section class="mwa" id="motorway-around"${main === null ? ' data-mw-whole=""' : ""}></section>${main === null ? "" : `<template id="mw-main-next">${main}</template>`}`,
});
const STRETCH = '<h2>25 km</h2><b id="j1"></b><p class="motorway__fuelout">1,65 Euro</p>';
const NONE: IslandConfig["server"] = { source: "none", at: null, label: null };
const config = (o: Partial<IslandConfig> = {}): IslandConfig => ({ lang: "de", server: NONE, labels: islandLabels("de"), around: { road: "A7", r: 25 }, ...o });

describe.each(FORMS)("the main block of a motorway page (%s)", (form) => {
  const open = (answers: readonly Answer[], html = PAGE, c = config()): Promise<Page> =>
    openIsland(form, { html, path: "/de/autobahn/a7", position: AT, answer: (_, n) => answers[Math.min(n, answers.length - 1)]! }, c);
  const title = (p: Page): string => p.el("#motorway-main h2").textContent;
  const links = (p: Page): (string | null)[] => ["#l1", "#l2", "#l3"].map((s) => p.el(s).getAttribute("href"));
  const radius = (p: Page, r: number): Promise<boolean> => p.fire(null, "vf:radius", { detail: { r } });

  it("the radius's block takes its place without its template, no price in it, and a link whose row is gone is none", async () => {
    const p = await open([around(STRETCH)]);
    expect([title(p), p.document.getElementById("mw-main-next")]).toEqual(["25 km", null]);
    expect(p.el("#motorway-main .motorway__fuelout").textContent).toBe("");
    expect(links(p)).toEqual(["#j1", null, "/de/autobahn/a3"]);
    expect([p.told("vf:main").length, p.told("vf:pos")]).toEqual([1, [{ on: false }, { on: true }]]);
  });

  it("a radius that holds no junction shows the page's own block again, its links back and no price a click loaded long ago", async () => {
    const p = await open([around(STRETCH), around(null)]);
    await radius(p, 5);
    expect(p.asks.map((a) => (JSON.parse(a.body) as { r: number }).r)).toEqual([25, 5]);
    expect([title(p), links(p)]).toEqual(["Ganze A7", ["#j1", "#j2", "/de/autobahn/a3"]]);
    expect(p.el("#motorway-main .motorway__fuelout").textContent).toBe("");
    // it is there already: another such radius swaps nothing
    await radius(p, 10);
    expect(p.told("vf:main")).toHaveLength(2);
  });

  it("a place chosen by hand is no position of one's own: the page's own block again, the radius off", async () => {
    const p = await open([around(STRETCH), around(STRETCH)]);
    await p.fire("#wahl b", "click");
    expect([title(p), p.told("vf:pos").at(-1)]).toEqual(["Ganze A7", { on: false }]);
  });

  it("all of Germany puts the page's own block back", async () => {
    const p = await open([around(STRETCH)]);
    await p.fire("#place-scope-de", "click");
    expect([title(p), p.told("vf:pos").at(-1)]).toEqual(["Ganze A7", { on: false }]);
  });

  it("an ask of the page's own never pulls the block from under the visitor's focus; one of theirs does", async () => {
    // a kept area is the one the server showed: its radius's block is asked for once the island has settled
    const c = config({ around: { road: "A7", r: 25, follow: true }, server: { source: "ip", at: "pt:51.31,9.4875", label: "Kassel" } });
    const late: ((a: Answer) => void)[] = [];
    const p = await openIsland(form, { html: PAGE, path: "/de/autobahn/a7", position: AT, answer: () => new Promise<Answer>((land) => late.push(land)) }, c);
    expect(p.asks).toHaveLength(1);
    p.el("#knopf").focus();
    late[0]!(around(STRETCH));
    await p.wait(0);
    expect([title(p), p.document.activeElement.id]).toEqual(["Ganze A7", "knopf"]);
    await radius(p, 5);
    late[1]!(around(STRETCH));
    await p.wait(0);
    expect(title(p)).toBe("25 km");
  });

  it("an ask of the page's own swaps the block when the visitor's focus is not in it", async () => {
    const c = config({ around: { road: "A7", r: 25, follow: true }, server: { source: "ip", at: "pt:51.31,9.4875", label: "Kassel" } });
    const p = await openIsland(form, { html: PAGE, path: "/de/autobahn/a7", position: AT, answer: () => around(STRETCH) }, c);
    expect([p.asks.length, title(p)]).toEqual([1, "25 km"]);
  });

  it("a page whose main block is not there yet: the cards come, nothing else is touched", async () => {
    const p = await open([around(STRETCH)], PAGE.replace('id="motorway-main"', 'id="spaeter"'));
    expect([p.el("#spaeter h2").textContent, p.told("vf:main"), links(p)]).toEqual(["Ganze A7", [], ["#j1", "#j2", "/de/autobahn/a3"]]);
    expect(p.el("#motorway-around")).toBeDefined();
  });
});

describe.each(FORMS)("the place bar and its cards (%s)", (form) => {
  const HOME = `${bar("/de?scope=de")}<div id="place-slot"></div>`;
  const cards: Answer = { headers: { "place-key": "ags:05315000", "place-label": "x" }, body: '<section class="place" id="place-cards"></section>' };
  const home = (o: Partial<Parameters<typeof openIsland>[1]> = {}): Promise<Page> => openIsland(form, { html: HOME, path: "/de", answer: () => cards, ...o }, { lang: "de", server: NONE, labels: islandLabels("de") });

  it("new cards fade in, unless the visitor asked for less motion", async () => {
    for (const motion of [true, false]) {
      const p = await home({ motion });
      await p.fire("#wahl b", "click");
      expect(p.el("#place-slot").classList.contains("is-new")).toBe(motion);
    }
  });

  it("a suggestion picked closes the list it stood in; a place chosen elsewhere leaves the list", async () => {
    const list = '<div id="place-hresults"><a class="place-opt" id="treffer" href="?at=ags:05111000"><b>Düsseldorf</b></a></div><p id="place-hstatus">1 Treffer</p>';
    const p = await home({ html: HOME.replace("</div>", `${list}</div>`) });
    await p.fire("#wahl b", "click");
    expect([p.el("#place-hresults").children.length, p.el("#place-hstatus").textContent]).toEqual([1, "1 Treffer"]);
    await p.fire("#treffer b", "click");
    expect([p.el("#place-hresults").children.length, p.el("#place-hstatus").textContent]).toEqual([0, ""]);
    expect(p.asks.map((a) => (JSON.parse(a.body) as { at: string }).at)).toEqual(["ags:05315000", "ags:05111000"]);
  });

  it("a kept choice that cannot be read is no choice: the page stays as the server sent it", async () => {
    const p = await home({ stored: { "viafrei.place": "{kaputt" } });
    expect([p.asks, p.el("#place-kept").hidden]).toEqual([[], true]);
  });
});

describe.each(FORMS)("the place bar's links (%s)", (form) => {
  /** The pill's link after "Ganz Deutschland" (the page itself) and after a place without a page of its own. */
  const hrefs = async (scope: string): Promise<(string | null)[]> => {
    const p = await openIsland(form, { html: `${bar(scope)}<div id="place-slot"></div>`, path: "/de", answer: () => ({ headers: { "place-key": "ags:05315000", "place-label": "x" }, body: '<section class="place" id="place-cards"></section>' }) }, { lang: "de", server: NONE, labels: islandLabels("de") });
    await p.fire("#wahl b", "click");
    const place = p.el("#place-pill").getAttribute("href");
    await p.fire("#place-scope-de", "click");
    return [place, p.el("#place-pill").getAttribute("href")];
  };

  it("lead to the page the bar stands on, or to the language's home when it names none", async () => {
    expect(await hrefs("/de/news?scope=de")).toEqual(["/de/news?at=ags:05315000", "/de/news"]);
    expect(await hrefs("?scope=de")).toEqual(["/de?at=ags:05315000", "/de"]);
  });

  it("never leave this site, whatever the bar's own link says", async () => {
    for (const scope of ["//boese.example/x", "https://boese.example/x", "/\\boese.example/x", "\\\\boese.example", "javascript:alert(1)"])
      for (const href of await hrefs(`${scope}?scope=de`)) expect(new URL(href!, "https://viafrei.de/de/news").origin, `${scope}: ${href!}`).toBe("https://viafrei.de");
  });
});
