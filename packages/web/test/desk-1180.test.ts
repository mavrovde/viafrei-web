/**
 * #1180: the desktop dashboard's configurations and its script, judged without a browser (the layout itself is
 * `e2e/desktop-1180.e2e.ts` and `e2e/desktop-place-1180.e2e.ts`). What must be seen never folds: a road's closures, jams,
 * DWD warnings and fuel (#1173, FS-2026-11-06: fuel never folds); a place's roads, warnings and fuel.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DESK_FROM_PX, DESK_JS, connectDesk, deskScript, homeDesk, placeDesk, roadDesk, stationDesk } from "../src/lib/desk.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { HOME_LIVE_MAP_SLOT } from "../src/lib/live-map.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const CSS = readFileSync(fileURLToPath(new URL("../src/styles/site.css", import.meta.url)), "utf8");

describe("#1180: what a desktop folds", () => {
  it("a road folds no closure, jam, DWD warning or fuel card", () => {
    const fold = roadDesk("de").fold;
    for (const id of ["mwk-closures", "mwk-jams", "mwk-weather", "mwk-fuel"]) expect(fold, id).toContain(`:not(#${id})`);
    // the reference row's fuel card too
    expect(fold).toMatch(/\.mwk-ref > \.mwk:not\(#mwk-fuel\)/u);
  });
  it("a place folds its cards by name, and never the roads, the DWD warnings or the fuel", () => {
    const ids = [...placeDesk("de").fold.matchAll(/#pcard-([a-z]+)/gu)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(0);
    for (const never of ["roads", "warnings", "fuel"]) expect(ids, never).not.toContain(never);
    // every folded card is named by its id, never by a selector that could reach another card
    for (const part of placeDesk("de").fold.split(", ")) expect(part).toMatch(/^\.place__cards > #pcard-[a-z]+$/u);
  });
  it("the home folds the place's cards as a place page does, and never the roads, the DWD warnings or the fuel", () => {
    const fold = homeDesk("de").fold;
    const ids = [...fold.matchAll(/#pcard-([a-z]+)/gu)].map((m) => m[1]);
    expect(ids).toEqual([...placeDesk("de").fold.matchAll(/#pcard-([a-z]+)/gu)].map((m) => m[1]));
    for (const never of ["roads", "warnings", "fuel"]) expect(ids, never).not.toContain(never);
    // Germany now's panels and the day's moments only where they carry their own fold, whose summary names the publishers (FS3)
    for (const part of fold.split(", ").filter((p) => p.startsWith("#now") || p.startsWith("#day"))) expect(part, part).toMatch(/:has\(> details\.fold\)$/u);
    // the fuel tile is never named (FS5): it carries no fold of its own (`NationalBand`'s `folds`)
    expect(fold).not.toMatch(/fuel/u);
  });
  it("the home's heat strip is the two most-affected lists, moved into the strip, the live map's slot last; the star and then the ask box go under each map", () => {
    expect(homeDesk("de").move).toEqual([
      ["#now-roads > .now__widefold", "#desk-heat"],
      ["#now-rail > .now__widefold", "#desk-heat"],
      // last: the figure the loader brings after the first paint moves nothing of the strip (a layout shift above the rail list)
      [`#${HOME_LIVE_MAP_SLOT}`, "#desk-heat"],
    ]);
    expect(roadDesk("de").move).toEqual([["p.star", roadDesk("de").map], ["#desk-ask", roadDesk("de").map]]);
    expect(placeDesk("de").move).toEqual([["p.star", placeDesk("de").map], ["#desk-ask", placeDesk("de").map]]);
    expect(stationDesk("de").move).toEqual([["p.star", stationDesk("de").map], ["#desk-ask", stationDesk("de").map]]);
  });
  it("the connect page closes on a desktop the folds a phone closes, and caps the live answers to three", () => {
    expect(connectDesk("de").fold.split(", ")).toEqual(["#answers > .wrap", "#sources > .wrap", "#asks > .wrap"]);
    expect(connectDesk("de").cap).toEqual([["#answers .cards", 3]]);
  });
  it("the button's words are the page's language, with the count to fill", () => {
    for (const lang of LIVE_LANGS) {
      expect(roadDesk(lang).more, lang).toContain("{n}");
      expect(placeDesk(lang).more, lang).toBe(roadDesk(lang).more);
    }
  });
});

describe("#1180: the dashboard's width from the first paint", () => {
  const layout = (name: string): string => readFileSync(fileURLToPath(new URL(`../src/layouts/${name}.astro`, import.meta.url)), "utf8");
  it("every layout that draws a dashboard says so to the shell, and the stylesheet reads the root's class, not the grid under it", () => {
    // read from `body:has(.desk)`, the header widened once the grid was parsed: a layout shift of the whole header row
    expect(CSS).not.toMatch(/:has\(\.desk\)/u);
    expect(CSS).toMatch(/html\.has-desk \{ --max: /u);
    for (const name of ["Home", "PlacePage", "MotorwayPage", "StationPage", "ConnectPage", "NewsPage"]) {
      const src = layout(name);
      expect(src, name).toMatch(/class="desk desk--/u);
      expect(/<Base\b[^>]*\bdesk=\{true\}/u.test(src), `${name} passes desk`).toBe(true);
    }
    expect(layout("Base")).toContain('<html lang={htmlLangOf(lang)} class={desk ? "has-desk" : undefined}>');
  });
  it("no block of a dashboard is painted before the script laid it out: a waiting grid's blocks wait for its mark, with a safety, only where a script runs", () => {
    // a paint while the grid was still parsed showed the phone's order first, and the script's moves then shifted the
    // column under them (CLS 0.11-0.14 on a busy device)
    expect(CSS).toMatch(/@media \(min-width: 1024px\) and \(scripting: enabled\) \{\n {2}\.desk\.desk--wait:not\(\[data-desk-on\]\) > \* \{ visibility: hidden; animation: desk-show 0s linear 2s forwards !important; \}/u);
    expect(CSS).toMatch(/@keyframes desk-show \{ to \{ visibility: visible; \} \}/u);
    // only the waiting grids are held: no other rule of the stylesheet hides a dashboard's blocks
    expect(CSS.match(/:not\(\[data-desk-on\]\)/gu)).toHaveLength(1);
    // the mark on every way out: no script support, the end of the first run, and a throw in it
    expect(DESK_JS).toContain('function on() { root.setAttribute("data-desk-on", ""); }');
    expect(DESK_JS).toContain("if (!window.matchMedia) return on();");
    expect(DESK_JS).toMatch(/ {2}try \{\n {4}run\(\);\n {2}\} finally \{\n {4}on\(\);\n {2}\}\n\}$/u);
  });
  it("a grid waits for the desk script only where its layout emits that script, and every layout that emits it marks its grid", () => {
    // a waiting grid with no script would stay blank for the safety's 2 s on every desktop view (the news page has none)
    const dir = fileURLToPath(new URL("../src/layouts/", import.meta.url));
    const layouts = readdirSync(dir).filter((f) => f.endsWith(".astro"));
    let waiting = 0;
    for (const f of layouts) {
      const src = readFileSync(join(dir, f), "utf8");
      const grids = src.match(/<div class="desk desk--[a-z]+(?: desk--wait)?">/gu) ?? [];
      const emits = /<script is:inline set:html=\{deskScript\(/u.test(src);
      for (const g of grids) {
        expect(g.includes(" desk--wait"), `${f}: ${g} waits only with the desk script emitted`).toBe(emits);
        if (emits) waiting++;
      }
      if (emits) expect(grids, `${f} emits the desk script for one grid`).toHaveLength(1);
    }
    expect(waiting).toBe(5);
    expect(layout("NewsPage")).toContain('<div class="desk desk--news">');
  });
});

describe("#1180: the script", () => {
  it("is the minified function the page carries, called with its configuration, with no `</` that could end the script", () => {
    expect(INLINE_SCRIPTS.desk.length).toBeGreaterThan(200);
    const s = deskScript({ ...roadDesk("de"), more: "</script>{n}" });
    expect(s.startsWith(`(${INLINE_SCRIPTS.desk})(`)).toBe(true);
    expect(s).not.toContain("</");
  });
  it("runs from the stylesheet's own breakpoint, and a phone runs none of it", () => {
    expect(DESK_JS).toContain(`(min-width: ${String(DESK_FROM_PX)}px)`);
    expect(CSS).toContain(`@media (min-width: ${String(DESK_FROM_PX)}px)`);
    // the rows a desktop alone shows are hidden below the same breakpoint
    expect(CSS).toContain(`@media (max-width: ${String(DESK_FROM_PX - 0.02)}px) { .topitems__extra`);
  });
  it("stores nothing and asks nothing", () => {
    for (const s of [DESK_JS, INLINE_SCRIPTS.desk]) {
      expect(s).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|fetch\(|XMLHttpRequest|sendBeacon/u);
    }
  });
});

describe("a star the desk moves under a map is hidden from the first paint (data-desk-move)", () => {
  const layout = (name: string): string => readFileSync(fileURLToPath(new URL(`../src/layouts/${name}.astro`, import.meta.url)), "utf8");
  // the markup the server's HTML carries for a desk selector: `.x` is `class="x`, `#x` is `id="x"`
  const marker = (sel: string): string => (sel.startsWith("#") ? `id="${sel.slice(1)}"` : `class="${sel.slice(1)}`);
  const cases = [
    ["MotorwayPage", roadDesk("de")],
    ["PlacePage", placeDesk("de")],
    ["StationPage", stationDesk("de")],
  ] as const;

  it.each(cases)("%s marks its star by the same selector its desk moves the star into", (name, desk) => {
    const into = desk.move?.find(([what]) => what === "p.star")?.[1];
    expect(into, `${name}: the desk moves p.star`).toBeDefined();
    // a streamed page's star is in its late body, written once the cards are read (`MotorwayBody`, `StationMain`, `PlaceLate`)
    const body = { MotorwayPage: "MotorwayBody", StationPage: "StationMain", PlacePage: "PlaceLate" }[name as string];
    const text = body === undefined ? layout(name) : readFileSync(fileURLToPath(new URL(`../src/components/${body}.astro`, import.meta.url)), "utf8");
    const star = /<Star [^>]*moves=\{[^}]*?\.includes\('([^']*)'\)\}/u.exec(text);
    expect(star, `${name}: <Star moves={….includes('…')}>`).not.toBeNull();
    expect(star![1], name).toContain(marker(into!));
  });

  it("a home without a place stands Germany now's four domains one per column, in order, never two in one (0.11.7)", () => {
    const desk = CSS.slice(CSS.indexOf(".desk--home .now > .wrap { columns: 2;"));
    expect(desk).toContain(".desk--home:not(:has(.place__cards)) .now > .wrap { columns: 4; }");
    expect(desk).toContain(".desk--home:not(:has(.place__cards)) .now__group + .now__group { break-before: column; }");
  });
  it("site.css hides a marked star not yet moved, inside the 1024 px media block", () => {
    const rule = ".desk .star[data-desk-move]:not(:is(.motorway__map, #place-ampel, #pcard-station-nearby) > *)";
    const at = CSS.indexOf(rule);
    expect(at, "the rule").toBeGreaterThan(-1);
    const open = CSS.lastIndexOf("@media (min-width: 1024px) {", at);
    expect(open, "a 1024 px media block before it").toBeGreaterThan(-1);
    let depth = 0;
    for (let i = CSS.indexOf("{", open); i < at; i++) {
      if (CSS[i] === "{") depth++;
      else if (CSS[i] === "}") depth--;
      expect(depth, "the block is still open at the rule").toBeGreaterThan(0);
    }
    expect(depth, "the rule stands at the block's top level").toBe(1);
    expect(CSS.slice(at, CSS.indexOf("}", at)), "it hides the star").toMatch(/\{\s*display:\s*none;\s*$/u);
  });
});
