import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { allShots, chosenShots, BOARD_SHOTS, CHARGING_FILTER_SHOT, chargingFilterShotName, CITY_SHOT, cityShotName, MAX_DIFF_RATIO, MENUS, MENU_WIDTHS, QUIET_ROAD, QUIET_WIDTHS, RELATED_ROAD, RELATED_SHOTS, RELATED_WIDTHS, STEADY_TRIES, boardShotName, compare, menuShotName, quietShotName, relatedShotName, shotName, steadyShot, Unsettled, VISUAL_STALL_MS, progressWatch } from "../scripts/visual.js";

/** A w×h PNG filled with one colour, with `dots` single pixels flipped to black. */
function png(w: number, h: number, dots = 0): Buffer {
  const p = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) p.data.set([240, 240, 240, 255], i * 4);
  for (let d = 0; d < dots; d++) p.data.set([0, 0, 0, 255], d * 4);
  return PNG.sync.write(p);
}

describe("the visual gate's comparison (#381 item 6) — planted differences", () => {
  it("identical images differ by 0", () => {
    expect(compare(png(100, 100), png(100, 100))).toEqual({ ratio: 0 });
  });
  it("a difference above 0.2 % is above the bound", () => {
    const c = compare(png(100, 100, 50), png(100, 100));
    expect("ratio" in c && c.ratio > MAX_DIFF_RATIO).toBe(true);
  });
  it("a difference below it is below", () => {
    const c = compare(png(100, 100, 10), png(100, 100));
    expect("ratio" in c && c.ratio <= MAX_DIFF_RATIO).toBe(true);
  });
  it("a size change is not a ratio but a reason (an element wider than the viewport shows up here)", () => {
    expect(compare(png(100, 120), png(100, 100))).toEqual({ why: "size 100×120 vs baseline 100×100" });
  });
  it("names a shot by path, width and scheme", () => {
    expect(shotName("/de/connect", 375, "dark")).toBe("de-connect-375-dark.png");
    expect(shotName("/impressum", 1280, "light")).toBe("impressum-1280-light.png");
  });
  it("names the open language menus apart from every page (#989): header and footer, phone and desktop", () => {
    expect(MENUS).toEqual([".site-head", ".site-foot"]);
    expect(MENU_WIDTHS).toEqual([390, 1280]);
    expect(menuShotName(".site-head", "de", 390, "light")).toBe("menu-head-de-390-light.png");
    expect(menuShotName(".site-foot", "en", 1280, "dark")).toBe("menu-foot-en-1280-dark.png");
  });
  it("names the motorway page's quiet line apart (#1051): the A61, phone and desktop", () => {
    expect([QUIET_ROAD, ...QUIET_WIDTHS]).toEqual(["A61", 390, 1120]);
    expect(quietShotName(390, "light")).toBe("quiet-a61-de-390-light.png");
    expect(quietShotName(1120, "dark")).toBe("quiet-a61-de-1120-dark.png");
  });
  it("names the #1032 shots apart: the A7's crossings card and its linked map, phone and desktop", () => {
    expect([RELATED_ROAD, ...RELATED_SHOTS, ...RELATED_WIDTHS]).toEqual(["A7", "crossings", "map", 390, 1120]);
    expect(relatedShotName("crossings", 390, "light")).toBe("related-crossings-a7-de-390-light.png");
    expect(relatedShotName("map", 1120, "dark")).toBe("related-map-a7-de-1120-dark.png");
  });
  it("names the departure boards' shots apart (#1083, #1115): the station page's board at 320, 360, 390 and 1280, the place card at 360", () => {
    expect(BOARD_SHOTS.map((b) => [b.what, b.path, b.card, [...b.widths]])).toEqual([
      ["station-board", "/de/station/koeln-hbf", "#pcard-station-board", [320, 360, 390, 1280]],
      ["place-stations", "/de/place/koeln", "#pcard-stations", [360]],
    ]);
    expect(boardShotName("station-board", 320, "dark")).toBe("board-station-board-de-320-dark.png");
    expect(boardShotName("place-stations", 360, "light")).toBe("board-place-stations-de-360-light.png");
  });
  it("names the #1081 D7 shot apart: the place page's filtered charging card at 375 px", () => {
    expect(CHARGING_FILTER_SHOT).toEqual({ path: "/de/place/koeln?ev_kw=fast", card: "#pcard-charging", width: 375 });
    expect(chargingFilterShotName("light")).toBe("charging-filter-place-de-375-light.png");
    expect(chargingFilterShotName("dark")).toBe("charging-filter-place-de-375-dark.png");
  });
  it("names the surroundings blocks' shots apart (viafrei-web#306 to #309): Bonn's cards, German and Russian, phone and desktop", () => {
    expect(CITY_SHOT).toEqual({ slug: "bonn", langs: ["de", "ru"], widths: [375, 1280], cards: ["parking", "roads", "stations"] });
    expect(cityShotName("ru", 1280, "dark")).toBe("city-cards-bonn-ru-1280-dark.png");
  });
});

describe("the shots a run takes", () => {
  const names = (argv: readonly string[]): string[] => [...chosenShots(argv)].sort();
  it("are, without a choice, exactly the committed baselines", () => {
    // as git has them: CI's unit job does not check the pictures out
    const listed = execFileSync("git", ["ls-files", "e2e/__screenshots__/linux/"], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
    const committed = listed.split("\n").filter((f) => f.endsWith(".png")).map((f) => f.slice(f.lastIndexOf("/") + 1));
    expect(committed.length).toBeGreaterThan(0);
    expect(names([])).toEqual(committed.sort());
    expect(new Set(allShots().map((s) => s.name)).size).toBe(allShots().length);
  });
  it("are those of the chosen kinds of pages, and the named ones beside them", () => {
    expect(names(["--pages=news"])).toEqual(allShots().filter((s) => /^(?:de|en)-news-/u.test(s.name)).map((s) => s.name).sort());
    expect(names(["--pages=news"])).toHaveLength(12);
    expect(names(["--pages=station", "--shots=de-news-375-dark.png"])).toEqual([...allShots().filter((s) => s.name.startsWith("board-station-board-")).map((s) => s.name), "de-news-375-dark.png"].sort());
    // a stop's page has no picture, and nothing else stands in for it
    expect(names(["--pages=stop"])).toEqual([]);
  });
  it("are, in the small set, every kind with a picture on a phone and on a desktop, light and dark, in German", () => {
    const small = allShots().filter((s) => chosenShots(["--small"]).has(s.name));
    for (const page of new Set(allShots().map((s) => s.page))) {
      const widths = small.filter((s) => s.page === page).map((s) => s.width);
      expect(Math.min(...widths), page).toBeLessThanOrEqual(390);
      expect(Math.max(...widths), page).toBeGreaterThanOrEqual(1120);
    }
    for (const s of small) expect([s.lang, small.some((o) => o.name === s.name.replace(/(?:light|dark)\.png$/u, "") + (s.name.endsWith("dark.png") ? "light.png" : "dark.png"))], s.name).toEqual(["de", true]);
    expect(small.length).toBeLessThan(allShots().length / 2);
  });
  it("are refused when nobody knows the page or the shot", () => {
    expect(() => chosenShots(["--pages=news,bahnhof"])).toThrow(/no kind of page is called 'bahnhof'/u);
    expect(() => chosenShots(["--shots=de-gone-375-dark.png"])).toThrow(/no shot is called 'de-gone-375-dark\.png'/u);
  });
});

describe("a steady shot", () => {
  const shots = (...frames: string[]): { take: () => Promise<Buffer>; taken: () => number } => {
    let n = 0;
    return {
      take: () => Promise.resolve(Buffer.from(frames[Math.min(n++, frames.length - 1)] ?? "")),
      taken: () => n,
    };
  };

  it("is the first shot when it already matches: one capture, no retake", async () => {
    const s = shots("a", "b");
    expect((await steadyShot(s.take, (p) => p.toString() === "a")).toString()).toBe("a");
    expect(s.taken()).toBe(1);
  });

  it("retakes a shot that does not match until two in a row are equal, and returns that one even if it still differs", async () => {
    const s = shots("moving", "wrong", "wrong");
    expect((await steadyShot(s.take, (p) => p.toString() === "right")).toString()).toBe("wrong");
    expect(s.taken()).toBe(3);
  });

  it("is the first of two equal shots in a row", async () => {
    const s = shots("a", "a");
    expect((await steadyShot(s.take)).toString()).toBe("a");
    expect(s.taken()).toBe(2);
  });

  it("waits out a page still moving: a frame that differs from the one before is never returned", async () => {
    const s = shots("moving", "half", "done", "done");
    expect((await steadyShot(s.take)).toString()).toBe("done");
    expect(s.taken()).toBe(4);
  });

  it("names a page that never settles instead of comparing one of its frames", async () => {
    const s = shots("1", "2", "3", "4", "5", "6");
    const err = await steadyShot(s.take).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Unsettled);
    expect((err as Error).message).toBe(`did not settle: no two of ${String(STEADY_TRIES)} shots in a row were equal`);
    expect(s.taken()).toBe(STEADY_TRIES);
  });
});

describe("the visual run's progress and stall watchdog (v0.14.0: 14 silent minutes, cancelled by the job's limit)", () => {
  it("prints each step with its time since the start and ends a phase that makes no progress, naming it, once", () => {
    let now = 1_000;
    const out: string[] = [];
    const stalls: string[] = [];
    const w = progressWatch(5_000, (l) => out.push(l), (phase) => stalls.push(phase), () => now);
    now += 2_500;
    w.step("page /de 375 light");
    expect(out).toEqual(["· visual +2.5 s: page /de 375 light"]);
    now += 5_000;
    w.check(); // exactly the limit: still progress
    expect(stalls).toEqual([]);
    w.step("page /de 375 dark"); // a new step resets the clock
    now += 5_001;
    w.check();
    w.check();
    expect(stalls).toEqual(["page /de 375 dark"]);
  });

  it("names the action within a step a stall sits in, without a line of its own, its clock reset", () => {
    let now = 0;
    const out: string[] = [];
    const stalls: string[] = [];
    const w = progressWatch(1_000, (l) => out.push(l), (phase) => stalls.push(phase), () => now);
    w.step("page /de 375 light");
    now = 900;
    w.sub("the navigation");
    now = 1_800; // 1.8 s since the step, 0.9 s since its action
    w.check();
    expect(stalls).toEqual([]);
    w.sub("the fonts and two frames");
    now = 2_801;
    w.check();
    expect(stalls).toEqual(["page /de 375 light › the fonts and two frames"]);
    expect(out).toEqual(["· visual +0.0 s: page /de 375 light"]);
  });

  it("names a stall before anything started as the start, and stops well inside the job's 15 minutes", () => {
    let now = 0;
    const stalls: string[] = [];
    const w = progressWatch(VISUAL_STALL_MS, () => undefined, (phase) => stalls.push(phase), () => now);
    now = VISUAL_STALL_MS + 1;
    w.check();
    expect(stalls).toEqual(["starting"]);
    expect(VISUAL_STALL_MS).toBeLessThanOrEqual(3 * 60_000);
  });
});

describe("the browser runs on the real clock (v0.14.0: the frozen Date reached Playwright's clock and stopped every page timer)", () => {
  it("drives a browser server in its own process; this process, on the frozen clock, never launches one in itself", () => {
    const src = readFileSync(new URL("../scripts/visual.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/chromium\.launch\(/u);
    expect(src).toContain("chromium.launchServer(");
    expect(src).toContain("await chromium.connect(server.ws)");
    // the child is started before anything else needs the browser, and with the process's own Node, not a shell
    expect(src).toMatch(/spawn\(process\.execPath, \["--input-type=module", "-e", BROWSER_SERVER\]/u);
  });
});
