/**
 * #1180: the desktop dashboard's configurations and its script, judged without a browser (the layout itself is
 * `e2e/desktop-1180.e2e.ts` and `e2e/desktop-place-1180.e2e.ts`). What must be seen never folds: a road's closures, jams,
 * DWD warnings and fuel (#1173, FS-2026-11-06: fuel never folds); a place's roads, warnings and fuel.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DESK_FOLD_KEEPS, deskFirstPaintCss, selectorList } from "../src/features/desk/first-paint.js";
import { DESK_HEAT_JS, deskHeatScript, HOME_HEAT_MOVES } from "../src/features/desk/heat.js";
import { connectDesk, DESK_FROM_PX, DESK_PAGES, homeDesk, placeDesk, roadDesk, stationDesk } from "../src/features/desk/pages.js";
import { DESK_JS, deskScript } from "../src/features/desk/script.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { HOME_LIVE_MAP_SLOT } from "../src/features/live-map/rules.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const CSS = readFileSync(fileURLToPath(new URL("../src/styles/site.css", import.meta.url)), "utf8");

describe("#1180: what a desktop folds", () => {
  it("a road folds no closure, jam, DWD warning or fuel card", () => {
    const fold = roadDesk("de").fold;
    // the reference row's cards too
    expect(fold).toContain(":is(#mw-cards, .mwk-ref) > .mwk:not(#mwk-closures, #mwk-jams, #mwk-weather, #mwk-fuel):not(:has(li, tr))");
  });
  it("a place folds only the cards the server folded (no row in them, `foldCard`), and never the roads or the DWD warnings", () => {
    expect(placeDesk("de").fold).toBe(".place__cards > .pcard:not(#pcard-roads, #pcard-warnings):has(> .pcard__fold)");
  });
  it("no card with a row is folded: every selector of a card asks for none, or for the fold the server gave a card without one", () => {
    for (const f of [roadDesk, placeDesk, stationDesk, homeDesk])
      for (const part of selectorList(f("de").fold).filter((x) => /pcard|mwk/u.test(x) || /^#station-(?!sources)/u.test(x)))
        expect(part, f.name).toMatch(/:not\(:has\(li, tr\)\)$|:has\(> \.pcard__fold\)$/u);
  });
  it("the home folds the place's cards as a place page does, and never the roads, the DWD warnings or the fuel", () => {
    const fold = homeDesk("de").fold;
    expect(fold).toContain(placeDesk("de").fold);
    // Germany now's panels and the day's moments only where they carry their own fold, whose summary names the publishers (FS3)
    for (const part of selectorList(fold).filter((p) => p.startsWith("#now") || p.startsWith("#day"))) expect(part, part).toMatch(/:has\(> details\.fold\)$/u);
    // the fuel tile is never named (FS5): it carries no fold of its own (`NationalBand`'s `folds`)
    expect(fold).not.toMatch(/fuel/u);
  });
  it("the home's heat strip is the two most-affected lists, then the live map's slot, moved by its own script; the star and then the ask box go under each map", () => {
    expect(homeDesk("de").move).toBeUndefined();
    expect(HOME_HEAT_MOVES).toEqual([
      ["#now-roads > .now__widefold", "#desk-heat"],
      ["#now-rail > .now__widefold", "#desk-heat"],
      // last: the figure the loader brings after the first paint moves nothing of the strip (a layout shift above the rail list)
      [`#${HOME_LIVE_MAP_SLOT}`, "#desk-heat"],
    ]);
    expect(roadDesk("de").move).toEqual([["p.star", roadDesk("de").map], ["#desk-ask", roadDesk("de").map]]);
    expect(placeDesk("de").move).toEqual([["p.star", placeDesk("de").map], ["#desk-ask", placeDesk("de").map]]);
    expect(stationDesk("de").move).toEqual([["p.star", stationDesk("de").map], ["#desk-ask", stationDesk("de").map]]);
  });
  it("LCP 1: the heat strip moves as soon as the band is parsed, not at the end of the grid, and only the band waits for it", () => {
    const home = readFileSync(fileURLToPath(new URL("../src/layouts/Home.astro", import.meta.url)), "utf8");
    const band = home.indexOf("<NationalBand ");
    const heat = home.indexOf("<script is:inline set:html={deskHeatScript()} />");
    expect(band).toBeGreaterThan(0);
    expect(heat).toBeGreaterThan(band);
    // right after the band's column closes, as the next column's first child: nothing is parsed between the band and its move
    expect(home.slice(band, heat)).toMatch(/^<NationalBand [^\n]*\/>\n {2}<\/div>\n {2}<div class="desk__col desk__col--ask">\n(?: {2}\{\/\*[^]*?\*\/\}\n)? {2}$/u);
    // and never between the two columns: the phone's line above the connect block is a rule on the band's column and the
    // ask column standing side by side (`.desk__col--now:has(…) + .desk__col--ask`); v0.17.1's visual gate, the home 1 px short
    expect(home).toMatch(/<\/div>\n {2}<div class="desk__col desk__col--ask">/u);
    expect(readFileSync(fileURLToPath(new URL("../src/styles/site.css", import.meta.url)), "utf8")).toContain(".desk--home > .desk__col--now:has(> .block:last-child) + .desk__col--ask > .desk__stick > .block:first-child { border-top: 1px solid var(--line); }");
    expect(home.indexOf("{deskScript(homeDesk(lang))}")).toBeGreaterThan(heat);
    expect(deskHeatScript()).toBe(`(${INLINE_SCRIPTS.deskheat})(${JSON.stringify({ move: HOME_HEAT_MOVES })});`);
    expect(DESK_HEAT_JS).toContain('root.setAttribute("data-desk-heat", "");');
    expect(DESK_HEAT_JS).toMatch(/ {2}\} finally \{\n {4}root\.setAttribute\("data-desk-heat", ""\);\n {2}\}\n\}$/u);
    expect(DESK_HEAT_JS).toContain(`matchMedia("(min-width: ${String(DESK_FROM_PX)}px)")`);
    // the band (not the first row) is unseen until the mark, with the 2 s safety of a script that never ran
    expect(CSS).toContain("@media (min-width: 1024px) and (scripting: enabled) {\n  .desk--home:not([data-desk-heat]) > .desk__col--now { visibility: hidden; animation: desk-show 0s linear 2s forwards !important; }\n}");
    expect(CSS.match(/visibility: hidden; animation: desk-show/gu)).toHaveLength(1);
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
  it("no block of a dashboard waits for the script (LCP 1): the paint gate is gone, and no rule hides the grid's blocks", () => {
    expect(CSS).not.toContain("desk--wait");
    expect(CSS).not.toMatch(/\.desk[^{]*> \* \{ visibility: hidden/u);
    const dir = fileURLToPath(new URL("../src/layouts/", import.meta.url));
    let grids = 0;
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".astro"))) {
      const src = readFileSync(join(dir, f), "utf8");
      expect(src, f).not.toContain("desk--wait");
      const emits = /<script is:inline set:html=\{deskScript\(/u.test(src);
      if (emits) {
        expect(src.match(/<div class="desk desk--[a-z]+">/gu), `${f} emits the desk script for one grid`).toHaveLength(1);
        grids++;
      }
    }
    expect(grids).toBe(DESK_PAGES.length);
    expect(layout("NewsPage")).toContain('<div class="desk desk--news">');
  });
  it("the folds and caps stand closed from the first paint: the stylesheet carries the rules the configurations write, verbatim", () => {
    const begin = CSS.indexOf("   desk first paint: begin */\n");
    const end = CSS.indexOf("/* desk first paint: end */");
    expect(begin).toBeGreaterThan(0);
    expect(CSS.slice(begin + "   desk first paint: begin */\n".length, end), "regenerate it from deskFirstPaintCss()").toBe(deskFirstPaintCss());
    // every page that emits the script is in it, each selector of each fold and cap with it
    const css = deskFirstPaintCss();
    for (const [scope, c] of DESK_PAGES) {
      expect(css, scope).toContain(`.desk--${scope}:not([data-desk-on]) `);
      for (const sel of [...selectorList(c.fold), ...c.cap.flatMap(([l]) => selectorList(l))]) expect(css, `${scope}: ${sel}`).toContain(sel.startsWith(".place__cards > ") ? sel.slice(".place__cards > ".length) : sel);
    }
    // the same pages, the same selectors, as the layouts call them with
    expect(DESK_PAGES.map(([, c]) => c)).toEqual([homeDesk("de"), roadDesk("de"), placeDesk("de"), stationDesk("de"), connectDesk("de")]);
    for (const l of LIVE_LANGS) for (const f of [homeDesk, roadDesk, placeDesk, stationDesk, connectDesk]) expect({ ...f(l), more: "", named: "" }, `${f.name} ${l}`).toEqual({ ...f("de"), more: "", named: "" });
  });
  it("the first-paint rules say what the script's own rules say, and keep the line of the button it adds", () => {
    const one = deskFirstPaintCss([["x", { fold: "#a, .place__cards > #b", cap: [["ol.c", 2]], map: "#m", more: "", named: "" }]]);
    expect(one.startsWith("@media (min-width: 1024px) and (scripting: enabled) {\n")).toBe(true);
    // the folded section: its head, its sources line and the button's line; the rest not shown
    expect(one).toContain(`  .desk--x:not([data-desk-on]) .place__cards > #b:not(:has(> details.fold)) > :not(${DESK_FOLD_KEEPS}),\n  .desk--x:not([data-desk-on]) #a:not(:has(> details.fold)) > :not(${DESK_FOLD_KEEPS}) { display: none; }`);
    expect(CSS).toContain(`  .desk [data-desk="folded"] > :not(${DESK_FOLD_KEEPS}) { display: none; }`);
    expect(one).toContain('#a:not(:has(> details.fold))::after { content: ""; display: block; min-height: var(--target); }');
    expect(CSS).toContain(".desk__more { align-self: flex-start; min-height: var(--target);");
    // a card with its own fold: closed on it, its summary standing
    expect(one).toContain("#a:has(> details.fold) > .fold > .fold__summary { display: list-item; }");
    expect(one).toContain("#a:has(> details.fold) > .fold:not([open])::details-content { content-visibility: hidden; }");
    // a capped list: its first rows, then the button's line
    expect(one).toContain("  .desk--x:not([data-desk-on]) ol.c > :nth-child(n+3) { display: none; }");
    expect(one).toContain('  .desk--x:not([data-desk-on]) ol.c:has(> :nth-child(3))::after { content: ""; display: block; min-height: var(--target); }');
    expect(selectorList("a, b:not(c, d), e:has(> f)")).toEqual(["a", "b:not(c, d)", "e:has(> f)"]);
  });
  it("the first-paint rules hold until the first run is over, a throw or no script support included", () => {
    expect(DESK_JS).toContain('function on() { root.setAttribute("data-desk-on", ""); }');
    expect(DESK_JS).toContain("if (!window.matchMedia) return on();");
    expect(DESK_JS).toMatch(/ {2}try \{\n {4}run\(\);\n {2}\} finally \{\n {4}on\(\);\n {2}\}\n\}$/u);
    // the mark ends the first-paint rules only: no other rule reads it
    expect(CSS.match(/\[data-desk-on\]/gu)?.length).toBe(deskFirstPaintCss().match(/\[data-desk-on\]/gu)?.length);
  });
  it("the ask box and the star stand on a desktop only under their map, so moving them there shifts nothing", () => {
    expect(CSS).toContain("  .desk:has(:is(.motorway__map, #place-ampel, #pcard-station-nearby)) #desk-ask:not(:is(.motorway__map, #place-ampel, #pcard-station-nearby) > *) { display: none; }");
    expect(CSS).toContain("  .desk .star[data-desk-move]:not(:is(.motorway__map, #place-ampel, #pcard-station-nearby) > *),");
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

  it("a home without a place stands Germany now's four domains in the journey's order, never two in one column: the road's beside the rail's three, then the energy's and the parking's halves", () => {
    const desk = CSS.slice(CSS.indexOf(".desk--home .now > .wrap { columns: 2;"));
    expect(desk).toContain(".desk--home:not(:has(.place__cards)) .now > .wrap { columns: auto; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));");
    expect(desk).toContain(".desk--home:not(:has(.place__cards)) #now-rail { grid-column: span 3; }");
    expect(desk).toContain(".desk--home:not(:has(.place__cards)) :is(#now-energy, #now-parking) { grid-column: span 2; }");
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
