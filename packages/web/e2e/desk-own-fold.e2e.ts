/**
 * The desk's folded card keeps a way to its rows (0.20.1). From 1024 px a card the desk folds (`data-desk="native"`) whose
 * own fold is `details.fold.fold--long` showed only its heading: the summary hidden and the content hidden (owner report on
 * production: a motorway's mwk-charging and mwk-cities, an exit's mwk-cities, a station's station-connections). At 1280 px,
 * on a motorway, an exit, a station, a place and the start page: every card that carries its own fold shows its summary or
 * its content, and ONE click on a closed summary opens it and shows its content. The start page's motorway-top is a long
 * fold of its own that the desk does not mark (it stands in the heat strip): it is judged beside the native ones.
 *
 * The test world's cards are short, so at the default limits no motorway, exit or station card folds on its own: this
 * shell runs with both limits at 1 (`WEB_FOLD_CREDIT_LINES`, `WEB_FOLD_CARD_ROWS`), which gives those cards production's
 * shape. The rule pair is judged without a browser in `test/desk-own-fold.test.ts`; this is the render.
 *
 * Run in the pinned Linux image (`e2e-arm.sh`) in CI; every wait but the cards' own swap is under the two-second ceiling.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { placePath } from "../src/site/places.js";
import { stationPath } from "../src/site/stations.js";
import { startApiStandIn } from "./api-stand-in.js";
import { cardsArrived, PERSON_UA } from "./cards-later.js";
import { startShell } from "./server.js";

const PORT = 8998;
const ID = { IMPRESSUM_NAME: "Fold Probe", IMPRESSUM_STREET: "Probeweg 5", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "fold@example.invalid" };
const THIRD_PARTY = /googletagmanager\.com|google-analytics\.com|clarity\.ms/u;
const VIEWPORT = { width: 1280, height: 800 } as const;
const MOTORWAY = "/de/autobahn/a4";

let browser: Browser;
let api: Awaited<ReturnType<typeof startApiStandIn>>;
let shell: ChildProcess;
const url = (path: string): string => `http://127.0.0.1:${String(PORT)}${path}`;

beforeAll(async () => {
  api = await startApiStandIn();
  shell = await startShell(PORT, { ...ID, VIAFREI_API_URL: api.url, VF_MOTORWAY_AROUND: "1", WEB_FOLD_CREDIT_LINES: "1", WEB_FOLD_CARD_ROWS: "1" });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

/** The held part as a visitor sees it once the page has settled (`lib/late-sheet.ts`, `lib/late-scripts.ts`). */
const LATE_SETTLED = (): boolean => {
  const q = (self as unknown as { vfQ?: unknown }).vfQ;
  const asked = document.querySelector('script[src^="/fragment/late.js"]') !== null;
  return document.querySelector(".vf-hold") === null && (!asked || (typeof q === "object" && q !== null && !Array.isArray(q)));
};

async function open(path: string): Promise<{ readonly ctx: BrowserContext; readonly page: Page }> {
  const ctx = await browser.newContext({ viewport: VIEWPORT, userAgent: PERSON_UA });
  ctx.setDefaultTimeout(2_000);
  await ctx.route(THIRD_PARTY, (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  await page.goto(url(path));
  await page.waitForFunction(LATE_SETTLED);
  // the desk script has run: it marks the page
  await page.waitForSelector(".desk[data-desk-on]");
  await page.waitForLoadState("networkidle");
  // a page's around cards may come in the person's browser; the desk script folds them on their swap
  await cardsArrived(page);
  return { ctx, page };
}

/** The cards' own folds, in their DOM order: a click changes neither the list nor its order, so `nth(i)` stays one card. */
const OWN_FOLDS = '.desk [data-desk="native"] > details.fold, .desk #motorway-top > details.fold';

interface Seen { readonly id: string; readonly card: boolean; readonly summary: boolean; readonly content: boolean; readonly nested: boolean; readonly isOpen: boolean; readonly long: boolean }

/** What a visitor sees of each card's own fold; `nested`: every long fold inside it shows its content too (FS6, true when there is none). */
async function ownFolds(page: Page): Promise<Seen[]> {
  return page.locator(OWN_FOLDS).evaluateAll((ds) => {
    // `checkVisibility` is false under a `content-visibility: hidden` ancestor, whose elements may still have boxes
    const shown = (e: Element): boolean => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && e.checkVisibility({ visibilityProperty: true });
    };
    const contentOf = (d: Element): boolean => [...d.querySelectorAll("*")].some((e) => e.closest("summary") === null && (e.textContent ?? "").trim() !== "" && shown(e));
    return ds.map((d) => {
      const card = d.parentElement!;
      const summary = d.querySelector(":scope > summary");
      const nested = [...d.querySelectorAll("details.fold--long")].every(contentOf);
      return { id: card.id || card.className || "?", card: shown(card), summary: summary !== null && shown(summary), content: contentOf(d), nested, isOpen: (d as HTMLDetailsElement).open, long: d.classList.contains("fold--long") };
    });
  });
}

async function exitPath(): Promise<string> {
  const html = await (await fetch(url(MOTORWAY))).text();
  const seg = /href="(?:\/[a-z]{2}\/autobahn\/)?a4\/(exit-[a-z0-9-]+)"/u.exec(html)?.[1];
  if (seg === undefined) throw new Error(`${MOTORWAY} links no exit: the fixture changed, and this suite refuses to pass on nothing`);
  return `/de/autobahn/a4/${seg}`;
}

/** [name, path, the cards that must stand there closed on their own fold--long] */
const PAGES: readonly (readonly [string, () => Promise<string>, readonly string[]])[] = [
  ["motorway", () => Promise.resolve(MOTORWAY), ["mwk-charging", "mwk-cities"]],
  ["exit", exitPath, ["mwk-cities"]],
  ["station", () => Promise.resolve(stationPath("de", "koeln-hbf")), ["station-around", "station-connections"]],
  // a place's long folds are NESTED in its cards' own (FS6): one click must show the content of both
  ["place", () => Promise.resolve(placePath("de", "koeln")), []],
  ["start page", () => Promise.resolve("/de"), ["motorway-top"]],
];

describe("a card of the desk keeps its summary or its content at 1280 px (0.20.1)", () => {
  for (const [name, path, long] of PAGES) {
    it(`${name}: every card with its own fold shows its summary or its content, and one click on a closed one opens it`, async () => {
      const { ctx, page } = await open(await path());
      const seen = await ownFolds(page);
      expect(seen.length, `${name}: the page has no card with its own fold, the suite would pass on nothing`).toBeGreaterThan(0);
      for (const id of long) {
        expect(seen.find((s) => s.id === id), `${name}: ${id} stands closed on its own fold--long, its summary in view`).toMatchObject({ long: true, card: true, summary: true, isOpen: false, content: false });
      }
      // a card behind another list's "alle N anzeigen" is not shown at all: it has no heading to stand alone
      expect(seen.filter((s) => s.card && !s.summary && !s.content).map((s) => s.id), `${name}: cards showing only their heading`).toEqual([]);
      let clicked = 0;
      for (const [i, s] of seen.entries()) {
        if (!s.card || !s.summary || s.isOpen) continue;
        await page.locator(OWN_FOLDS).nth(i).locator(":scope > summary").click();
        expect((await ownFolds(page))[i], `${name}: one click opened ${s.id} and shows its content`).toMatchObject({ id: s.id, isOpen: true, content: true, nested: true });
        clicked++;
      }
      expect(clicked, `${name}: a closed card was there to open`).toBeGreaterThan(0);
      await ctx.close();
    });
  }
});
