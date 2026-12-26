/**
 * #1183: the live map's shell half (`src/features/live-map`) — no browser (the browser half is `e2e/live-map-1183.e2e.ts`).
 *
 *  - the overlay route passes the digest's answer on only in its shape, with its ETag; a 304, a frame still being read
 *    (503 + Retry-After) and a refusal are passed on as such; a position or any other parameter is refused (LM23);
 *  - the script's drawing rule is the digest's (`drawnAs`, the same table as `live-map-1183.test.ts` there);
 *  - a toggle is stored only inside its click handler (the click-only rule, AC 8);
 *  - AC 6: the script, minified, is under 40 KB gzip (it is about 3 KB).
 */
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { hasLiveMap } from "../src/features/live-map/figure.js";
import { isOverlay } from "../src/features/live-map/guards.js";
import { LAYER_KEYS } from "../src/features/live-map/layers.js";
import { HOME_LIVE_MAP_SLOT, LIVE_MAP_SCRIPT_ROUTE } from "../src/features/live-map/rules.js";
import { LIVE_MAP_JS, liveMapScript, liveMapScriptFile, liveMapScriptVersion } from "../src/features/live-map/script.js";

const CREDITS: Record<string, string> = Object.fromEntries(LAYER_KEYS.map((k) => [k, `<p class="credit">BKG ${k}</p>`]));
const PAYLOAD = JSON.stringify({ at: null, roads: [["A1", "closure", 1, "A1 · 1 Sperrung"], ["A7", "", 0, "A7"]], kreise: [["05315", 2, "Köln · Markante Wetterwarnung"]], credits: CREDITS, hours: [[0, "00:00"]] });


describe("isOverlay (#1183)", () => {
  it("accepts the digest's shape and nothing else", () => {
    expect(isOverlay(PAYLOAD)).toBe(true);
    expect(isOverlay("<p>x</p>")).toBe(false);
    expect(isOverlay(JSON.stringify({ roads: [], hours: [], at: null }))).toBe(false);
    expect(isOverlay(JSON.stringify({ roads: [["A1", "burning", 0, "x"]], credits: CREDITS, hours: [], at: null }))).toBe(false);
    expect(isOverlay(JSON.stringify({ roads: [], credits: { ...CREDITS, "1100": "<script>x</script>" }, hours: [], at: null }))).toBe(false);
    expect(isOverlay(JSON.stringify({ roads: [], credits: { ...CREDITS, "0000": '<a onclick="x">' }, hours: [], at: null }))).toBe(false);
    // the sixteen combinations, each present; a past frame's kreise is null; a Kreis key is an AGS and a level 1–4
    const fifteen = Object.fromEntries(Object.entries(CREDITS).filter(([k]) => k !== "0101"));
    expect(isOverlay(JSON.stringify({ roads: [], credits: fifteen, hours: [], at: null, kreise: [] }))).toBe(false);
    expect(isOverlay(JSON.stringify({ roads: [], credits: CREDITS, hours: [], at: "08:00", kreise: null }))).toBe(true);
    // #1313: a stale copy's read time is Berlin HH:MM, or null; anything else (markup included) refuses the payload
    expect(isOverlay(JSON.stringify({ roads: [], credits: CREDITS, hours: [], at: null, kreise: [], warnAt: "11:47" }))).toBe(true);
    expect(isOverlay(JSON.stringify({ roads: [], credits: CREDITS, hours: [], at: null, kreise: [], warnAt: null }))).toBe(true);
    expect(isOverlay(JSON.stringify({ roads: [], credits: CREDITS, hours: [], at: null, kreise: [], warnAt: "<b>x</b>" }))).toBe(false);
    expect(isOverlay(JSON.stringify({ roads: [], credits: CREDITS, hours: [], at: null, kreise: [], warnAt: 1147 }))).toBe(false);
    expect(isOverlay(JSON.stringify({ roads: [], credits: CREDITS, hours: [], at: null, kreise: [["Köln", 2, "x"]] }))).toBe(false);
    expect(isOverlay(JSON.stringify({ roads: [], credits: CREDITS, hours: [], at: null, kreise: [["05315", 0, "x"]] }))).toBe(false);
  });
});


/** The digest's table (`packages/digest/src/presentation/live-map-1183.test.ts`, `DRAWN_TABLE`), row for row. */
const DRAWN_TABLE: readonly (readonly [string, boolean, string, string | null])[] = [
  ["closure", true, "11", "closure"],
  ["closure", true, "10", "closure"],
  ["closure", true, "01", "roadworks"],
  ["closure", false, "01", null],
  ["jam", false, "11", "jam"],
  ["roadworks", true, "11", "roadworks"],
  ["roadworks", true, "10", "line"],
  ["roadworks", true, "01", "roadworks"],
  ["free", false, "11", "line"],
  ["free", false, "01", null],
  ["", false, "11", "line"],
  ["", false, "00", null],
  ["closure", true, "00", null],
];

describe("the script's drawing rule is the digest's (#1183)", () => {
  const src = /function drawn\(state, works\) \{[\s\S]*?\n\}/.exec(LIVE_MAP_JS)?.[0];
  it("is found in the script", () => expect(src).toBeDefined());
  it.each(DRAWN_TABLE)("state %s, works %s, layers %s → %s", (state, works, k, want) => {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the script's own text, run as the browser runs it
    const make = new Function("layers", `${src!}; return drawn;`) as (l: { roads: boolean; works: boolean }) => (s: string, w: boolean) => string | null;
    const drawn = make({ roads: k[0] === "1", works: k[1] === "1" });
    expect(drawn(state, works)).toBe(want);
  });
});

describe("the click-only rule (AC 8) and the script's size (AC 6)", () => {
  it("stores a toggle only inside its click listener, and reads no position", () => {
    const sets = [...LIVE_MAP_JS.matchAll(/localStorage\.setItem/g)];
    expect(sets).toHaveLength(1);
    const click = LIVE_MAP_JS.indexOf('addEventListener("click", function (ev)');
    expect(click).toBeGreaterThan(0);
    const at = sets[0]!.index;
    expect(at).toBeGreaterThan(click);
    expect(at - click).toBeLessThan(300);
    expect(LIVE_MAP_JS).not.toMatch(/geolocation|viafrei\.place/);
  });
  it("the minified script is under 40 KB gzip", () => {
    const text = liveMapScript("de");
    expect(text).toContain(INLINE_SCRIPTS.lmap);
    expect(gzipSync(text).length).toBeLessThan(40 * 1024);
  });
});



describe("LM12: the script writes nothing of the CC BY-SA layer into the base svg", () => {
  const sa = /function paintSa\(\) \{[\s\S]*?\n\}/.exec(LIVE_MAP_JS)?.[0] ?? "";
  it("its own <svg>, its own credit block; the base svg is never its parent", () => {
    expect(sa).toContain('createElementNS(NS, "svg")');
    expect(sa).toContain("saSvg.appendChild(u)");
    expect(sa).not.toMatch(/\bsvg\.(appendChild|insertBefore|setAttribute)|roadsG|geo\.(rail|dots|kreise)\.(appendChild|setAttribute)/);
  });
});

describe("#1183 part 5: one script for every live map on a page", () => {
  it("names a page with a live map whatever the figure's id, and nothing else", () => {
    for (const id of ["lmap", "lmap-land", "lmap-road", "lmap-home"]) expect(hasLiveMap(`<figure class="motorway__map motorway-overview lmap" id="${id}">`), id).toBe(true);
    expect(hasLiveMap('<figure class="stmap">')).toBe(false);
    expect(hasLiveMap(`<div class="lmap-slot" id="${HOME_LIVE_MAP_SLOT}" hidden></div>`)).toBe(false);
  });
});

describe("#1183 part 5: the home asks for its map, then adds the same script as a file", () => {
  it("the script file is the inline script's exact text, kept a year and immutable under its version; another version is refused", async () => {
    const v = liveMapScriptVersion();
    const r = liveMapScriptFile(new Request(`http://shell${LIVE_MAP_SCRIPT_ROUTE}?lang=de&v=${v}`));
    expect([r.status, r.headers.get("content-type"), r.headers.get("cache-control")]).toEqual([200, "text/javascript; charset=utf-8", "public, max-age=31536000, immutable"]);
    expect(await r.text()).toBe(liveMapScript("de"));
    // immutable is safe only while the version names the whole body: the body is the hashed text and the address's lang
    expect(liveMapScript("de")).toBe(`(${INLINE_SCRIPTS.lmap})({"lang":"de"});`);
    expect(v).toBe(createHash("sha256").update(INLINE_SCRIPTS.lmap).digest("base64url").slice(0, 12));
    for (const q of ["lang=de&v=old", `lang=xx&v=${v}`, "lang=de", `lang=de&v=${v}&x=1`]) expect(liveMapScriptFile(new Request(`http://shell${LIVE_MAP_SCRIPT_ROUTE}?${q}`)).status, q).toBe(400);
  });
});
