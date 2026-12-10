/**
 * #890: the shell half of "around you" — the POST route the island calls, the radius of the address, and the
 * constants held equal to the digest's (the site may not import the digest, so its source is read).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AROUND_CHIPS_KM, AROUND_DEFAULT_KM, AROUND_MAX_KM, AROUND_MIN_KM } from "../src/lib/motorway-around.js";
import { motorwayViewQuery } from "../src/lib/motorway.js";

const DIGEST = readFileSync(join(import.meta.dirname, "../../../.pinned/app/packages/digest/dist/src/analysis/motorway-around.js"), "utf8");

describe("the radius constants are the digest's", () => {
  // cross-repo(viafrei): asserts TypeScript source text (a type, a `readonly`/`as const` declaration) that the released viafrei-app ships compiled, so it cannot be decided here (viafrei-web#2, docs/moved-from-viafrei.md)
  it.skip("chips, default and bounds", () => {
    expect(DIGEST).toContain(`RADIUS_CHIPS_KM = [${AROUND_CHIPS_KM.join(", ")}] as const`);
    expect(DIGEST).toContain(`RADIUS_DEFAULT_KM = ${String(AROUND_DEFAULT_KM)};`);
    expect(DIGEST).toContain(`RADIUS_MIN_KM = ${String(AROUND_MIN_KM)};`);
    expect(DIGEST).toContain(`RADIUS_MAX_KM = ${String(AROUND_MAX_KM)};`);
  });
});

describe("the radius of the address (?r=)", () => {

  it("is a view option a redirect keeps (and the canonical drops: the page is a variant)", () => {
    expect(motorwayViewQuery(new URLSearchParams("r=10"))).toBe("r=10");
    expect(motorwayViewQuery(new URLSearchParams("f=1&layer=parking&r=10"))).toBe("f=1&layer=parking&r=10");
    expect(motorwayViewQuery(new URLSearchParams("r=x"))).toBe("");
  });
});


describe("2.3.8: the page's main block follows the radius (owner 2026-10-21)", () => {





  it("the page's scripts are run again when the main block is swapped (vf:main), so its buttons work", async () => {
    const { rebindOnMainSwap } = await import("../src/lib/motorway-around.js");
    let runs = 0;
    const listeners: (() => void)[] = [];
    const doc = { addEventListener: (k: string, f: () => void) => (k === "vf:main" ? listeners.push(f) : undefined) };
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- running the shipped wrapper is the point
    new Function("document", "hit", rebindOnMainSwap("hit();"))(doc, () => (runs += 1));
    expect(runs).toBe(1);
    listeners.forEach((f) => f());
    expect(runs).toBe(2);
    expect(rebindOnMainSwap("")).toBe("");
    const page = readFileSync(join(import.meta.dirname, "..", "src", "layouts", "MotorwayPage.astro"), "utf8");
    expect(page).toContain('id="motorway-main"');
    expect(page).toMatch(/set:html=\{rebindOnMainSwap\(/);
  });
});




describe("2.4.6: a place the ADDRESS names wins over the IP guess (owner, the A4 with ?at=ags:14612000)", () => {
  it("MotorwayPage hands the chosen source to the island, which treats it as fixed (no IP, no remembered place, no fix replaces it)", () => {
    const page = readFileSync(join(import.meta.dirname, "..", "src", "layouts", "MotorwayPage.astro"), "utf8");
    expect(page).toContain('around.ip.source === "chosen" ? "chosen" : "ip"');
    const island = readFileSync(join(import.meta.dirname, "..", "src", "location", "island.ts"), "utf8");
    // #1187 reads the server's source once (`SRC`); "chosen" is still one of the sources that fix the place
    expect(island).toMatch(/const SRC = cfg\.server\.source;/);
    expect(island).toMatch(/const fixed = [^;]*SRC === "chosen"/);
  });
});

