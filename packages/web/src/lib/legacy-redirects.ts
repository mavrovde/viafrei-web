/**
 * TEMPORARY — THE LEGACY REDIRECTS OF #892, removed by #898 (v2.9.0).
 *
 * #892 gave every public address of viafrei.de a readable slug: English page
 * words in every language, `autobahn` as the motorway word everywhere, a place
 * by its stored name slug (`/de/place/muenchen`), a motorway stretch as a path
 * (`/de/autobahn/a7/nesselwang-to-kempten/towards-wuerzburg`). The addresses
 * before it are in search indexes and in other people's links, so each one
 * answers a 301 to its new address — ONE hop, never a chain — until #898 shows
 * nobody uses them any more and deletes this file.
 *
 * Everything legacy lives HERE and is wired at ONE place, the first lines of
 * `src/middleware.ts`; its test is `test/legacy-redirects.test.ts`. Removing
 * it is: this file, its test, the middleware's call, the `legacy` rows of
 * `scripts/site-pages.txt` (generated from `LEGACY_FIXED` below by
 * `scripts/site-map.ts`), and the helper it reads in the digest — the
 * BASt-code arm of `filterOf` (marked "#898"). The place-ags rule reads the
 * API's `getPlaceByAgs`.
 *
 * Every hit is COUNTED: one line on stderr, `{"kind":"legacy_redirect","key":<rule>}`,
 * the rule's name and nothing else — no address, no query value, no client
 * (`logLine`'s level 30). `docker logs viafrei-web | grep -c legacy_redirect`
 * (per rule: `grep '"key":"place-ags"'`) is the evidence #898 asks for.
 *
 * The rules, generated from the same builder as the new addresses (the page
 * map `pathFor`, `placePath`, `motorwayPath`, the digest's `Motorway-Path`) and
 * never typed as a list of addresses:
 *
 *   page-word    `/<lang>/neuigkeiten`, `/<lang>/beispiele` and the feed
 *                `/<lang>/neuigkeiten.xml` → the page's English path
 *   motorway     `/<lang>/motorway[/<rest>]` → `/<lang>/autobahn[/<rest>]`; a number no motorway has → the list.
 *                A part of a road is not looked up: an unknown one (`/motorway/a7/nowhere`) ends in the new address's 404
 *   place-ort    `/<lang>/ort/<slug>` → `/<lang>/place/<slug>`; a typed name
 *                (`/de/ort/K%C3%B6ln`) → its one page by the name lookup, in the same hop
 *   place-ags    `/<lang>/{ort,place}/<AGS>[-<name>]` → `/<lang>/place/<stored slug>`
 *   stretch-lcl  `/<lang>/{autobahn,motorway}/<road>?from=<code>&to=<code>&dir=…`, or a
 *                bare `?dir=pos|neg` (no `from`/`to`: the form always sends both)
 *                → the stretch's path, the layers kept as the query
 *
 * A lookup nobody can answer now is untold, the 503 at the old address: never a
 * 404, and never a 301, which is kept for a day. A name or a key the place list
 * was read for and does not hold, or a name several places have, is the 404 page
 * at the old address, with those places: never a 301 to a 404.
 */
import { LIVE_LANGS, pathFor, type Lang, type PageId } from "../site/pages.js";
import { isPlaceSlug, placePath } from "../site/places.js";
import { withNear } from "./place-page.js";
import { slugOfAgs } from "./place-catalogue.js";
import { hasNoExits } from "./exit-list.js";
import type { ApiCache } from "../api/cache.js";
import { canonicalMotorway, MOTORWAY_REGISTER, motorwayPath } from "../site/motorways.js";
import { logLine } from "./log.js";
import { readBlock } from "../blocks/common.js";
import { choiceJunctionsOf, choiceOf } from "./motorway-choice.js";
import { motorwayViewQuery } from "./motorway.js";
import { withDeadline } from "./read-deadline.js";
import type { NoPage } from "./page-answer.js";
import { budgetFrom, budgetLeft, withinBudget } from "./page-budget.js";

const UNTOLD: NoPage = { state: "untold" };

/** The rules, by the name each hit is counted under. */
export const LEGACY_RULES = ["page-word", "motorway", "place-ort", "place-ags", "stretch-lcl"] as const;
type LegacyRule = (typeof LEGACY_RULES)[number];

/** The page words before #892, per page: German's own words (and, in every other language, their 301s). */
const FORMER_PAGE_WORDS: readonly { readonly id: PageId; readonly word: string }[] = [
  { id: "news", word: "neuigkeiten" },
  { id: "examples", word: "beispiele" },
];

/**
 * The fixed legacy addresses — every one a route of `scripts/site-pages.txt`
 * with the flags `redirect=<to>,legacy`, so the deploy probes each and the
 * two-vantage smoke compares each (`scripts/site-map.ts`).
 */
export const LEGACY_FIXED: readonly { readonly from: `/${string}`; readonly to: `/${string}` }[] = LIVE_LANGS.flatMap((lang) => [
  ...FORMER_PAGE_WORDS.map((w) => ({ from: `/${lang}/${w.word}` as const, to: pathFor(w.id, lang) })),
  { from: `/${lang}/neuigkeiten.xml` as const, to: `${pathFor("news", lang)}.xml` as const },
  { from: `/${lang}/motorway` as const, to: pathFor("motorways", lang) },
]);

/** What a legacy address needs: a fixed target, or a lookup. */
type LegacyDecision =
  | { readonly rule: LegacyRule; readonly to: `/${string}` }
  | { readonly rule: "place-ags"; readonly lang: Lang; readonly ags: string }
  /** A typed name (`/de/ort/Köln`): its one page by the name lookup. */
  | { readonly rule: "place-ort"; readonly lang: Lang; readonly name: string }
  | { readonly rule: "stretch-lcl"; readonly lang: Lang; readonly road: string; readonly params: URLSearchParams };

const isLang = (s: string): s is Lang => (LIVE_LANGS as readonly string[]).includes(s);

/** Which rule an address falls under, if any — pure, no digest. */
export function legacyDecision(url: URL): LegacyDecision | null {
  const path = url.pathname;
  const fixed = LEGACY_FIXED.find((f) => f.from === path);
  if (fixed !== undefined) return { rule: fixed.from.endsWith("/motorway") ? "motorway" : "page-word", to: fixed.to };
  const m = /^\/([a-z]{2})\/(ort|place|motorway|autobahn)\/(.+)$/.exec(path);
  if (m === null || !isLang(m[1]!)) return null;
  const lang = m[1];
  const seg = m[2]!;
  const rest = m[3]!;
  if (seg === "ort" || seg === "place") {
    const ags = /^(\d{8})(?:-[a-z0-9-]*)?$/.exec(rest);
    if (ags !== null) return { rule: "place-ags", lang, ags: ags[1]! };
    if (seg === "ort" && !rest.includes("/")) {
      // a slug-shaped name goes straight to its page; a typed one (`K%C3%B6ln`, `Frankfurt am Main`) is resolved to its
      // slug by the name lookup in the same hop (review 2.3.4), so the old address never takes a second redirect
      const name = decodeSafe(rest);
      return isPlaceSlug(name) ? { rule: "place-ort", to: placePath(lang, name) } : { rule: "place-ort", lang, name };
    }
    return null;
  }
  // a motorway: a BASt location code in the query is the pre-#892 stretch, whichever word the path used
  const [first, ...more] = rest.split("/");
  const road = canonicalMotorway(decodeSafe(first ?? ""));
  // one hop: an old address of no motorway goes straight to the list, not to a page that is none; a new one is the route's
  if (road === null || !MOTORWAY_REGISTER.includes(road)) return seg === "motorway" ? { rule: "motorway", to: pathFor("motorways", lang) } : null;
  const codes = ["from", "to"].some((k) => /^\d{1,6}$/.test(url.searchParams.get(k) ?? ""));
  // review 2.3.4: a bare `?dir=pos|neg` is a pre-#892 direction link too (the filter form always sends `from` and
  // `to`, so a form submission is not one) — one counted 301 to its `towards-` path, never the form's 303
  const dir = /^(pos|neg)$/.test(url.searchParams.get("dir") ?? "") && !url.searchParams.has("from") && !url.searchParams.has("to");
  if (more.length === 0 && (codes || dir)) return { rule: "stretch-lcl", lang, road, params: url.searchParams };
  if (seg === "motorway") {
    const tail = more.length === 0 ? motorwayPath(lang, road) : `${motorwayPath(lang, road)}/${more.join("/")}`;
    return { rule: "motorway", to: `${tail}${url.search}` as `/${string}` };
  }
  return null;
}

function decodeSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return "";
  }
}

/** Count one hit: the rule's name only (#898's evidence). */
function countLegacyHit(rule: LegacyRule): void {
  logLine(30, { kind: "legacy_redirect", key: rule, status: 301 }, "a pre-#892 address was redirected (temporary, #898)");
}

/** A lookup's options: its deadline (the request's own, `withinBudget`). */
type LookupOptions = { readonly timeoutMs: number };

/**
 * The one entry point (`src/middleware.ts`): what an old address answers, or null for an address that is none. Never
 * throws: a lookup that fails is untold.
 *
 * #1166: `endsAt` is the REQUEST's two-second budget (`locals.budgetEndsAt`), not a fresh one: the lookup gets what is
 * left of it and is decided when it ends, whatever it does.
 */
export async function legacyAnswer(url: URL, o: LookupOptions, index: ApiCache, endsAt: number = budgetFrom()): Promise<NoPage | null> {
  const d = legacyDecision(url);
  if (d === null) return null;
  const a: NoPage = "to" in d ? { state: "moved", to: d.to } : await withDeadline(lookup(d, withinBudget(o, endsAt), index), budgetLeft(endsAt), UNTOLD);
  if (a.state === "moved") countLegacyHit(d.rule);
  return a;
}

/**
 * stretch-lcl: the path the old location codes' stretch has now, read against the road's junctions from viafrei-api
 * (`/v1/motorways?road=`, each junction's id ending in its code; `choiceOf`, the stretch page's own rule); null when
 * the API gives no junctions. A road that truly has none (`hasNoExits`; the API leaves
 * the empty list out of its row) has its page alone.
 */
async function stretchPathOf(api: ApiCache, lang: Lang, road: string, params: URLSearchParams, timeoutMs: number): Promise<`/${string}` | null> {
  const list = await readBlock(api, lang, "/v1/motorways", { road }, { timeoutMs });
  if (list === null) return null;
  const js = choiceJunctionsOf(list.data, road) ?? [];
  if (js.length === 0 && !(await hasNoExits(api, road, timeoutMs))) return null;
  const c = choiceOf(js, { from: params.get("from"), to: params.get("to"), dir: params.get("dir") });
  return `${motorwayPath(lang, road)}${c.path}` as `/${string}`;
}

async function lookup(d: Exclude<LegacyDecision, { readonly to: `/${string}` }>, o: LookupOptions, index: ApiCache): Promise<NoPage> {
  try {
    if (d.rule === "place-ags") {
      // the Gemeinde key's page from the place catalogue (Release A, every Gemeinde with its key)
      const slug = await slugOfAgs(index, d.ags, o.timeoutMs);
      if (slug === undefined) return UNTOLD;
      return slug === null ? { state: "unknown" } : { state: "moved", to: placePath(d.lang, slug) };
    }
    if (d.rule === "place-ort") {
      const a = await withNear(d.lang, d.name, index, o.timeoutMs);
      const one = a.state === "unknown" && a.near?.length === 1 ? a.near[0] : undefined;
      return one === undefined ? a : { state: "moved", to: one.path };
    }
    // stretch-lcl: the path the old codes' stretch has now, from the API's junctions
    const path = await stretchPathOf(index, d.lang, d.road, d.params, o.timeoutMs);
    if (path === null) return UNTOLD;
    const view = motorwayViewQuery(d.params);
    return { state: "moved", to: `${path}${view === "" ? "" : `?${view}`}` };
  } catch {
    return UNTOLD;
  }
}
