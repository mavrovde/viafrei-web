/**
 * The whole sheet fetched after the first paint (`lib/late-sheet.ts`): the script writes the hold before itself, appends
 * the sheet's link to the head after the next frame and a task, and removes the hold once the sheet has loaded or failed.
 * Run here against a minimal document stand-in: the order of those steps is the contract.
 */
import { describe, expect, it } from "vitest";
import { lateScriptsSrc } from "../src/lib/late-scripts.js";
import { LATE_SHEET_CSS, LATE_SHEET_EVENT, LATE_SHEET_HOLD, lateSheetScript, sheetAfterBoard, sheetMarkup } from "../src/lib/late-sheet.js";

type El = { tag: string; className?: string; hidden?: boolean; rel?: string; href?: string; src?: string; nonce?: string; onload?: () => void; onerror?: () => void; removed?: boolean; remove: () => void };

type Page = { hash?: string; scrollY?: number; target?: { shown: boolean } };

function run(href: string, pg: Page = {}): { order: string[]; hold: () => El | undefined; link: () => El | undefined; file: () => El | undefined; frame: () => void; task: () => void } {
  const order: string[] = [];
  const made: El[] = [];
  let frameCb: (() => void) | undefined;
  let taskCb: (() => void) | undefined;
  const script = { nonce: "n0nce", parentNode: { insertBefore: (el: El) => order.push(`before-script:${el.tag}`) } };
  const document = {
    currentScript: script,
    createElement: (tag: string): El => {
      const el: El = { tag, remove: () => ((el.removed = true), order.push(`removed:${tag}`)) };
      made.push(el);
      return el;
    },
    head: { appendChild: (el: El) => order.push(`head:${el.tag}`) },
    dispatchEvent: (e: Event) => order.push(`event:${e.type}`),
    getElementById: (id: string) => {
      order.push(`lookup:${id}`);
      return pg.target ? { getClientRects: () => (pg.target?.shown ? [{}] : []), scrollIntoView: (o: unknown) => order.push(`scroll:${JSON.stringify(o)}`) } : null;
    },
  };
  const location = { hash: pg.hash ?? "" };
  const window = { scrollY: pg.scrollY ?? 0 };
  const requestAnimationFrame = (cb: () => void): void => void (frameCb = cb);
  const setTimeout = (cb: () => void): void => void (taskCb = cb);
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the script's own text, run as the browser runs it
  new Function("document", "requestAnimationFrame", "setTimeout", "location", "window", lateSheetScript(href))(document, requestAnimationFrame, setTimeout, location, window);
  return {
    order,
    hold: () => made.find((e) => e.tag === "i"),
    link: () => made.find((e) => e.tag === "link"),
    file: () => made.find((e) => e.tag === "script"),
    frame: () => frameCb?.(),
    task: () => taskCb?.(),
  };
}

describe("lib/late-sheet: the sheet after the first paint, what follows the hold held back until it has come", () => {
  it("writes the hold before itself at once, the link only after a frame and a task, and removes the hold when it loads", () => {
    const r = run("/_astro/sheet.Ab1_c.css");
    expect(r.order).toEqual(["before-script:i"]);
    expect(r.hold()).toMatchObject({ className: LATE_SHEET_HOLD, hidden: true });
    expect(r.link()).toBeUndefined();
    r.frame();
    expect(r.link()).toBeUndefined();
    r.task();
    expect(r.link()).toMatchObject({ rel: "stylesheet", href: "/_astro/sheet.Ab1_c.css" });
    // the page's scripts below the hold, as one file under the page's nonce (`lib/late-scripts.ts`)
    expect(r.file()).toMatchObject({ src: lateScriptsSrc(), nonce: "n0nce" });
    expect(r.order).toEqual(["before-script:i", "head:link", "head:script"]);
    expect(r.hold()?.removed).toBeUndefined();
    r.link()?.onload?.();
    // the sheet alone does not lift it: the held part's scripts have not run yet
    expect(r.hold()?.removed).toBeUndefined();
    r.file()?.onload?.();
    expect(r.hold()?.removed).toBe(true);
    // the hold goes first, then the document hears it (the consent bar below it takes the focus then)
    expect(r.order).toEqual(["before-script:i", "head:link", "head:script", "removed:i", `event:${LATE_SHEET_EVENT}`]);
  });

  it("a load carrying a hash whose target was held back lands on it once, after the hold and before the event (#1197)", () => {
    const land = (pg: Page): string[] => {
      const r = run("/_astro/sheet.css", pg);
      r.frame();
      r.task();
      r.link()?.onload?.();
      r.file()?.onload?.();
      return r.order.slice(r.order.indexOf("removed:i"));
    };
    expect(land({ hash: "#closure-a%C3%BC", target: { shown: true } })).toEqual(["removed:i", "lookup:closure-aü", 'scroll:{"block":"start"}', `event:${LATE_SHEET_EVENT}`]);
    // the browser reached a target above the hold, or the visitor scrolled: the page is not moved again
    expect(land({ hash: "#a", scrollY: 1, target: { shown: true } })).toEqual(["removed:i", "lookup:a", `event:${LATE_SHEET_EVENT}`]);
    // a target still not shown (a closed fold, a phone's hidden copy), none at all, no hash, a hash that does not decode
    expect(land({ hash: "#a", target: { shown: false } })).toEqual(["removed:i", "lookup:a", `event:${LATE_SHEET_EVENT}`]);
    expect(land({ hash: "#a" })).toEqual(["removed:i", "lookup:a", `event:${LATE_SHEET_EVENT}`]);
    expect(land({ hash: "#" })).toEqual(["removed:i", `event:${LATE_SHEET_EVENT}`]);
    expect(land({})).toEqual(["removed:i", `event:${LATE_SHEET_EVENT}`]);
    expect(land({ hash: "#%E0%A4%A", target: { shown: true } })).toEqual(["removed:i", `event:${LATE_SHEET_EVENT}`]);
  });

  it("a sheet that fails shows what it held back, unstyled, rather than nothing", () => {
    const r = run("/_astro/sheet.css");
    r.frame();
    r.task();
    r.link()?.onerror?.();
    expect(r.hold()?.removed).toBeUndefined();
    r.file()?.onerror?.();
    expect(r.hold()?.removed).toBe(true);
    expect(r.order.at(-1)).toBe(`event:${LATE_SHEET_EVENT}`);
  });

  it("writes only a sheet address of the site's own into the script", () => {
    expect(() => lateSheetScript("https://x.example/a.css")).toThrow(/not a sheet address/);
    expect(() => lateSheetScript('/a.css";alert(1);"')).toThrow(/not a sheet address/);
    expect(() => lateSheetScript("/_astro/sheet.js")).toThrow(/not a sheet address/);
  });

  it("the hold's rule hides the later siblings of the hold and of each element holding it, and nothing before it", () => {
    expect(LATE_SHEET_CSS).toBe(".vf-hold~*,:has(.vf-hold)~*{display:none!important}");
  });

  it("the sheet's markup: the late script and its noscript link on a lab page type, else the plain link; a sheet address only", () => {
    expect(sheetMarkup("/_a/site.css", false)).toBe('<link rel="stylesheet" href="/_a/site.css">');
    expect(sheetMarkup("/_a/site.css", true)).toBe(`<script>${lateSheetScript("/_a/site.css")}</script><noscript><link rel="stylesheet" href="/_a/site.css"></noscript>`);
    for (const late of [false, true]) expect(() => sheetMarkup('/_a/x.css"><script>', late), String(late)).toThrow(/not a sheet address/);
  });

  it("a station's sheet stands after its live board and before its next card; without a board, or a card after it, nothing is placed", () => {
    const board = '<article class="pcard" id="pcard-station-board"><table><tr><td>ICE</td></tr></table></article>';
    const lifts = '<article class="pcard" id="pcard-station-lifts">Aufzüge</article>';
    const html = `<section class="stpage"><nav>j</nav><section class="stlive">${board}${lifts}</section></section>`;
    expect(sheetAfterBoard(html, "<S>")).toBe(`<section class="stpage"><nav>j</nav><section class="stlive">${board}<S>${lifts}</section></section>`);
    // an article before the board is not the place: the next card after the board is
    expect(sheetAfterBoard(`${lifts}${board}${lifts}`, "<S>")).toBe(`${lifts}${board}<S>${lifts}`);
    expect(sheetAfterBoard(`<section>${board}</section>`, "<S>")).toBeNull();
    expect(sheetAfterBoard(`<section>${lifts}</section>`, "<S>")).toBeNull();
  });
});
