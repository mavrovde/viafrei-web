/**
 * The public fuel example cards, LIVE (owner decision 2026-12-02, viafrei-web#13): the home's fuel request and the
 * connect page's fuel cards answer their question from viafrei-api at the moment a person looks, instead of quoting an
 * answer recorded once. Each card asks the area-bounded `listFuelOptions` with the site key, the shape the MCP server
 * uses, under data-steward's Tankerkönig ruling (viafrei-api#345): one point, a radius of `EXAMPLE_FUEL_RADIUS_M`
 * (10 km), at most `EXAMPLE_FUEL_LIMIT` stations, nearest first.
 *
 * The prices are never in a document. The page prints the card's question and a slot; the page's script asks
 * `GET /fragment/example-fuel?ex=<key>&lang=<lang>` when the slot comes into view, and only a person's view is
 * answered with prices (`personAsks(…, "fragment")`): a crawler, a declared automation agent, a HEAD, a prefetch or a
 * prerender gets the one sentence and the API is asked nothing. Every answer is `Cache-Control: private, no-store`
 * with the `X-Robots-Tag` (`fuelAnswer`), under `/fragment/`, which every robots.txt group disallows.
 *
 * The answer is the API's own and never older than the site cache's fresh window (30 s, in this process's heap, never a
 * shared cache): a stale copy is NOT shown — when the API answers 503, refuses or misses its deadline the card says it
 * could not read the prices now (`fuel.error`) and shows no figure. Every sentence that dates the answer names the
 * answer's own time (`meta.generatedAt`); a price is shown only with the ruling's Tankerkönig line and the MTS-K note
 * the answer carries, verbatim.
 */
import { esc } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import { metaOf } from "../shared/answer-meta.js";
import type { RenderContext } from "../shared/render-context.js";
import { t } from "../i18n/index.js";
import { fuelAnswer } from "../lib/fuel-fragment.js";
import { personAsks } from "../lib/fuel-refresh.js";
import { LIVE_LANGS, type Lang } from "../site/pages.js";
import { berlinWhen, contextOf, sourcesFoot, type BlockRead } from "./common.js";
import { creditsOf } from "../shared/credit-lines.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { addressText, distanceText, priceText, rulingLinesOf, stationOf, type FuelStation } from "./place-fuel.js";
import { apiLangOf } from "../api/client.js";

/** The ruling's area: one point, 10 km at most, nearest first. */
export const EXAMPLE_FUEL_RADIUS_M = 10_000;
/** At most this many stations (the ruling's bound is 25; the released operation caps at 10). */
export const EXAMPLE_FUEL_LIMIT = 10;
export const EXAMPLE_FUEL_PATH = "/fragment/example-fuel";

type ExampleFuelGrade = "e5" | "e10" | "diesel";
/** Each example's question as a point and a grade: the town's centre the question names, the grade it asks for. */
export const EXAMPLE_FUEL = {
  goerlitz: { at: "51.15270,14.98760", grade: "diesel" },
  muenchen: { at: "48.13710,11.57540", grade: "e10" },
  leipzig: { at: "51.33970,12.37310", grade: "e5" },
  nuernberg: { at: "49.45390,11.07750", grade: "diesel" },
  fuelcity: { at: "50.93750,6.96030", grade: "e10" },
  fuelroad: { at: "49.79390,9.95120", grade: "diesel" },
  fuelland: { at: "48.77580,9.18290", grade: "e10" },
} as const satisfies Record<string, { readonly at: string; readonly grade: ExampleFuelGrade }>;
export type ExampleFuelKey = keyof typeof EXAMPLE_FUEL;
export const isExampleFuelKey = (k: string): k is ExampleFuelKey => Object.hasOwn(EXAMPLE_FUEL, k);

/** The fragment's root: the page's script takes nothing else. */
export const EXAMPLE_FUEL_ROOT = "fuelex";
const ROOT = `<div class="${EXAMPLE_FUEL_ROOT}">`;

/** The one read of an example: the API's fresh answer, or null (a failure, a refusal, a deadline, a stale copy). */
export async function readExampleFuel(cache: ApiCache, lang: Lang, key: ExampleFuelKey, o: { readonly timeoutMs?: number } = {}): Promise<BlockRead | null> {
  const ex = EXAMPLE_FUEL[key];
  const params = { at: ex.at, radius_m: EXAMPLE_FUEL_RADIUS_M, fuel: ex.grade, limit: EXAMPLE_FUEL_LIMIT, sort: "distance" } as const;
  const answer = await cache.get<unknown>("/v1/fuel-options", params, { apiLang: apiLangOf(lang), ...o });
  // owner 2026-12-02: no stale or invented values — only the API's own fresh answer is shown
  if (answer.state !== "fresh") return null;
  const meta = metaOf((answer.envelope as unknown as Record<string, unknown>)["meta"]);
  return meta === null ? null : { data: answer.envelope.data, meta, heldMs: answer.ageMs, stale: false };
}

/** The sentence the card says when it could not read the prices now: no figure, nothing stale. */
const exampleFuelError = (lang: Lang): string => `${ROOT}<p class="pcard__note">${esc(BLOCKS_COPY[lang].fuel.error)}</p></div>`;
/** The sentence for a request that is not a person's view: nothing was read. */
const exampleFuelRefused = (lang: Lang): string => `${ROOT}<p class="pcard__note">${esc(BLOCKS_COPY[lang].fuel.viewOnly)}</p></div>`;

type Pick = { readonly s: FuelStation; readonly eur: number; readonly reportedAt: string; readonly current: boolean };

/**
 * The station the answer names, as `find_cheapest_fuel` does: the cheapest CURRENT price of the grade at a station not
 * closed; when no price of the grade is current, the lowest of the last known ones, said to be no current price.
 */
export function pickOf(stations: readonly FuelStation[], grade: ExampleFuelGrade): Pick | null {
  const all = stations.flatMap((s): Pick[] => (s.openingState === "closed" ? [] : s.prices.filter((p) => p.fuel === grade).map((p) => ({ s, eur: p.priceEur, reportedAt: p.reportedAt, current: p.current }))));
  const best = (xs: readonly Pick[]): Pick | null => xs.reduce<Pick | null>((a, b) => (a === null || b.eur < a.eur || (b.eur === a.eur && b.s.distanceM < a.s.distanceM) ? b : a), null);
  return best(all.filter((x) => x.current)) ?? best(all);
}

const HOLE = "\u0000";
/** A deck sentence with its names split out and rendered `translate="no"`, the rest escaped. */
function withNames(text: (holes: Record<string, string>) => string, names: Readonly<Record<string, string>>): string {
  const keys = Object.keys(names);
  const holes = Object.fromEntries(keys.map((k, i) => [k, `${HOLE}${String(i)}${HOLE}`]));
  return text(holes)
    .split(HOLE)
    .map((s, i) => (i % 2 === 0 ? esc(s) : `<span translate="no">${esc(names[keys[Number(s)] ?? ""] ?? "")}</span>`))
    .join("");
}

/**
 * The card's answer from one `listFuelOptions` answer: its time, the sentence, the Tankerkönig line with the MTS-K note
 * in the same element. The error sentence when the answer does not hold or does not carry the ruling's lines verbatim.
 */
export function renderExampleFuel(lang: Lang, key: ExampleFuelKey, r: BlockRead | null, now: Date): string {
  if (r === null || !Array.isArray(r.data)) return exampleFuelError(lang);
  const stations = r.data.map(stationOf);
  if (stations.includes(null)) return exampleFuelError(lang);
  const tk = rulingLinesOf(r.meta);
  if (tk === null) return exampleFuelError(lang);
  const c = BLOCKS_COPY[lang].fuel;
  const at = new Date(r.meta.generatedAt);
  const when = `<p class="qa-answer__when">${esc(t(lang, "day.answer.asOf", { asOf: berlinWhen(lang, at, now) }))}</p>`;
  const pick = pickOf(stations as FuelStation[], EXAMPLE_FUEL[key].grade);
  let sentence: string;
  if (pick === null) sentence = esc(`${c.grades[EXAMPLE_FUEL[key].grade]}: ${c.noGrade}`);
  else {
    const price = priceText(lang, pick.eur);
    const [euro = "", cent = ""] = price.split(/[,.]/u);
    const station = pick.s.brand ?? pick.s.name ?? "";
    // the address the answer carries (`FuelStation.address`), else how far the station is: never a made-up place
    const address = pick.s.address === null || pick.s.address === undefined ? distanceText(lang, pick.s.distanceM) : addressText(pick.s.address);
    const reported = berlinWhen(lang, new Date(pick.reportedAt), at);
    sentence = pick.current
      ? withNames((h) => t(lang, "day.fuelAsks.goerlitz.a", { euro, cent, reported, ...h }), { station, address })
      : `${esc(c.noPrice)}: ${esc(price + " " + c.unit)} · <span translate="no">${esc(station)}</span>, <span translate="no">${esc(address)}</span> · ${esc(fill(c.seen, { t: reported }))}`;
  }
  const ctx: RenderContext = contextOf(lang, r);
  const fuelCtx: RenderContext = { ...ctx, meta: { ...ctx.meta, language: "de", notesByFamily: Object.keys(ctx.meta.notesByFamily).length > 0 ? ctx.meta.notesByFamily : { tankerkoenig: ctx.meta.notes } } };
  return `${ROOT}${when}<p class="qa-answer__text">${sentence}</p><footer class="pcard__foot">${sourcesFoot(lang, creditsOf(fuelCtx, [tk]))}</footer></div>`;
}

/** The fragment's query: the example and the language, each of its own shape; null for anything else. */
export function exampleFuelQuery(url: URL): { readonly key: ExampleFuelKey; readonly lang: Lang } | null {
  const ex = url.searchParams.get("ex") ?? "";
  const lang = url.searchParams.get("lang") ?? "";
  if (!isExampleFuelKey(ex) || !(LIVE_LANGS as readonly string[]).includes(lang)) return null;
  return { key: ex, lang: lang as Lang };
}

export type ExampleFuelOptions = { readonly cache: ApiCache | null; readonly timeoutMs: number; readonly now?: () => Date };

/**
 * `GET /fragment/example-fuel`: 404 for a malformed request; the sentence with no read for a request that is not a
 * person's view; else 200 with the answer, or with the plain sentence that the prices could not be read now.
 */
export async function exampleFuelRoute(req: Request, o: ExampleFuelOptions): Promise<Response> {
  const q = exampleFuelQuery(new URL(req.url));
  if (q === null) return fuelAnswer(404, "");
  if (!personAsks({ method: req.method, headers: req.headers, url: req.url }, "fragment")) return fuelAnswer(200, exampleFuelRefused(q.lang));
  const r = o.cache === null ? null : await readExampleFuel(o.cache, q.lang, q.key, { timeoutMs: o.timeoutMs });
  return fuelAnswer(200, renderExampleFuel(q.lang, q.key, r, o.now?.() ?? new Date()));
}

/**
 * The slot the page prints in place of the answer: no price, no figure — the sentence a reader without the script
 * sees, the loading line (shown only while asked) and the failure line. The page's script fills it.
 */
export function exampleFuelSlot(lang: Lang, key: ExampleFuelKey): string {
  const c = BLOCKS_COPY[lang];
  return (
    `<div class="fuelex-slot" data-ex="${key}" data-lang="${lang}">` +
    `<div class="fuelex-out"></div>` +
    `<p class="pcard__note fuelex-js">${esc(c.fuel.viewOnly)}</p>` +
    `<p class="pcard__note fuelex-wait" hidden>${esc(c.place.fuelSlot.loading)}</p>` +
    `<p class="pcard__note fuelex-failed" hidden>${esc(c.fuel.error)}</p>` +
    `</div>`
  );
}

/**
 * The page's script for the slots: each asks its answer once, when it comes into view and the page is shown (never
 * while hidden or prerendering), from this origin; an answer of another shape, or none, shows the failure line. The
 * shape: the example's own root, and no script, style, frame, image, SVG, object or embed tag, no `javascript:` and no
 * `on…=` handler attribute — nothing in it can run when it is set as the slot's HTML.
 *
 * One copy per page (`FuelLive.astro`), so it wires the slots once the document is parsed: a slot printed after the
 * script is wired as well. The reader's sentence stays until the slot is asked: an answer below the fold is never
 * left without words. The text holds no `<script` or `<style` of its own: the middleware writes the nonce onto every
 * such text of the page (`withNonce`), which would have turned the shape check into a different pattern.
 */
export function exampleFuelScript(): string {
  return (
    `(()=>{if(window.vfFuelex)return;window.vfFuelex=1;const vis=()=>document.hidden!==true&&document.prerendering!==true;` +
    `const shown=()=>vis()?Promise.resolve():new Promise(r=>{const v=()=>{if(vis()){document.removeEventListener("visibilitychange",v);document.removeEventListener("prerenderingchange",v);r()}};document.addEventListener("visibilitychange",v);document.addEventListener("prerenderingchange",v)});` +
    `const one=s=>{const o=s.querySelector(".fuelex-out"),j=s.querySelector(".fuelex-js"),w=s.querySelector(".fuelex-wait"),f=s.querySelector(".fuelex-failed"),ex=s.getAttribute("data-ex")||"",lang=s.getAttribute("data-lang")||"";` +
    `if(!o||!/^[a-z]{1,16}$/.test(ex)||!/^[a-z]{2}$/.test(lang))return;` +
    `const go=async()=>{await shown();if(j)j.hidden=true;if(w)w.hidden=false;try{const r=await fetch(${JSON.stringify(EXAMPLE_FUEL_PATH)}+"?"+new URLSearchParams({ex,lang}).toString(),{credentials:"same-origin",headers:{accept:"text/html"}});const t=await r.text();` +
    `if(!r.ok||!t.startsWith('<div class="${EXAMPLE_FUEL_ROOT}">')||/<(?:script|style|iframe|img|svg|object|embed)\\b|javascript:|[\\s/]on[a-z]+\\s*=/i.test(t))throw new Error("shape");o.innerHTML=t}catch(x){if(f)f.hidden=false}finally{if(w)w.hidden=true}};` +
    `if(typeof IntersectionObserver!=="function"){go();return}const v=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){v.disconnect();go()}});v.observe(s)};` +
    `const seen=new WeakSet();const all=()=>{for(const s of document.querySelectorAll(".fuelex-slot")){if(seen.has(s))continue;seen.add(s);one(s)}};` +
    `if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",all,{once:true});else all()})();`
  );
}
