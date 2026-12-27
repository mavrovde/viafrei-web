/**
 * 2.4.4 review B2: the charging filter's Apply is in <noscript>, so with scripts on a change must send the form on
 * EVERY page it renders — the motorway page's charging block (no data-card), a place card with no fragment, a card the
 * island swaps in. One rule (`lib/charging-submit.ts`), carried by the refresh script for a form it does not re-fetch in place
 * and by the stand-alone `evf` script on a page without the refresh script — RUN here, as shipped and as modules, and
 * the pages' decision (`needsChargingSubmit`) pinned where each page makes it.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { chargingSubmitScript, needsChargingSubmit } from "../src/lib/charging-filter.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { FORMS, openPage, type Page } from "./script-page.js";

const src = (...p: string[]): string => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", ...p), "utf8");

const FORM = '<form class="evf"><input type="checkbox" name="ev_kw" value="hpc"><input type="checkbox" name="ev_free" value="1" disabled=""></form>';
const inCard = (address: string): string => `<article class="pcard" id="pcard-charging"${address}>${FORM}</article>`;
const CARD = ' data-card="/fragment/card?place=koeln&amp;card=charging"';
const change = async (p: Page): Promise<readonly string[]> => {
  expect(await p.fire("form input", "change")).toBe(false);
  return p.el("form").sent;
};

describe.each(FORMS)("the stand-alone evf script (no refresh script on the page; %s)", (form) => {
  it("a change sends the form — inside a card or not — with requestSubmit, else submit", async () => {
    for (const html of [FORM, inCard(CARD)]) expect(await change(await openPage(form, { html }, "evf"))).toEqual(["requestSubmit"]);
    const legacy = await openPage(form, { html: FORM }, "evf");
    legacy.el("form").requestSubmit = undefined;
    expect(await change(legacy)).toEqual(["submit"]);
  });

  it("a disabled box, a control of another form and an event of no element send nothing", async () => {
    const p = await openPage(form, { html: `${FORM}<form id="other"><input name="x"></form>` }, "evf");
    await p.fire("[name=ev_free]", "change");
    await p.fire("#other input", "change");
    await p.fire(null, "change");
    expect(p.document.querySelectorAll("form").flatMap((f) => f.sent)).toEqual([]);
  });
});

it("the page calls the minified script", () => {
  expect(chargingSubmitScript()).toBe(`(${INLINE_SCRIPTS.evf})();`);
});

describe.each(FORMS)("the refresh script carries the same rule for a form it does not re-fetch in place (%s)", (form) => {
  it("a change on a form outside a data-card card, or in a browser that cannot stay, is sent; its submit is the browser's", async () => {
    for (const o of [{ html: FORM }, { html: inCard("") }, { html: inCard(CARD), without: ["replaceState"] as const }, { html: inCard(CARD), without: ["FormData"] as const }]) {
      const p = await openPage(form, o);
      expect(await change(p)).toEqual(["requestSubmit"]);
      expect(await p.fire("form", "submit")).toBe(false);
      expect(p.asks).toEqual([]);
    }
  });

  it("a form inside a data-card card is re-fetched in place, never sent; another form is not touched", async () => {
    const p = await openPage(form, { html: `${inCard(CARD)}<form id="other"></form>`, answer: () => ({ status: 304 }) });
    for (const event of ["submit", "change"]) expect(await p.fire("form.evf", event)).toBe(true);
    expect([p.asks.length, p.el("form.evf").sent]).toEqual([2, []]);
    expect(await p.fire("#other", "submit")).toBe(false);
  });
});

describe("where the stand-alone script is carried (needsChargingSubmit)", () => {
  const bar = '<form class="tpf evf" method="get" action="#mw-charging">';
  it("never beside the refresh script; else with the form, or where cards are swapped in", () => {
    expect(needsChargingSubmit({ refresh: true, html: bar, swaps: true })).toBe(false);
    expect(needsChargingSubmit({ refresh: false, html: bar, swaps: false })).toBe(true);
    expect(needsChargingSubmit({ refresh: false, html: "<section></section>", swaps: true })).toBe(true);
    expect(needsChargingSubmit({ refresh: false, html: "<section></section>", swaps: false })).toBe(false);
  });

  it("each page decides with it and renders the script on that decision", () => {
    // the motorway's and the station's cards are their late bodies (`MotorwayBody`, `stationLateOf` + `StationScripts`)
    const mw = src("components", "MotorwayBody.astro");
    expect(mw).toContain("const evSubmit = needsChargingSubmit({ refresh: false, html, swaps: around !== null });");
    expect(mw).toContain("{evSubmit && <script is:inline set:html={chargingSubmitScript()} />}");
    expect(src("features", "station", "late.ts")).toContain("evSubmit: needsChargingSubmit({ refresh: refreshes, html, swaps: false }),");
    expect(src("components", "StationScripts.astro")).toContain("{late?.evSubmit && <script is:inline set:html={chargingSubmitScript()} />}");
    const pb = src("components", "PlaceBlock.astro");
    expect(pb).toContain('const evSubmit = needsChargingSubmit({ refresh: refreshes, html: place?.html ?? "", swaps: true });');
    expect(pb).toContain("{evSubmit && <script is:inline set:html={chargingSubmitScript()} />}");
  });
});
