/**
 * changed-pages.ts [BASE]: which pages the browser opens before a release (pre-release.yml). The full set, every page in
 * every test and every picture, runs once a night (pages-nightly.yml).
 *
 *   node scripts/changed-pages.ts            against the last release, the newest vX.Y.Z behind HEAD
 *   node scripts/changed-pages.ts <base>     against another tag, or a commit behind HEAD by its full name
 *
 * Each file that differs is asked which pages it reaches (page-reach.ts):
 *   - a kind of page whose own code changed always has all its browser tests (packages/web/e2e/pages-tested.json) and all
 *     its pictures, however much else changed. Its own are its page file, its folder under src/features, and what no other
 *     kind is made of; and so are the texts of the catalogue that one of these says;
 *   - few kinds of pages (FEW at the most) by a file they share: the same for them;
 *   - more than that (the layout, a global style, a shared module, the fixtures, a dependency), or a way that ends outside
 *     the pages (the middleware): the small set beside them, which is one page of every kind in German, on a phone and on
 *     a desktop, light and dark;
 *   - a browser test or a picture that changed itself: that one;
 *   - none (prose, a unit test, a tool): nothing.
 * What touches no page has the small set all the same, and so has every change that cannot be judged, with a warning: the
 * answer is never empty. No chosen test is left out for its time: more tests take more machines.
 *
 * It prints the choice with its reasons, and for the workflow `suite` (the test files of each machine), `pages` (what
 * the audit of accessibility opens) and `pictures` (the arguments of visual.ts) into $GITHUB_OUTPUT.
 * Exit 0 with a choice, 2 when even the small set cannot be read.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { toolPath } from "../packages/web/scripts/tool-path.ts";
import { planShards, shardSeconds } from "../packages/web/e2e/shard-plan.ts";
import { CATALOGUE, flat, outside, PAGES_DIR, readGraph, reach, sayers, type Graph } from "./page-reach.ts";

/** A file that reaches more kinds of pages than this is a shared one. */
export const FEW = 6;
/**
 * The planned seconds of tests a machine takes, and the most machines, of the 20 of the account (two take the pictures):
 * with 80 s to set one up, under five minutes. Beyond them each takes more; every test of every kind is 130 s on 16.
 */
export const MACHINE_S = 130;
export const MACHINES = 16;
/** The audit of accessibility: both schemes of one page. */
const AUDIT_S = 3;
const AUDIT = "a11y-axe-1";
const E2E = "packages/web/e2e/";
const PICTURES = `${E2E}__screenshots__/linux/`;

export type Table = {
  /** Every kind of page, by its page file under `src/pages/[lang]`. */
  readonly pages: Readonly<Record<string, string>>;
  /**
   * The kinds each browser file tests; "site": what all pages have in common, which no page's own change can break. What
   * judges the words or the sources a page prints is none of these: it names the kinds it reads.
   */
  readonly tests: Readonly<Record<string, readonly string[] | "site">>;
  /** The kinds each folder of src/features belongs to; none: what several kinds share. */
  readonly features: Readonly<Record<string, readonly string[]>>;
  /** The browser files of the small set. */
  readonly small: readonly string[];
  /** The files for "site" outside the small set, each with what it tests: no release runs them, only the night. */
  readonly night: Readonly<Record<string, string>>;
};

/** What a changed file touches: kinds of pages, "all" of them (which is the small set, beside the kinds), one test, one picture, or nothing. */
export type Touch = { readonly pages?: readonly string[]; readonly all?: true; readonly test?: string; readonly picture?: string; readonly why: string };

export type Change = { readonly file: string; readonly gone: boolean };
export type World = {
  readonly table: Table;
  readonly graph: () => Graph;
  /** A file's text at the base; null when it was not there. */
  readonly before: (file: string) => string | null;
  readonly now: (file: string) => string;
};

/** Files that no page is made of, with the reason. */
const NO_PAGE: readonly (readonly [RegExp, string])[] = [
  [/\.md$|^docs\/|^LICENSE$|^NOTICE$/u, "prose"],
  // what else stands beside the unit tests and the scripts of the site, the browser tests and the pictures are made of:
  // the stand-in of the API, its recorded answers, visual.ts, budget.ts
  [/^test\/|^packages\/web\/test\/.*\.test\.ts$/u, "a unit test"],
  [/^scripts\/(?!site-pages\.txt$)|^packages\/web\/scripts\/mutation\/|^\.github\/|^packages\/web\/design\//u, "a tool"],
  [/^(?:\.release-please-manifest|release-please-config)\.json$|^\.gitleaks\.toml$|^(?:.*\/)?\.gitignore$|^eslint\.config\.js$|^sonar-project\.properties$|^(?:.*\/)?tsconfig[a-z.]*\.json$/u, "a setting of the tools"],
  [/^packages\/web\/static\//u, "a page of the edge, which check_static_pages.sh judges"],
  [/^packages\/web\/src\/generated\/lastmod\.json$/u, "the sitemaps' dates"],
  [/^packages\/web\/e2e\/(?:pages-tested|shard-seconds)\.json$/u, "which tests run, not what they say"],
];

/** A package file without the versions a release writes into it. */
function unversioned(text: string): string {
  const pkg = JSON.parse(text) as { version?: string; packages?: Record<string, { version?: string }> };
  delete pkg.version;
  delete pkg.packages?.[""]?.version;
  return JSON.stringify(pkg);
}

/** The kinds of pages of which one of these files is the page file; the German legal pages stand at the root too. */
function kindsAmong(table: Table, files: Iterable<string>): string[] {
  const seen = new Set(files);
  const root = PAGES_DIR.replace("[lang]/", "");
  return Object.entries(table.pages).filter(([, f]) => seen.has(PAGES_DIR + f) || seen.has(root + f)).map(([kind]) => kind);
}

/** The kinds a file reaches and those it is their own code of; the ways that end outside the pages. */
function reached(file: string, w: World): { readonly kinds: readonly string[]; readonly own: readonly string[]; readonly outside: readonly string[] } {
  const all = reach(w.graph(), file);
  const kinds = kindsAmong(w.table, all);
  const folder = /^packages\/web\/src\/features\/([^/]+)\//u.exec(file)?.[1];
  const own = new Set([...kindsAmong(w.table, [file]), ...(folder === undefined ? [] : (w.table.features[folder] ?? [])), ...(kinds.length === 1 ? kinds : [])]);
  return { kinds, own: [...own], outside: outside(w.graph(), all) };
}

/** The files that say what changed of a catalogue; or what the change touches when nobody can be named. */
function whoSays(file: string, w: World): readonly string[] | Touch {
  const [was, is] = [flat(JSON.parse(w.before(file) ?? "{}")), flat(JSON.parse(w.now(file)))];
  const who = sayers(w.graph());
  // a text that is gone from the catalogue is said by nobody any more
  const by = [...is.keys()].filter((k) => was.get(k) !== is.get(k)).map((k) => [k, who(k)] as const);
  const unsaid = by.find(([, f]) => f.length === 0);
  if (unsaid !== undefined) return { all: true, why: `nobody is seen to say '${unsaid[0]}'` };
  const from = [...new Set(by.flatMap(([, f]) => f))];
  return from.length === 0 ? { why: "no text that is said" } : from;
}

/** Why these ways have the small set beside their pages; null when the pages are enough. */
function whyAll(kinds: number, end: string | undefined): string | null {
  if (kinds === 0) return "no page is seen to be made of it";
  if (kinds > FEW) return `${String(kinds)} kinds of pages`;
  return end === undefined ? null : `it reaches ${end}, which is no page's`;
}

/** The pages of the site's own files. */
function pagesOf(from: readonly string[], w: World): Touch {
  const by = from.map((f) => reached(f, w));
  const kinds = new Set(by.flatMap((r) => r.kinds));
  const own = new Set(by.flatMap((r) => r.own));
  const all = whyAll(kinds.size, by.flatMap((r) => r.outside)[0]);
  const pages = Object.keys(w.table.pages).filter((k) => (kinds.size <= FEW && kinds.has(k)) || own.has(k));
  return { ...(pages.length > 0 ? { pages } : {}), ...(all === null ? {} : { all: true as const }), why: all ?? "its pages" };
}

function dependencies({ file, gone }: Change, w: World): Touch {
  const was = w.before(file);
  if (!gone && was !== null && unversioned(was) === unversioned(w.now(file))) return { why: "the version alone" };
  return { all: true, why: "the dependencies" };
}

export function touched(change: Change, w: World): Touch {
  const { file, gone } = change;
  const none = NO_PAGE.find(([re]) => re.test(file));
  if (none !== undefined) return { why: none[1] };
  if (file === "package.json" || file === "package-lock.json") return dependencies(change, w);
  if (file.startsWith(PICTURES)) return gone ? { why: "a picture that is gone" } : { picture: file.slice(PICTURES.length), why: "a picture" };
  if (file.startsWith(E2E) && file.endsWith(".e2e.ts")) return gone ? { why: "a test that is gone" } : { test: file.slice(E2E.length, -".e2e.ts".length), why: "a browser test" };
  if (!file.startsWith("packages/web/src/") && !file.startsWith("packages/design/")) return { all: true, why: "no file of a page's own" };
  // what was made of it changed with it, or the site would not build
  if (gone) return { why: "a file that is gone" };
  if (!CATALOGUE.test(file)) return pagesOf([file], w);
  const from = whoSays(file, w);
  return "why" in from ? from : pagesOf(from, w);
}

export type Choice = {
  /** The kinds whose tests and pictures run whole. */
  readonly pages: readonly string[];
  readonly small: boolean;
  readonly tests: readonly string[];
  readonly pictures: readonly string[];
  readonly warning: string | null;
  readonly reasons: readonly string[];
};

const seconds = (tests: readonly string[], cost: Readonly<Record<string, number>>, audited: number): number => tests.reduce((s, t) => s + (t === AUDIT ? audited * AUDIT_S : (cost[`${E2E}${t}.e2e.ts`] ?? 60)), 0);

const byName = (a: string, b: string): number => a.localeCompare(b, "en");

/** One line of the reasons: what a file touches, and why where that is no page of its own. */
function reason(file: string, t: Touch): string {
  const what = [...(t.pages ?? []), ...(t.all ? ["every page"] : [])];
  if (what.length === 0) what.push("itself");
  const why = t.pages !== undefined && !t.all ? "" : ` (${t.why})`;
  return `${file}: ${what.join(", ")}${why}`;
}

/** The choice for these changes; null instead of them: they could not be read. */
export function choose(changes: readonly Change[] | null, w: World, broken = ""): Choice {
  const { table } = w;
  const known = Object.keys(table.pages);
  if (changes === null) return { pages: [], small: true, tests: [...table.small].sort(byName), pictures: [], warning: `what changed could not be told (${broken}): the small set runs, one page of every kind`, reasons: [] };
  const by = changes.map((c) => [c.file, touched(c, w)] as const);
  const says = by.filter(([, t]) => t.pages !== undefined || t.all || t.test !== undefined || t.picture !== undefined).map(([f, t]) => reason(f, t));
  const pages = known.filter((k) => by.some(([, t]) => t.pages?.includes(k)));
  // the parts of the audit are one here (a11y-axe.ts), and a test nobody listed is found by its own unit test
  const own = by.flatMap(([, t]) => (t.test === undefined ? [] : [t.test.startsWith("a11y-axe-") ? AUDIT : t.test]));
  const pictures = by.flatMap(([, t]) => (t.picture === undefined ? [] : [t.picture])).sort(byName);
  const small = pages.length === 0 || by.some(([, t]) => t.all);
  const tests = Object.entries(table.tests).filter(([, k]) => k !== "site" && k.some((x) => pages.includes(x))).map(([f]) => f);
  return { pages, small, tests: [...new Set([AUDIT, ...own, ...(small ? table.small : []), ...tests])].sort(byName), pictures, warning: null, reasons: says };
}

/** The files of each machine: as many machines as keep each inside MACHINE_S, one at least. */
export function machines(c: Choice, table: Table, cost: Readonly<Record<string, number>>): readonly { readonly machine: number; readonly files: string }[] {
  const audited = c.small ? Object.keys(table.pages).length : c.pages.length;
  const files = c.tests.map((t) => `${E2E}${t}.e2e.ts`);
  const at = { ...cost, [`${E2E}${AUDIT}.e2e.ts`]: audited * AUDIT_S };
  const count = Math.min(MACHINES, Math.max(1, Math.ceil(seconds(c.tests, cost, audited) / MACHINE_S)));
  return planShards(files, count, at).filter((m) => m.length > 0).map((m, i) => ({ machine: i + 1, files: m.join(" ") }));
}

/** The arguments of visual.ts. */
export const pictureArgs = (c: Choice): string => [c.small ? "--small" : "", c.pages.length > 0 ? `--pages=${c.pages.join(",")}` : "", c.pictures.length > 0 ? `--shots=${c.pictures.join(",")}` : ""].filter((a) => a !== "").join(" ");

function told(c: Choice): string {
  const what = [c.small ? "one page of every kind (the small set)" : "", c.pages.length > 0 ? `every test and picture of: ${c.pages.join(", ")}` : ""].filter((x) => x !== "").join("; and ");
  const why = c.reasons.length === 0 ? "no file of a page changed" : c.reasons.map((r) => `- ${r}`).join("\n");
  return `Pages before this release: ${what}\nTests (${String(c.tests.length)}): ${c.tests.join(", ")}\nPictures: ${pictureArgs(c)}\n\nWhy:\n${why}`;
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const git = (...args: string[]): string => execFileSync(toolPath("git"), ["-C", root, "-c", "core.quotepath=false", ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  const read = (file: string): string => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  try {
    const table = JSON.parse(read(`${E2E}pages-tested.json`)) as Table;
    const cost = shardSeconds();
    let choice: Choice;
    let graph: Graph | undefined;
    let base = "";
    const world: World = {
      table,
      graph: () => (graph ??= readGraph(root)),
      before: (file) => (git("ls-tree", "--name-only", base, "--", file).trim() === "" ? null : git("show", `${base}:${file}`)),
      now: read,
    };
    try {
      const wanted = process.argv[2] ?? git("describe", "--tags", "--abbrev=0", "--match", "v[0-9]*", "HEAD").trim();
      // looked up among what git lists, so nothing from the command line becomes an argument of git
      const known = `${git("for-each-ref", "--format=%(refname:short) %(*objectname)%(objectname)", "refs/tags")}${git("log", "--format=%H %H", "HEAD")}`.split("\n").map((l) => l.split(" "));
      base = (known.find(([name]) => name === wanted)?.[1] ?? "").slice(0, 40);
      if (base === "") throw new Error("the base is no tag, and no commit behind HEAD by its full name");
      const lines = git("diff", "--no-renames", "--name-status", "-z", base, "HEAD").split("\0").filter((x) => x !== "");
      const changes = lines.flatMap((l, i) => (i % 2 === 0 ? [{ gone: l === "D", file: lines[i + 1] ?? "" }] : []));
      choice = choose(changes, world);
    } catch (e) {
      choice = choose(null, world, ((e as Error).message.split("\n")[0] ?? "").slice(0, 200));
    }
    if (choice.warning !== null) console.log(`::warning::${choice.warning}`);
    console.log(told(choice));
    const out = process.env["GITHUB_OUTPUT"];
    if (out !== undefined) appendFileSync(out, `suite=${JSON.stringify(machines(choice, table, cost))}\npages=${choice.small ? "all" : choice.pages.join(",")}\npictures=${pictureArgs(choice)}\n`);
    const summary = process.env["GITHUB_STEP_SUMMARY"];
    if (summary !== undefined) appendFileSync(summary, `${choice.warning ?? ""}\n\n${told(choice)}\n`);
  } catch (e) {
    console.error(`::error::changed-pages: even the small set cannot be read: ${(e as Error).message}`);
    process.exitCode = 2;
  }
}
