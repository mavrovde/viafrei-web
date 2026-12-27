/**
 * The refresh of a card (`src/lib/card-refresh/`): what it decides, as values, and the script run on one card with
 * a stepped clock, as shipped and as its modules: when it asks, what it sends, and what each kind of answer does.
 */
import { describe, expect, it } from "vitest";
import { stationLiveChoice } from "../src/features/station/choice.js";
import { askOf, BOARD_KEYS, boardCardOf, cadenceOf, isOwnBoard, pairsOf, tabAfter, waitOf, withBoard, withCharging } from "../src/lib/card-refresh/rules.js";
import { FORMS, openPage, type Answer, type Ask, type Page } from "./script-page.js";
import type { SmallElement } from "./small-dom.js";

const CARD = "/fragment/card?place=koeln&card=charging&lang=de";
const BOARD = "/de/station/koeln-hbf";

describe("when a card is asked", () => {
  it("its own cadence, doubled once per failure; none without one", () => {
    expect([cadenceOf("60"), cadenceOf("0"), cadenceOf("-5"), cadenceOf(null), cadenceOf("bald")]).toEqual([60_000, 0, 0, 0, 0]);
    expect([0, 1, 2, 3].map((fails) => waitOf(60_000, fails))).toEqual([60_000, 120_000, 240_000, 480_000]);
  });
});

describe("the addresses", () => {
  it("a card is asked with the pages it shows, the charging card alone with the address's filter", () => {
    const search = "?ev_kw=hpc&x=1&ev_op=a%3Cb&ev_bad=1&ev_free=<b>";
    expect(askOf(CARD, 1, false, search)).toBe(CARD);
    expect(askOf(CARD, 3, false, search)).toBe(`${CARD}&pages=3`);
    expect(askOf(CARD, 2, true, search)).toBe(`${CARD}&pages=2&ev_kw=hpc&ev_op=a%3Cb`);
    expect(askOf(CARD, 1, true, "")).toBe(CARD);
  });

  it("only a fragment of this origin is asked, whatever the card's address says", () => {
    for (const card of ["https://example.org/x?a=1", "//example.org/x?a=1", "javascript:alert(1)", ""]) expect(askOf(card, 2, true, "?ev_kw=ac"), card).toMatch(/^\/fragment\/[^?]*\?/);
  });

  it("the charging form's choices take the place of the ones the address had, everything else stays", () => {
    const form = new FormData();
    expect(withCharging("?topics=a&ev_kw=ac&ev_free=1", form)).toBe("?topics=a");
    expect(withCharging("?ev_kw=ac", form)).toBe("");
    for (const [k, v] of [["ev_term", "card"], ["ev_kw", "hpc"], ["ev_kw", "ac"], ["ev_free", "1"], ["ev_op", "a&b"]] as const) form.append(k, v);
    expect(withCharging("?topics=a&ev_kw=ac", form)).toBe("?topics=a&ev_op=a%26b&ev_kw=hpc,ac&ev_free=1&ev_term=card");
  });

  it("the board's choices replace its own keys in the address and in the card's address; empty and foreign ones are left out", () => {
    const pairs = [["to", "Köln Süd"], ["mode", ""], ["fremd", "1"], ["side", "arr"]] as const;
    expect(withBoard("?mode=rail&topics=a&%74o=x&%zz=1", pairs)).toBe("?topics=a&%zz=1&to=K%C3%B6ln%20S%C3%BCd&side=arr");
    expect(withBoard("?mode=rail", [])).toBe("");
    expect(boardCardOf("/fragment/card?station=x&card=board&time=30", pairs)).toBe("/fragment/card?station=x&card=board&to=K%C3%B6ln%20S%C3%BCd&side=arr");
    expect(boardCardOf("/fragment/card?station=x&time=30", [])).toBe("/fragment/card?station=x");
  });

  it("the board's keys are the choices the station page takes, its step-free view apart", () => {
    const taken = (time: string): string[] => [...new URLSearchParams(stationLiveChoice(new URLSearchParams(`side=arr&mode=bus&platform=4&to=Bonn&line=S6&${time}&issues=1&stepfree=1`))).keys()];
    expect(new Set([...taken("at=10:00"), ...taken("time=30")])).toEqual(new Set(BOARD_KEYS));
  });

  it("a link's choices are read off its query, one that does not decode is dropped", () => {
    expect(pairsOf(`${BOARD}?to=Bonn+Hbf&line=S%206&%zz=1&issues#pcard-station-board`)).toEqual([["to", "Bonn Hbf"], ["line", "S 6"], ["issues", ""]]);
    expect(pairsOf(`${BOARD}#a?b=c`)).toEqual([]);
    expect(pairsOf(BOARD)).toEqual([]);
  });

  it("only a link to this page's own board is applied in place", () => {
    expect([`${BOARD}#pcard-station-board`, `${BOARD}?to=x#pcard-station-board`].map((h) => isOwnBoard(h, BOARD))).toEqual([true, true]);
    for (const h of [BOARD, `${BOARD}#other`, "#pcard-station-board", "/en/station/koeln-hbf#pcard-station-board"]) expect(isOwnBoard(h, BOARD), h).toBe(false);
  });

  it("the arrow keys go round the tabs, Home and End to the ends", () => {
    expect([tabAfter("ArrowRight", 1, 2), tabAfter("ArrowLeft", 0, 2), tabAfter("Home", 1, 2), tabAfter("End", 0, 2), tabAfter("Enter", 0, 2)]).toEqual([0, 1, 0, 1, -1]);
  });
});

/** A card as its page carries it, refreshed every 60 seconds unless `every` says else. */
const card = (o: { id?: string; every?: string; head?: string; body?: string; url?: string; cls?: string } = {}): string =>
  `<article class="${o.cls ?? "pcard"}" id="${o.id ?? "pcard-fuel"}" data-card="${o.url ?? CARD.replace("charging", "fuel").replaceAll("&", "&amp;")}" data-refresh="${o.every ?? "60"}" data-failed="Stand {t}" data-updated="Karte aktualisiert">${o.head ?? '<header class="pcard__head"><a class="pcard__refresh" href="/de/place/koeln"><span>neu laden</span></a></header>'}<div class="text">${o.body ?? "alt"}</div></article>`;
const NEW = card({ body: "neu" });
const RELOAD = ".pcard__refresh span";
const text = (p: Page): string => p.el(".text").textContent;
const failed = (p: Page): string | null => p.document.querySelector(".pcard__refreshfail")?.textContent ?? null;

describe.each(FORMS)("the script on one card (%s)", (form) => {
  const open = (o: Partial<Parameters<typeof openPage>[1]> = {}): Promise<Page> => openPage(form, { html: card(), answer: () => ({ body: NEW }), ...o });
  const inTurn = (answers: readonly Answer[]) => (_: Ask, n: number): Answer => answers[Math.min(n, answers.length - 1)]!;

  it("asks once a cadence, with the validator of the copy it shows", async () => {
    const p = await open({ answer: inTurn([{ body: NEW, headers: { ETag: '"1"' } }, { status: 304 }]) });
    await p.wait(180);
    expect(p.times()).toEqual([60, 120, 180]);
    expect(p.asks.map((a) => a.headers["If-None-Match"])).toEqual([undefined, '"1"', '"1"']);
    expect(text(p)).toBe("neu");
  });

  it("a card without a cadence is asked by hand alone, one without an address never", async () => {
    const p = await open({ html: card({ every: "0" }) });
    await p.wait(3_600);
    expect(p.urls()).toEqual([]);
    expect(await p.fire(RELOAD, "click")).toBe(true);
    expect(p.urls()).toEqual([CARD.replace("charging", "fuel")]);
    const q = await open({ html: card({ url: "" }) });
    await q.fire(RELOAD, "click");
    expect(q.urls()).toEqual([]);
    // a click elsewhere on the card is the browser's
    expect(await p.fire(".text", "click")).toBe(false);
  });

  it("asks nothing while the tab is hidden, and once on return when it is due", async () => {
    const p = await open({ answer: () => ({ status: 304 }) });
    await p.show(false);
    await p.wait(600);
    expect(p.times()).toEqual([]);
    await p.show(true);
    expect(p.times()).toEqual([600]);
    // back before the next one is due: nothing is asked early
    await p.show(false);
    await p.wait(10);
    await p.show(true);
    expect(p.times()).toEqual([600]);
  });

  it("a failure keeps the card, says the time of what stays and doubles the wait up to eight times; a success clears it", async () => {
    const p = await open({ answer: inTurn([{ status: 503 }, { status: 0 }, { body: NEW.replace("pcard-fuel", "fremd") }, { status: 500 }, { status: 500 }, { body: NEW }]) });
    await p.wait(1_619);
    expect(p.times()).toEqual([60, 180, 420, 900, 1_380]);
    expect(text(p)).toBe("alt");
    // 12:00 UTC is 14:00 in Berlin; right after the head
    expect(failed(p)).toBe("Stand 14:00");
    expect((p.el("header").nextSibling as SmallElement).className).toBe("pcard__note pcard__refreshfail");
    // by itself it is not read out; asked by hand it is
    expect(p.said()).toBe("");
    await p.fire(RELOAD, "click");
    expect([text(p), failed(p)]).toEqual(["neu", null]);
  });

  it("the failure's line stands first in a card without a head, with the time the content was read, and is read out after a click", async () => {
    const p = await open({ html: card({ head: "" }), answer: inTurn([{ body: card({ head: "", body: "neu" }), headers: { "X-Fragment-As-Of": "2026-10-16T08:30:00Z" } }, { status: 500 }]) });
    await p.wait(120);
    expect((p.el("article").firstChild as SmallElement).textContent).toBe("Stand 10:30");
    const q = await open({ answer: () => ({ status: 500 }) });
    await q.fire(RELOAD, "click");
    await q.wait(1);
    expect(q.said()).toBe("Stand 14:00");
    // the same line again: one, not two
    await q.fire(RELOAD, "click");
    expect(q.document.querySelectorAll(".pcard__refreshfail")).toHaveLength(1);
  });

  it("a browser that cannot say the time leaves it out", async () => {
    const p = await open({ lang: "keine_sprache", answer: () => ({ status: 500 }) });
    await p.fire(RELOAD, "click");
    expect(failed(p)).toBe("Stand ");
  });

  it("a card its page no longer shows is not asked again by itself, nor when the tab comes back", async () => {
    const p = await open({ answer: () => ({ status: 404 }) });
    await p.wait(3_600);
    await p.show(false);
    await p.wait(3_600);
    await p.show(true);
    expect(p.times()).toEqual([60]);
  });

  it("a card with the keyboard's focus inside is neither asked nor replaced; it is one cadence after the focus left", async () => {
    const p = await open({ html: card({ body: '<a id="im" href="/x">x</a>' }) });
    p.el("#im").focus();
    await p.wait(170);
    expect(p.times()).toEqual([]);
    p.document.focused = null;
    await p.wait(10);
    expect([p.times(), text(p)]).toEqual([[180], "neu"]);
  });

  it("a card the topic filter hides, a pager on its way and a stop's further departures wait too; the reload link's own focus does not", async () => {
    for (const body of ['<details class="pager" data-state="loading"></details>', '<details class="pager" data-deps="" data-state="done"></details>']) {
      const p = await open({ html: card({ body }) });
      await p.wait(300);
      expect(p.times(), body).toEqual([]);
    }
    const p = await open();
    p.el("article").hidden = true;
    await p.wait(300);
    expect(p.times()).toEqual([]);
    p.el("article").hidden = false;
    p.el(".pcard__refresh").focus();
    await p.wait(60);
    expect(p.times()).toEqual([360]);
  });

  it("the pages an expanded card shows are asked again", async () => {
    const done = '<details class="pager" data-state="done"></details>';
    const p = await open({ html: card({ body: done + done }) });
    await p.wait(60);
    expect(p.urls()).toEqual([`${CARD.replace("charging", "fuel")}&pages=3`]);
  });

  it("only a change is read out and told; the focus returns to the reload link alone", async () => {
    const p = await open({ answer: inTurn([{ body: NEW }, { body: NEW }]) });
    p.el(".pcard__refresh").focus();
    await p.fire(RELOAD, "click");
    expect(p.document.activeElement).toBe(p.el(".pcard__refresh"));
    expect(p.said()).toBe("");
    await p.wait(0.05);
    expect(p.said()).toBe("Karte aktualisiert");
    expect(p.el("#vf-card-live").getAttribute("aria-live")).toBe("polite");
    expect(p.told("vf:loaded")).toHaveLength(1);
    p.el("#vf-card-live").textContent = "";
    await p.fire(RELOAD, "click");
    await p.wait(1);
    expect([p.said(), p.told("vf:loaded").length]).toEqual(["", 1]);
    expect(p.told("vf:card-refresh")).toEqual([{ card: "fuel", how: "manual", result: "changed" }, { card: "fuel", how: "manual", result: "unchanged" }]);
    // a focus elsewhere stays where it is
    const q = await open({ html: `${card()}<button id="weg"></button>` });
    q.el("#weg").focus();
    await q.fire(RELOAD, "click");
    expect(q.document.activeElement).toBe(q.el("#weg"));
  });

  it("an automatic refresh is told in its share alone, one in ten; a browser without CustomEvent is told nothing", async () => {
    const told = async (random: number): Promise<unknown[]> => {
      const p = await open({ random });
      await p.wait(60);
      return p.told("vf:card-refresh");
    };
    expect(await told(0.0999)).toEqual([{ card: "fuel", how: "auto", result: "changed" }]);
    expect(await told(0.1)).toEqual([]);
    const p = await open({ without: ["CustomEvent"] });
    await p.fire(RELOAD, "click");
    expect([text(p), p.document.told]).toEqual(["neu", []]);
  });

  it("the folds the visitor opened and the mode they chose stay through a swap; a pager's fold does not", async () => {
    const fold = (keys: readonly string[], o: string) => keys.map((k) => `<details class="${k === "seite" ? "pager" : "fold"}"${o}><summary${k === "" ? "" : ` aria-controls="${k}"`}></summary></details>`).join("");
    const chips = (chosen: string) => `<div class="tmchips">${["bus", "tram"].map((m) => `<input type="radio" name="tm" value="${m}"${m === chosen ? ' checked=""' : ""}>`).join("")}</div>`;
    const p = await open({
      html: card({ body: chips("bus") + fold(["", "rows-a", "seite"], ' open=""') + fold(["rows-b"], "") }),
      // the server's order changed: a fold with a key is found by it, one without by its place
      answer: () => ({ body: card({ body: chips("bus") + fold(["", "rows-b", "rows-a", "seite"], ""), cls: "pcard pcard--attention" }) }),
    });
    p.document.querySelectorAll(".tmchips input")[1]!.checked = true;
    await p.wait(60);
    expect(p.document.querySelectorAll("details").map((d) => d.open)).toEqual([true, false, true, false]);
    expect(p.document.querySelectorAll(".tmchips input").map((i) => i.checked)).toEqual([false, true]);
    expect(p.el("article").className).toBe("pcard pcard--attention");
  });

  it("a card that came later is planned when the page is told of it", async () => {
    const p = await open({ html: '<div id="hier"></div>' });
    p.el("#hier").innerHTML = card();
    await p.wait(100);
    await p.fire(null, "vf:loaded");
    await p.wait(60);
    expect(p.times()).toEqual([160]);
  });
});
