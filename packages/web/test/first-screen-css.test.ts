/**
 * The first screen's stylesheet (`lib/first-screen-css.ts`, `styles/first-screen.ts`): extracted from the site's own
 * stylesheets by the classes the first screen writes, inlined in every page's head, and the whole sheet linked so that
 * it never blocks the first paint (`lib/sheet.ts`). The page is rendered for real: Astro's Vite plugin over the API
 * mock (`api-mock-server.ts`: loopback, no database, no network), as in `degraded-wait-1205.test.ts`.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { all } from "@viafrei/design/testing";
import { startApiMockServer } from "./api-mock-server.js";
import { classTable, firstScreenCss, foldCss, selectorClasses, sourceClasses } from "../src/lib/first-screen-css.js";
import { SHEET_ID, SHEET_SWAP_SCRIPT } from "../src/lib/sheet.js";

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
  `;
  const known = new Set(["hero__pitch", "lead", "wrap"]);
  const out = firstScreenCss(CSS, known);

  it("keeps the rules every class of which the first screen writes, and the rules with no class", () => {
    expect(out).toContain(":root{--a: 1px;}");
    expect(out).toContain("h1{margin: 0;}");
    expect(out).toContain(".hero__pitch{font-size: 2rem;}");
    expect(out).toContain('.wrap .lead:hover > a[href*=".x"]{color: blue;}');
  });

  it("drops a rule whose class it never writes, keeps the written selectors of a list, prunes @media blocks", () => {
    expect(out).not.toContain("pcard");
    expect(out).toContain(".lead{color: red;}");
    expect(out).toContain("@media (min-width: 1024px){.lead{margin: 1px;}}");
    expect(out).not.toContain("@media print");
    expect(out).toContain("@keyframes spin");
    expect(out).not.toContain("comment");
  });

  it("reads the classes a selector names, a source writes, and the design table's C.<key>", () => {
    expect(selectorClasses('.a .b:hover > .c--d[data-x=".e"]')).toEqual(["a", "b", "c--d"]);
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
async function subset(): Promise<{ css: string; whole: string }> {
  if (vite === undefined) throw new Error("vite did not start");
  const m = (await vite.ssrLoadModule("/src/styles/first-screen.ts")) as { FIRST_SCREEN_CSS: string; SITE_CSS_SOURCES: readonly string[] };
  return { css: m.FIRST_SCREEN_CSS, whole: foldCss(m.SITE_CSS_SOURCES.join("\n")) };
}

async function render(file = FILE, path = "/de/connect"): Promise<string> {
  if (vite === undefined) throw new Error("vite did not start");
  const mod = (await vite.ssrLoadModule(file)) as { default: Parameters<AstroContainer["renderToString"]>[0] };
  return container.renderToString(mod.default, {
    params: { lang: "de" },
    request: new Request(`${ORIGIN}${path}`, { headers: { "accept-language": "de", "user-agent": "Mozilla/5.0" } }),
    locals: { nonce: "n", googleTag: undefined, clarityId: undefined, mapPlatform: "other" },
  });
}

describe("styles/first-screen: the subset of the site's own sheet", () => {
  it("styles the shell: the tokens, the header, the H1's head and the intro of each page type", async () => {
    const { css } = await subset();
    for (const sel of [":root{", ".site-head", ".hero__pitch", ".lead", ".pagehead", ".crumbs", ".wrap"]) expect(css, sel).toContain(sel);
  }, 60_000);

  it("is a part of the sheet, not all of it: the slow blocks' cards wait for the whole sheet", async () => {
    const { css, whole } = await subset();
    expect(whole.length).toBeGreaterThan(100_000);
    expect(css.length).toBeLessThan(whole.length / 2);
    expect(css).not.toMatch(/\.pcard__morebody\b/);
  }, 60_000);
});

describe("layouts/Base: the first screen's rules inline, the whole sheet never blocks", () => {
  it("the head carries the subset inline, and the sheet's only blocking link is the one a browser without scripts reads", async () => {
    const html = await render();
    const { css: FIRST_SCREEN_CSS } = await subset();
    const head = html.slice(0, html.indexOf("</head>"));
    expect(head).toContain(`<style>${FIRST_SCREEN_CSS}</style>`);
    const links = all(head.replace(/<noscript>[\s\S]*?<\/noscript>/g, ""), 'link[rel="stylesheet"]');
    expect(links.length).toBe(1);
    const sheet = links[0]!;
    expect(sheet.attrs["media"]).toBe("print");
    expect(sheet.attrs["id"]).toBe(SHEET_ID);
    const href = sheet.attrs["href"] ?? "";
    expect(href).toMatch(/\.css(?:\?|$)/);
    // the fallback for no script: the same sheet, blocking
    expect(head).toMatch(new RegExp(`<noscript><link rel="stylesheet" href="${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\s*/?></noscript>`));
    // the swap runs where the link is, after it
    expect(head.indexOf(SHEET_SWAP_SCRIPT)).toBeGreaterThan(head.indexOf(`id="${SHEET_ID}"`));
    // the subset stands before the sheet, so the sheet's rules win at equal specificity once it applies
    expect(head.indexOf(FIRST_SCREEN_CSS)).toBeLessThan(head.indexOf(`id="${SHEET_ID}"`));
    expect(all(html, "h1").length).toBe(1);
  }, 60_000);

  it("the swap applies the sheet to the screen once it has loaded, and at once when it already has", () => {
    const run = (loaded: boolean): { media: string; fire: () => void } => {
      let onload: () => void = () => undefined;
      const link = { media: "print", sheet: loaded ? {} : null, addEventListener: (_e: string, f: () => void) => (onload = f) };
      runInNewContext(SHEET_SWAP_SCRIPT, { document: { getElementById: (id: string) => (id === SHEET_ID ? link : null) } });
      return { get media() { return link.media; }, fire: () => onload() };
    };
    const late = run(false);
    expect(late.media).toBe("print");
    late.fire();
    expect(late.media).toBe("all");
    expect(run(true).media).toBe("all");
  });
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
