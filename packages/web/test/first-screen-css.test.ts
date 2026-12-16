/**
 * The first screen's stylesheet (`lib/first-screen-css.ts`, `styles/first-screen.ts`): extracted from the site's own
 * stylesheets by the classes the first screen writes, inlined in every page's head, and the whole sheet linked so that
 * it never blocks the first paint: its one link stands at the end of the body, a preload in the head. The page is rendered for real: Astro's Vite plugin over the API
 * mock (`api-mock-server.ts`: loopback, no database, no network), as in `degraded-wait-1205.test.ts`.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { all } from "@viafrei/design/testing";
import { startApiMockServer } from "./api-mock-server.js";
import { flagSprite } from "../src/i18n/flags.js";
import { classTable, codeOf, firstScreenCss, foldCss, selectorClasses, selectorIds, selectorTypes, sourceClasses, sourceElements } from "../src/lib/first-screen-css.js";

describe("lib/first-screen-css: the subset is extracted, never kept by hand", () => {
  const CSS = `
    /* a comment */
    :root { --a: 1px; }
    h1 { margin: 0; }
    .hero__pitch { font-size: 2rem; }
    .pcard, .lead { color: red; }
    .pcard__body { padding: 1px; }
    .wrap .lead:hover > a[href*=".x"] { color: blue; }
    @media (min-width: 1024px) { .lead { margin: 1px; } .pcard { margin: 2px; } }
    @media print { .pcard { display: none; } }
    @keyframes spin { from { opacity: 0; } to { opacity: 1; } }
    vf-consent { display: contents; }
    table td, h1 { padding: 0; }
    #desk-ask .lead, #gone { margin: 0; }
    .lead::after { content: "a: b"; }
  `;
  const known = new Set(["hero__pitch", "lead", "wrap", "desk-ask"]);
  const out = firstScreenCss(CSS, known, sourceElements(['<h1 class="lead"><a href="#">']));

  it("keeps the rules every class of which the first screen writes, and the rules with no class", () => {
    expect(out).toContain(":root{--a:1px}");
    expect(out).toContain("h1{margin:0}");
    expect(out).toContain(".hero__pitch{font-size:2rem}");
    expect(out).toContain('.wrap .lead:hover>a[href*=".x"]{color:blue}');
    // a string keeps its spaces
    expect(out).toContain('.lead::after{content:"a: b"}');
  });

  it("drops a rule whose class it never writes, keeps the written selectors of a list, prunes @media blocks", () => {
    expect(out).not.toContain("pcard");
    expect(out).toContain(".lead{color:red}");
    expect(out).toContain("@media (min-width:1024px){.lead{margin:1px}}");
    expect(out).not.toContain("@media print");
    expect(out).toContain("@keyframes spin");
    expect(out).not.toContain("comment");
  });

  it("drops a selector naming an element or an id no first-screen source writes: vf-consent, a table, #gone", () => {
    expect(out).not.toContain("vf-consent");
    expect(out).not.toContain("table");
    expect(out).toContain("h1{padding:0}");
    expect(out).toContain("#desk-ask .lead{margin:0}");
    expect(out).not.toContain("#gone");
    // without an element set every element counts as written (the classes alone decide)
    expect(firstScreenCss("vf-consent { display: contents; }", new Set())).toContain("vf-consent");
  });

  it("reads the elements and ids a selector names, the elements a source writes, and code without its comments", () => {
    expect(selectorTypes('ul.chips > li a:hover, [data-x="table"] *')).toEqual(["ul", "li", "a"]);
    expect(selectorTypes(".a:not(p) b")).toEqual(["b"]);
    expect(selectorIds('#a .b[href="#c"] #d-e')).toEqual(["a", "d-e"]);
    expect([...sourceElements(["<vf-consent hidden><P>"])].sort()).toEqual(["body", "html", "p", "vf-consent"]);
    expect(codeOf("a /* gone */ b <!-- x --> c // y\nhttps://d e")).toBe("a  b  c \nhttps://d e");
    expect([...sourceClasses(["/* .pcard */ <p class=\"lead\">"], {})]).not.toContain("pcard");
  });

  it("reads the classes a selector names, a source writes, and the design table's C.<key>", () => {
    expect(selectorClasses('.a .b:hover > .c--d[data-x=".e"]')).toEqual(["a", "b", "c--d"]);
    // an attribute test is no class, quoted or not, and an unclosed one is read as it is
    expect(selectorClasses("[data-x=a.no] .yes")).toEqual(["yes"]);
    expect(selectorIds("[href=#no] #yes")).toEqual(["yes"]);
    expect(selectorClasses(".a[data-x .b")).toEqual(["a", "b"]);
    const table = classTable(`export const C = {\n  tile: "tile",\n  tileHead: "tile__head",\n};`);
    expect(table).toEqual({ tile: "tile", tileHead: "tile__head" });
    const words = sourceClasses(['<p class="lead stpage__intro">', "`<h2 class=\"${C.tileHead}\">`"], table);
    expect([...words]).toEqual(expect.arrayContaining(["lead", "stpage__intro", "tile__head"]));
  });
});

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ORIGIN = "https://viafrei.de";
let api: Awaited<ReturnType<typeof startApiMockServer>> | undefined;
let vite: ViteDevServer | undefined;
let container: AstroContainer;
const saved = process.env["VIAFREI_API_URL"];
const FILE = "/src/pages/[lang]/connect.astro";

beforeAll(async () => {
  api = await startApiMockServer();
  process.env["VIAFREI_API_URL"] = api.url;
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  container = await AstroContainer.create();
  const svelte = (await vite.ssrLoadModule("@astrojs/svelte/server.js")) as { default: Parameters<AstroContainer["addServerRenderer"]>[0] extends { renderer: infer R } ? R : never };
  container.addServerRenderer({ name: "@astrojs/svelte", renderer: svelte.default });
  container.addClientRenderer({ name: "@astrojs/svelte", entrypoint: "@astrojs/svelte/client.js" });
}, 60_000);

afterAll(async () => {
  await vite?.close();
  await api?.close();
  if (saved === undefined) delete process.env["VIAFREI_API_URL"];
  else process.env["VIAFREI_API_URL"] = saved;
});

/** The subset as the server bundle has it: the stylesheets and sources read through Vite's `?raw`, as the build does. */
async function subset(): Promise<{ css: string; station: string; of: Readonly<Record<string, string>>; whole: string }> {
  if (vite === undefined) throw new Error("vite did not start");
  const m = (await vite.ssrLoadModule("/src/styles/first-screen.ts")) as { FIRST_SCREEN_CSS: string; FIRST_SCREEN_CSS_OF: Readonly<Record<string, string>>; SITE_CSS_SOURCES: readonly string[] };
  return { css: m.FIRST_SCREEN_CSS, station: m.FIRST_SCREEN_CSS_OF["station"] ?? "", of: m.FIRST_SCREEN_CSS_OF, whole: foldCss(m.SITE_CSS_SOURCES.join("\n")) };
}

async function render(file = FILE, path = "/de/connect", params: Readonly<Record<string, string>> = {}): Promise<string> {
  if (vite === undefined) throw new Error("vite did not start");
  const mod = (await vite.ssrLoadModule(file)) as { default: Parameters<AstroContainer["renderToString"]>[0] };
  return container.renderToString(mod.default, {
    params: { lang: "de", ...params },
    request: new Request(`${ORIGIN}${path}`, { headers: { "accept-language": "de", "user-agent": "Mozilla/5.0" } }),
    locals: { nonce: "n", googleTag: undefined, clarityId: undefined, mapPlatform: "other" },
  });
}

describe("styles/first-screen: the subset of the site's own sheet", () => {
  it("styles the shell: the tokens, the header, the H1's head and the intro of each page type", async () => {
    const { css } = await subset();
    for (const sel of [":root{", ".site-head", ".hero__pitch", ".lead", ".pagehead", ".crumbs", ".wrap"]) expect(css, sel).toContain(sel);
    // and what the streamed layouts write after the head: the motorway's Ampel slot and its "Weiter" row
    for (const sel of [".ampel-slot", ".roadlinks"]) expect(css, sel).toContain(sel);
  }, 60_000);

  it("hides the header's flag sprite: unstyled, an svg's 300 × 150 box stood in the header row until the sheet applied", async () => {
    const { css } = await subset();
    expect(css).toMatch(/\.flag-sprite\s*\{[^}]*position:\s*absolute;[^}]*height:\s*0/);
    // the sprite the header writes is the one the subset styles, and the subset reads no SVG path data as classes
    expect(flagSprite()).toContain('<svg class="flag-sprite"');
    expect(css).not.toMatch(/(^|[},])\s*(path|circle|symbol|use)\s*[{,]/m);
  }, 60_000);

  it("styles a station's first block, which paints before the sheet: its departure rows, its sources and its star", async () => {
    const { css: shell, station: css, of } = await subset();
    // the station's own subset, the shell's and more: heavier than a page type whose first screen has no cards
    expect(css.length).toBeGreaterThan((of["news"] ?? "").length);
    expect(shell).not.toMatch(/\.pcard__in\s*\{/);
    // unstyled, each lifted departure row stood 17 px high until the sheet applied, then 56 px: the page below moved
    expect(css).toMatch(/\.pcard__in\s*\{[^}]*display:\s*block/);
    expect(css).toMatch(/\.pcard__clock\s*\{[^}]*display:\s*block/);
    expect(css).toMatch(/\.pagefirst__sources\s*\{[^}]*font-size/);
    expect(css).toMatch(/\.star__btn\s*\{[^}]*min-height:\s*44px/);
    // from 1024 px a star the desk will move under the nearby stops' map takes no room before the sheet either
    expect(css).toMatch(/@media \(min-width:\s*1024px\)[^@]*\.desk--station \.star\[data-desk-move\]:not\(#pcard-station-nearby>\*\)\{display:none\}/);
  }, 60_000);

  it("each lab page type carries the shell's rules and its own, never another type's: its head is lighter than every type's together", async () => {
    const { css: union, of } = await subset();
    expect(Object.keys(of).sort()).toEqual(["home", "motorway", "news", "place", "road", "state", "station"]);
    // every one but the home fetches the whole sheet after its first paint: the home's band below its head is in a phone's first screen
    const { LATE_SHEET_TYPES } = (await vite!.ssrLoadModule("/src/styles/first-screen.ts")) as { LATE_SHEET_TYPES: ReadonlySet<string> };
    expect([...LATE_SHEET_TYPES].sort()).toEqual(["motorway", "news", "place", "road", "state", "station"]);
    for (const [type, css] of Object.entries(of)) {
      expect(css.length, type).toBeLessThan(union.length);
      for (const sel of [":root{", ".site-head", ".pagehead", ".crumbs", ".wrap"]) expect(css, `${type} ${sel}`).toContain(sel);
      expect(css, type).toMatch(/\.flag-sprite\s*\{[^}]*position:\s*absolute/);
      // the first block's source line at its own 13 px before the sheet: at the body's 17 px it stood 8 px taller, and
      // the jump links under it moved up when the sheet came (CLS 0.011, the Köln place on a phone, lab)
      expect(css, type).toMatch(/\.pagefirst__sources\b[^{]*\{[^}]*font-size/);
      // the home's H1 head is its own (the hero), the motorway's Ampel slot the motorway's, the departure rows the station's
      expect(/\.hero__pitch\s*\{/.test(css), type).toBe(type === "home");
      expect(/\.ampel-slot\s*\{/.test(css), type).toBe(type === "motorway");
      expect(/\.pcard__in\s*\{/.test(css), type).toBe(type === "station");
    }
    // the place page's late block and the road page's lead carry the "Weiter" row
    for (const type of ["road", "place", "motorway"]) expect(of[type], type).toMatch(/\.roadlinks\b/);
    // the place's first block can name a motorway by its shield: styled before the sheet
    expect(of["place"]).toMatch(/\.shield\s*\{/);
  }, 60_000);

  it("is a part of the sheet, not all of it: the slow blocks' cards wait for the whole sheet", async () => {
    const { css, whole } = await subset();
    expect(whole.length).toBeGreaterThan(100_000);
    expect(css.length).toBeLessThan(whole.length / 2);
    expect(css).not.toMatch(/\.pcard__morebody\b/);
  }, 60_000);
});

describe("layouts/Base: the first screen's rules inline, the whole sheet never blocks", () => {
  it("the head carries the subset inline and a preload; the sheet's one link stands right after the page's head, no script, no noscript", async () => {
    const html = await render();
    const { css: FIRST_SCREEN_CSS } = await subset();
    const head = html.slice(0, html.indexOf("</head>"));
    expect(head).toContain(`<style>${FIRST_SCREEN_CSS}</style>`);
    expect(all(head, 'link[rel="stylesheet"]').length).toBe(0);
    const preload = all(head, 'link[rel="preload"]').find((l) => l.attrs["as"] === "style");
    const href = preload?.attrs["href"] ?? "";
    expect(href).toMatch(/\.css(?:\?|$)/);
    const links = all(html, 'link[rel="stylesheet"]');
    expect(links.length).toBe(1);
    expect(links[0]!.attrs["href"]).toBe(href);
    expect(links[0]!.attrs["media"]).toBeUndefined();
    // the link follows the page's H1 and its lead (the page head, `takeSheet`): the head paints on the inline rules,
    // what comes below waits for the sheet and never paints unstyled
    const at = html.indexOf('<link rel="stylesheet"');
    expect(at).toBeGreaterThan(html.indexOf("</h1>"));
    expect(at).toBeLessThan(html.indexOf("</main>"));
    expect(html).not.toContain("<noscript><link");
    expect(all(html, "h1").length).toBe(1);
  }, 60_000);

  it("a page with no page head links the sheet once, at the body's end", async () => {
    const html = await render("/src/pages/[lang]/404.astro", "/de/404");
    expect(all(html, 'link[rel="stylesheet"]').length).toBe(1);
    const at = html.indexOf('<link rel="stylesheet"');
    expect(html.slice(at).replace(/<link[^>]*>/, "").trim()).toMatch(/^<\/body>\s*<\/html>$/);
  }, 60_000);
});

describe("a lab page type: its own rules inline, the whole sheet fetched after the first paint", () => {
  it("no preload and no stylesheet link: the late sheet's script stands after the H1, its link in a noscript, the hold's rule inline", async () => {
    const html = await render("/src/pages/[lang]/news.astro", "/de/news");
    const { of } = await subset();
    const { LATE_SHEET_CSS } = (await vite!.ssrLoadModule("/src/lib/late-sheet.ts")) as { LATE_SHEET_CSS: string };
    const head = html.slice(0, html.indexOf("</head>"));
    expect(head).toContain(`<style>${(of["news"] ?? "") + LATE_SHEET_CSS}</style>`);
    expect(all(head, 'link[rel="preload"]').filter((l) => l.attrs["as"] === "style")).toEqual([]);
    const outside = html.replace(/<noscript>[^]*?<\/noscript>/g, "");
    expect(all(outside, 'link[rel="stylesheet"]')).toEqual([]);
    const late = html.match(/<noscript><link rel="stylesheet" href="([^"]+\.css)"><\/noscript>/);
    expect(late, "the noscript link").not.toBeNull();
    expect(html.match(/<noscript><link rel="stylesheet"/g)?.length).toBe(1);
    const at = html.indexOf('document.createElement("link")');
    expect(at).toBeGreaterThan(html.indexOf("</h1>"));
    expect(at).toBeLessThan(html.indexOf("<noscript><link"));
    expect(html.slice(html.lastIndexOf("<script", at), html.indexOf("</script>", at))).toContain(JSON.stringify(late![1]));
    expect(at).toBeLessThan(html.indexOf("</main>"));
  }, 60_000);
});

describe("a station page: the sheet after its live board", () => {
  it("the hold stands after the board and before the station's next card, once; every card is in the server's HTML", async () => {
    const html = await render("/src/pages/[lang]/station/[slug].astro", "/de/station/koeln-hbf", { slug: "koeln-hbf" });
    const hold = html.indexOf('document.createElement("link")');
    expect(html.match(/document\.createElement\("link"\)/g)?.length).toBe(1);
    expect(html.match(/<noscript><link rel="stylesheet"/g)?.length).toBe(1);
    const board = html.indexOf('id="pcard-station-board"');
    expect(board).toBeGreaterThan(html.indexOf("</h1>"));
    expect(hold).toBeGreaterThan(board);
    const next = html.indexOf("<article ", board);
    expect(next).toBeGreaterThan(hold);
    // the held cards are written as before: a crawler and a browser without scripts read them all
    for (const id of ["pcard-station-lifts", "pcard-station-nearby"]) expect(html.indexOf(`id="${id}"`), id).toBeGreaterThan(hold);
    expect(html.lastIndexOf("<footer")).toBeGreaterThan(hold);
  }, 60_000);

  it("its own rules: the first screen's inline, the whole of them a sheet of its own after the first paint, ahead of the site's", async () => {
    const m = (await vite!.ssrLoadModule("/src/styles/first-screen.ts")) as { STATION_PAGE_FIRST_CSS: string };
    const whole = foldCss(["station-page.css", "freshness.css"].map((f) => readFileSync(join(ROOT, "src/styles", f), "utf8")).join("\n"));
    if (process.env["VF_PRINT_SIZES"]) console.log("STATION_PAGE_FIRST_CSS", m.STATION_PAGE_FIRST_CSS.length, "whole", whole.length);
    expect(m.STATION_PAGE_FIRST_CSS.length).toBeLessThan(whole.length);
    // the live board paints on these rules; the station index's search and list are not this page's
    for (const sel of [".stlive__board", ".stpage__table"]) expect(m.STATION_PAGE_FIRST_CSS, sel).toContain(sel);
    for (const sel of [".stpage-search", ".stpage-index", ".stpage-list"]) expect(m.STATION_PAGE_FIRST_CSS, sel).not.toContain(sel);
    const html = await render("/src/pages/[lang]/station/[slug].astro", "/de/station/koeln-hbf", { slug: "koeln-hbf" });
    const head = html.slice(0, html.indexOf("</head>"));
    expect(head).toContain(`<style>${m.STATION_PAGE_FIRST_CSS}</style>`);
    expect(head).not.toContain(".stpage-index");
    const links = html.match(/<noscript>((?:<link rel="stylesheet" href="[^"]+">)+)<\/noscript>/)?.[1] ?? "";
    const hrefs = [...links.matchAll(/href="([^"]+)"/g)].map((x) => x[1] ?? "");
    expect(hrefs).toHaveLength(2);
    expect(hrefs[0]).toMatch(/station-sheet/);
    expect(hrefs[1]).toMatch(/\/sheet\./);
    expect(html).toContain(`for(const u of ${JSON.stringify(hrefs)})`);
  }, 60_000);

  it("every rule of its own the server's HTML before the hold needs is inline: nothing shown before the sheet restyles", async () => {
    const m = (await vite!.ssrLoadModule("/src/styles/first-screen.ts")) as { STATION_PAGE_FIRST_CSS: string };
    const own = ["station-page.css", "freshness.css"].map((f) => readFileSync(join(ROOT, "src/styles", f), "utf8")).join("\n");
    const html = await render("/src/pages/[lang]/station/[slug].astro", "/de/station/koeln-hbf", { slug: "koeln-hbf" });
    const body = html.slice(html.indexOf("<body"), html.indexOf('document.createElement("link")'));
    const needed = firstScreenCss(own, sourceClasses([body]), sourceElements([body]));
    const inline = new Set(m.STATION_PAGE_FIRST_CSS.match(/[^{}]+\{[^{}]*\}/g) ?? []);
    const rules = (css: string): string[] => css.match(/[^{}]+\{[^{}]*\}/g) ?? [];
    // a rule the shown markup needs stands inline whole, or as the larger list it is a part of
    const missing = rules(needed).filter((r) => !inline.has(r) && ![...inline].some((i) => i.endsWith(r.slice(r.indexOf("{"))) && r.slice(0, r.indexOf("{")).split(",").every((sel) => i.slice(0, i.indexOf("{")).split(",").includes(sel))));
    expect(missing).toEqual([]);
  }, 60_000);
});

describe("the news page: its long closures are read where they stand, and are in the page a crawler reads", () => {
  it("the traffic section carries the API's answer in the server's HTML, after the head and the entries", async () => {
    const html = await render("/src/pages/[lang]/news.astro", "/de/news");
    const at = html.indexOf('id="traffic"');
    expect(at).toBeGreaterThan(html.indexOf("<h1"));
    const section = html.slice(at, html.indexOf("</section>", at));
    // the answer itself: a list of closures, or the section's own "none" line — never empty, never left to a script
    expect(section).toMatch(/<li\b|news-traffic--none/);
    expect(section).not.toContain("news-traffic--error");
  }, 60_000);
});
