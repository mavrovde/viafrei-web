/** Which pages the browser opens before a release (scripts/changed-pages.ts, scripts/page-reach.ts), on this repository's own sources. */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { choose, FEW, MACHINE_S, machines, MACHINES, pictureArgs, touched, type Choice, type Table, type World } from "../scripts/changed-pages.ts";
import { asks, globsOf, importsOf, outside, reach, readGraph, sayers, withoutComments } from "../scripts/page-reach.ts";
import { shardSeconds } from "../packages/web/e2e/shard-plan.ts";
import { REPO } from "./helpers.js";

const read = (file: string): string => readFileSync(join(REPO, file), "utf8");
const table = JSON.parse(read("packages/web/e2e/pages-tested.json")) as Table;
const graph = readGraph(REPO);
const cost = shardSeconds();
const SRC = "packages/web/src/";
/** The repository as it stands, with these texts at the base. */
const world = (before: Readonly<Record<string, string | null>> = {}): World => ({ table, graph: () => graph, before: (f) => (f in before ? (before[f] ?? null) : read(f)), now: read });
const change = (...files: string[]): { file: string; gone: boolean }[] => files.map((file) => ({ file, gone: false }));
const pick = (...files: string[]): Choice => choose(change(...files), world());

describe("what a changed file touches", () => {
  const of = (file: string, before: Readonly<Record<string, string | null>> = {}): ReturnType<typeof touched> => touched({ file, gone: false }, world(before));

  it("a page of its own: that kind; the layout, a global style, the middleware, a fixture, a dependency: every page", () => {
    expect(of(`${SRC}pages/[lang]/news.astro`).pages).toEqual(["news"]);
    expect(of(`${SRC}layouts/NewsPage.astro`).pages).toEqual(["news"]);
    expect(of(`${SRC}pages/impressum.astro`).pages).toEqual(["impressum"]);
    for (const f of [`${SRC}layouts/Base.astro`, `${SRC}components/Header.astro`, `${SRC}styles/site.css`, `${SRC}middleware.ts`, `${SRC}server/entry.ts`, "packages/design/tokens.css", "packages/web/e2e/api-stand-in.ts", "packages/web/astro.config.mjs", "packages/web/package.json", "Dockerfile", "images.pin", "packages/web/public/favicon.svg", "a-new-kind-of-file.xyz", "scripts/site-pages.txt", "packages/web/test/api-mock.ts", "packages/web/test/fixtures/api-openapi.json", "packages/web/test/app-reference.ts", "packages/web/test/mcp-stub.ts", "packages/web/scripts/visual.ts", "packages/web/scripts/budget.ts", "packages/web/scripts/third-party.mjs"]) expect(of(f).all, f).toBe(true);
  });

  it("a style, a component and a script by who uses them, however deep", () => {
    // each reaches a page through at least one file between
    for (const f of [`${SRC}styles/station-page.css`, `${SRC}about/words.ts`, `${SRC}styles/town-energy.css`]) {
      const kinds = of(f).pages ?? [];
      expect(kinds.length, f).toBeGreaterThan(0);
      expect(kinds.length, f).toBeLessThanOrEqual(FEW);
    }
    expect(of(`${SRC}styles/station-page.css`).pages).toContain("station");
    expect(of(`${SRC}about/words.ts`).pages).toEqual(["about"]);
  });

  it("a text of the catalogue by who says it, also when its key is put together", () => {
    const de = `${SRC}i18n/de.json`;
    const other = (key: string): string => {
      const tree = JSON.parse(read(de)) as Record<string, Record<string, string>>;
      const [a = "", b = ""] = key.split(".");
      tree[a]![b] = "another text";
      return JSON.stringify(tree);
    };
    const say = sayers(graph);
    expect(of(de).why).toBe("no text that is said");
    expect(of(de, { [de]: other("bizPage.u1t") }).pages, `said by ${say("bizPage.u1t").join(", ")}`).toEqual(["examples", "business"]);
    expect(of(de, { [de]: other("nav.cta") }).all, "the header's").toBe(true);
    expect(say("no.such.key")).toEqual([]);
  });

  it("every text of the catalogue is said by somebody the map sees", () => {
    const say = sayers(graph);
    const keys: string[] = [];
    const walk = (t: unknown, at: string): void => (typeof t === "string" ? void keys.push(at) : Object.entries(t as object).forEach(([k, v]) => walk(v, at === "" ? k : `${at}.${k}`)));
    walk(JSON.parse(read(`${SRC}i18n/de.json`)), "");
    expect(keys.length).toBeGreaterThan(500);
    expect(keys.filter((k) => say(k).length === 0)).toEqual([]);
  });

  it("what can change any page has the small set, whichever pages it reaches beside it: every file of the site asked", () => {
    const middleware = `${SRC}middleware.ts`;
    const all = [...graph.files].filter((f) => f.startsWith(SRC) && !/\/i18n\/[a-z]{2}\.json$|\/generated\/lastmod\.json$/u.test(f));
    const behind = all.filter((f) => reach(graph, f).has(middleware));
    expect(behind.length).toBeGreaterThan(300);
    expect(behind.filter((f) => of(f).all !== true)).toEqual([]);
    expect(all.filter((f) => outside(graph, reach(graph, f)).length > 0 && of(f).all !== true)).toEqual([]);
    for (const f of ["overload/busy.ts", "overload/index.ts", "lib/late-reload.ts", "lib/place-page.ts", "i18n/negotiate.ts"]) expect(behind, f).toContain(SRC + f);
    expect(of(`${SRC}overload/busy.ts`)).toMatchObject({ all: true, pages: ["search"] });
    // and the rule leaves a page's own files their page alone
    expect(all.filter((f) => of(f).all !== true).length).toBeGreaterThan(300);
  });

  it("the files a pattern of import.meta.glob takes are part of who takes them", () => {
    expect(of(`${SRC}legal/around.ts`).pages).toEqual(["about", "impressum", "datenschutz", "terms"]);
    const taken = [...graph.files].filter((f) => /\/components\/Legal[^/]*\.astro$/u.test(f));
    expect(taken.length).toBeGreaterThan(2);
    for (const f of taken) expect(graph.usedBy.get(f)?.has(`${SRC}layouts/Legal.astro`), f).toBe(true);
    expect(graph.usedBy.get([...graph.files].find((f) => f.startsWith(`${SRC}legal/privacy/`)) ?? "")?.has(`${SRC}legal/privacy-words.ts`)).toBe(true);
  });

  it("a kind's own folder is its own, also in a file that many pages share; every folder says whose it is", () => {
    const folders = new Set([...graph.files].flatMap((f) => /^packages\/web\/src\/features\/([^/]+)\//u.exec(f)?.[1] ?? []));
    expect(Object.keys(table.features).sort()).toEqual([...folders].sort());
    for (const k of Object.values(table.features).flat()) expect(Object.keys(table.pages)).toContain(k);
    const shared = [...graph.files].filter((f) => f.startsWith(`${SRC}features/motorway/`) && of(f).all);
    expect(shared.length).toBeGreaterThan(0);
    for (const f of shared) expect(of(f).pages, f).toEqual(expect.arrayContaining(["motorways", "motorway"]));
  });

  it("a new catalogue has all its texts asked about", () => {
    expect(of(`${SRC}i18n/lv.json`, { [`${SRC}i18n/lv.json`]: null }).all).toBe(true);
  });

  it("the version alone is no change of the dependencies; anything beside it is", () => {
    const lock = JSON.parse(read("package-lock.json")) as { version: string; packages: Record<string, { version: string }> };
    lock.version = "0.0.1";
    lock.packages[""]!.version = "0.0.1";
    expect(of("package-lock.json", { "package-lock.json": JSON.stringify(lock) }).all).toBeUndefined();
    lock.packages["node_modules/astro"]!.version = "0.0.1";
    expect(of("package-lock.json", { "package-lock.json": JSON.stringify(lock) }).all).toBe(true);
    expect(of("package.json", { "package.json": null }).all).toBe(true);
  });

  it("prose, a unit test, a tool and the sitemaps' dates touch nothing", () => {
    for (const f of ["README.md", "docs/RELEASING.md", "test/workflows.test.ts", "packages/web/test/visual.test.ts", "scripts/pins.sh", ".github/workflows/ci.yml", "packages/web/static/fallback/index.html", `${SRC}generated/lastmod.json`]) {
      const t = of(f);
      expect([t.all, t.pages, t.test, t.picture], f).toEqual([undefined, undefined, undefined, undefined]);
    }
  });
});

describe("the choice before a release", () => {
  it("a page's own change: all its tests and pictures, and the audit, and no other page", () => {
    const c = pick(`${SRC}layouts/NewsPage.astro`, "CHANGELOG.md");
    expect(c).toMatchObject({ pages: ["news"], small: false, warning: null });
    for (const [f, kinds] of Object.entries(table.tests)) if (f !== "a11y-axe-1") expect(c.tests.includes(f), f).toBe(kinds !== "site" && kinds.includes("news"));
    expect(c.tests).toContain("a11y-axe-1");
    expect(pictureArgs(c)).toBe("--pages=news");
    expect(c.reasons).toEqual([`${SRC}layouts/NewsPage.astro: news`]);
  });

  it("words: a news entry, a text all pages take theirs from, and a page's own words have the check of every language", () => {
    for (const f of ["news/facts/december-2026.ts", "news/i18n/el.json", "blocks/copy/el.json", "layouts/NewsPage.astro", "pages/[lang]/business.astro"]) expect(pick(SRC + f).tests, f).toContain("language");
    expect(pick(`${SRC}layouts/AboutPage.astro`).tests).not.toContain("language");
  });
  it("a change of every page: the small set, and beside it the pages that changed themselves", () => {
    const c = pick(`${SRC}layouts/Base.astro`, `${SRC}layouts/NewsPage.astro`);
    expect(c).toMatchObject({ pages: ["news"], small: true });
    for (const t of table.small) expect(c.tests).toContain(t);
    // what stands on every page (addresses, links of the languages, credits) is read on every page by `site`, and its words by `language`
    for (const f of ["layouts/Base.astro", "shared/credit-lines.ts", "site/source-list.ts"]) expect(pick(SRC + f).tests, f).toEqual(expect.arrayContaining(["language", "site"]));
    expect(pictureArgs(c)).toBe("--small --pages=news");
  });

  it("a test and a picture that changed run themselves; what is gone runs nothing", () => {
    const c = choose([...change("packages/web/e2e/tiles.e2e.ts", "packages/web/e2e/a11y-axe-3.e2e.ts", "packages/web/e2e/__screenshots__/linux/de-news-375-dark.png", `${SRC}layouts/AboutPage.astro`), { file: "packages/web/e2e/gone.e2e.ts", gone: true }, { file: `${SRC}components/Gone.astro`, gone: true }], world());
    expect(c).toMatchObject({ pages: ["about"], small: false, tests: ["a11y-axe-1", "site", "tiles"], pictures: ["de-news-375-dark.png"] });
    expect(pictureArgs(c)).toBe("--pages=about --shots=de-news-375-dark.png");
  });

  it("never nothing: no page touched is the small set, and so, with a warning, is a change that cannot be told", () => {
    expect(pick("README.md")).toMatchObject({ small: true, warning: null, tests: [...table.small].sort() });
    const blind = choose(null, world(), "no tag");
    expect(blind).toMatchObject({ small: true, pages: [], tests: [...table.small].sort() });
    expect(blind.warning).toContain("could not be told (no tag)");
  });

  it("no chosen test is left out for its time: every kind changed runs every test, on the machines there are", () => {
    const c = pick(`${SRC}layouts/Base.astro`, ...Object.values(table.pages).map((f) => `${SRC}pages/[lang]/${f}`));
    expect(c).toMatchObject({ small: true, warning: null, pages: Object.keys(table.pages) });
    for (const [f, kinds] of Object.entries(table.tests)) if (kinds !== "site") expect(c.tests, f).toContain(f);
    const plan = machines(c, table, cost);
    expect(plan.length).toBeLessThanOrEqual(MACHINES);
    // with 80 s to set a machine up, under five minutes even then
    for (const m of plan) expect(m.files.split(" ").reduce((s, f) => s + (f.endsWith("a11y-axe-1.e2e.ts") ? 84 : (cost[f] ?? 0)), 0), m.files).toBeLessThanOrEqual(220);
  });

  it("a shared file beside a page's own: the small set, and that page whole", () => {
    const c = pick("packages/web/package.json", `${SRC}styles/site.css`, `${SRC}pages/[lang]/autobahn/[road]/[...rest].astro`);
    expect(c).toMatchObject({ small: true, pages: ["motorway"] });
    for (const [f, kinds] of Object.entries(table.tests)) if (kinds !== "site" && kinds.includes("motorway")) expect(c.tests, f).toContain(f);
  });

  it("the machines: every chosen file on one of them, none much over its time, the small set on four at most", () => {
    const small = machines(pick(`${SRC}layouts/Base.astro`), table, cost);
    expect(small.length).toBeLessThanOrEqual(4);
    for (const c of [pick(`${SRC}layouts/Base.astro`), pick(`${SRC}layouts/MotorwayPage.astro`), pick(`${SRC}layouts/AboutPage.astro`)]) {
      const plan = machines(c, table, cost).map((m) => m.files.split(" "));
      expect(plan.flat().sort()).toEqual(c.tests.map((t) => `packages/web/e2e/${t}.e2e.ts`).sort());
      for (const files of plan) if (files.length > 1) expect(files.reduce((s, f) => s + (f.endsWith("a11y-axe-1.e2e.ts") ? 3 : (cost[f] ?? 0)), 0)).toBeLessThanOrEqual(MACHINE_S * 1.3);
    }
  });

  it("the program: writes its three answers and its reasons, and against a commit nobody knows the small set", () => {
    const dir = mkdtempSync(join(tmpdir(), "changed-pages-"));
    try {
      const run = (base: string): { out: string; said: string; status: number | null } => {
        const out = join(dir, base);
        const r = spawnSync(process.execPath, [join(REPO, "scripts/changed-pages.ts"), base], { encoding: "utf8", env: { PATH: process.env["PATH"] ?? "", GITHUB_OUTPUT: out } });
        return { out: r.status === 0 ? readFileSync(out, "utf8") : r.stderr, said: r.stdout, status: r.status };
      };
      const same = run(spawnSync("git", ["-C", REPO, "rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim());
      expect(same.status, same.out).toBe(0);
      expect(same.out).toMatch(/^suite=\[\{"machine":1,"files":"packages\/web\/e2e\/[^\n]+\npages=all\npictures=--small\n$/u);
      expect(same.said).toContain("one page of every kind (the small set)");
      const blind = run("0".repeat(40));
      expect([blind.status, blind.out]).toEqual([0, same.out]);
      expect(blind.said).toMatch(/^::warning::what changed could not be told/u);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the map of the sources", () => {
  it("knows every page file, and the shell stands behind all of them", () => {
    const all = Object.values(table.pages).map((f) => `${SRC}pages/[lang]/${f}`);
    const shell = reach(graph, `${SRC}layouts/Base.astro`);
    for (const p of all) {
      expect(graph.files.has(p), p).toBe(true);
      expect(shell.has(p), p).toBe(true);
    }
  });
});

describe("the small parser of the sources", () => {
  it("names every form of an import, and no type, text or string that quotes one", () => {
    const source = `import a, {
  b,
} from "./a.js";
import "./side.css";export * from './all.js';
<script>import C from "./C.astro";</script>
const lazy = () => import("./lazy.js"), more = await import(
  "./more.js"
);
export type Own = string;
@import "./x.css"; @import url("./y.css");
import type { T } from "./type.js";
export type { U } from "./type.js";
const text = 'import q from "./quoted.js"', from = "./no.js", word = "import";
<p>words from "nowhere"</p>`;
    expect(importsOf(source)).toEqual(["./a.js", "./side.css", "./all.js", "./C.astro", "./lazy.js", "./more.js", "./x.css", "./y.css"]);
  });

  it("leaves comments out and strings whole, whatever they hold", () => {
    expect(withoutComments('a /* "b" */ c\n  // d "e\nf "/*g*/" \'//h\' `/*\n//i` j // k\n/**/l')).toBe('a  c\n  \nf "/*g*/" \'//h\' `/*\n//i` j // k\nl');
    expect(withoutComments(String.raw`"a\"/*b*/" /*c*/d`)).toBe(String.raw`"a\"/*b*/" d`);
    // an apostrophe opens no string, and a comment without an end hides nothing
    expect(withoutComments("it's /* x */ so\n/* open")).toBe("it's  so\n/* open");
  });

  it("reads the patterns of import.meta.glob, one or a list, and says nothing where it cannot", () => {
    expect(globsOf('import.meta.glob<X>("./a/*.ts", { query: "?raw" }); import.meta.glob([\n"./b/{c,d}.ts",\n"!./e.ts",\n], { eager: true })')).toEqual([["./a/*.ts"], ["./b/{c,d}.ts", "!./e.ts"]]);
    expect(globsOf("import.meta.glob(PATTERN)")).toEqual([[]]);
    expect(globsOf("no glob")).toEqual([]);
  });

  it("an endpoint is asked by its whole address alone", () => {
    expect(asks("fetch(`/fragment/near?x=1`)", "near")).toBe(true);
    for (const other of ["/fragment/nearby", "/fragment/near.json", "pages/fragment/near", "/near"]) expect(asks(other, "near"), other).toBe(false);
  });
});
