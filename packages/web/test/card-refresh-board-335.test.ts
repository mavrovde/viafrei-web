/**
 * The station board's choices applied in place (`src/lib/card-refresh/board.ts`, `tabs.ts`): the form, a suggested name,
 * a line of "Linien hier", the reset and the two tabs. Run on the shipped script and on its modules.
 */
import { describe, expect, it } from "vitest";
import { FORMS, openPage, type Page } from "./script-page.js";

const PATH = "/de/station/koeln-hbf";
const CARD = "/fragment/card?station=koeln-hbf&card=board&lang=de";
const HERE = "#pcard-station-board";
const tab = (side: string, chosen: string): string =>
  `<button role="tab" id="board-tab-${side}" aria-controls="panel-${side}" aria-selected="${String(side === chosen)}"></button>`;
const board = (o: { side?: string; count?: string; form?: boolean; url?: string } = {}): string =>
  `<article class="pcard" id="pcard-station-board" data-card="${o.url ?? CARD.replaceAll("&", "&amp;")}" data-updated="Tafel aktualisiert">${
    o.form === false
      ? ""
      : `<form class="stlive__filter"><input type="hidden" name="side" value=""><input type="radio" name="mode" value="" checked=""><input type="radio" name="mode" value="bus"><select name="platform"><option value=""></option><option value="4"></option></select><input type="search" name="to" value=""><div class="sheet__results"><a id="vorschlag" href="${PATH}?to=Bonn+Hbf${HERE}"><b>Bonn</b></a></div><input type="checkbox" name="issues" value="1"></form>`
  }<a id="zurueck" href="${PATH}${HERE}">zurück</a>${o.count === undefined ? "" : `<p class="stlive__count">${o.count}</p>`}<div class="stlive__tabs" role="tablist" hidden="">${tab("dep", o.side ?? "dep")}${tab("arr", o.side ?? "dep")}</div><div id="panel-dep"></div><div id="panel-arr"></div></article>`;
const PAGE = `<section id="station-live"><p class="stlive__lines"><a id="u1" href="${PATH}?line=U1${HERE}"><b>U1</b></a><a id="s6" aria-current="true" href="${PATH}?line=S%206${HERE}">S6</a><a id="fremd" href="/de/news">x</a></p>${board()}</section>`;

describe.each(FORMS)("the board's choices (%s)", (form) => {
  const open = (o: Partial<Parameters<typeof openPage>[1]> = {}): Promise<Page> => openPage(form, { html: PAGE, path: PATH, answer: () => ({ body: board({ count: "7 Fahrten" }) }), ...o });
  const modes = (p: Page) => p.document.querySelectorAll("form [name=mode]");
  /** Chooses the second mode, as the visitor does: the control has the focus. */
  const chooseBus = async (p: Page): Promise<boolean> => {
    modes(p)[1]!.focus();
    modes(p)[1]!.checked = true;
    return p.fire(modes(p)[1]!, "change");
  };

  it("a mode: the board alone is asked under it, the address follows, the focus stays on the mode, the count is read out", async () => {
    const p = await open({ search: "?topics=a&mode=tram", hash: "#h" });
    expect(await chooseBus(p)).toBe(true);
    expect(p.urls()).toEqual([`${CARD}&mode=bus`]);
    expect(p.address()).toBe(`${PATH}?topics=a&mode=bus#h`);
    expect(p.document.activeElement).toBe(modes(p)[1]);
    await p.wait(1);
    expect(p.said()).toBe("7 Fahrten");
    // a filter's ask is no refresh to be counted
    expect(p.told("vf:card-refresh")).toEqual([]);
  });

  it("a platform: back to the same select; without a count the update is read out", async () => {
    const p = await open({ answer: () => ({ body: board() }) });
    const select = p.el("select");
    select.focus();
    select.value = "4";
    await p.fire(select, "change");
    expect(p.urls()).toEqual([`${CARD}&platform=4`]);
    expect(p.document.activeElement).toBe(p.el("select"));
    await p.wait(1);
    expect(p.said()).toBe("Tafel aktualisiert");
  });

  it("the name applies on Enter, never on leaving the box, and the focus goes back to the box", async () => {
    const p = await open();
    p.el("[name=to]").value = "  Köln Süd ";
    expect(await p.fire("[name=to]", "change")).toBe(false);
    expect(p.urls()).toEqual([]);
    expect(await p.fire("form", "submit")).toBe(true);
    expect(p.urls()).toEqual([`${CARD}&to=K%C3%B6ln%20S%C3%BCd`]);
    expect(p.document.activeElement).toBe(p.el("[name=to]"));
  });

  it("a suggested name applies its link and leaves the visitor in the box", async () => {
    const p = await open();
    expect(await p.fire("#vorschlag b", "click")).toBe(true);
    expect([p.urls(), p.address()]).toEqual([[`${CARD}&to=Bonn%20Hbf`], `${PATH}?to=Bonn%20Hbf`]);
    expect(p.document.activeElement).toBe(p.el("[name=to]"));
  });

  it("a line above the board becomes the current one and keeps the focus", async () => {
    const p = await open();
    await p.fire("#u1 b", "click");
    expect(p.urls()).toEqual([`${CARD}&line=U1`]);
    expect(p.document.querySelectorAll(".stlive__lines a").map((a) => a.getAttribute("aria-current"))).toEqual(["true", null, null]);
    expect(p.document.activeElement).toBe(p.el("#u1"));
  });

  it("the reset empties the choices; the focus goes to the same link, or to the first field when it is gone", async () => {
    const p = await open({ search: "?mode=bus&to=x&access=1" });
    await p.fire("#zurueck", "click");
    expect([p.urls(), p.address()]).toEqual([[CARD], `${PATH}?access=1`]);
    expect(p.document.activeElement).toBe(p.el("#zurueck"));
    const q = await open({ answer: () => ({ body: board().replace(/<a id="zurueck".*?<\/a>/u, "") }) });
    await q.fire("#zurueck", "click");
    expect(q.document.activeElement).toBe(q.el("form input"));
  });

  it("a link elsewhere and a click with a key or another button are the browser's", async () => {
    const p = await open();
    expect(await p.fire("#fremd", "click")).toBe(false);
    for (const init of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }]) expect(await p.fire("#u1", "click", init), JSON.stringify(init)).toBe(false);
    expect(await p.fire(null, "click")).toBe(false);
    expect([p.urls(), p.address()]).toEqual([[], PATH]);
  });

  it("where it cannot apply in place the form is sent and the link followed", async () => {
    for (const without of [["replaceState"], ["FormData"]] as const) {
      const p = await open({ without });
      expect(await chooseBus(p)).toBe(false);
      expect(p.el("form").sent).toEqual(["requestSubmit"]);
      expect(await p.fire("#u1", "click")).toBe(false);
      expect(await p.fire("form", "submit")).toBe(false);
      expect(p.urls()).toEqual([]);
    }
    const p = await open({ html: PAGE.replace(/data-card="[^"]*"/u, "") });
    p.el("form").requestSubmit = undefined;
    await chooseBus(p);
    expect([p.el("form").sent, p.urls()]).toEqual([["submit"], []]);
  });

  describe("the tabs", () => {
    const panels = (p: Page): boolean[] => ["#panel-dep", "#panel-arr"].map((s) => !p.el(s).hidden);
    const chosen = (p: Page): string[] => p.document.querySelectorAll("[role=tab]").filter((t) => t.getAttribute("aria-selected") === "true" && t.tabIndex === 0).map((t) => t.id);

    it("are shown with the script, the panel not chosen hidden; without a chosen one the first is", async () => {
      const p = await open();
      expect([p.el(".stlive__tabs").hidden, panels(p), chosen(p)]).toEqual([false, [true, false], ["board-tab-dep"]]);
      const q = await open({ html: PAGE.replaceAll('aria-selected="true"', 'aria-selected="false"') });
      expect([panels(q), chosen(q)]).toEqual([[true, false], ["board-tab-dep"]]);
    });

    it("a click chooses the arrivals: asked under that side, the name dropped, the focus on the tab of the fresh board", async () => {
      const p = await open({ search: "?to=Bonn&mode=bus", answer: () => ({ body: board({ side: "arr" }) }) });
      p.el("[name=to]").value = "Bonn";
      modes(p)[1]!.checked = true;
      await p.fire("#board-tab-arr", "click");
      expect([p.urls(), p.address()]).toEqual([[`${CARD}&mode=bus&side=arr`], `${PATH}?mode=bus&side=arr`]);
      expect([panels(p), chosen(p), p.el(".stlive__tabs").hidden]).toEqual([[false, true], ["board-tab-arr"], false]);
      expect(p.document.activeElement).toBe(p.el("#board-tab-arr"));
      // the chosen one again, or a click beside the tabs: nothing
      await p.fire("#board-tab-arr", "click");
      await p.fire(".stlive__tabs", "click");
      expect(p.urls()).toHaveLength(1);
      // back: no side in the address
      await p.fire("#board-tab-dep", "click");
      expect(p.urls()[1]).toBe(CARD);
    });

    it("the arrow keys, Home and End choose from the tab that has the focus; other keys stay the page's", async () => {
      const p = await open({ answer: () => ({ status: 304 }) });
      expect(await p.fire("#board-tab-dep", "keydown", { key: "ArrowRight" })).toBe(false);
      p.el("#board-tab-dep").focus();
      expect(await p.fire("#board-tab-dep", "keydown", { key: "Enter" })).toBe(false);
      for (const [key, side] of [["ArrowRight", "arr"], ["ArrowRight", "dep"], ["ArrowLeft", "arr"], ["Home", "dep"], ["End", "arr"]] as const) {
        expect(await p.fire(p.document.activeElement, "keydown", { key }), key).toBe(true);
        expect([chosen(p), p.document.activeElement.id], key).toEqual([[`board-tab-${side}`], `board-tab-${side}`]);
      }
    });

    it("without the filter's form the side alone is asked; where nothing applies in place the tab still changes the panel", async () => {
      const p = await open({ html: `<section id="station-live">${board({ form: false })}</section>` });
      await p.fire("#board-tab-arr", "click");
      expect(p.urls()).toEqual([`${CARD}&side=arr`]);
      const q = await open({ without: ["replaceState"] });
      await q.fire("#board-tab-arr", "click");
      expect([panels(q), q.urls()]).toEqual([[false, true], []]);
    });
  });
});
