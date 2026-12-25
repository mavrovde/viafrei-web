/**
 * The whole sheet fetched after the first paint (`lib/late-sheet.ts`): the script writes the hold before itself, appends
 * the sheet's link to the head after the next frame and a task (a task alone in a hidden tab), and removes the hold once
 * the sheet has loaded or failed, or at `WEB_LATE_HOLD_MAX_MS` at the latest; the scripts' file never holds it.
 * Run here against a minimal document stand-in: the order of those steps is the contract.
 */
import { describe, expect, it } from "vitest";
import { lateScriptsSrc } from "../src/lib/late-scripts.js";
import { SETTING_SPECS } from "../src/lib/settings.js";
import { LATE_SHEET_TYPES } from "../src/styles/first-screen.js";
import { LATE_SHEET_EVENT } from "../src/lib/late-mark.js";
import { LATE_HOLD_GATE_BITS, LATE_HOLD_GATE_PAGES, LATE_HOLD_MAX_MS, holdWaitsForScripts, LATE_SHEET_CSS, LATE_SHEET_HOLD, lateSheetScript, sheetAfterBoard, sheetMarkup } from "../src/lib/late-sheet.js";

type El = { tag: string; className?: string; hidden?: boolean; rel?: string; href?: string; src?: string; nonce?: string; onload?: () => void; onerror?: () => void; removed?: boolean; remove: () => void };

type Page = { hash?: string; scrollY?: number; target?: { shown: boolean }; hidden?: boolean; gate?: boolean };

type Run = { order: string[]; hold: () => El | undefined; link: () => El | undefined; file: () => El | undefined; frame: () => void; task: () => void; elapse: (ms: number) => void };

/** The script against a document stand-in, with a clock of its own: `elapse` runs every timer due by then. */
function run(href: string, pg: Page = {}): Run {
  const order: string[] = [];
  const made: El[] = [];
  let frameCb: (() => void) | undefined;
  let now = 0;
  const timers: { at: number; cb: () => void }[] = [];
  const script = { nonce: "n0nce", parentNode: { insertBefore: (el: El) => order.push(`before-script:${el.tag}`) } };
  const document = {
    hidden: pg.hidden ?? false,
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
  const setTimeout = (cb: () => void, ms = 0): void => void timers.push({ at: now + ms, cb });
  const elapse = (ms: number): void => {
    now += ms;
    for (let i = timers.findIndex((t) => t.at <= now); i >= 0; i = timers.findIndex((t) => t.at <= now)) timers.splice(i, 1)[0]!.cb();
  };
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the script's own text, run as the browser runs it
  new Function("document", "requestAnimationFrame", "setTimeout", "location", "window", lateSheetScript(href, pg.gate === true))(document, requestAnimationFrame, setTimeout, location, window);
  return {
    order,
    hold: () => made.find((e) => e.tag === "i"),
    link: () => made.find((e) => e.tag === "link"),
    file: () => made.find((e) => e.tag === "script"),
    frame: () => frameCb?.(),
    task: () => elapse(0),
    elapse,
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
    // the hold waits for the sheet alone, never for the scripts' file: it acts whenever it lands, and a crawler that
    // renders without fetching it still sees the whole page
    r.file()?.onload?.();
    r.file()?.onerror?.();
    expect(r.hold()?.removed).toBeUndefined();
    r.link()?.onload?.();
    expect(r.hold()?.removed).toBe(true);
    // the hold goes first, then the document hears it (the consent bar below it takes the focus then)
    expect(r.order).toEqual(["before-script:i", "head:link", "head:script", "removed:i", `event:${LATE_SHEET_EVENT}`]);
  });

  it("a load carrying a hash whose target was held back lands on it once, when the hold has gone and the scripts' file has run (#1197)", () => {
    const EV = `event:${LATE_SHEET_EVENT}`;
    const land = (pg: Page, fileFirst = true): string[] => {
      const r = run("/_astro/sheet.css", pg);
      r.frame();
      r.task();
      if (fileFirst) r.file()?.onload?.();
      r.link()?.onload?.();
      if (!fileFirst) r.file()?.onload?.();
      // nothing answers twice
      r.elapse(LATE_HOLD_MAX_MS);
      return r.order.slice(r.order.indexOf("removed:i"));
    };
    expect(land({ hash: "#closure-a%C3%BC", target: { shown: true } })).toEqual(["removed:i", "lookup:closure-aü", 'scroll:{"block":"start"}', EV]);
    // the file after the sheet: what it lays out above the target comes first, then the landing (the held part shows
    // at once, only the scroll waits)
    expect(land({ hash: "#a", target: { shown: true } }, false)).toEqual(["removed:i", EV, "lookup:a", 'scroll:{"block":"start"}']);
    // the browser reached a target above the hold, or the visitor scrolled: the page is not moved again
    expect(land({ hash: "#a", scrollY: 1, target: { shown: true } })).toEqual(["removed:i", "lookup:a", EV]);
    // a target still not shown (a closed fold, a phone's hidden copy), none at all, no hash, a hash that does not decode
    expect(land({ hash: "#a", target: { shown: false } })).toEqual(["removed:i", "lookup:a", EV]);
    expect(land({ hash: "#a" })).toEqual(["removed:i", "lookup:a", EV]);
    expect(land({ hash: "#" })).toEqual(["removed:i", EV]);
    expect(land({})).toEqual(["removed:i", EV]);
    expect(land({ hash: "#%E0%A4%A", target: { shown: true } })).toEqual(["removed:i", EV]);
  });

  it("a scripts' file that fails, or never answers, still lets the hash land: at its error, or at the bound", () => {
    const failed = run("/_astro/sheet.css", { hash: "#a", target: { shown: true } });
    failed.frame();
    failed.task();
    failed.link()?.onload?.();
    expect(failed.order).not.toContain("lookup:a");
    failed.file()?.onerror?.();
    expect(failed.order.filter((o) => o.startsWith("scroll:"))).toHaveLength(1);
    const stalled = run("/_astro/sheet.css", { hash: "#a", target: { shown: true } });
    stalled.frame();
    stalled.task();
    stalled.link()?.onload?.();
    stalled.elapse(LATE_HOLD_MAX_MS - 1);
    expect(stalled.order).not.toContain("lookup:a");
    stalled.elapse(1);
    expect(stalled.order.filter((o) => o.startsWith("scroll:"))).toHaveLength(1);
  });

  it("a sheet that fails shows what it held back, unstyled, rather than nothing", () => {
    const r = run("/_astro/sheet.css");
    r.frame();
    r.task();
    r.link()?.onerror?.();
    expect(r.hold()?.removed).toBe(true);
    expect(r.order.at(-1)).toBe(`event:${LATE_SHEET_EVENT}`);
  });

  it("a sheet and a file that never answer (a stalled request) hold nothing past WEB_LATE_HOLD_MAX_MS; an answer after it changes nothing", () => {
    expect(LATE_HOLD_MAX_MS).toBe(SETTING_SPECS.lateHoldMaxMs.def);
    const r = run("/_astro/sheet.css");
    r.frame();
    r.task();
    expect(r.link()).toBeDefined();
    expect(r.file()).toBeDefined();
    r.elapse(LATE_HOLD_MAX_MS - 1);
    expect(r.hold()?.removed).toBeUndefined();
    r.elapse(1);
    expect(r.hold()?.removed).toBe(true);
    // the hold goes once and the document hears it once, whatever answers later
    r.link()?.onload?.();
    r.link()?.onerror?.();
    expect(r.order.filter((o) => o === "removed:i")).toHaveLength(1);
    expect(r.order.filter((o) => o === `event:${LATE_SHEET_EVENT}`)).toHaveLength(1);
  });

  it("the bound runs from the script, not from the first frame: a page whose frame never comes is shown at the bound", () => {
    const r = run("/_astro/sheet.css");
    r.elapse(LATE_HOLD_MAX_MS);
    expect(r.hold()?.removed).toBe(true);
    expect(r.link()).toBeUndefined();
  });

  it("in a tab opened in the background (no frame runs) the sheet and the file are asked for on a task alone", () => {
    const r = run("/_astro/sheet.css", { hidden: true });
    expect(r.link()).toBeUndefined();
    r.task();
    expect(r.link()).toMatchObject({ rel: "stylesheet", href: "/_astro/sheet.css" });
    expect(r.file()).toMatchObject({ src: lateScriptsSrc(), nonce: "n0nce" });
    r.link()?.onload?.();
    expect(r.hold()?.removed).toBe(true);
  });

  describe("a page type whose hold also waits for the late scripts (WEB_LATE_HOLD_GATE_PAGES; none by default since LCP 3)", () => {
    const gated = (): Run => {
      const r = run("/_astro/sheet.css", { gate: true, hash: "#a", target: { shown: true } });
      r.frame();
      r.task();
      return r;
    };
    it("the sheet alone does not lift it; the file's load does, then the hash lands, then the document hears it", () => {
      const r = gated();
      r.link()?.onload?.();
      expect(r.hold()?.removed).toBeUndefined();
      r.file()?.onload?.();
      expect(r.hold()?.removed).toBe(true);
      expect(r.order.slice(r.order.indexOf("removed:i"))).toEqual(["removed:i", "lookup:a", 'scroll:{"block":"start"}', `event:${LATE_SHEET_EVENT}`]);
    });
    it("the file first, then the sheet: lifted when the sheet comes", () => {
      const r = gated();
      r.file()?.onload?.();
      expect(r.hold()?.removed).toBeUndefined();
      r.link()?.onload?.();
      expect(r.hold()?.removed).toBe(true);
    });
    it("a file that fails lifts it at once (with the sheet in), not at the bound", () => {
      const r = gated();
      r.link()?.onload?.();
      r.file()?.onerror?.();
      expect(r.hold()?.removed).toBe(true);
      expect(r.order.filter((o) => o === `event:${LATE_SHEET_EVENT}`)).toHaveLength(1);
    });
    it("a file that never answers holds it to WEB_LATE_HOLD_MAX_MS, no longer", () => {
      const r = gated();
      r.link()?.onload?.();
      r.elapse(LATE_HOLD_MAX_MS - 1);
      expect(r.hold()?.removed).toBeUndefined();
      r.elapse(1);
      expect(r.hold()?.removed).toBe(true);
      expect(r.order.filter((o) => o === "removed:i")).toHaveLength(1);
      expect(r.order.filter((o) => o.startsWith("scroll:"))).toHaveLength(1);
    });
    it("a page type not named keeps the sheet-only lift", () => {
      const r = run("/_astro/sheet.css", { gate: false });
      r.frame();
      r.task();
      r.link()?.onload?.();
      expect(r.hold()?.removed).toBe(true);
    });
    it("the setting: one bit per late-sheet page type, none by default (LCP 3), 32 a station's alone and 63 all", () => {
      expect(Object.keys(LATE_HOLD_GATE_BITS).sort((a, b) => a.localeCompare(b))).toEqual([...LATE_SHEET_TYPES].sort((a, b) => a.localeCompare(b)));
      expect(new Set(Object.values(LATE_HOLD_GATE_BITS)).size).toBe(LATE_SHEET_TYPES.size);
      expect(Object.values(LATE_HOLD_GATE_BITS).reduce((a, b) => a | b, 0)).toBe(SETTING_SPECS.lateHoldGatePages.max);
      expect(LATE_HOLD_GATE_PAGES).toBe(SETTING_SPECS.lateHoldGatePages.def);
      expect(LATE_HOLD_GATE_PAGES).toBe(0);
      expect([...LATE_SHEET_TYPES].filter((t) => holdWaitsForScripts(t))).toEqual([]);
      expect([...LATE_SHEET_TYPES].filter((t) => holdWaitsForScripts(t, 32))).toEqual(["station"]);
      expect([...LATE_SHEET_TYPES].filter((t) => holdWaitsForScripts(t, 0))).toEqual([]);
      expect([...LATE_SHEET_TYPES].filter((t) => holdWaitsForScripts(t, 63))).toEqual([...LATE_SHEET_TYPES]);
      expect([...LATE_SHEET_TYPES].filter((t) => holdWaitsForScripts(t, 8 | 32))).toEqual(["place", "station"]);
      expect(holdWaitsForScripts("home", 63)).toBe(false);
    });
    it("the markup carries the gate only where asked", () => {
      expect(sheetMarkup("/_a/site.css", true, true)).toBe(`<script>${lateSheetScript("/_a/site.css", true)}</script><noscript><link rel="stylesheet" href="/_a/site.css"></noscript>`);
      expect(lateSheetScript("/_a/site.css", true)).not.toBe(lateSheetScript("/_a/site.css"));
      expect(sheetMarkup("/_a/site.css", false, true)).toBe('<link rel="stylesheet" href="/_a/site.css">');
    });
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
