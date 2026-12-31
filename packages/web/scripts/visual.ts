/**
 * The visual gate (#381 item 6; owner 2026-10-03: "Linux baselines in CI").
 *
 * Every page of the map in German and English, at 375, 768 and 1280 px, light
 * and dark — full-page screenshots of the BUILT shell fed by the API stand-in (`api-stand-in.ts`: the contract mock's answers over HTTP)
 * renderer over the fixture snapshot (fixed clock) — compared with the
 * committed baselines in `e2e/__screenshots__/linux/`, at most 0.2 % of the
 * pixels of any image may differ (`MAX_DIFF_RATIO`). The BROWSER's clock is
 * frozen at the fixture's (`FROZEN_AT`), so a relative age the page computes
 * itself (the motorway index's `.fresh__age`, filled from `Date.now()`) is the
 * same text on every day the gate runs — a mask hides the pixels but not the
 * height a longer age wraps to — and the age pills, `.fresh__age` and every
 * `<time>` are masked besides (`PAGE_MASKS`).
 *
 * WHY LINUX ONLY: macOS and the Ubuntu runner render text with different
 * fonts, so a baseline is a statement about one platform. Baselines are made
 * on the runner (pictures.yml records them) and
 * committed from that artifact; anywhere else this script says so and does
 * not compare (`– DID NOT RUN`, exit 0) — a darwin run proves nothing either way.
 *
 *   npx tsx packages/web/scripts/visual.ts            # compare (CI)
 *   npx tsx packages/web/scripts/visual.ts --update   # write baselines to the out dir
 *   … --shard=1/2                                     # every second shot (two machines side by side)
 *   … --small                                         # every shot of a page in German but the tablet's
 *   … --pages=news,station                            # every shot of these kinds of pages, beside --small's when given
 *   … --shots=de-news-375-dark.png                    # these shots, beside the others chosen
 *
 * Without a choice every shot is taken, as every night (pages-nightly.yml). A release takes the shots its change reaches
 * (scripts/changed-pages.ts, pre-release.yml), and pictures.yml records those of the pages it is given.
 *
 * Exit 1 names each image over the ratio, of another size than its baseline, or without one; exit 2 is "could not
 * check" — no baselines on Linux (the bootstrap: run --update and commit the artifact), a page that never settled, a
 * stall. A shot that says no outranks one that could not be checked: the night takes a 2 for no finding (night.sh try).
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { chromium, type BrowserContext, type Page } from "playwright";
import { NOW as FIXTURE_NOW } from "../e2e/fixture-world.js";
import { CITY_BLOCKS, CITY_FORECAST, CITY_SLUG, cityRows } from "../e2e/api-world-city.js";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { startShell } from "../e2e/server.js";
import { connectExamples } from "../src/site/live-examples.js";
import { motorwayPath } from "../src/site/motorways.js";
import { placePath } from "../src/site/places.js";
import { PAGES, pathFor, type Lang } from "../src/site/pages.js";
import TABLE from "../e2e/pages-tested.json" with { type: "json" };
import { shardArg, shardWalk } from "./shard-arg.js";
import { PageFault, verdictOf, worst } from "./verdict.js";

/** A person's browser: Playwright's default UA says HeadlessChrome, which the site treats as automation (crawlers.ts) and serves the crawler variant — the fuel board withheld. The shots are of what a person sees. */
const PERSON_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export const WIDTHS = [375, 768, 1280] as const;
export const SCHEMES = ["light", "dark"] as const;
export const LANGS: readonly Lang[] = ["de", "en"];
export const MAX_DIFF_RATIO = 0.002;
/** The instant every shot's browser clock is frozen at: the fixture snapshot's own clock (2.5.4 cut). */
export const FROZEN_AT: Date = FIXTURE_NOW;
/** What a full-page shot masks: the age pills, the motorway index's computed age, every `<time>`. */
export const PAGE_MASKS = [".age", ".fresh__age", "time"] as const;

const HERE = dirname(fileURLToPath(import.meta.url));
const BASELINE_DIR = join(HERE, "..", "e2e", "__screenshots__", "linux");

/**
 * #989: the language menu OPEN, header and footer — the flags live inside a closed `<details>`, so no
 * full-page shot shows them. The open panel alone, in German and English, at a phone and a desktop width.
 */
export const MENUS = [".site-head", ".site-foot"] as const;
export const MENU_WIDTHS = [390, 1280] as const;
export function menuShotName(where: (typeof MENUS)[number], lang: string, width: number, scheme: string): string {
  return `menu-${where === ".site-head" ? "head" : "foot"}-${lang}-${String(width)}-${scheme}.png`;
}

/**
 * #1051: the motorway page's "nothing reported" line — one wrapped line of frameless chips at the end of the lists —
 * on the fixture's A61 (every live topic quiet), German, at a phone and a desktop width. The element alone, so a change
 * anywhere else on the page is not this shot's difference.
 */
export const QUIET_ROAD = "A61";
export const QUIET_WIDTHS = [390, 1120] as const;
export function quietShotName(width: number, scheme: string): string {
  return `quiet-${QUIET_ROAD.toLowerCase()}-de-${String(width)}-${scheme}.png`;
}

/**
 * #1032: the related motorways and the linked map — the A7's crossings card (its rows and the related motorways it
 * begins on without a Kreuz, each with its lamp) and the zoomed map's keyboard-linked shields at the A7's first
 * junction, German, at a phone and a desktop width. The pages each lamp speaks for are read first (as the e2e does),
 * so a lamp is judged, never grey; the map is drawn by a second shell with the around block on and a position granted.
 */
export const RELATED_ROAD = "A7";
export const RELATED_WIDTHS = [390, 1120] as const;
export const RELATED_SHOTS = ["crossings", "map"] as const;
/** On the fixture A7, about 8 km from its first junction (the #1032 e2e's position). */
const RELATED_POSITION = { latitude: 54.7551, longitude: 9.4999, accuracy: 20 } as const;
export function relatedShotName(what: (typeof RELATED_SHOTS)[number], width: number, scheme: string): string {
  return `related-${what}-${RELATED_ROAD.toLowerCase()}-de-${String(width)}-${scheme}.png`;
}

/**
 * #1083 and #1115: the two departure boards, the element alone — the station page's board (the navy platform
 * display; the twelve `station` page shots are the catalogue, which carries no board) at the issue's phone widths and
 * a desktop, and the place card's buses and trains (each stop's table) at 360 px, the width #1115 measures. German,
 * light and dark. Every clock and countdown is masked: the rows count down from the digest's own clock.
 *
 * Both are Köln's, so both are shot on the stand-in's `equalData` world (owner 2026-12-11): Köln's stops, messages and
 * freshness as web 0.11.7's harness held them, so each shot compares against 0.11.7 on the same data. Every other shot
 * keeps the plain world.
 */
export const BOARD_SHOTS = [
  { what: "station-board", path: "/de/station/koeln-hbf", card: "#pcard-station-board", widths: [320, 360, 390, 1280] },
  { what: "place-stations", path: "/de/place/koeln", card: "#pcard-stations", widths: [360] },
] as const;
const BOARD_MASKS = ["time:visible", ".pcard__in:visible", ".age:visible", ".fresh__age:visible"] as const;
export function boardShotName(what: (typeof BOARD_SHOTS)[number]["what"], width: number, scheme: string): string {
  return `board-${what}-de-${String(width)}-${scheme}.png`;
}

/**
 * #1081 D7: the place page's charging card under a filter — the bar with a box ticked, the "N von M" line and the
 * filtered rows — German at the issue's phone width, light and dark. The fixture's "fast" filter keeps two of Köln's
 * three chargers, so the shot carries a count, a kept row and the reset.
 */
export const CHARGING_FILTER_SHOT = { path: "/de/place/koeln?ev_kw=fast", card: "#pcard-charging", width: 375 } as const;
export function chargingFilterShotName(scheme: string): string {
  return `charging-filter-place-de-${String(CHARGING_FILTER_SHOT.width)}-${scheme}.png`;
}

/**
 * viafrei-web#306, #307, #308, #309: the surroundings blocks of a place's cards, on the one place the stand-in answers
 * them for (`e2e/api-world-city.ts`): its roads, public transport and parking cards in one shot, the other cards taken
 * out of the flow, in German and Russian, at a phone and a desktop width. The stops' boards are masked with the clocks:
 * they count from the stand-in's own clock.
 */
export const CITY_SHOT = { slug: CITY_SLUG, langs: ["de", "ru"], widths: [375, 1280], cards: ["parking", "roads", "stations"] } as const;
export function cityShotName(lang: string, width: number, scheme: string): string {
  return `city-cards-${CITY_SHOT.slug}-${lang}-${String(width)}-${scheme}.png`;
}

/** A shot by its name, the kind of page it shows (`e2e/pages-tested.json`), its language and its width. */
type Shot = { readonly name: string; readonly page: string; readonly lang: string; readonly width: number };

/** Every shot the gate takes, in the order it takes them. */
export function allShots(): readonly Shot[] {
  const both = (f: (scheme: string) => Shot): Shot[] => SCHEMES.map(f);
  return [
    ...PAGES.flatMap((p) => LANGS.flatMap((lang) => WIDTHS.flatMap((width) => both((s) => ({ name: shotName(pathFor(p.id, lang), width, s), page: p.id, lang, width }))))),
    ...MENUS.flatMap((where) => LANGS.flatMap((lang) => MENU_WIDTHS.flatMap((width) => both((s) => ({ name: menuShotName(where, lang, width, s), page: "start", lang, width }))))),
    ...QUIET_WIDTHS.flatMap((width) => both((s) => ({ name: quietShotName(width, s), page: "motorway", lang: "de", width }))),
    ...RELATED_SHOTS.flatMap((what) => RELATED_WIDTHS.flatMap((width) => both((s) => ({ name: relatedShotName(what, width, s), page: "motorway", lang: "de", width })))),
    ...BOARD_SHOTS.flatMap((b) => b.widths.flatMap((width) => both((s) => ({ name: boardShotName(b.what, width, s), page: b.what === "station-board" ? "station" : "place", lang: "de", width })))),
    ...both((s) => ({ name: chargingFilterShotName(s), page: "place", lang: "de", width: CHARGING_FILTER_SHOT.width })),
    ...CITY_SHOT.langs.flatMap((lang) => CITY_SHOT.widths.flatMap((width) => both((s) => ({ name: cityShotName(lang, width, s), page: "place", lang, width })))),
  ];
}

/** The names of the shots the command line chooses, every one without a choice. A shot or a kind of page nobody knows throws. */
export function chosenShots(argv: readonly string[], kinds: readonly string[] = Object.keys(TABLE.pages)): ReadonlySet<string> {
  const all = allShots();
  const list = (flag: string): readonly string[] | null => {
    const given = argv.find((a) => a.startsWith(`--${flag}=`));
    return given === undefined ? null : given.slice(flag.length + 3).split(",");
  };
  const [pages, shots, small] = [list("pages"), list("shots"), argv.includes("--small")];
  if (pages === null && shots === null && !small) return new Set(all.map((s) => s.name));
  for (const p of pages ?? []) if (!kinds.includes(p)) throw new Error(`--pages: no kind of page is called '${p}' (${kinds.join(", ")})`);
  for (const n of shots ?? []) if (!all.some((s) => s.name === n)) throw new Error(`--shots: no shot is called '${n}': its baseline is one of a shot that is gone`);
  return new Set(all.filter((s) => (small && s.lang === "de" && s.width !== 768) || pages?.includes(s.page) === true || shots?.includes(s.name) === true).map((s) => s.name));
}

/**
 * 2.4.3: `networkidle` alone fired while the home was still being parsed — one render of `de-1280-light` came out
 * 1671 px tall against 21678, and heights at idle varied by 3000 px between renders of the same page. A shot waits
 * for the load event, the fonts and two frames, so the page it takes is the laid-out one.
 */
/**
 * #1176: a place's cards without rows are folded on a phone; a shot of a card shows the card a person sees once they
 * open it (as a person's click does, without one — the fold is open by CSS from 601 px up).
 */
async function unfold(page: Page): Promise<void> {
  await page.$$eval("details.pcard__fold:not([open])", (ds) => ds.forEach((d) => d.setAttribute("open", "")));
}

async function settled(page: Page): Promise<void> {
  mark("the load event");
  await page.waitForLoadState("load");
  mark("the fonts and two frames");
  // bounded (two-second rule): a browser that never settles is a named failure, not a hang until the job's timeout
  await page.evaluate(async () => {
    const settle = (async () => {
      await document.fonts.ready;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    })();
    await Promise.race([settle, new Promise((_, no) => setTimeout(() => no(new Error("the page did not settle within 2 s")), 2_000))]);
  });
  // a time's age ("vor 3 Min.") is written by the page's script: a shot before it misses the text, whose width the mask over it has
  mark("the ages beside the times");
  await page.waitForFunction(() => !("vfAges" in window) || document.querySelector("time.fresh__t + .fresh__age:empty") === null, undefined, { timeout: 2_000 });
}

/** Takes everything laid out before `where` out of the flow, level by level up to `body`, so `where` starts the page. */
async function anchorFoot(page: Page, where: string): Promise<void> {
  await page.locator(where).evaluate((foot) => {
    for (let n: Element | null = foot; n !== null && n !== document.body; n = n.parentElement) {
      for (let s = n.previousElementSibling; s !== null; s = s.previousElementSibling) (s as HTMLElement).style.display = "none";
    }
  });
  await page.evaluate(() => window.scrollTo(0, 0));
}

/**
 * The foot's panel opens upwards: with the footer at the page's top it would start above the page and be cut off
 * (review B3). Measures how far the open panel reaches above the page's top and puts a spacer of exactly that height
 * before the footer's top-level ancestor, so the whole panel lies on the page — still the same pixels whatever the
 * height of the content `anchorFoot` took out.
 */
async function roomAbove(page: Page, where: string, panel: string): Promise<void> {
  await page.locator(where).evaluate((foot, sel) => {
    const p = foot.querySelector(sel);
    if (p === null) throw new Error(`no ${sel} in the footer`);
    const over = Math.ceil(-(p.getBoundingClientRect().top + window.scrollY));
    if (over <= 0) return;
    let top: Element = foot;
    while (top.parentElement !== null && top.parentElement !== document.body) top = top.parentElement;
    const spacer = document.createElement("div");
    spacer.style.height = `${over}px`;
    top.before(spacer);
  }, panel);
  await page.evaluate(() => window.scrollTo(0, 0));
  // the spacer moved the panel under the pointer that opened it: rest the pointer on the menu's button again, so no
  // language in the shot carries a hover
  await page.locator(`${where} .langmenu__summary`).hover();
}

/**
 * v0.14.0's release run: the visual step printed nothing for 14 minutes and the job's limit cancelled it, twice, with
 * no line saying where it stood. Every phase and every shot now says when it starts, and a watchdog ends the run as a
 * named failure (exit 2) naming the phase that made no progress for this long — well inside the job's 15 minutes. The
 * slowest single shot on the runner is a few seconds; starting the shells and Chromium is under a minute.
 */
export const VISUAL_STALL_MS = 90_000;

/** The action within the current shot, for the watchdog's stall line (`progressWatch`'s `sub`, set by the run). */
let mark: (what: string) => void = () => undefined;
/** The page the current shot drives: on a stall its script is paused and the stack it stood in is printed. */
let current: Page | null = null;
/** The current page's requests still without an answer, and its navigations, for the stall's report. */
const pending = new Map<object, string>();
const navigations: string[] = [];

/** Pauses the page's script through the DevTools protocol and returns its stack, innermost first (empty: nothing ran). */
async function pageStack(page: Page, waitMs: number): Promise<string[]> {
  const cdp = await page.context().newCDPSession(page);
  const paused = new Promise<string[]>((resolve) => {
    cdp.on("Debugger.paused", (e) => resolve(e.callFrames.slice(0, 12).map((f) => `${f.functionName || "(anonymous)"} ${f.url}:${String(f.location.lineNumber + 1)}:${String((f.location.columnNumber ?? 0) + 1)}`)));
  });
  await cdp.send("Debugger.enable");
  await cdp.send("Debugger.pause");
  return Promise.race([paused, new Promise<string[]>((r) => setTimeout(() => r([]), waitMs))]);
}

/**
 * v0.14.0: this process runs on the frozen world's clock (`globalThis.Date` below), and Playwright's server ran in it.
 * `page.clock.setFixedTime` logs the call with the SERVER's `Date.now()` and the page replays that log by advancing
 * its fake ticks by the page's real `Date.now()` minus that time — here the whole distance from the frozen instant
 * to today (74.6 days on 2026-12-16). The clock's real-time pump then armed the browser's setTimeout with a delay of
 * minus that many milliseconds, which the browser reads as a 32-bit integer: from 2026-12-16T21:34:10Z (the frozen
 * instant plus 3·2^31 ms) it wrapped to +24.8 days, the pump never ran, and with it no timer or animation frame of the
 * page — every shot waited for ever. The browser and Playwright's server now run in their own process, on the real
 * clock, and this process drives them over Playwright's protocol; only the page's clock is frozen, as before.
 */
const BROWSER_SERVER = `const { chromium } = await import("playwright");
const server = await chromium.launchServer({ host: "127.0.0.1" });
process.stdout.write(server.wsEndpoint() + "\\n");
process.stdin.on("end", () => void server.close().then(() => process.exit(0)));
process.stdin.resume();`;

/** Starts the browser server in its own process (the real clock); its endpoint, and a stop that ends it. */
async function browserServer(): Promise<{ readonly ws: string; readonly stop: () => void }> {
  const child = spawn(process.execPath, ["--input-type=module", "-e", BROWSER_SERVER], { stdio: ["pipe", "pipe", "inherit"] });
  const stop = (): void => {
    child.stdin.end();
    child.kill();
  };
  const ws = await new Promise<string>((resolve, reject) => {
    let out = "";
    child.stdout.on("data", (b: Buffer) => {
      out += b.toString();
      const line = out.split("\n")[0] ?? "";
      if (out.includes("\n") && line.startsWith("ws://")) resolve(line.trim());
    });
    child.on("exit", (code) => reject(new Error(`the browser server ended (exit ${String(code)}) before it named its endpoint`)));
  });
  return { ws, stop };
}

/**
 * The page's fake clock as the DevTools protocol reads it, past Playwright's own evaluate (which a stalled clock holds):
 * its time and ticks and every timer it holds — the timer a stall turns on is among them.
 */
async function clockState(page: Page, waitMs: number): Promise<string> {
  const cdp = await page.context().newCDPSession(page);
  const expression = `(() => { const c = globalThis.__pwClock && globalThis.__pwClock.controller; if (!c) return "no clock";
    const ts = [...(c._timers ? c._timers.values() : [])].map((t) => ({ type: t.type, delay: t.delay, callAt: t.callAt, func: String(t.func).slice(0, 160) }));
    return JSON.stringify({ now: c._now, realTime: c._realTime, tick: !!(c._currentRealTimeTimer && c._currentRealTimeTimer.promise), fonts: document.fonts.status, timers: ts }); })()`;
  const r = cdp.send("Runtime.evaluate", { expression, returnByValue: true }).then((v) => String(v.result.value));
  return Promise.race([r, new Promise<string>((ok) => setTimeout(() => ok("(the page did not answer)"), waitMs))]);
}

/**
 * The run's progress line and its watchdog: `step` names what starts now (a line), `sub` the action within it (no line,
 * it only sharpens the stall's name); a phase older than `stallMs` ends the run.
 */
export function progressWatch(stallMs: number, out: (line: string) => void, onStall: (phase: string) => void, clock: () => number = () => performance.now()): { readonly step: (what: string) => void; readonly sub: (what: string) => void; readonly check: () => void } {
  const started = clock();
  let base = "starting";
  let phase = base;
  let since = started;
  let stalled = false;
  return {
    step: (what) => {
      base = what;
      phase = what;
      since = clock();
      out(`· visual +${((since - started) / 1000).toFixed(1)} s: ${what}`);
    },
    sub: (what) => {
      phase = `${base} › ${what}`;
      since = clock();
    },
    check: () => {
      if (stalled || clock() - since <= stallMs) return;
      stalled = true;
      onStall(phase);
    },
  };
}

/** How many shots `steadyShot` takes at most before it calls the page unsettled. */
export const STEADY_TRIES = 5;

/** A page that gave no two equal shots in a row: named by the shot it was for, never compared. */
export class Unsettled extends Error {}

/**
 * A shot of a page that has stopped moving, in Playwright's own `toHaveScreenshot` order: the first shot when `accept`
 * takes it (a passing shot costs one capture), else shots until two in a row are byte-equal, and that one. One shot
 * caught a passing render state: the 0.3.0 release run's `quiet-a61-de-390-light.png` differed by 29 % from its
 * baseline while the same block, shot again in the same job, was identical to it. A stable wrong render still gives
 * two equal shots and fails its comparison; a page that never gives two equal shots in `tries` throws `Unsettled`.
 */
export async function steadyShot(take: () => Promise<Buffer>, accept: (png: Buffer) => boolean = () => false, tries = STEADY_TRIES): Promise<Buffer> {
  let last = await take();
  if (accept(last)) return last;
  for (let i = 1; i < tries; i++) {
    const next = await take();
    if (next.equals(last)) return next;
    last = next;
  }
  throw new Unsettled(`did not settle: no two of ${String(tries)} shots in a row were equal`);
}

/** A page in a fresh context whose `Date.now()` is `FROZEN_AT` from the first script on (timers still run). */
export async function frozenPage(ctx: BrowserContext): Promise<Page> {
  mark("the page opens");
  const page = await ctx.newPage();
  current = page;
  pending.clear();
  navigations.length = 0;
  const t0 = performance.now();
  const at = (): string => `+${((performance.now() - t0) / 1000).toFixed(1)} s`;
  page.on("request", (r) => pending.set(r, `${r.method()} ${r.url()} (${r.resourceType()}, ${at()})`));
  page.on("requestfinished", (r) => pending.delete(r));
  page.on("requestfailed", (r) => pending.delete(r));
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) navigations.push(`${f.url()} (${at()})`);
  });
  mark("the page's clock is frozen");
  await page.clock.setFixedTime(FROZEN_AT);
  return page;
}

export function shotName(path: string, width: number, scheme: string): string {
  return `${path.replace(/^\//, "").replaceAll("/", "-") || "root"}-${width}-${scheme}.png`;
}

/** The share of differing pixels, or a reason the two images cannot be compared. */
export function compare(a: Buffer, b: Buffer): { readonly ratio: number } | { readonly why: string } {
  const pa = PNG.sync.read(a);
  const pb = PNG.sync.read(b);
  if (pa.width !== pb.width || pa.height !== pb.height) return { why: `size ${pa.width}×${pa.height} vs baseline ${pb.width}×${pb.height}` };
  const diff = pixelmatch(pa.data, pb.data, undefined, pa.width, pa.height, { threshold: 0.1 });
  return { ratio: diff / (pa.width * pa.height) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const update = process.argv.includes("--update");
  const shard = shardArg(process.argv.slice(2));
  const chosen = chosenShots(process.argv.slice(2));
  const outDir = process.env["VISUAL_OUT_DIR"] ?? BASELINE_DIR;
  if (process.platform !== "linux") {
    console.log(`– visual: DID NOT RUN on ${process.platform} — the baselines are Linux renders (pre-release.yml and pages-nightly.yml run this gate)`);
    process.exit(0);
  }
  if (!update && !existsSync(BASELINE_DIR)) {
    console.log(`✗ visual: could not check — no baselines in ${BASELINE_DIR}. Bootstrap: run with --update on the runner and commit the images.`);
    process.exit(2);
  }
  const lines: string[] = [];
  let code: 0 | 1 | 2 = 0;
  // a stall is a named failure with its phase, never a silent step the job's limit cancels (v0.14.0)
  const stoppers: Array<() => void> = [];
  const watch = progressWatch(VISUAL_STALL_MS, (l) => console.log(l), (phase) => {
    console.log(`✗ visual: could not check — no progress for ${String(VISUAL_STALL_MS / 1000)} s, stalled at: ${phase}`);
    // where the page's own script stood: a busy page never answers an evaluate, but the debugger pauses it
    const page = current;
    const state = page === null ? Promise.resolve("(no page)") : clockState(page, 10_000).catch((e: unknown) => `(no clock state: ${(e as Error).message})`);
    const stack = state.then((st) => {
      console.log(`  the page's clock: ${st}`);
      return page === null ? [] : pageStack(page, 10_000).catch((e: unknown) => [`(no stack: ${(e as Error).message})`]);
    });
    void stack.then((frames) => {
      console.log(`  the page: ${current?.url() ?? "(none)"}; its navigations: ${navigations.join(" → ") || "(none)"}`);
      console.log(pending.size === 0 ? "  no request waits for its answer" : `  requests waiting for their answer:\n${[...pending.values()].map((r) => `    ${r}`).join("\n")}`);
      console.log(frames.length === 0 ? "  the page's script: idle (no frame paused within 10 s)" : `  the page's script stood in:\n${frames.map((f) => `    at ${f}`).join("\n")}`);
      for (const stop of stoppers) stop();
      for (const l of lines) console.log(l);
      process.exit(code === 1 ? 1 : 2);
    });
  });
  setInterval(watch.check, 1_000).unref();
  const step = watch.step;
  mark = watch.sub;
  // The stand-in is in this process and plants its reads (a warning's window, a price's age, a Stand) relative to the
  // process clock. On the real clock a baseline encoded the hour it was recorded at (the place stations shot passed in
  // the evening and failed from Berlin midnight, on the unchanged main too), so this process's clock starts at the
  // same one instant as the shell's and the browser's, FROZEN_AT, and ticks from there (the runner's own timeouts are
  // unchanged). A Proxy over the real Date, not a subclass: the fixture's instants made earlier stay `instanceof Date`.
  const realStart = Date.now();
  const RealDate = Date;
  const worldNow = (): number => FROZEN_AT.getTime() + (RealDate.now() - realStart);
  globalThis.Date = new Proxy(RealDate, {
    construct: (target, args, newTarget) => Reflect.construct(target, args.length === 0 ? [worldNow()] : args, newTarget),
    get: (target, key, receiver) => (key === "now" ? worldNow : Reflect.get(target, key, receiver)),
  });
  // the fuel pages' board as production's: every Land listed, every station placed (the Gemeinde directory loaded)
  step("the API stand-ins start");
  const api = await startApiStandIn({ fuelBoard: "full" });
  // the board shots' world: Köln as 0.11.7's harness held it (`BOARD_SHOTS`)
  const equalApi = await startApiStandIn({ equalData: true });
  // 2.6.60 cut: the server's clock is the browser's (src/site/clock.ts), so a card's stated end passing on the
  // calendar never changes a shot.
  const frozen = FROZEN_AT.toISOString();
  step("the shells start (18990, 18991, 18992)");
  const shell = await startShell(18990, { VF_FROZEN_NOW: frozen, VIAFREI_API_URL: api.url, IMPRESSUM_NAME: "Visual Probe", IMPRESSUM_STREET: "Probeweg 9", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "visual@example.invalid" });
  // #1032: the around block's shell (its map needs the flag and a position)
  const around = await startShell(18991, { VF_FROZEN_NOW: frozen, VIAFREI_API_URL: api.url, VF_MOTORWAY_AROUND: "1", IMPRESSUM_NAME: "Visual Probe", IMPRESSUM_STREET: "Probeweg 9", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "visual@example.invalid" });
  const equal = await startShell(18992, { VF_FROZEN_NOW: frozen, VIAFREI_API_URL: equalApi.url, IMPRESSUM_NAME: "Visual Probe", IMPRESSUM_STREET: "Probeweg 9", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "visual@example.invalid" });
  stoppers.push(() => equal.kill(), () => around.kill(), () => shell.kill());
  step("Chromium launches");
  const server = await browserServer();
  stoppers.push(server.stop);
  const browser = await chromium.connect(server.ws);
  let shots = 0;
  const walk = shardWalk(shard);
  const mine = (name: string): boolean => chosen.has(name) && walk.mine();
  // A failing shot is kept for the release job to upload (VISUAL_ACTUAL_DIR): the next miss shows its own pixels, not a
  // re-shot that by construction passes.
  const actualDir = process.env["VISUAL_ACTUAL_DIR"] ?? "";
  // ONE comparison per shot: the comparison `steadyShot`'s accept made of a buffer is the one its site reads (a full
  // page decoded three times took the visual step from 4 to 7.5 minutes in the first dry run).
  const judged = new Map<string, { readonly png: Buffer; readonly c: ReturnType<typeof compare> }>();
  const compareOnce = (name: string, png: Buffer): ReturnType<typeof compare> => {
    const seen = judged.get(name);
    if (seen !== undefined && seen.png === png) return seen.c;
    const c = compare(png, readFileSync(join(BASELINE_DIR, name)));
    judged.set(name, { png, c });
    return c;
  };
  const matches = (png: Buffer, name: string): boolean => {
    if (!existsSync(join(BASELINE_DIR, name))) return false;
    const c = compareOnce(name, png);
    return "ratio" in c && c.ratio <= MAX_DIFF_RATIO;
  };
  /** A taken shot: recorded under --update, else compared with its baseline, its line and exit code folded in. */
  const judgeShot = (name: string, png: Buffer): void => {
    if (update) {
      writeFileSync(join(outDir, name), png);
      return;
    }
    if (!existsSync(join(BASELINE_DIR, name))) {
      code = 1;
      lines.push(`✗ ${name}: no baseline`);
      return;
    }
    const c = compareOnce(name, png);
    if ("why" in c) {
      code = 1;
      lines.push(`✗ ${name}: ${c.why}`);
    } else if (c.ratio > MAX_DIFF_RATIO) {
      code = 1;
      lines.push(`✗ ${name}: ${(c.ratio * 100).toFixed(3)} % of pixels differ (> ${MAX_DIFF_RATIO * 100} %)`);
    }
  };
  /** One shot of `name`, steady; null (and its line, exit 2) when the page never settled. */
  const shoot = async (name: string, take: () => Promise<Buffer>): Promise<Buffer | null> => {
    try {
      mark("the screenshot");
      const png = await steadyShot(take, update ? undefined : (p) => matches(p, name));
      if (!update && actualDir !== "" && !matches(png, name)) {
        mkdirSync(actualDir, { recursive: true });
        writeFileSync(join(actualDir, name), png);
      }
      return png;
    } catch (e) {
      if (!(e instanceof Unsettled)) throw e;
      if (code === 0) code = 2;
      lines.push(`✗ ${name}: ${e.message}`);
      return null;
    }
  };
  try {
    if (update) mkdirSync(outDir, { recursive: true });
    // The shell must honour the frozen clock: a shell built without the seam (`npm run build -w @viafrei/web`, the
    // image's build) renders the connect page at the real clock, and its shots would hold the calendar again.
    step("the shell's frozen clock is checked (the connect page)");
    const connectHtml = await (await fetch(`http://127.0.0.1:18990${pathFor("connect", "de")}`, { signal: AbortSignal.timeout(VISUAL_STALL_MS) })).text();
    const cardsSeen = [...connectHtml.matchAll(/<article class="card answer" aria-labelledby="ans-([a-z0-9]+)"/g)].map((m) => m[1] ?? "").sort((x, y) => x.localeCompare(y)).join(",");
    const cardsWant = connectExamples(FROZEN_AT).map((e) => e.key).sort((x, y) => x.localeCompare(y)).join(",");
    if (cardsSeen !== cardsWant) throw new Error(`the shell's connect page holds the cards [${cardsSeen}], the frozen clock's are [${cardsWant}]: build it with \`npm run web:build\` (VF_TEST_BUILD=1)`);
    for (const p of PAGES) for (const lang of LANGS) for (const width of WIDTHS) for (const scheme of SCHEMES) {
      if (!mine(shotName(pathFor(p.id, lang), width, scheme))) continue;
      const path = pathFor(p.id, lang);
      step(`page ${path} ${String(width)} ${scheme}`);
      mark("the context opens");
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, reducedMotion: "reduce", userAgent: PERSON_UA });
      const page = await frozenPage(ctx);
      mark("the navigation"); await page.goto(`http://127.0.0.1:18990${path}`, { waitUntil: "networkidle" });
      await settled(page);
      const name = shotName(path, width, scheme);
      const png = await shoot(name, () => page.screenshot({ fullPage: true, animations: "disabled", mask: PAGE_MASKS.map((m) => page.locator(m)) }));
      mark("the context closes"); await ctx.close();
      shots++;
      if (png !== null) judgeShot(name, png);
    }
    for (const where of MENUS) for (const lang of LANGS) for (const width of MENU_WIDTHS) for (const scheme of SCHEMES) {
      if (!mine(menuShotName(where, lang, width, scheme))) continue;
      step(`menu ${where} ${lang} ${String(width)} ${scheme}`);
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, reducedMotion: "reduce", userAgent: PERSON_UA });
      const page = await frozenPage(ctx);
      mark("the navigation"); await page.goto(`http://127.0.0.1:18990${pathFor("start", lang)}`, { waitUntil: "networkidle" });
      await settled(page);
      // The foot's menu is anchored (review N1): everything laid out before the footer is taken out of the flow, so
      // the footer starts at the page's top and its panel lands on the same pixels whatever the home's height above
      // it is (a change above it once moved the panel by a sub-pixel and failed all six foot shots).
      // Once open, the panel opens upwards: roomAbove puts back exactly the room it needs above the footer (review B3).
      if (where === ".site-foot") await anchorFoot(page, where);
      await page.click(`${where} .langmenu__summary`);
      if (where === ".site-foot") await roomAbove(page, where, ".langmenu__panel");
      const name = menuShotName(where, lang, width, scheme);
      const png = await shoot(name, () => page.locator(`${where} .langmenu__panel`).screenshot({ animations: "disabled" }));
      mark("the context closes"); await ctx.close();
      shots++;
      if (png !== null) judgeShot(name, png);
    }
    for (const width of QUIET_WIDTHS) for (const scheme of SCHEMES) {
      if (!mine(quietShotName(width, scheme))) continue;
      step(`quiet ${String(width)} ${scheme}`);
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, reducedMotion: "reduce", userAgent: PERSON_UA });
      const page = await frozenPage(ctx);
      mark("the navigation"); await page.goto(`http://127.0.0.1:18990${motorwayPath("de", QUIET_ROAD)}`, { waitUntil: "networkidle" });
      await settled(page);
      // The fuel block above reads its prices when it comes into view (2.4.3): bring it into view and let its answer
      // replace the loading line BEFORE the shot, or the shot catches the row mid-move (1.6 % between two renders).
      await page.locator(".motorway__fuel").scrollIntoViewIfNeeded();
      await page.locator(".motorway__fuelloading").waitFor({ state: "hidden", timeout: 2_000 });
      // only the visible time: a closed chip's <time> has no box, and masking it painted over the words
      const name = quietShotName(width, scheme);
      const png = await shoot(name, () => page.locator("#mw-quiet").screenshot({ animations: "disabled", mask: [page.locator("#mw-quiet time:visible")] }));
      mark("the context closes"); await ctx.close();
      shots++;
      if (png !== null) judgeShot(name, png);
    }
    for (const what of RELATED_SHOTS) for (const width of RELATED_WIDTHS) for (const scheme of SCHEMES) {
      if (!mine(relatedShotName(what, width, scheme))) continue;
      const map = what === "map";
      step(`related ${what} ${String(width)} ${scheme}`);
      const ctx = await browser.newContext({ viewport: { width, height: 1000 }, colorScheme: scheme, reducedMotion: "reduce", userAgent: PERSON_UA, ...(map ? { geolocation: RELATED_POSITION, permissions: ["geolocation"] } : {}) });
      const page = await frozenPage(ctx);
      const base = map ? "http://127.0.0.1:18991" : "http://127.0.0.1:18990";
      // the page each lamp speaks for, first: the A2 for the card's related row, the A1 for the map's shield at the AD
      mark("the navigation"); await page.goto(`${base}${motorwayPath("de", map ? "A1" : "A2")}`, { waitUntil: "load" });
      mark("the navigation"); await page.goto(`${base}${motorwayPath("de", RELATED_ROAD)}`, { waitUntil: "networkidle" });
      await settled(page);
      const target = map ? page.locator("#motorway-around svg.mwa__svg") : page.locator("#mwk-crossings");
      if (map) await page.waitForSelector("#motorway-around svg.mwa__svg .mwc-links a", { timeout: 2_000 });
      await target.scrollIntoViewIfNeeded();
      const name = relatedShotName(what, width, scheme);
      const png = await shoot(name, () => target.screenshot({ animations: "disabled", mask: [page.locator("#mwk-crossings time:visible, #motorway-around time:visible")] }));
      mark("the context closes"); await ctx.close();
      shots++;
      if (png !== null) judgeShot(name, png);
    }
    for (const b of BOARD_SHOTS) for (const width of b.widths) for (const scheme of SCHEMES) {
      if (!mine(boardShotName(b.what, width, scheme))) continue;
      step(`board ${b.what} ${String(width)} ${scheme}`);
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, reducedMotion: "reduce", userAgent: PERSON_UA });
      const page = await frozenPage(ctx);
      mark("the navigation"); await page.goto(`http://127.0.0.1:18992${b.path}`, { waitUntil: "networkidle" });
      await settled(page);
      await unfold(page);
      const target = page.locator(b.card);
      await target.scrollIntoViewIfNeeded();
      const name = boardShotName(b.what, width, scheme);
      const png = await shoot(name, () => target.screenshot({ animations: "disabled", mask: BOARD_MASKS.map((m) => page.locator(`${b.card} ${m}`)) }));
      mark("the context closes"); await ctx.close();
      shots++;
      if (png !== null) judgeShot(name, png);
    }
    for (const scheme of SCHEMES) {
      if (!mine(chargingFilterShotName(scheme))) continue;
      step(`charging filter ${scheme}`);
      const ctx = await browser.newContext({ viewport: { width: CHARGING_FILTER_SHOT.width, height: 900 }, colorScheme: scheme, reducedMotion: "reduce", userAgent: PERSON_UA });
      const page = await frozenPage(ctx);
      mark("the navigation"); await page.goto(`http://127.0.0.1:18990${CHARGING_FILTER_SHOT.path}`, { waitUntil: "networkidle" });
      await settled(page);
      await unfold(page);
      const target = page.locator(CHARGING_FILTER_SHOT.card);
      await target.scrollIntoViewIfNeeded();
      const name = chargingFilterShotName(scheme);
      const png = await shoot(name, () => target.screenshot({ animations: "disabled", mask: BOARD_MASKS.map((m) => page.locator(`${CHARGING_FILTER_SHOT.card} ${m}`)) }));
      mark("the context closes"); await ctx.close();
      shots++;
      if (png !== null) judgeShot(name, png);
    }
    for (const lang of CITY_SHOT.langs) for (const width of CITY_SHOT.widths) for (const scheme of SCHEMES) {
      if (!mine(cityShotName(lang, width, scheme))) continue;
      step(`city cards ${lang} ${String(width)} ${scheme}`);
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, reducedMotion: "reduce", userAgent: PERSON_UA });
      const page = await frozenPage(ctx);
      mark("the navigation"); await page.goto(`http://127.0.0.1:18990${placePath(lang, CITY_SHOT.slug)}`, { waitUntil: "networkidle" });
      await settled(page);
      // a picture without one of the four is no picture of them
      for (const what of [...CITY_BLOCKS.map(cityRows), CITY_FORECAST]) if ((await page.locator(what).count()) === 0) throw new PageFault(`the city cards' page does not hold ${what}`);
      const target = page.locator("#place-cards .place__cards");
      await target.evaluate((cards, keep) => {
        for (const c of cards.querySelectorAll<HTMLElement>("article.pcard")) if (!keep.includes(c.id)) c.style.display = "none";
      }, CITY_SHOT.cards.map((c) => `pcard-${c}`));
      await target.scrollIntoViewIfNeeded();
      const name = cityShotName(lang, width, scheme);
      const png = await shoot(name, () => target.screenshot({ animations: "disabled", mask: [...BOARD_MASKS, "table.pcard__board:visible"].map((m) => target.locator(m)) }));
      mark("the context closes"); await ctx.close();
      shots++;
      if (png !== null) judgeShot(name, png);
    }
  } catch (e) {
    code = worst(code, verdictOf(e));
    lines.push(`✗ visual: ${verdictOf(e) === 2 ? "could not check — " : ""}${(e as Error).message}`);
  } finally {
    step("closing");
    await browser.close();
    server.stop();
    equal.kill();
    around.kill();
    shell.kill();
    await equalApi.close();
    await api.close();
  }
  for (const l of lines) console.log(l);
  // a shard may hold none of a short choice; the choice itself is never empty
  if (walk.seen() !== chosen.size || shots !== walk.taken()) {
    code = worst(code, 2);
    console.log(`✗ visual: could not check — ${shots} screenshots taken of the shard's ${walk.taken()}, ${walk.seen()} of ${chosen.size} walked`);
  }
  if (update) console.log(`✓ visual: ${shots} baseline(s) written to ${outDir}`);
  else if (code === 0) console.log(`✓ visual: ${shots} screenshot(s) of shard ${shard.index}/${shard.count} within ${MAX_DIFF_RATIO * 100} % of their Linux baselines`);
  process.exit(code);
}
