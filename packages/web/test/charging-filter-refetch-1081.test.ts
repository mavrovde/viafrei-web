/**
 * #1081: the charging filter's re-fetch, RUN: the card alone is asked under the choice, the address follows, the focus
 * and the count come back; and (review 4) a second change made while the first fetch is in flight is not dropped: the
 * card ends on the filter the address shows, and the in-flight answer for the superseded filter is never shown.
 */
import { describe, expect, it } from "vitest";
import { FORMS, openPage, type Answer, type Page } from "./script-page.js";

const CARD = "/fragment/card?place=koeln&card=charging&lang=de";
const FIELDS = '<select name="ev_op"><option value=""></option><option value="enbw"></option></select><input type="checkbox" name="ev_kw" value="hpc"><input type="checkbox" name="ev_kw" value="ac"><input type="checkbox" name="ev_free" value="1"><input type="checkbox" name="ev_term" value="open247"><input type="checkbox" name="ev_term" value="card">';
const card = (body: string, updated = ' data-updated="aktualisiert"'): string =>
  `<article class="pcard" id="pcard-charging" data-card="${CARD.replaceAll("&", "&amp;")}"${updated}><form class="evf">${FIELDS}</form><p class="text">${body}</p></article>`;
/** The filter's part of an asked address. */
const filterOf = (url: string): string => url.slice(CARD.length);

describe.each(FORMS)("the charging filter (%s)", (form) => {
  /** The page and its answers, given by the test in the order the asks were made. */
  const open = async (html = card("first")) => {
    const waiting: { readonly land: (a: Answer) => void }[] = [];
    const p = await openPage(form, { html, search: "?topics=charging", hash: "#h", answer: () => new Promise<Answer>((land) => waiting.push({ land })) });
    const land = async (n: number, a: Answer): Promise<void> => {
      waiting[n]!.land(a);
      await p.wait(0);
    };
    return { p, land };
  };
  const box = (p: Page, name: string, value: string) => p.el(`form [name=${name}][value=${value}]`);
  /** The boxes ticked are exactly these. */
  const tick = async (p: Page, ...values: string[]): Promise<void> => {
    for (const i of p.document.querySelectorAll("form input")) i.checked = values.includes(i.value);
    await p.fire("form input", "change");
  };
  const text = (p: Page): string => p.el(".text").textContent;

  it("a second change is fetched once the first lands; the card ends on the second filter, the first answer never shown", async () => {
    const { p, land } = await open();
    await tick(p, "hpc");
    expect(p.urls().map(filterOf)).toEqual(["&ev_kw=hpc"]);
    await tick(p, "ac");
    // the address follows at once; nothing else is asked while the first is in flight
    expect(p.address()).toBe("/de/place/koeln?topics=charging&ev_kw=ac#h");
    expect(p.asks).toHaveLength(1);
    await land(0, { body: card("hpc") });
    expect(text(p)).toBe("first");
    expect(p.urls().map(filterOf)).toEqual(["&ev_kw=hpc", "&ev_kw=ac"]);
    await land(1, { body: card("ac") });
    expect(text(p)).toBe("ac");
  });

  it("is fetched too when the first ask fails: the card ends on the second filter", async () => {
    const { p, land } = await open();
    await tick(p, "hpc");
    await tick(p, "ac");
    await land(0, { status: 0 });
    expect(p.urls().map(filterOf)).toEqual(["&ev_kw=hpc", "&ev_kw=ac"]);
    await land(1, { body: card("ac") });
    expect(text(p)).toBe("ac");
  });

  it("one change: one fetch, its answer shown, and the validator of the other filter is not sent", async () => {
    const { p, land } = await open();
    p.el("select").value = "enbw";
    await tick(p, "1");
    expect(p.urls().map(filterOf)).toEqual(["&ev_op=enbw&ev_free=1"]);
    await land(0, { body: card("enbw"), headers: { ETag: '"1"' } });
    expect([p.asks.length, text(p)]).toEqual([1, "enbw"]);
    await tick(p, "hpc");
    expect(p.asks[1]!.headers).toEqual({});
  });

  it("#1081 phase 2: the terms of use ride in the address the card is re-fetched with", async () => {
    const { p, land } = await open();
    await tick(p, "open247", "card");
    expect(p.urls().map(filterOf)).toEqual(["&ev_term=open247,card"]);
    await land(0, { body: card("terms") });
    expect(text(p)).toBe("terms");
  });

  it("the focus returns to the control that changed, a box by its value; it goes nowhere when it was elsewhere", async () => {
    const { p, land } = await open();
    box(p, "ev_kw", "ac").focus();
    await tick(p, "ac");
    await land(0, { body: card("1") });
    expect(p.document.activeElement).toBe(box(p, "ev_kw", "ac"));
    p.el("select").focus();
    p.el("select").value = "enbw";
    await p.fire("select", "change");
    await land(1, { body: card("2") });
    expect(p.document.activeElement).toBe(p.el("select"));
    p.document.focused = null;
    await tick(p, "hpc");
    await land(2, { body: card("3") });
    expect(p.document.activeElement).toBe(p.document.body);
  });

  it("the count is read out, else that the card was updated, else nothing; and nobody is told of a refresh", async () => {
    const said = async (answer: string, html?: string): Promise<string> => {
      const { p, land } = await open(html);
      await p.fire("form", "submit");
      await land(0, { body: answer });
      await p.wait(1);
      expect(p.told("vf:card-refresh")).toEqual([]);
      return p.said();
    };
    expect(await said(card('<b class="evf__count">12 Säulen</b>'))).toBe("12 Säulen");
    expect(await said(card("ohne Zahl"))).toBe("aktualisiert");
    expect(await said(card("ohne Zahl"), card("first", ""))).toBe("");
  });
});
