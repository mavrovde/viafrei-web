/**
 * LCP 1 (owner 2026-12-20): the home's heat strip script (`DESK_HEAT_JS`, the minified text the page ships) run against a
 * stub DOM. From 1024 px it moves the two lists and the live map's slot into the strip in their order, each place in the
 * band held by a comment; below it moves nothing, and a narrowing puts every block back. Its mark (`data-desk-heat`),
 * which the band waits for unseen, is set on every way out: a phone, no `matchMedia`, a throw.
 */
import { describe, expect, it } from "vitest";
import { HOME_HEAT_MOVES } from "../src/features/desk/heat.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";

class Node0 {
  parentNode: Node0 | null = null;
  children: Node0[] = [];
  attrs: Record<string, string> = {};
  constructor(readonly name: string) {}
  setAttribute(n: string, v: string): void { this.attrs[n] = v; }
  hasAttribute(n: string): boolean { return n in this.attrs; }
  append(c: Node0): void {
    c.parentNode?.children.splice(c.parentNode.children.indexOf(c), 1);
    this.children.push(c);
    c.parentNode = this;
  }
  before(c: Node0): void {
    const p = this.parentNode!;
    p.children.splice(p.children.indexOf(this), 0, c);
    c.parentNode = p;
  }
  replaceWith(c: Node0): void {
    const p = this.parentNode!;
    c.parentNode?.children.splice(c.parentNode.children.indexOf(c), 1);
    p.children.splice(p.children.indexOf(this), 1, c);
    c.parentNode = p;
    this.parentNode = null;
  }
  contains(o: Node0): boolean {
    for (let e: Node0 | null = o; e; e = e.parentNode) if (e === this) return true;
    return false;
  }
}

type Mq = { matches: boolean; listeners: (() => void)[]; addEventListener: (n: string, f: () => void) => void };

function page(wide: boolean, opts: { matchMedia?: boolean; throws?: boolean } = {}) {
  const desk = new Node0("desk");
  const roads = new Node0("now-roads");
  const rail = new Node0("now-rail");
  const heat = new Node0("desk-heat");
  const mw = new Node0("roads-fold");
  const st = new Node0("rail-fold");
  const slot = new Node0("slot");
  desk.append(roads);
  desk.append(rail);
  desk.append(heat);
  roads.append(mw);
  mw.append(slot);
  rail.append(st);
  const by: Record<string, Node0> = { ".desk--home": desk, "#now-roads > .now__widefold": mw, "#now-rail > .now__widefold": st, "#desk-heat": heat, "#lmap-home-slot": slot };
  const mq: Mq = { matches: wide, listeners: [], addEventListener: (_n, f) => mq.listeners.push(f) };
  const document = {
    querySelector: (s: string) => {
      if (opts.throws === true && s !== ".desk--home") throw new Error("boom");
      return by[s] ?? null;
    },
    createComment: () => new Node0("#comment"),
  };
  const window = opts.matchMedia === false ? {} : { matchMedia: () => mq };
  const run = (): void => {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- running the shipped script is the point (as desk-run-1180)
    const fn = new Function("document", "window", "matchMedia", `return ${INLINE_SCRIPTS.deskheat};`)(document, window, (window as { matchMedia?: () => Mq }).matchMedia) as (c: unknown) => void;
    fn({ move: HOME_HEAT_MOVES });
  };
  return { desk, roads, rail, heat, mw, st, slot, mq, run };
}

describe("LCP 1: the home's heat strip script", () => {
  it("from 1024 px moves the motorways, the stations, then the live map's slot into the strip, and marks the grid", () => {
    const p = page(true);
    p.run();
    expect(p.heat.children).toEqual([p.mw, p.st, p.slot]);
    expect(p.roads.children.map((c) => c.name)).toEqual(["#comment"]);
    expect(p.rail.children.map((c) => c.name)).toEqual(["#comment"]);
    expect(p.mw.children.map((c) => c.name)).toEqual(["#comment"]);
    expect(p.desk.hasAttribute("data-desk-heat")).toBe(true);
  });
  it("below 1024 px moves nothing and marks the grid; a narrowing puts every block back in its place, a widening moves them again", () => {
    const phone = page(false);
    phone.run();
    expect(phone.heat.children).toEqual([]);
    expect(phone.roads.children).toEqual([phone.mw]);
    expect(phone.mw.children).toEqual([phone.slot]);
    expect(phone.desk.hasAttribute("data-desk-heat")).toBe(true);
    const p = page(true);
    p.run();
    p.mq.matches = false;
    p.mq.listeners.forEach((f) => f());
    expect(p.heat.children).toEqual([]);
    expect(p.roads.children).toEqual([p.mw]);
    expect(p.rail.children).toEqual([p.st]);
    expect(p.mw.children).toEqual([p.slot]);
    p.mq.matches = true;
    p.mq.listeners.forEach((f) => f());
    expect(p.heat.children).toEqual([p.mw, p.st, p.slot]);
  });
  it("marks the grid with no matchMedia and when it throws, so the band never waits for the 2 s safety", () => {
    const none = page(true, { matchMedia: false });
    none.run();
    expect(none.heat.children).toEqual([]);
    expect(none.desk.hasAttribute("data-desk-heat")).toBe(true);
    const bad = page(true, { throws: true });
    expect(() => bad.run()).toThrow("boom");
    expect(bad.desk.hasAttribute("data-desk-heat")).toBe(true);
  });
});
