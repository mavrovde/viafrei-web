/**
 * #1180 review: the desk script run against a stub DOM, its readable source and the minified text the page ships.
 *
 *   - A run after a swap (`vf:loaded`) folds the new sections beside the ones already folded. The generated ids must be
 *     unique for the page's life: with a counter that restarts per run, the new section was `desk-s0` again, and its
 *     button opened the section but hid the OTHER section's button (the first `[aria-controls="desk-s0"]`).
 *   - A section the reader opened that comes back from an in-place refresh (a new element, the same id) stands open.
 *   - A phone runs none of it: no `--desk-top`, no observer, no resize listener.
 *   - From 1024 px the header's height is followed by a `ResizeObserver` (the place bar opening grows it), and is
 *     never read while the script runs (the perf round of 2026-12-02: that read forced a layout of the half-parsed
 *     page) — the observer's answer carries it; without an observer it is read in the next frame.
 */
import { describe, expect, it } from "vitest";
import type { DeskConfig } from "../src/features/desk/pages.js";
import { DESK_JS } from "../src/features/desk/script.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";

type Fn = (e?: unknown) => void;

class El {
  tagName: string;
  attrs: Record<string, string> = {};
  classes = new Set<string>();
  children: El[] = [];
  parentNode: El | null = null;
  listeners: Record<string, Fn[]> = {};
  hidden = false;
  open = false;
  type = "";
  textContent = "";
  focused = false;
  rect = { height: 0 };
  reads = 0;
  doc: Doc;
  constructor(doc: Doc, tag: string, cls: string[] = [], attrs: Record<string, string> = {}) {
    this.doc = doc;
    this.tagName = tag.toUpperCase();
    cls.forEach((c) => this.classes.add(c));
    Object.assign(this.attrs, attrs);
  }
  get parentElement(): El | null { return this.parentNode; }
  get nextElementSibling(): El | null { const k = this.parentNode?.children ?? []; return k[k.indexOf(this) + 1] ?? null; }
  get id(): string { return this.attrs.id ?? ""; }
  set id(v: string) { this.attrs.id = v; }
  set className(v: string) { this.classes = new Set(v.split(/\s+/u).filter(Boolean)); }
  get isConnected(): boolean {
    let e = this.parentNode;
    while (e?.parentNode) e = e.parentNode;
    return e === this.doc.body;
  }
  getBoundingClientRect(): { height: number } { this.reads++; return this.rect; }
  get classList() {
    return {
      add: (c: string) => this.classes.add(c),
      remove: (c: string) => this.classes.delete(c),
      contains: (c: string) => this.classes.has(c),
      toggle: (c: string, on?: boolean) => ((on ?? !this.classes.has(c)) ? this.classes.add(c) : this.classes.delete(c)),
    };
  }
  hasAttribute(n: string): boolean { return n in this.attrs; }
  getAttribute(n: string): string | null { return this.attrs[n] ?? null; }
  setAttribute(n: string, v: string): void { this.attrs[n] = v; }
  removeAttribute(n: string): void { delete this.attrs[n]; }
  addEventListener(n: string, f: Fn): void { (this.listeners[n] ??= []).push(f); }
  click(): void { (this.listeners.click ?? []).forEach((f) => f({ target: this })); }
  focus(): void { this.focused = true; }
  append(c: El): void { c.remove(); c.parentNode = this; this.children.push(c); }
  prepend(c: El): void { c.remove(); c.parentNode = this; this.children.unshift(c); }
  after(c: El): void { const p = this.parentNode!; c.remove(); c.parentNode = p; p.children.splice(p.children.indexOf(this) + 1, 0, c); }
  before(c: El): void { const p = this.parentNode!; c.remove(); c.parentNode = p; p.children.splice(p.children.indexOf(this), 0, c); }
  replaceWith(c: El): void { this.before(c); this.remove(); }
  remove(): void { if (this.parentNode) { this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); this.parentNode = null; } }
  all(): El[] { return this.children.flatMap((c) => [c, ...c.all()]); }
  matches(sel: string, scope?: El): boolean { return sel.split(",").some((s) => one(this, s.trim(), scope)); }
  querySelectorAll(sel: string): El[] { return this.all().filter((e) => e.matches(sel, this)); }
  querySelector(sel: string): El | null { return this.querySelectorAll(sel)[0] ?? null; }
  closest(sel: string): El | null { return this.matches(sel) ? this : (this.parentNode?.closest(sel) ?? null); }
  contains(o: El | null): boolean { for (let e = o; e; e = e.parentNode) if (e === this) return true; return false; }
}

/** A compound selector (`tag.class[attr="v"]`), optionally `:scope > X` or `A > B`. */
function compound(e: El, s: string): boolean {
  const m = /^([a-z0-9]*)((?:\.[\w-]+)*)((?:\[[^\]]+\])*)$/iu.exec(s);
  if (!m) throw new Error(`stub selector: ${s}`);
  if (m[1] && e.tagName !== m[1].toUpperCase()) return false;
  for (const c of m[2]!.split(".").filter(Boolean)) if (!e.classes.has(c)) return false;
  for (const a of m[3]!.match(/\[[^\]]+\]/gu) ?? []) {
    const [, n, v] = /^\[([\w-]+)(?:="([^"]*)")?\]$/u.exec(a)!;
    if (!(n! in e.attrs) || (v !== undefined && e.attrs[n!] !== v)) return false;
  }
  return true;
}
function one(e: El, s: string, scope?: El): boolean {
  if (s.startsWith(":scope > ")) return e.parentNode === scope && compound(e, s.slice(9));
  const deep = /^(\S+) ([^>\s]+)$/u.exec(s);
  if (deep) return compound(e, deep[2]!) && (e.parentNode?.closest(deep[1]!) ?? null) !== null;
  const parts = s.split(" > ");
  if (parts.length === 2) return compound(e, parts[1]!) && e.parentNode !== null && compound(e.parentNode, parts[0]!);
  return compound(e, s);
}

class Doc {
  body: El;
  listeners: Record<string, Fn[]> = {};
  rootStyle: Record<string, string> = {};
  constructor() { this.body = new El(this, "body"); }
  createElement(t: string): El { return new El(this, t); }
  createComment(): El { return new El(this, "#comment"); }
  querySelector(s: string): El | null { return this.body.querySelector(s); }
  querySelectorAll(s: string): El[] { return this.body.querySelectorAll(s); }
  getElementById(id: string): El | null { return this.body.all().find((e) => e.id === id) ?? null; }
  addEventListener(n: string, f: Fn): void { (this.listeners[n] ??= []).push(f); }
  fire(n: string): void { (this.listeners[n] ?? []).forEach((f) => f()); }
  get documentElement() {
    return { style: { setProperty: (k: string, v: string) => { this.rootStyle[k] = v; }, removeProperty: (k: string) => { delete this.rootStyle[k]; } } };
  }
}

const C: DeskConfig = { fold: ".f", cap: [], map: "#nomap", more: "alle {n} anzeigen", named: "{x} anzeigen" };

function section(doc: Doc, id?: string): El {
  const s = new El(doc, "section", ["f"], id ? { id } : {});
  s.append(new El(doc, "h2"));
  s.append(new El(doc, "li"));
  return s;
}

function boot(src: string, desktop: boolean, observer = true, cfg: DeskConfig = C) {
  const doc = new Doc();
  const head = new El(doc, "header", ["site-head"]);
  head.rect = { height: 101 };
  doc.body.append(head);
  const root = new El(doc, "div", ["desk"]);
  doc.body.append(root);
  const win: { listeners: Record<string, Fn[]>; observers: number; seen: Fn[]; frames: Fn[] } = { listeners: {}, observers: 0, seen: [], frames: [] };
  const window = {
    addEventListener: (n: string, f: Fn) => { (win.listeners[n] ??= []).push(f); },
    removeEventListener: (n: string, f: Fn) => { win.listeners[n] = (win.listeners[n] ?? []).filter((x) => x !== f); },
    matchMedia: true,
    requestAnimationFrame: (f: Fn) => { win.frames.push(f); },
    ResizeObserver: observer ? class { constructor(f: Fn) { win.observers++; win.seen.push(f); } observe(): void {} disconnect(): void { win.observers--; } } : undefined,
  };
  const mq = { matches: desktop, addEventListener: () => undefined };
  const run = (): void => {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- running the shipped script is the point
    new Function("document", "window", "matchMedia", "location", "ResizeObserver", `(${src})(${JSON.stringify(cfg)})`)(
      doc, window, () => mq, { hash: "" }, window.ResizeObserver,
    );
  };
  return { doc, root, win, run, head };
}

for (const [name, src] of [["source", DESK_JS], ["shipped", INLINE_SCRIPTS.desk]] as const) {
  describe(`#1180 review: the desk script run (${name})`, () => {
    it("a run after a swap gives the new section an id of its own, and its button opens it and hides only its own button", () => {
      const p = boot(src, true);
      const a = section(p.doc);
      p.root.append(a);
      p.run();
      const b = section(p.doc);
      p.root.append(b);
      p.doc.fire("vf:loaded");
      expect(a.id).not.toBe("");
      expect(b.id).not.toBe(a.id);
      const [ba, bb] = [a, b].map((s) => s.querySelector(".desk__more")!);
      expect(bb!.getAttribute("aria-controls")).toBe(b.id);
      bb!.click();
      expect(b.getAttribute("data-desk")).toBe("open");
      expect(bb!.hidden).toBe(true);
      expect(ba!.hidden).toBe(false);
      expect(a.getAttribute("data-desk")).toBe("folded");
    });
    it("a section the reader opened stands open when a refresh brings it back as a new element", () => {
      const p = boot(src, true);
      const a = section(p.doc, "pcard-parking");
      const n = section(p.doc);
      p.root.append(a);
      p.root.append(n);
      p.run();
      a.querySelector(".desk__more")!.click();
      const a2 = section(p.doc, "pcard-parking");
      a.replaceWith(a2);
      const n2 = section(p.doc);
      n.replaceWith(n2);
      p.doc.fire("vf:loaded");
      expect(a2.getAttribute("data-desk")).toBe("open");
      expect(a2.querySelector(".desk__more")!.hidden).toBe(true);
      // one with no id of its own is a new section to the script: folded
      expect(n2.getAttribute("data-desk")).toBe("folded");
    });
    it("a section with no row to count folds behind a button named by its heading, never \"alle 0 anzeigen\"", () => {
      const p = boot(src, true);
      const a = new El(p.doc, "section", ["f"], { id: "station-connections" });
      const h = new El(p.doc, "h2");
      h.textContent = " Verbindungen ";
      a.append(h);
      a.append(new El(p.doc, "p"));
      const bare = new El(p.doc, "section", ["f"]);
      bare.append(new El(p.doc, "p"));
      const b = section(p.doc);
      p.root.append(a);
      p.root.append(bare);
      p.root.append(b);
      p.run();
      expect(a.getAttribute("data-desk")).toBe("folded");
      expect(a.querySelector(".desk__more")!.textContent).toBe("Verbindungen anzeigen");
      expect(bare.querySelector(".desk__more")!.textContent).toBe("alle anzeigen");
      expect(b.querySelector(".desk__more")!.textContent).toBe("alle 1 anzeigen");
    });
    it("a place page's late cards (the filler's vf:filled) are collapsed as the first render's are", () => {
      const p = boot(src, true);
      p.run();
      const late = section(p.doc);
      p.root.append(late);
      expect(late.hasAttribute("data-desk")).toBe(false);
      p.doc.fire("vf:filled");
      expect(late.getAttribute("data-desk")).toBe("folded");
    });
    it("a block nested in one moved before it goes to the end of the target, once (the home map's slot after the rail list)", () => {
      const cfg: DeskConfig = { ...C, fold: "", move: [['[id="roads"] > .wide', '[id="heat"]'], ['[id="rail"] > .wide', '[id="heat"]'], ['[id="slot"]', '[id="heat"]']] };
      const p = boot(src, true, true, cfg);
      const heat = new El(p.doc, "div", [], { id: "heat" });
      const [roads] = ["roads", "rail"].map((id) => {
        const g = new El(p.doc, "section", [], { id });
        const w = new El(p.doc, "div", ["wide"], { id: `${id}-w` });
        g.append(w);
        p.root.append(g);
        return w;
      });
      const slot = new El(p.doc, "div", [], { id: "slot" });
      roads!.append(slot);
      p.root.append(heat);
      p.run();
      expect(heat.children.map((e) => e.id)).toEqual(["roads-w", "rail-w", "slot"]);
      p.doc.fire("vf:loaded");
      expect(heat.children.map((e) => e.id)).toEqual(["roads-w", "rail-w", "slot"]);
    });
    it("a click on a map's mark past the first page: a pager's kept rows are shown, its line stays closed, no step is loaded; a line that only shows rows is opened", () => {
      const p = boot(src, true, true, { ...C, map: '[id="map"]' });
      const map = new El(p.doc, "div", [], { id: "map" });
      const svg = new El(p.doc, "svg");
      map.append(svg);
      p.root.append(map);
      const card = (name: string, cls: string[]): { list: El; row: El; line: El; mark: El } => {
        const list = new El(p.doc, "ul", [], { id: `${name}-rows` });
        const row = new El(p.doc, "li", ["pcard__rest"], { id: `${name}-6` });
        list.append(new El(p.doc, "li", [], { id: `${name}-1` }));
        list.append(row);
        const line = new El(p.doc, "details", ["pcard__more", "pcard__more--rows", ...cls]);
        const box = new El(p.doc, "section");
        box.append(list);
        box.append(line);
        p.root.append(box);
        const mark = new El(p.doc, "a", [], { href: `#${name}-6` });
        svg.append(mark);
        return { list, row, line, mark };
      };
      const paged = card("parking", ["pager"]);
      const plain = card("jams", []);
      p.run();
      const click = (target: El): void => (p.root.listeners.click ?? []).forEach((f) => f({ target }));
      click(paged.mark);
      expect(paged.row.classes.has("is-hit")).toBe(true);
      expect(paged.list.classes.has("is-shown")).toBe(true);
      expect(paged.line.open).toBe(false);
      expect([paged.row, ...paged.list.children].some((e) => e.focused)).toBe(false);
      click(plain.mark);
      expect(plain.line.open).toBe(true);
      expect(plain.list.classes.has("is-shown")).toBe(false);
    });
    it("a phone runs none of it: no --desk-top, no observer, no resize listener, nothing folded", () => {
      const p = boot(src, false);
      const a = section(p.doc);
      p.root.append(a);
      p.run();
      expect(p.doc.rootStyle).toEqual({});
      expect(p.win.observers).toBe(0);
      expect(p.win.listeners.resize ?? []).toEqual([]);
      expect(a.hasAttribute("data-desk")).toBe(false);
      expect(a.id).toBe("");
    });
    it("from 1024 px it follows the header's height with one ResizeObserver across runs, reading no layout while it runs", () => {
      const p = boot(src, true);
      p.root.append(section(p.doc));
      p.run();
      p.doc.fire("vf:loaded");
      p.doc.fire("vf:main");
      expect(p.head.reads).toBe(0);
      expect(p.doc.rootStyle["--desk-top"]).toBeUndefined();
      expect(p.win.observers).toBe(1);
      // the observer's answer, after the browser's layout, carries the box: written from it, still no read
      p.win.seen[0]!([{ borderBoxSize: [{ blockSize: 100.2 }] }]);
      expect(p.doc.rootStyle["--desk-top"]).toBe("101px");
      expect(p.head.reads).toBe(0);
      // an engine whose answer has no borderBoxSize: the box is read then, inside the observer (layout is clean there)
      p.head.rect = { height: 120 };
      p.win.seen[0]!([{ contentRect: {} }]);
      expect(p.doc.rootStyle["--desk-top"]).toBe("120px");
      p.win.seen[0]!([{ borderBoxSize: [] }]);
      expect(p.head.reads).toBe(2);
    });
    it("without a ResizeObserver the height is read in the next frame and on each resize, never during the run", () => {
      const p = boot(src, true, false);
      p.root.append(section(p.doc));
      p.run();
      expect(p.head.reads).toBe(0);
      expect(p.win.frames).toHaveLength(1);
      p.win.frames[0]!();
      expect(p.doc.rootStyle["--desk-top"]).toBe("101px");
      expect(p.win.listeners.resize).toHaveLength(1);
    });
  });
}
