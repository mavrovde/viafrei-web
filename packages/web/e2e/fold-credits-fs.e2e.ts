/**
 * Data-steward ruling FS-2026-11-06, FS9 (c) and (d): the home with a known place on a 390 px phone, where the place's
 * cards and the "Deutschland jetzt" tiles below the first fold WITH their credit lines.
 *  - a closed fold that holds credit lines shows its FS3 line ("Quellen: …") in its summary, at the 13 px credit floor,
 *    not hidden from assistive technology, naming publishers and never "und N weitere";
 *  - opened with the keyboard, every line the sources component keeps in view (`mustShow`, #1120) is visible at once,
 *    with no second click;
 *  - in print every fold is open;
 *  - the raw response carries every credit line the page shows (no script adds one, none is fetched on opening);
 *  - opening and closing folds writes no storage and no cookie;
 *  - the fuel tile, the fuel card and the moments' fuel requests (FS5) have no fold around them; the fuel request is
 *    answered live (owner 2026-12-02), so its Tankerkönig line comes with the answer and stands beside it, unfolded;
 *  - a moment's fold of recorded answers names their publishers in its summary (FS3).
 *
 * Run in the pinned Linux image only.
 */
import { type ChildProcess } from "node:child_process";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { all, text } from "@viafrei/design/testing";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startShell } from "./server.js";
import { snapshotOf } from "../test/api-mock.js";
import { startApiStandIn } from "./api-stand-in.js";
import { EXAMPLES_FIRST_PASS_ENV, examplesHeld, startMcpStub } from "../test/mcp-stub.js";
import { appReference } from "../test/app-reference.js";
const { mustShow } = await appReference(import.meta.url, "@viafrei/digest");

/** The line as the recorded rule read it: the link to the source's legal entry (owner 2026-12-23) came later and decides nothing. */
const withoutEntryLink = (line: string): string => line.replace(/ · <a class="credit__entry"[^>]*>[^<]*<\/a>/u, "");

const PORT = 9003;
const PHONE = { width: 390, height: 844 } as const;
const PATH = "/de?at=ags:05315000";
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const ID = { IMPRESSUM_NAME: "Fold Probe", IMPRESSUM_STREET: "Probeweg 5", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "fold@example.invalid" };
const THIRD_PARTY = /googletagmanager\.com|google-analytics\.com|clarity\.ms/u;
const FOLDS = "details.pcard__fold, details.now__fold, details.ampel__mapfold, details.lmap__homefold";
/** A list's next pages, whose rows may carry their own credit lines (owner 2026-12-22). */
const LIST_FOLDS = "details.pcard__rest:not(:is(.pcard__fold, .now__fold) *)";

let browser: Browser;
let shell: ChildProcess;
let api: Server;
let world: Awaited<ReturnType<typeof startApiStandIn>>;
let mcp: Awaited<ReturnType<typeof startMcpStub>>;
const base = `http://127.0.0.1:${String(PORT)}`;

beforeAll(async () => {
  // the home's world (the place's cards, the national tiles, the live map) is the API stand-in's; the live fuel example
  // is this file's own answer over it; the moments' answers are the MCP stub's, held from the shell's first pass on
  world = await startApiStandIn();
  mcp = await startMcpStub();
  api = await startFuelApi(world.url);
  const apiUrl = `http://127.0.0.1:${String((api.address() as AddressInfo).port)}`;
  shell = await startShell(PORT, { ...ID, VIAFREI_API_URL: apiUrl, VIAFREI_API_KEY: "test-site-key-0123456789", WEB_MCP_URL: mcp.url, ...EXAMPLES_FIRST_PASS_ENV });
  await examplesHeld(base, mcp);
  browser = await chromium.launch();
}, 30_000);
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await new Promise<void>((r) => (api === undefined ? r() : api.close(() => r())));
  await world?.close();
  await mcp?.close();
});

/**
 * viafrei-api's `listFuelOptions` for the live fuel example, over the stand-in world (`worldUrl`): the recorded answer's frame (its Tankerkönig line and MTS-K
 * note) around one SYNTHETIC station — an invented name, made-up current diesel and Super E10 prices — answered at the moment asked.
 */
async function startFuelApi(worldUrl: string): Promise<Server> {
  const frame = snapshotOf<{ data: Record<string, unknown>[]; meta: Record<string, unknown> }>("listFuelOptions");
  if (frame === undefined) throw new Error("no recorded listFuelOptions");
  const server = createServer((req, res) => {
    // every other request is the stand-in world's answer, passed on as it came
    if (req.method !== "GET" || !(req.url ?? "").startsWith("/v1/fuel-options?")) {
      const up = request(`${worldUrl}${req.url ?? "/"}`, { method: req.method, headers: req.headers }, (r) => {
        res.writeHead(r.statusCode ?? 502, r.headers);
        r.pipe(res);
      });
      up.on("error", () => res.destroy());
      req.pipe(up);
      return;
    }
    const now = new Date();
    const station = { ...frame.data[0], name: "Beispiel-Tankstelle 1", brand: "Beispiel", distanceM: 800, openingState: "open", prices: [{ fuel: "diesel", priceEur: 1.659, reportedAt: now.toISOString(), reportedAtLocal: now.toISOString(), current: true }, { fuel: "e10", priceEur: 1.739, reportedAt: now.toISOString(), reportedAtLocal: now.toISOString(), current: true }] };
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ...frame, data: [station], meta: { ...frame.meta, generatedAt: now.toISOString() } }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  return server;
}

async function open(path: string = PATH): Promise<{ readonly ctx: BrowserContext; readonly page: Page }> {
  const ctx = await browser.newContext({ viewport: PHONE, userAgent: UA, hasTouch: true });
  ctx.setDefaultTimeout(2_000);
  await ctx.route(THIRD_PARTY, (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  await page.goto(`${base}${path}`);
  return { ctx, page };
}

describe("FS-2026-11-06 FS9 (c): a folded card's or tile's credits at 390 px", () => {
  it("each closed fold holding credit lines shows its FS3 line, ≥ 13 px, readable by assistive technology, naming publishers", async () => {
    const { ctx, page } = await open();
    const folds = await page.locator(`${FOLDS}, ${LIST_FOLDS}`).evaluateAll((ds) =>
      ds
        .filter((d) => d.querySelector("p.credit") !== null)
        .map((d) => {
          const line = d.querySelector(":scope > summary .fold__sources");
          const r = line?.getBoundingClientRect();
          return {
            open: (d as HTMLDetailsElement).open,
            line: line?.textContent ?? null,
            names: line === null ? 0 : line.querySelectorAll('span[translate="no"]').length,
            px: line === null ? 0 : parseFloat(getComputedStyle(line).fontSize),
            shown: r !== undefined && r.height > 0 && r.width > 0,
            hidden: line?.closest('[aria-hidden="true"]') !== null && line !== null,
          };
        }),
    );
    expect(folds.length, "the fixture's home folds credit lines with their data").toBeGreaterThan(3);
    for (const f of folds) {
      expect(f.open, "closed on a phone").toBe(false);
      expect(f.line, "its summary names the sources").not.toBeNull();
      expect(f.line!).toMatch(/^Quellen: /u);
      expect(f.line!).not.toMatch(/weitere|\bmore\b/u);
      expect(f.names).toBeGreaterThan(0);
      expect(f.px).toBeGreaterThanOrEqual(13);
      expect(f.shown).toBe(true);
      expect(f.hidden).toBe(false);
    }
    await ctx.close();
  });

  it("FS3: each moment's fold holding recorded answers' credits — the first question's and the further questions' — names their publishers in its summary, under a visible label", async () => {
    const { ctx, page } = await open();
    const folds = await page.locator("details.moment__qfold, details.moment__more").evaluateAll((ds) =>
      ds
        .filter((d) => d.querySelector(".qa-answer__credits li") !== null)
        .map((d) => {
          const line = d.querySelector(":scope > summary .fold__sources");
          const r = line?.getBoundingClientRect();
          // a further-questions fold behind a closed first-question fold is not drawn at all (its moment shows one summary)
          const drawn = d.getBoundingClientRect().height > 0;
          const label = d.querySelector(":scope > summary .fold__label")?.getBoundingClientRect();
          const labelShown = label !== undefined && label.width > 1 && label.height > 1;
          return { cls: d.getAttribute("class") ?? "", line: line?.textContent ?? null, names: line === null ? 0 : line.querySelectorAll('span[translate="no"]').length, shown: !drawn || (r !== undefined && r.height > 0 && r.width > 0), labelShown: !drawn || labelShown, drawn };
        }),
    );
    expect(folds.filter((f) => f.cls.includes("moment__more") && f.drawn).length, "the further questions' folds hold credited answers").toBeGreaterThan(1);
    for (const f of folds) {
      expect(f.line, f.cls).not.toBeNull();
      expect(f.line!, f.cls).toMatch(/^Quellen: /u);
      expect(f.names, f.cls).toBeGreaterThan(0);
      expect(f.shown, f.cls).toBe(true);
      // the summary says in words what opening it shows, not a bare "+"
      expect(f.labelShown, f.cls).toBe(true);
    }
    await ctx.close();
  });

  it("opened with the keyboard, every line that stays in view is visible at once — no second click", async () => {
    const { ctx, page } = await open();
    const both = `${FOLDS}, ${LIST_FOLDS}`;
    const n = await page.locator(both).count();
    let judged = 0;
    for (let i = 0; i < n; i++) {
      const fold = page.locator(both).nth(i);
      const lines = await fold.locator("p.credit").evaluateAll((ps) => ps.map((p) => p.outerHTML));
      const kept = lines.map((h, j) => ({ h, j })).filter(({ h }) => mustShow(withoutEntryLink(h)));
      if (kept.length === 0) continue;
      await fold.locator("> summary").focus();
      await page.keyboard.press("Enter");
      expect(await fold.evaluate((d) => (d as HTMLDetailsElement).open)).toBe(true);
      for (const { j } of kept) expect(await fold.locator("p.credit").nth(j).isVisible(), lines[j]!.slice(0, 120)).toBe(true);
      judged++;
    }
    expect(judged, "the fixture folds at least one ALWAYS_SHOWN or condition line with its data").toBeGreaterThan(0);
    await ctx.close();
  });

  it("in print every fold is open and its credit lines are laid out", async () => {
    const { ctx, page } = await open();
    // the live map's credit lines are judged too: once its figure has landed (its script then swaps the lines for the
    // layers shown, so the lines are found and measured in one step, never a line the swap has just taken out)
    await page.waitForSelector("#lmap-home-slot figure.lmap", { state: "attached" });
    await page.emulateMedia({ media: "print" });
    const closed = await page.locator(`${FOLDS}, ${LIST_FOLDS}`).evaluateAll((ds) =>
      ds.flatMap((d) => Array.from(d.querySelectorAll(":scope > :not(summary)")).slice(0, 1)).filter((e) => e.getBoundingClientRect().height === 0).length,
    );
    expect(closed).toBe(0);
    // the later rows of a list that stays one list (the news, the stations most affected) are printed too
    const later = await page.locator("main :is(li, tbody).pcard__rest").evaluateAll((rs) => rs.map((r) => r.getBoundingClientRect().height));
    expect(later.length, "the fixture's home has such a list").toBeGreaterThan(0);
    expect(later.filter((h) => h === 0)).toEqual([]);
    const credits = await page.evaluate((sel) =>
      Array.from(document.querySelectorAll(sel))
        .filter((p) => p.closest("details.sources") === null)
        .map((p) => ({ laid: p.getBoundingClientRect().height > 0, map: p.closest("#lmap-home-slot") !== null, t: (p.textContent ?? "").trim().slice(0, 80) })),
    `:is(${FOLDS}, ${LIST_FOLDS}) p.credit`);
    expect(credits.length).toBeGreaterThan(0);
    expect(credits.some((c) => c.map), "the live map's credit lines are among them").toBe(true);
    expect(credits.filter((c) => !c.laid).map((c) => c.t)).toEqual([]);
    await ctx.close();
  });

  it("the raw response carries every credit line the page shows, and opening folds writes no storage", async () => {
    const { ctx, page } = await open();
    const raw = await (await fetch(`${base}${PATH}`, { headers: { "user-agent": UA } })).text();
    const rawLines = new Set(all(raw, "p.credit").map((p) => text(p)));
    // #1183 part 5: the home's live map is the one block a person's browser fetches (the home's byte budget), and its
    // credit lines come in the SAME fragment as the map they credit, inside the roads fold — the credit folds and arrives
    // with its data (FS-2026-11-06 FS1), never apart from it. Every other credit line is in the raw response.
    // Review S3: the map's lines are judged once the loader's fetch has landed — before it, the loop below ran zero times.
    await page.waitForSelector("#lmap-home-slot figure.lmap", { state: "attached" });
    const lines = await page.locator("p.credit").evaluateAll((ps) =>
      ps.map((p) => ({ t: (p.textContent ?? "").replace(/\s+/gu, " ").trim(), map: p.closest("#lmap-home-slot") !== null, withFigure: (p.closest("#lmap-home-slot")?.querySelector("figure.lmap") ?? null) !== null, folded: p.closest("details.lmap__homefold") !== null })),
    );
    const shown = lines.filter((l) => !l.map).map((l) => l.t);
    expect(shown.length).toBeGreaterThan(10);
    for (const s of shown) expect(rawLines.has(s), s.slice(0, 120)).toBe(true);
    expect(lines.filter((x) => x.map).length, "the live map's credit lines arrived with it").toBeGreaterThan(0);
    for (const l of lines.filter((x) => x.map)) {
      expect(l.withFigure, `${l.t.slice(0, 60)}: the live map's credit stands with its map`).toBe(true);
      expect(l.folded, `${l.t.slice(0, 60)}: in the fold that holds the map`).toBe(true);
    }
    const state = (): Promise<string> => page.evaluate(() => JSON.stringify([Object.keys(localStorage).sort(), Object.keys(sessionStorage).sort(), document.cookie]));
    const before = await state();
    const cookiesBefore = (await ctx.cookies()).length;
    const n = Math.min(await page.locator(FOLDS).count(), 6);
    for (let i = 0; i < n; i++) {
      const s = page.locator(FOLDS).nth(i).locator("> summary");
      // by the keyboard: a pointer's second click lands on the action bar once the first has scrolled the page under it
      await s.focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
    }
    expect(await state()).toBe(before);
    expect((await ctx.cookies()).length).toBe(cookiesBefore);
    await ctx.close();
  });
});

describe("the home's live map on a phone", () => {
  it("stands behind one line of its own that names its publishers, and one tap shows the map (the roads' rows above it are in view, owner 2026-12-22)", async () => {
    const { ctx, page } = await open();
    await page.waitForSelector("#lmap-home-slot figure.lmap", { state: "attached" });
    const fold = page.locator("#lmap-home-slot > details.lmap__homefold");
    expect(await fold.locator("> summary").isVisible(), "its line").toBe(true);
    expect(await fold.locator("> summary .fold__sources span[translate=no]").count(), "FS3: the line names its publishers").toBeGreaterThan(0);
    expect(await fold.locator("figure.lmap").isVisible(), "closed").toBe(false);
    await fold.locator("> summary").focus();
    await page.keyboard.press("Enter");
    expect(await fold.locator("figure.lmap").isVisible(), "the map").toBe(true);
    await ctx.close();
  });
});

describe("FS-2026-11-06 FS9 (d): fuel never folds", () => {
  it("neither the fuel tile nor the fuel card has a fold around it", async () => {
    const { ctx, page } = await open();
    const fuel = await page.locator("#tile-fuel, #pcard-fuel").evaluateAll((es) => es.map((e) => ({ id: e.id, folded: e.closest("details.fold") !== null, inner: e.querySelector("details.fold.pcard__fold, details.fold.now__fold") !== null })));
    expect(fuel.length).toBeGreaterThan(0);
    for (const f of fuel) expect(f, f.id).toEqual({ id: f.id, folded: false, inner: false });
    await ctx.close();
  });
  it("FS5: the fuel requests — live Tankerkönig prices (owner 2026-12-02) — stand open at 390 px, in no fold, the Tankerkönig line visible beside the answer", async () => {
    const { ctx, page } = await open();
    const asks = page.locator("#fuel-asks");
    expect(await asks.evaluate((e) => ({ tag: e.tagName, folded: e.closest("details") !== null }))).toEqual({ tag: "SECTION", folded: false });
    // the answer is asked when the request comes into view; its credit lines come with it
    await asks.scrollIntoViewIfNeeded();
    const credit = asks.locator(".fuelex p.credit").filter({ hasText: "Tankerkönig" }).first();
    await credit.waitFor({ state: "visible" });
    expect(await credit.evaluate((e) => e.closest("details") === null), "the Tankerkönig line is in no fold").toBe(true);
    await ctx.close();
  });

  it("review S6: on /de/connect the live fuel card's answer is filled from the API, and its Tankerkönig line stands visible beside it", async () => {
    const { ctx, page } = await open("/de/connect");
    const slot = page.locator(".fuelex-slot").first();
    // a card in the page's closed "more" fold is opened as a reader opens it
    const fold = await slot.evaluate((e) => e.closest("details:not([open])") !== null);
    if (fold) await slot.locator("xpath=ancestor::details[1]/summary").click();
    await slot.scrollIntoViewIfNeeded();
    const out = slot.locator(".fuelex-out");
    // the connect card asks Super E10 in its city: the stub's made-up 1.739 is the answer, said with its time
    const answer = out.locator(".fuelex .qa-answer__text").first();
    await answer.waitFor({ state: "visible" });
    expect(await answer.innerText()).toMatch(/1,73/u);
    await out.locator(".fuelex .qa-answer__when").first().waitFor({ state: "visible" });
    const credit = out.locator("p.credit").filter({ hasText: "Tankerkönig" }).first();
    await credit.waitFor({ state: "visible" });
    expect(await slot.locator(".fuelex-failed").isVisible(), "no failure note beside the answer").toBe(false);
    await ctx.close();
  });
});
