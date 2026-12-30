/**
 * 2.4.5 review S1 (and the class 9c94e2472 fixed for the header): every in-page link a page renders — `href="#x"` — has
 * its `id="x"` on the SAME page. Below the browser suites: the real page components are compiled by Astro's own Vite
 * plugin and rendered with Astro's container, over the API mock (`api-mock-server.ts`, loopback,
 * no database, no network), so the shell's own anchors (the header's place echo, the home's block anchors) and every
 * fragment it embeds (the place cards' chips, the station page's area cards) are judged together, as a visitor gets them.
 *
 * The pages: the home with a place, a place page, a motorway page, a station page
 * and the connect page — the hosts of the place echo (`placeEcho`) and of the place chips. Each in de and en.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { all } from "@viafrei/design/testing";
import { startApiMockServer } from "./api-mock-server.js";
import { pathFor, type Lang } from "../src/site/pages.js";
import { placePath } from "../src/site/places.js";
import { stationPath } from "../src/site/stations.js";
import { motorwayPath } from "../src/site/motorways.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ORIGIN = "https://viafrei.de";
let api: Awaited<ReturnType<typeof startApiMockServer>> | undefined;
let vite: ViteDevServer | undefined;
let container: AstroContainer;
const saved = { VIAFREI_API_URL: process.env["VIAFREI_API_URL"], VF_MOTORWAY_AROUND: process.env["VF_MOTORWAY_AROUND"] };

beforeAll(async () => {
  api = await startApiMockServer();
  process.env["VIAFREI_API_URL"] = api.url;
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  container = await AstroContainer.create();
  // compile the page graph once here, so each test only renders (the first render used to pay the compile, 2.4 s cold)
  for (const file of new Set(pages("de").map((p) => p.file))) await vite.ssrLoadModule(file);
});

afterAll(async () => {
  await vite?.close();
  await api?.close();
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

type Page = { readonly name: string; readonly file: string; readonly params: Record<string, string>; readonly path: string; readonly around?: boolean };

/** Render one page as the server would answer it to a visitor (no middleware: its locals are set here, as it sets them). */
async function render(p: Page): Promise<string> {
  if (vite === undefined) throw new Error("vite did not start");
  if (p.around === true) process.env["VF_MOTORWAY_AROUND"] = "1";
  else delete process.env["VF_MOTORWAY_AROUND"];
  const mod = (await vite.ssrLoadModule(p.file)) as { default: Parameters<AstroContainer["renderToString"]>[0] };
  const html = await container.renderToString(mod.default, {
    params: p.params,
    request: new Request(`${ORIGIN}${p.path}`, { headers: { "accept-language": "de", "user-agent": "Mozilla/5.0" } }),
    locals: { nonce: "n", googleTag: undefined, clarityId: undefined, mapPlatform: "other" },
  });
  return html;
}

/** Every `href="#x"` of the HTML whose `id="x"` is not on it. */
function deadAnchors(html: string): readonly string[] {
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]!));
  const targets = [...html.matchAll(/\shref="#([^"]*)"/g)].map((m) => m[1]!);
  return [...new Set(targets.filter((x) => x !== "" && !ids.has(x)))];
}

const pages = (lang: Lang): readonly Page[] => {
  const station = stationPath(lang, "koeln-hbf");
  const motorway = motorwayPath(lang, "A7");
  return [
    { name: "home with a place", file: "/src/pages/[lang]/index.astro", params: { lang }, path: `${pathFor("start", lang)}?at=ags:05315000` },
    { name: "place page", file: "/src/pages/[lang]/place/[slug].astro", params: { lang, slug: "koeln" }, path: placePath(lang, "koeln") },
    { name: "motorway page", file: "/src/pages/[lang]/autobahn/[road]/[...rest].astro", params: { lang, road: "a7" }, path: motorway },
    { name: "station page", file: "/src/pages/[lang]/station/[slug].astro", params: { lang, slug: station.split("/").pop()! }, path: station },
    { name: "connect page", file: "/src/pages/[lang]/connect.astro", params: { lang }, path: pathFor("connect", lang) },
  ];
};

describe("every in-page link has its target on the page (2.4.5 review S1, #1088 placeEcho)", () => {
  for (const lang of ["de", "en"] as const) {
    for (const p of pages(lang)) {
      it(`${lang}: ${p.name}`, async () => {
        const html = await render(p);
        // the page rendered as a page, not a 404 or an error: the judge read something
        expect(all(html, ".site-head").length, p.path).toBeGreaterThan(0);
        expect(html.length, p.path).toBeGreaterThan(5_000);
        expect(deadAnchors(html), p.path).toEqual([]);
      });
    }
  }

  it("the pages that must carry them do: the header's place pill on every page (#1153), the chips on the home, place and station pages", async () => {
    const de = pages("de");
    const [home, place, motorway, station, connect] = [await render(de[0]!), await render(de[1]!), await render(de[2]!), await render(de[3]!), await render(de[4]!)];
    const n = (html: string, sel: string): number => all(html, sel).length;
    // #1153: the place echo is gone; the header's place pill ("Live für <Ort>") is on every page, once
    for (const html of [home, place, motorway, station, connect]) expect(n(html, "header #place-pill")).toBe(1);
    // the API cards' place chips (`.pcard__at`, `placeChipHtml`): on the place page each links its own headline,
    // `#place`, which that page carries; the home and the station page carry no in-page chip
    const placeChips = all(place, "a.pcard__at").map((a) => a.attrs.href);
    expect(placeChips.length).toBeGreaterThan(0);
    expect(new Set(placeChips)).toEqual(new Set(["#place"]));
    for (const html of [home, station]) expect(n(html, "a.pcard__at[href^='#']")).toBe(0);
    // …and the home keeps its in-page header anchors: the onHome rule moves them only where the target is absent
    const homeHrefs = all(home, "a").map((a) => a.attrs.href);
    expect(homeHrefs).toContain("#day");
    expect(homeHrefs).toContain("#tools");
    expect(homeHrefs).toContain("#start");
    // the place page sends them home; the steps to connect stand on the home and on /connect (viafrei-web#358)
    const placeHrefs = all(place, "a").map((a) => a.attrs.href);
    for (const a of ["#day", "#start"]) expect(placeHrefs).not.toContain(a);
    expect(placeHrefs).toContain("/de/connect");
  });

  // the motorway page's around mode (`?scope=`, `?at=`, the island's swap) was the digest's: the API's road page
  // answers those addresses with a 301 to the page's own address (`lib/motorway-page.ts`, CHOICE_KEYS)

  it("the judge says no: a link to an id the page has not got is named", () => {
    expect(deadAnchors('<a href="#place">x</a><a href="#top">y</a><p id="top"></p>')).toEqual(["place"]);
    expect(deadAnchors('<a href="#place">x</a><section id="place"></section>')).toEqual([]);
  });
});
