/**
 * The parts of an object's page that were not ready in time, filled from the page itself (`src/lib/card-refresh/fill.ts`):
 * run on the shipped script and on its modules.
 */
import { describe, expect, it } from "vitest";
import { RETRY_WAITS_MS } from "../src/lib/fragment-retry.js";
import { FORMS, openPage, type Page } from "./script-page.js";

const PATH = "/de/station/koeln-hbf";
const loading = (id: string): string => `<section id="${id}" class="stpart stpart--loading"><p>Fehler</p><p hidden="">lädt</p></section>`;
const live = (name: string): string => `<section id="station-live" class="stpart">${name}</section>`;
const station = (inner: string): string => `<section id="station" class="stpart"><h2>Köln Hbf</h2>${inner}</section>`;
const CARDS = '<section id="place-cards" class="stpart"><article class="pcard" id="pcard-stations" data-card="/fragment/card?station=x&amp;card=near" data-refresh="60"></article></section>';
const SECONDS = RETRY_WAITS_MS.map((ms) => ms / 1000);
const TOTAL = SECONDS.reduce((a, b) => a + b, 0);

describe.each(FORMS)("a part still loading (%s)", (form) => {
  const open = (html: string, answers: readonly string[], o: Partial<Parameters<typeof openPage>[1]> = {}): Promise<Page> =>
    openPage(form, { html, path: PATH, search: "?mode=bus", answer: (ask, n) => (ask.url.startsWith("/fragment/") ? { status: 304 } : { body: answers[Math.min(n, answers.length - 1)]! }), ...o });
  const sentences = (p: Page, id: string) => p.document.querySelectorAll(`#${id} > p`).map((s) => [s.hidden, s.getAttribute("role")]);

  it("says that it loads; the page itself is asked again after the first wait, marked as no visit", async () => {
    const p = await open(loading("station"), [station(live("neu"))]);
    expect(sentences(p, "station")).toEqual([[true, null], [false, "status"]]);
    expect(p.asks).toEqual([]);
    await p.wait(SECONDS[0]!);
    expect(p.asks).toEqual([{ at: SECONDS[0], url: `${PATH}?mode=bus`, headers: { accept: "text/html", "x-vf-fill": "1" }, body: "" }]);
    expect(p.el("#station h2").textContent).toBe("Köln Hbf");
    expect(p.told("vf:swapped")).toHaveLength(1);
    // filled: nothing more is asked
    await p.wait(TOTAL);
    expect(p.asks).toHaveLength(1);
  });

  it("each part comes as it is ready; a live part already there is kept inside the static part, and the new cards are refreshed", async () => {
    const p = await open(loading("station") + live("schon da") + loading("place-cards"), [loading("station") + CARDS, station(live("neu")) + CARDS]);
    await p.wait(SECONDS[0]!);
    expect(p.document.querySelectorAll(".stpart--loading").map((e) => e.id)).toEqual(["station"]);
    await p.wait(SECONDS[1]!);
    expect(p.document.querySelectorAll(".stpart--loading")).toEqual([]);
    expect(p.document.querySelectorAll("#station-live").map((e) => [e.textContent, e.parentElement?.id])).toEqual([["schon da", "station"]]);
    await p.wait(60);
    expect(p.urls().filter((u) => u.startsWith("/fragment/"))).toEqual(["/fragment/card?station=x&card=near"]);
  });

  it("a live part still loading is replaced with the static part around it, which may come without one", async () => {
    const p = await open(loading("station") + live("schon da"), [station("")]);
    await p.wait(SECONDS[0]!);
    expect(p.document.querySelectorAll("#station-live")).toHaveLength(1);
    const q = await open(`<section id="station" class="stpart stpart--loading">${loading("station-live")}</section>`, [station(live("neu"))]);
    await q.wait(SECONDS[0]!);
    expect(q.document.querySelectorAll("#station-live").map((e) => e.textContent)).toEqual(["neu"]);
  });

  it.each([["still loading", {}], ["an error", { answer: () => ({ status: 503, body: station("") }) }], ["a browser that cannot read a page", { without: ["DOMParser"] as const }]])("after the last try it says its error sentence: %s", async (_name, o) => {
    const p = await open(loading("station"), [loading("station")], o);
    await p.wait(TOTAL);
    expect(p.times()).toHaveLength(SECONDS.length);
    expect(sentences(p, "station")).toEqual([[false, "status"], [true, null]]);
    expect(p.el("#station").className).toBe("stpart is-error");
    expect(p.told("vf:swapped")).toEqual([]);
  });

  it("a block without its two sentences is still marked as failed", async () => {
    const p = await open('<section id="station" class="stpart--loading"><p>Fehler</p></section>', [""]);
    await p.wait(TOTAL);
    expect([p.el("#station").className, sentences(p, "station")]).toEqual(["is-error", [[false, null]]]);
  });

  it("a page with the around block has its cards filled; another page's loading block is its own script's", async () => {
    const p = await open(`<div id="vf-around"></div>${loading("place-cards")}`, [CARDS]);
    await p.wait(SECONDS[0]!);
    expect(p.document.querySelectorAll("#place-cards article")).toHaveLength(1);
    const q = await open(loading("place-cards"), [CARDS]);
    await q.wait(TOTAL);
    expect([q.asks, sentences(q, "place-cards")]).toEqual([[], [[false, null], [true, null]]]);
  });
});
