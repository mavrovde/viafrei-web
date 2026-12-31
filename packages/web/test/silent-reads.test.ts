/**
 * No read fails in silence. Every kind of page is written over the API stand-in, then once more for each read it made,
 * with that read alone failed. The page then has another status, says that something could not be read, is the same page,
 * or has lost only what `UNSAID` names with its reason; and the log names the operation and why. The reads are found by
 * making the page, so a new one is found too. What no page of the stand-in reaches (a fragment, a search) is held by the
 * second half: nobody drops a read by a time or a catch of its own (`lib/failed-reads.ts`).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { API_GET_OPERATIONS } from "../src/api/client.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import type { setLogSink as SetLogSink } from "../src/lib/log.js";
import { SRC } from "./blocks-program.js";
import { CASES, type Case, type SitePages, startSitePages } from "./site-pages.js";

/** What a page may lose without a word, by operation (and page, where it holds of one alone): nobody reads "there is none" from it. */
const UNSAID: readonly { readonly operation: string; readonly page?: RegExp; readonly why: string }[] = [
  { operation: "/v1/catalogue/{kind}", why: "links: a stop, a station or a town is named without its page, and a button without its count" },
  { operation: "/v1/map/layers/motorways", why: "a map: every road and report on it stands in the lists beside it" },
  { operation: "/v1/map/layers/towns", why: "the large towns on the map, for the eye alone" },
  { operation: "/v1/location", why: "the town a point lies in: its link, its name in the headings and its neighbouring towns; the cards of the point stand" },
  { operation: "/v1/germany", page: /^\/business$/u, why: "examples of what the platform holds: a missing one is no statement" },
  { operation: "/v1/germany/now", page: /^\/business$/u, why: "examples of what the platform holds: a missing one is no statement" },
];

/** The sentences of `copy` under a key that says a read did not come. */
const failuresIn = (copy: unknown, key = ""): readonly string[] =>
  typeof copy === "string" ? (/unread|failed|error|unavailable|partial/iu.test(key) ? [copy] : []) : Object.entries(copy ?? {}).flatMap(([k, v]) => failuresIn(v, k));
const { de } = BLOCKS_COPY;
const PAGE_WORDS: unknown = JSON.parse(readFileSync(join(SRC, "i18n/de.json"), "utf8"));
const SENTENCES = [...new Set([...failuresIn(de), ...failuresIn(PAGE_WORDS), de.gap.note, de.place.ampel.sightRoads])];

const lines = (html: string): string[] =>
  html
    .replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gu, "")
    .replace(/<\/?span\b[^>]*>/gu, "")
    // a sentence that waits hidden for the page's own script says nothing yet
    .replace(/<(\w+)\b[^>]*\shidden(?:="")?(?=[\s>])[^>]*>[^<]*<\/\1>/gu, "")
    .split(/<[^>]+>/u)
    // the clock runs on between two answers
    .map((x) => x.trim().replace(/\d{1,2}:\d{2}/gu, "00:00"))
    .filter((x) => x !== "");
const counted = (all: readonly string[]): ReadonlyMap<string, number> => {
  const n = new Map<string, number>();
  for (const x of all) n.set(x, (n.get(x) ?? 0) + 1);
  return n;
};
/** The lines `a` has more often than `b`. */
const more = (a: readonly string[], b: readonly string[]): readonly string[] => {
  const has = counted(b);
  return [...counted(a)].flatMap(([x, n]) => (n > (has.get(x) ?? 0) ? [x] : []));
};

const escaped = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
const operationOf = (path: string): string => {
  const all = Object.keys(API_GET_OPERATIONS);
  const found = all.find((o) => o === path) ?? all.find((o) => new RegExp(`^${o.split(/\{\w+\}/u).map(escaped).join("[^/]+")}$`, "u").test(path));
  if (found === undefined) throw new Error(`no operation of the contract: ${path}`);
  return found;
};

let site: SitePages;
let logged: string[] = [];
let restore = (): void => undefined;
beforeAll(async () => {
  site = await startSitePages();
  // the pages' own logger, not this file's copy of it
  const { setLogSink } = await site.module<{ readonly setLogSink: typeof SetLogSink }>("/src/lib/log.ts");
  restore = setLogSink((l) => {
    logged.push(l);
  });
}, 120_000);
afterAll(async () => {
  restore();
  await site.close();
});

type Page = { readonly status: number; readonly said: readonly string[]; readonly failed: readonly string[] };
const pageOf = async (c: Case, query: string): Promise<Page> => {
  logged = [];
  const r = await site.answer(c.file, `/de${c.path}${query}`, { lang: "de", ...c.params }, "de");
  const said = lines(await r.text());
  const failed = logged.flatMap((l) => Object.entries((JSON.parse(l) as { readonly failed?: Readonly<Record<string, object>> }).failed ?? {}).map(([operation, why]) => `${operation}: ${Object.keys(why).join(", ")}`));
  return { status: r.status, said, failed };
};

type Read = { readonly name: string; readonly operation: string; readonly o: { readonly fail?: RegExp; readonly card?: string } };
/** The page with every read answered, and the reads it made, the cards of the one bundled read each by itself. */
async function readsOf(c: Case, query: string): Promise<{ readonly page: Page; readonly reads: readonly Read[] }> {
  const reads = new Map<string, Read>();
  const page = await site.changed({}, async () => {
    const ask = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const { pathname, search } = new URL(input instanceof Request ? input.url : input);
      const answer = await ask(input, init);
      if (!pathname.startsWith("/v1/")) return answer;
      const name = pathname + search;
      reads.set(name, { name, operation: operationOf(pathname), o: { fail: new RegExp(`^${escaped(name)}$`, "u") } });
      if (pathname === "/v1/place-cards") for (const card of Object.keys(((await answer.clone().json()) as { readonly data: object }).data)) reads.set(card, { name: `the card ${card}`, operation: `/v1/place-cards ${card}`, o: { card } });
      return answer;
    };
    return pageOf(c, query);
  });
  return { page, reads: [...reads.values()] };
}

const PAGES = CASES.filter((c) => c.legal !== true).flatMap((c) => ["", ...(c.own === undefined ? [] : [`?${c.own}`])].map((query) => ({ c, query, address: `${c.path}${query}` })));
const used = new Set<(typeof UNSAID)[number]>();

describe("a read that fails", () => {
  it.each(PAGES)("$address", async ({ c, query }) => {
    const { page, reads } = await readsOf(c, query);
    // a list kept in the background may still ask the stand-in of the page before, which is closed: unreachable
    expect(page.failed.filter((x) => !x.endsWith(": unreachable")), "with every read answered").toEqual([]);
    const silent: string[] = [];
    const unlogged: string[] = [];
    for (const { name, operation, o } of reads) {
      const got = await site.changed(o, () => pageOf(c, query));
      if (!got.failed.includes(`${operation}: status 500`)) unlogged.push(name);
      const lost = more(page.said, got.said);
      if (got.status !== page.status || lost.length === 0 || more(got.said, page.said).some((x) => SENTENCES.some((s) => x.includes(s)))) continue;
      const known = UNSAID.find((x) => x.operation === operation && x.page?.test(c.path) !== false);
      if (known === undefined) silent.push(`${name}: lost ${lost.slice(0, 5).join(" | ")}`);
      else used.add(known);
    }
    expect(silent, "say it (`blocks/asked.ts`), or name it in `UNSAID` with the reason").toEqual([]);
    expect(unlogged, "without a line in the log").toEqual([]);
  }, 120_000);
  it("each exception is still one", () => {
    expect(UNSAID.filter((x) => !used.has(x)).map((x) => x.operation)).toEqual([]);
  });
});

describe("nobody drops a read by himself", () => {
  /** Who may, and why nothing is lost unsaid there. */
  const OWN: Readonly<Record<string, string>> = {
    "lib/failed-reads.ts": "the one way to drop a read",
    "lib/place-first.ts": "the page says that its cards are on their way, and its line why",
    "lib/legacy-redirects.ts": "the answer is the 503 of an address nobody can tell now",
    "server/publish-assets.ts": "no API read",
    "server/shared-assets.ts": "no API read",
    "api/cache/call.ts": "the body of a refusal, which is noted by its status",
    "api/client.ts": "every way it ends without an answer is noted there",
    "lib/capped-body.ts": "a visitor's own body, no read",
    "lib/fragment-retry.ts": "in the browser",
    "lib/card-refresh/refresh.ts": "in the browser, where the card says that it was not refreshed",
    "location/island/cards.ts": "in the browser",
    "location/island/start.ts": "in the browser",
    "location/island/suggest.ts": "in the browser",
  };
  const within = (n: ts.Node, is: (x: ts.Node) => boolean, functions: boolean): boolean => is(n) || (functions || !ts.isFunctionLike(n) ? (ts.forEachChild(n, (x) => within(x, is, functions) || undefined) ?? false) : false);
  const nothing = (n: ts.Node): boolean => n.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(n) && n.text === "undefined") || (ts.isBlock(n) && n.statements.length === 0);
  /** `x.catch(() => null)` (or undefined, or nothing) whose value is used; a bare statement marks a promise as handled that is awaited elsewhere. */
  const caughtAway = (n: ts.Node): boolean => {
    if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression) || n.expression.name.text !== "catch" || ts.isExpressionStatement(n.parent)) return false;
    const f = n.arguments[0];
    return f !== undefined && (ts.isArrowFunction(f) || ts.isFunctionExpression(f)) && nothing(f.body);
  };
  /** A `try` that waits for something, and a `catch` that neither throws nor looks at the error. */
  const triedAway = (n: ts.Node): boolean => {
    if (!ts.isTryStatement(n) || n.catchClause === undefined || !within(n.tryBlock, ts.isAwaitExpression, false)) return false;
    const { variableDeclaration: v, block } = n.catchClause;
    const err = v !== undefined && ts.isIdentifier(v.name) ? v.name.text : null;
    return !within(block, (x) => ts.isThrowStatement(x) || (ts.isIdentifier(x) && x.text === err), true);
  };
  const timed = (n: ts.Node): boolean => ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "withDeadline";
  const drops = (code: string): boolean => within(ts.createSourceFile("x.ts", code, ts.ScriptTarget.Latest, true), (n) => timed(n) || caughtAway(n) || triedAway(n), true);

  it("by a time (`withDeadline`), a catch that answers nothing, or a `try` whose error nobody reads", () => {
    const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => /\.(?:ts|astro)$/u.test(f) && !f.endsWith(".d.ts"));
    // of a page's file its own code, between the fences
    const codeOf = (f: string): string => {
      const text = readFileSync(join(SRC, f), "utf8");
      return f.endsWith(".astro") ? (text.split(/^---$/mu)[1] ?? "") : text;
    };
    const own = files.filter((f) => drops(codeOf(f)));
    expect(own.filter((f) => !(f in OWN))).toEqual([]);
    expect(Object.keys(OWN).filter((f) => !own.includes(f)), "no longer one").toEqual([]);
  });
  it.each([
    ["await withDeadline(p, 5, null);", true],
    ["const r = await p.catch(() => null);", true],
    ["const r = await p.catch(() => undefined);", true],
    ["await p.catch(() => {});", true],
    ["p.catch(() => undefined);", false],
    ["async () => { try { await p; } catch {} };", true],
    ["async () => { try { return await p; } catch (err) { return null; } };", true],
    ["async () => { try { return await p; } catch (err) { log(err); return null; } };", false],
    ["async () => { try { return await p; } catch { throw new Error(); } };", false],
    ["try { decode(x); } catch { y = null; }", false],
  ])("%s: %s", (code, is) => {
    expect(drops(code)).toBe(is);
  });
});
