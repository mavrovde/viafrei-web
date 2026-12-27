/**
 * Review N2 (2.3.23): the lamp dot beside a row's state word (`mw-lamp--<lamp>`) appears on the road page's crossings
 * card AND on the place page's Autobahn and Nachbarorte cards — so its rules live in the stylesheet every page loads
 * (`site.css`, through `Base.astro`), never only in the road page's inline rules.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { siteCss } from "./site-css.js";

const STYLES = join(import.meta.dirname, "..", "src", "styles");
const site = siteCss();
const road = readFileSync(join(STYLES, "motorway-page.css"), "utf8");
const base = readFileSync(join(import.meta.dirname, "..", "src", "layouts", "Base.astro"), "utf8");

describe("review N2: the lamp dot is styled on every page that shows it", () => {
  it("site.css (loaded by Base on every page) holds the dot and each colour; the road page's own rules hold none", () => {
    // Base links the one sheet (`styles/sheet.css`), and the sheet imports site.css
    expect(base).toMatch(/import siteSheet from "\.\.\/styles\/sheet\.css\?url";/);
    expect(readFileSync(join(STYLES, "sheet.css"), "utf8")).toMatch(/@import "\.\/site\.css";/);
    for (const sel of [".mw-lamp {", ".mw-lamp__dot {", ".mw-lamp--red .mw-lamp__dot", ".mw-lamp--yellow .mw-lamp__dot", ".mw-lamp--green .mw-lamp__dot"]) {
      expect(site, sel).toContain(sel);
    }
    expect(site).toMatch(/\.mw-lamp__dot \{[^}]*display: inline-block[^}]*background: var\(--lamp-off\)/);
    expect(road).not.toContain(".mw-lamp");
  });
});
