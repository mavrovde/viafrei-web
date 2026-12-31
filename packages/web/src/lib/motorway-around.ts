/**
 * The "around you" block of a motorway page (#890), asked by the location
 * island after the visitor's position is known, and by the page itself for the
 * IP rung's approximate cell.
 *
 * POST with a small JSON body like the place route (`lib/fragment-route.ts`):
 * the position travels in the body, never in the access-logged URL. The key is
 * the cell the DEVICE rounded (`pt:` on the ~500 m grid) or a chosen Gemeinde
 * (`ags:`/`slug:`, a slug turned into its Gemeinde by `getPlaceOverview`). The
 * block is written here (`features/motorway/around-block.ts`) from viafrei-api's
 * `getMotorwayAround`, read per visitor (never kept), and the road's junctions of
 * `listMotorways`; the main block for the radius's stretch is the motorway page's
 * own (`fetchMotorwayPageFromApi`). The answer is `no-store`.
 */
import { readOrNull } from "./failed-reads.js";
import { chargingFilterForward } from "./charging-filter.js";
import { isLang } from "../i18n/index.js";
import type { Lang } from "../site/pages.js";
import { canonicalMotorway, motorwaySlug } from "../site/motorways.js";
import { isPlaceKey } from "../location/ladder.js";
import { motorwayIpCell } from "../location/server.js";
import { placeScopeOf } from "./place-scope.js";
import { bodyOf } from "./fragment-route.js";
import type { ApiCache } from "../api/cache.js";
import { apiLangFor } from "../api/client.js";
import { aroundNoCourseHtml, renderMotorwayAround } from "../features/motorway/around-block.js";
import type { AroundHow } from "../features/motorway/around-words.js";
import { aroundJunctionsOf, aroundOf } from "../features/motorway/around.js";
import { readBlock, type BlockRead } from "../blocks/common.js";
import { metaOf } from "../shared/answer-meta.js";
import { fetchMotorwayPageFromApi } from "../features/motorway/read.js";
import { pageYouOf } from "../blocks/motorway-you.js";
import { chargingAskOf } from "../blocks/motorway-pager.js";
import { choiceJunctionsOf, choiceOf } from "./motorway-choice.js";
import { isPlaceSlug } from "../site/places.js";
import { agsOfSlug } from "./place-catalogue.js";
import { MOTORWAY_LAYERS } from "./motorway.js";
import { budgetLeft } from "./page-budget.js";
import { motorwayHeadOf } from "./motorway-head.js";
import { filterCardsOf } from "./motorway-filter.js";
import { SETTINGS } from "./settings.js";
import { AROUND_FRAGMENT_PATH, askSigned, keyAskOf, PLACE_KEY_SCOPE } from "./fragment-ask.js";
import { logLine } from "./log.js";
import { processEnv, type Env } from "./process-env.js";
import { isObj } from "../shared/json.js";
import { emptyAnswer } from "../shared/answers.js";

/** The radius chips (km) and the default, pinned by test/motorway-around.test.ts. */
export const AROUND_CHIPS_KM = [5, 10, 25, 50, 100] as const;
export const AROUND_DEFAULT_KM = SETTINGS.aroundDefaultKm;
export const AROUND_MIN_KM = 1;
export const AROUND_MAX_KM = 100;
const HOWS = new Set(["browser", "ip", "manual", "saved"]);

/**
 * OFF until the data steward reopens G1/G5 (data-sources skill, the #716 ruling: "the motorway pages carry no
 * location ladder … a later feature that adds one reopens G1, because the place pages are unmeasured for exactly
 * that reason") and § 5 of the Datenschutzerklärung changes with it (G6). While off, the motorway page renders no
 * position bar and `/fragment/motorway-around` answers 404 — the page is exactly as before. `VF_MOTORWAY_AROUND=1`
 * turns it on (the e2e server sets it; production's `.env` does not until that ruling).
 */
export function motorwayAroundOn(env: Env = processEnv()): boolean {
  return env["VF_MOTORWAY_AROUND"] === "1";
}

/** The radius of the address (`?r=`): an integer 1–100, else the default; `asked` says whether the address carried one at all. */
export function aroundRadius(params: URLSearchParams): { readonly km: number; readonly raw: string | null } {
  const raw = params.get("r");
  const n = raw !== null && /^\d{1,3}$/.test(raw) ? Number(raw) : NaN;
  return { km: n >= AROUND_MIN_KM && n <= AROUND_MAX_KM ? n : AROUND_DEFAULT_KM, raw };
}

/**
 * The around block, and (2.3.8) the page's main block written for the radius's stretch, also with a stretch in the
 * address (narrowed inside the radius); null when none was asked for or the answer had no stretch. The main block is as the page
 * would embed it (`motorwayHeadOf`: its head attributes and intro taken off, the page keeps its static ones, G5.4).
 */
type AroundFragment = { readonly html: string; readonly main: string | null; readonly key: string; readonly label: string };

/** The element the POST answer carries the main block in, for the island to swap (a template: inert, never rendered where it lies). */
const MAIN_NEXT_ID = "mw-main-next";

/** The layer ids the address may carry (`?layer=…&f=1`), forwarded as the address's view, never a position. */
const layersOf = (v: unknown): readonly string[] | null =>
  Array.isArray(v) && v.length <= MOTORWAY_LAYERS.length && v.every((x) => typeof x === "string" && (MOTORWAY_LAYERS as readonly string[]).includes(x)) ? (v as string[]) : null;

const SEG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/**
 * The address's view segments after the road (`nesselwang-to-kempten`, `towards-kempten`, or both, `/`-joined):
 * a stretch wins over the radius for the lists, a direction orders the around block and makes "Ihre Fahrt" (#890, #894).
 * Anything else is dropped, never forwarded.
 */
export function viewSegments(s: unknown): { readonly stretch: string | null; readonly towards: string | null } {
  const out = { stretch: null as string | null, towards: null as string | null };
  if (typeof s !== "string" || s.length > 160) return out;
  for (const seg of s.split("/").filter((x) => x !== "")) {
    if (!SEG.test(seg) || seg.length > 80) return { stretch: null, towards: null };
    if (seg.startsWith("towards-")) out.towards = seg;
    else out.stretch = seg;
  }
  return out;
}
const isStretch = (s: unknown): s is string => typeof s === "string" && s.length <= 160;

/** What an around read needs: the site's API cache and the read's deadline. */
export type AroundReadOptions = { readonly api: ApiCache; readonly timeoutMs: number; readonly now?: () => Date };


/**
 * The block for one key, and the main block for the radius's stretch when `withMain`; null when the API did not answer
 * or the key is not one it takes. `stretch`: the address's view segments (a stretch, a direction), which the API reads
 * as `from_exit`, `to_exit` and `direction` against the road's junctions.
 */
export async function fetchMotorwayAround(road: string, at: string, r: string, how: string, lang: Lang, o: AroundReadOptions, stretch: string | null = null, layers: readonly string[] | null = null, withMain = true, ev = ""): Promise<AroundFragment | null> {
  if (!/^(?:pt|ags):/.test(at) || !isPlaceKey(at)) return null;
  const km = /^\d{1,3}$/.test(r) ? Number(r) : NaN;
  const radius = km >= AROUND_MIN_KM && km <= AROUND_MAX_KM ? { km, fallback: false } : { km: AROUND_DEFAULT_KM, fallback: true };
  const t = { timeoutMs: o.timeoutMs };
  const list = await readBlock(o.api, lang, "/v1/motorways", { road }, { ...t, first: true });
  if (list === null) return null;
  const junctions = aroundJunctionsOf(list.data, road);
  const cj = choiceJunctionsOf(list.data, road);
  const view = viewSegments(stretch);
  const choice = cj === null ? null : choiceOf(cj, { stretch: view.stretch, towards: view.towards });
  // how the position was found, as the visitor's page found it (only `ip` changes the answer: an area, not a point)
  const found = (HOWS.has(how) ? how : "manual") as AroundHow;
  const params = { road, at: at.startsWith("pt:") ? at.slice("pt:".length) : at, radius_m: radius.km * 1000, how: found, ...(choice?.query ?? {}) };
  const res = await o.api.get<unknown>("/v1/motorways/{road}/around", params, { apiLang: apiLangFor("/v1/motorways/{road}/around", lang), timeoutMs: o.timeoutMs, visitor: true });
  if (res.state !== "fresh" && res.state !== "stale") return null;
  const data = res.envelope.data;
  const place = isObj(data) && isObj(data["place"]) ? data["place"] : {};
  const label = (typeof place["name"] === "string" ? place["name"] : "").slice(0, 200);
  // the answer's meta as every block reads it (its notes by family, its attributions), held for no time: never kept
  const meta = isObj(res.envelope) && isObj(res.envelope["meta"]) ? metaOf(res.envelope["meta"]) : null;
  if (meta === null) return null;
  const read: BlockRead = { data, meta, heldMs: res.ageMs, stale: res.state === "stale" };
  const now = (o.now ?? (() => new Date()))();
  const dir = choice?.dir ?? null;
  const a = aroundOf(road, data, junctions, dir);
  const v = { how: found, radius, dir };
  if (a === null) return { html: aroundNoCourseHtml(lang, road, v), main: null, key: at, label };
  // the lists below follow the radius (its stretch, narrowed to the address's own stretch inside it), unless asked not to
  const chosen = choice?.stretch ?? null;
  const chosenInside = chosen !== null && a.stretch !== null && chosen.lo >= a.stretch.lo && chosen.hi <= a.stretch.hi;
  const reset = chosen !== null && !chosenInside && withMain;
  const span = chosenInside ? chosen : a.stretch;
  const idsOf = (sp: { readonly lo: number; readonly hi: number }): { readonly lo: string; readonly hi: string } | null => {
    const lo = junctions[sp.lo]?.id;
    const hi = junctions[sp.hi]?.id;
    return lo === undefined || hi === undefined ? null : { lo, hi };
  };
  const code = (j: number | undefined): string | null => (j === undefined ? null : (junctions[j]?.id.split(":").pop() ?? null));
  const main =
    !withMain || span === null
      ? null
      : await readOrNull("/v1/motorways/{road}/conditions", fetchMotorwayPageFromApi(lang, road, o.api, {
          timeoutMs: o.timeoutMs,
          choice: { from: code(span.lo), to: code(span.hi), ...(dir === null ? {} : { dir }) },
          layers: layers === null ? null : new Set(layers),
          charging: chargingAskOf(new URLSearchParams(ev)),
          // the form's radius variant (prod 0.11.7's digest `filterHtml` with `radiusKm`): the radius's junctions, the
          // address's own stretch preselected only inside it, its path kept by the layer links
          radius: {
            km: radius.km,
            within: a.stretch === null ? null : idsOf(a.stretch),
            chosen: chosenInside && chosen !== null && cj !== null ? { lo: cj[chosen.lo]?.id ?? "", hi: cj[chosen.hi]?.id ?? "" } : null,
            keptPath: choice?.path ?? "",
          },
          // the position, so the cards keep the answer's own rows and the map draws it (#901, #982)
          you: pageYouOf(a, found, label === "" ? null : label, dir),
        }));
  const mainHtml = main !== null && main.kind === "page" ? motorwayHeadOf(road, main.html).html : null;
  // #901's one rule: the count line says what the cards below it say, kind by kind (the cards' own counts, the
  // share-alike sites and the rows a card keeps out never counted), so the count and the filter summary agree
  const cards = mainHtml === null ? [] : filterCardsOf(mainHtml).filter((c) => c.n !== null && c.n > 0);
  const counted = cards.length === 0 ? a : { ...a, counts: new Map(cards.map((c) => [c.kind, c.n!] as const)) };
  const html = renderMotorwayAround(lang, counted, { ...v, chosen, mainFollows: mainHtml !== null, wholeShown: withMain && span === null, chosenInside: mainHtml !== null && chosenInside, reset: mainHtml !== null && reset, liveUnavailable: res.state === "stale" }, read, now);
  return { html, main: mainHtml, key: at, label };
}


/** A place slug's Gemeinde key (`ags:` and its eight digits), from the place catalogue: null when the slug names none, undefined when the API did not answer. */
async function agsOfPlace(slug: string, o: AroundReadOptions): Promise<string | null | undefined> {
  // the catalogue's place pages carry the Gemeinde key (`municipalityCode`); the overview names no Gemeinde
  return isPlaceSlug(slug) ? agsOfSlug(o.api, slug, o.timeoutMs) : null;
}

/** POST `/fragment/motorway-around`: `{ at, road, r, how, lang }`. */
export async function motorwayAroundRoute(req: Request, o: AroundReadOptions, on: boolean = motorwayAroundOn()): Promise<Response> {
  if (req.method !== "POST") return emptyAnswer(405);
  if (!on) return emptyAnswer(404);
  const b = await bodyOf(req);
  if (b === null || typeof b["lang"] !== "string" || !isLang(b["lang"]) || typeof b["at"] !== "string" || typeof b["road"] !== "string") return emptyAnswer(400);
  const road = canonicalMotorway(b["road"]);
  if (road === null || motorwaySlug(road) !== b["road"].toLowerCase()) return emptyAnswer(400);
  // What may be read, decided before any read (`lib/fragment-ask.ts`); the line names the route, never the key.
  if (!isPlaceKey(b["at"])) return emptyAnswer(404);
  const ask = keyAskOf(req, b["at"], askSigned(PLACE_KEY_SCOPE, [b["at"]], b));
  if (ask.kind === "refused") {
    logLine(40, { kind: "fragment_refused", key: AROUND_FRAGMENT_PATH, status: 403 }, "an around request that is neither signed nor a page's own was refused");
    return emptyAnswer(403);
  }
  if (ask.kind === "far") return emptyAnswer(404);
  let at = ask.at;
  // the answer is the asked key's: a place picked by its page (`slug:`) stays that pick, so the island keeps its name (#1198)
  const asked = at;
  if (at.startsWith("slug:")) {
    const key = await agsOfPlace(at.slice("slug:".length), o);
    if (key === undefined) return emptyAnswer(503);
    if (key === null) return emptyAnswer(404);
    at = key;
  }
  const r = typeof b["r"] === "number" || typeof b["r"] === "string" ? String(b["r"]) : String(AROUND_DEFAULT_KM);
  // `main: false` (2.3.11): a place that is not the visitor's own position has no radius, so the main block stays the road's.
  // #1081: the radius view's charging list under the page's filter (the island sends the address's `ev_*`)
  const ev = typeof b["ev"] === "string" && b["ev"].length <= 2000 ? chargingFilterForward(new URLSearchParams(b["ev"])) : "";
  const f = await fetchMotorwayAround(road, at, r, typeof b["how"] === "string" ? b["how"] : "manual", b["lang"], o, isStretch(b["s"]) ? b["s"] : null, layersOf(b["l"]), b["main"] !== false, ev);
  if (f === null) return emptyAnswer(404);
  // The main block rides in an inert <template> after the around block; the island moves it into the page (2.3.8).
  return new Response(f.main === null ? f.html : `${f.html}<template id="${MAIN_NEXT_ID}">${f.main}</template>`, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "place-key": asked, "place-label": encodeURIComponent(f.label) } });
}

/**
 * #1166: the least of the request's budget worth spending on the block — below it the block is not asked, the bar
 * is offered without it (the island asks once it runs).
 */
export const AROUND_MIN_MS = SETTINGS.aroundMinMs;

/**
 * What the motorway page's first HTML holds for the position bar: null when the feature is off (G5); otherwise the
 * radius, and the IP rung's cell with the block written for it (the address is looked up and dropped).
 * `o.endsAt` (#1166): where the request's budget ends — each read gets what is left of it, none when less than
 * `AROUND_MIN_MS` is left, so the page's own read and these never add up past two seconds.
 */
export async function aroundFirstRender(
  headers: { get(n: string): string | null },
  road: string,
  lang: Lang,
  params: URLSearchParams,
  o: AroundReadOptions & { readonly geoipFile: string | undefined; readonly endsAt?: number | undefined },
  on: boolean = motorwayAroundOn(),
  stretch: string | null = null,
): Promise<{
  readonly radiusKm: number;
  readonly ip: ReturnType<typeof motorwayIpCell> | { readonly source: "germany"; readonly at: null; readonly usedGeoIp: false } | { readonly source: "chosen"; readonly at: string; readonly usedGeoIp: false };
  readonly block: AroundFragment | null;
  readonly layers: readonly string[] | null;
} | null> {
  if (!on) return null;
  // The read's options under what is left of the budget, or null: too little left to ask.
  const budgeted = (): AroundReadOptions | null => {
    const left = budgetLeft(o.endsAt);
    return left < AROUND_MIN_MS ? null : { ...o, timeoutMs: Math.min(o.timeoutMs, left) };
  };
  const radius = aroundRadius(params);
  const layers = addressLayers(params);
  // #1088: "Ganz Deutschland" (`?scope=de`) looks nothing up: the whole road, no position.
  // 2.4.6 (owner, the A4 with `?at=ags:14612000`): a place the ADDRESS names (`?at=`, an addressable key only — a point
  // never stands in a URL) is the block's place, chosen, before and instead of any IP lookup; the island then keeps it.
  const ask = placeScopeOf(params);
  if (ask.kind === "at") {
    const b = budgeted();
    const chosen = b === null ? null : await fetchMotorwayAround(road, ask.at, String(AROUND_DEFAULT_KM), "manual", lang, b, stretch, layers, false);
    if (chosen !== null) return { radiusKm: radius.km, ip: { source: "chosen", at: ask.at, usedGeoIp: false }, block: chosen, layers };
  }
  const ip = ask.kind === "germany" ? { source: "germany" as const, at: null, usedGeoIp: false as const } : motorwayIpCell(headers, { geoipFile: o.geoipFile });
  // The first HTML keeps the page's own main block (so "all of Germany" can restore it, and the page stays within its
  // budget): the island asks for the radius's main block once it has settled on this rung.
  // 2.3.11: an IP guess is not the visitor's own position, so it has no radius (#890): `?r=` does not apply to it.
  const b = ip.at === null ? null : budgeted();
  const block = ip.at === null || b === null ? null : await fetchMotorwayAround(road, ip.at, String(AROUND_DEFAULT_KM), "ip", lang, b, stretch, layers, false);
  return { radiusKm: radius.km, ip, block, layers };
}

/**
 * #1205 review B1: whether the first render's around block read the visitor — the IP rung ran (neither "Ganz
 * Deutschland" nor a place the address names answered it), so the page carries something placed by the client's
 * address (or its absence) and may not be held for another client.
 */
export function aroundReadVisitor(around: Awaited<ReturnType<typeof aroundFirstRender>>): boolean {
  return around !== null && around.ip.source !== "germany" && around.ip.source !== "chosen";
}

/** The address's layer choice (`f=1` and the `layer` values the page knows), or null: every layer. */
export function addressLayers(params: URLSearchParams): readonly string[] | null {
  if (params.get("f") !== "1") return null;
  return params.getAll("layer").filter((l, i, all) => (MOTORWAY_LAYERS as readonly string[]).includes(l) && all.indexOf(l) === i);
}

/**
 * The page's own scripts (the fuel layer's view, the copy button) bind to elements of the main block; when the island swaps
 * that block for the radius's (#890, 2.3.8) they are run again on `vf:main`, so the new buttons work too.
 */
export function rebindOnMainSwap(js: string): string {
  return js === "" ? "" : `(()=>{const f=()=>{${js}};f();document.addEventListener("vf:main",f)})();`;
}
