/**
 * The place card's fuel prices when the cards come after the page's script ran (prod 2026-12-18, Alsdorf): a render
 * whose cards missed its deadline holds the filler's placeholder, the fuel script runs on it and finds no slot, and the
 * filler (`lib/fill.ts`, `vf:filled`) or the location island (`vf:loaded`) puts the cards in later. The script looks for
 * slots again after each, so the card asks its prices; before, it listened to `vf:swapped` alone, and the card kept its
 * no-script sentence with nothing asked.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLACE_FUEL_RESCAN_EVENTS, placeFuelScript } from "../src/lib/place-fuel.js";

type Line = { hidden: boolean; style: { visibility: string } };
const line = (hidden: boolean): Line => ({ hidden, style: { visibility: "" } });

class AtOnceInView {
  constructor(private readonly cb: (es: { isIntersecting: boolean }[]) => void) {}
  observe(): void {
    this.cb([{ isIntersecting: true }]);
  }
  disconnect(): void {}
}

const run = (script: string, args: Record<string, unknown>): void => {
  const names = Object.keys(args);
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- running the shipped script is the point
  new Function(...names, script)(...names.map((k) => args[k]));
};

/** A page whose cards are not in it yet: `arrive()` puts them in, as the filler or the island does, then tells `event`. */
function latePage() {
  const j = line(false), l = line(true), f = line(true);
  const out = { innerHTML: "", firstElementChild: null, addEventListener: () => {} };
  const place = { querySelector: (s: string) => (s === "a.place__page" ? { getAttribute: () => "/de/place/alsdorf-staedteregion-aachen" } : null) };
  const slot = {
    querySelector: (s: string) => ({ ".pcard__fuelout": out, ".pcard__fuelloading": l, ".pcard__fuelfailed": f, ".pcard__fueljs": j })[s] ?? null,
    closest: (s: string) => (s === ".place" ? place : null),
  };
  const slots: (typeof slot)[] = [];
  const listeners = new Map<string, (() => void)[]>();
  const fetched: string[] = [];
  const document = {
    hidden: false,
    querySelectorAll: (s: string) => (s === ".pcard__fuelslot" ? slots : []),
    querySelector: () => null,
    addEventListener: (e: string, fn: () => void) => listeners.set(e, [...(listeners.get(e) ?? []), fn]),
    removeEventListener: () => {},
  };
  run(placeFuelScript(), {
    document,
    location: { pathname: "/de/place/alsdorf-staedteregion-aachen", search: "" },
    localStorage: { getItem: () => null, setItem: () => {} },
    fetch: (u: string) => {
      fetched.push(u);
      return new Promise(() => {});
    },
    setTimeout,
    IntersectionObserver: AtOnceInView,
  });
  const arrive = (event: string): void => {
    slots.push(slot);
    for (const fn of listeners.get(event) ?? []) fn();
  };
  return { j, fetched, arrive };
}

describe("the fuel card of cards put in after the script ran asks its prices", () => {
  for (const event of ["vf:filled", "vf:loaded", "vf:swapped"]) {
    it(`cards that came with ${event}: the no-script sentence goes and the prices are asked once`, async () => {
      const p = latePage();
      // the placeholder: no slot, nothing asked
      expect(p.fetched).toEqual([]);
      p.arrive(event);
      await new Promise((r) => setTimeout(r, 0));
      expect(p.j.hidden).toBe(true);
      expect(p.fetched).toEqual(["/fragment/place-fuel?place=alsdorf-staedteregion-aachen&lang=de"]);
      // a second event of the same cards asks nothing more (a slot is asked once)
      p.arrive(event);
      await new Promise((r) => setTimeout(r, 0));
      expect(p.fetched).toHaveLength(1);
    });
  }

  it("the events are the filler's and the island's own", () => {
    const fill = readFileSync(new URL("../src/lib/fill.ts", import.meta.url), "utf8");
    const island = readFileSync(new URL("../src/location/island.ts", import.meta.url), "utf8");
    const refresh = readFileSync(new URL("../src/lib/card-refresh.ts", import.meta.url), "utf8");
    expect(PLACE_FUEL_RESCAN_EVENTS).toEqual(["vf:swapped", "vf:filled", "vf:loaded"]);
    expect(fill).toContain('new w.CustomEvent("vf:filled"');
    expect(island).toContain('fire("vf:loaded"');
    expect(refresh).toContain('new CustomEvent("vf:swapped")');
  });

  it("a place block whose cards are a placeholder carries the script", () => {
    const src = readFileSync(new URL("../src/components/PlaceBlock.astro", import.meta.url), "utf8");
    expect(src).toContain("const fuelScript = PLACE_FUEL_FRAGMENT_ON && (place !== null || deferred !== null);");
  });
});
