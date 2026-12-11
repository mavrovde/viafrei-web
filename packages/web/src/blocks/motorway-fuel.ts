/**
 * A motorway page's fuel layer from viafrei-api: `GET /v1/motorways/{road}/fuel-options`
 * (proposed, `listMotorwayFuelOptions`: site key only, private, never kept), for a person's view only — the same gate,
 * headers and root as the digest's fragment (`lib/motorway-fuel.ts`, steward M16–M22), written as the main app's
 * `renderMotorwayFuel`: the title, the disclosure (the cap and the API's held window), each station at its service area
 * or near its junction with every held price and its time, no price ranking anything (M20), and the Tankerkönig line
 * with the MTS-K note — without it no price is shown (502).
 *
 * The stretch and the direction of the page's address (`stretch`, `towards`) are read against the road's junctions
 * (`/v1/motorways?road=`, `lib/motorway-choice.ts`) and asked as `from_exit`, `to_exit` (the stations serve both
 * carriageways: the API takes no direction); a segment that names no junction is ignored, as the digest ignored it.
 */
import { esc } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import { apiLangOf } from "../api/client.js";
import { metaOf } from "../home/germany-now.js";
import { duration } from "../home/tiles-render.js";
import { isLang } from "../i18n/index.js";
import { AGENT_CLASS_HEADER } from "../lib/agent-class.js";
import { fuelAnswer, refillOf } from "../lib/fuel-fragment.js";
import { askRefresh, fillCounter, fillOf, FUEL_FILL_HEAD_STEPS, FUEL_FILL_MIN_MS, FUEL_FILL_POLLS_SEEN, FUEL_REFRESH_BG_MS, personAsks, type PostLike, type RefreshTarget } from "../lib/fuel-refresh.js";
import { choiceJunctionsOf, choiceOf, type ChoiceJunction, type MotorwayChoice } from "../lib/motorway-choice.js";
import { SETTINGS } from "../lib/settings.js";
import { energyPath, isEnergySlug } from "../site/energy.js";
import { MOTORWAY_NUMBER } from "../site/motorways.js";
import type { Lang } from "../site/pages.js";
import { atOf, berlinWhenDay, contextOf, creditsOf, readBlock, sourcesFoot, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { addressText, fuelNoteHtml, priceText, rulingLinesOf } from "./place-fuel.js";

export const MOTORWAY_FUEL_API_PATH = "/v1/motorways/{road}/fuel-options" as const;
/** Stations the layer shows, in the API's order (`WEB_MOTORWAY_FUEL_MAX`). */
export const MOTORWAY_FUEL_MAX = SETTINGS.motorwayFuelMax;
const ROOT = `<div class="motorway-fuel">`;

const GRADE_ORDER = ["e5", "e10", "diesel"] as const;
type Grade = (typeof GRADE_ORDER)[number];
const isGrade = (g: unknown): g is Grade => typeof g === "string" && (GRADE_ORDER as readonly string[]).includes(g);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;

export type MotorwayFuelStation = {
  readonly id: string;
  readonly slug: string | null;
  readonly brand: string | null;
  readonly name: string | null;
  readonly address: string | null;
  readonly junction: { readonly number: string | null; readonly name: string } | null;
  /** The service area's name when it was found at one (null at a junction, or at an area without a name). */
  readonly serviceArea: string | null;
  /** Closed now: by its published hours (`openingState`), or as it reported itself with a held price (`reportedClosed`). */
  readonly closed: boolean;
  readonly prices: readonly { readonly fuel: Grade; readonly priceEur: number; readonly reportedAt: Date }[];
};

/** One station of a `listMotorwayFuelOptions` answer; null for another shape (the whole answer is then refused). */
export function motorwayFuelStationOf(v: unknown): MotorwayFuelStation | null {
  if (!isObj(v) || typeof v["id"] !== "string" || !Array.isArray(v["prices"])) return null;
  const prices = v["prices"].map((p) => (isObj(p) && isGrade(p["fuel"]) && num(p["priceEur"]) !== null && typeof p["reportedAt"] === "string" && !Number.isNaN(Date.parse(p["reportedAt"])) ? { fuel: p["fuel"], priceEur: p["priceEur"] as number, reportedAt: new Date(p["reportedAt"]) } : null));
  if (prices.includes(null)) return null;
  const a = isObj(v["address"]) ? v["address"] : null;
  const address = a === null ? "" : addressText({ street: str(a["street"]), number: str(a["number"]), postcode: str(a["postcode"]), place: str(a["place"]) });
  const j = isObj(v["junction"]) ? v["junction"] : null;
  const jName = str(j?.["name"]);
  const slug = str(v["slug"]);
  return {
    id: v["id"],
    slug: slug !== null && isEnergySlug(slug) ? slug : null,
    brand: str(v["brand"]),
    name: str(v["name"]),
    address: address === "" ? null : address,
    junction: jName === null ? null : { number: str(j?.["number"]), name: jName },
    serviceArea: str(v["serviceArea"]),
    closed: v["openingState"] === "closed" || v["reportedClosed"] === true,
    prices: prices as MotorwayFuelStation["prices"][number][],
  };
}

function stationRow(lang: Lang, s: MotorwayFuelStation, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.fuel;
  const f = BLOCKS_COPY[lang].fuel;
  const brand = s.brand ?? f.independent;
  const own = s.name === null || s.name.toLowerCase() === (s.brand ?? "").toLowerCase() ? "" : ` <strong>${nameHtml(s.name)}</strong>`;
  const badge = `<span class="fuelst__brand" translate="no">${esc(brand)}</span>${own}`;
  const who = s.slug === null ? badge : `<a class="fuelst__page" href="${esc(energyPath("fuel", lang, s.slug))}">${badge}</a>`;
  const where = s.serviceArea !== null ? fill(c.serviceArea, { name: s.serviceArea }) : s.junction === null ? "" : fill(c.nearJunction, { junction: `${s.junction.number === null ? "" : `${s.junction.number} `}${s.junction.name}` });
  const addr = s.address === null ? "" : ` <span class="pcard__addr">${nameHtml(s.address)}</span>`;
  const head = `<div class="fuelst__head">${who}${addr}${where === "" ? "" : ` <span class="fuelst__where">${esc(where)}</span>`}</div>`;
  if (s.closed) return head + `<span class="pcard__fuelstate">${esc(c.closed)}</span>`;
  if (s.prices.length === 0) return head + `<span class="pcard__fuelstate">${esc(f.noPrice)}</span>`;
  const rows = GRADE_ORDER.flatMap((g) => {
    const p = s.prices.find((x) => x.fuel === g);
    return p === undefined ? [] : [`<tr><th scope="row">${esc(f.grades[g])}</th><td><span class="fuelst__price num">${esc(priceText(lang, p.priceEur))}</span> <span class="fuelst__seen">${esc(fill(c.priceAt, { t: berlinWhenDay(lang, p.reportedAt, now) }))}</span></td></tr>`];
  });
  return head + `<div class="fuelst__wrap"><table class="fuelst"><caption>${esc(fill(f.caption, { u: f.unit }))}</caption><tbody>${rows.join("")}</tbody></table></div>`;
}

/** The layer from one answer; null when the answer does not hold (another shape, no ruling line): no price is shown. */
export function renderMotorwayFuelFromApi(lang: Lang, road: string, read: BlockRead, now: Date): string | null {
  const d = read.data;
  if (!isObj(d) || !Array.isArray(d["stations"])) return null;
  const all = d["stations"].map(motorwayFuelStationOf);
  if (all.includes(null)) return null;
  const tk = rulingLinesOf(read.meta);
  if (tk === null) return null;
  const c = BLOCKS_COPY[lang].mw.fuel;
  const head = `<p class="motorway__subhead">${esc(fill(c.title, { road }))}</p>`;
  const stations = (all as MotorwayFuelStation[]).slice(0, MOTORWAY_FUEL_MAX);
  if (stations.length === 0) return `${ROOT}${head}<p class="motorway__none">${esc(c.none)}</p></div>`;
  const windowS = num(d["windowSeconds"]);
  const ctx = contextOf(lang, read);
  // the MTS-K note stands in the Tankerkönig line's own element (the ruling's German text, so marked German)
  const fuelCtx = { ...ctx, meta: { ...ctx.meta, language: "de", notesByFamily: Object.keys(ctx.meta.notesByFamily).length > 0 ? ctx.meta.notesByFamily : { tankerkoenig: ctx.meta.notes } } };
  return (
    `${ROOT}${head}` +
    (windowS === null ? "" : `<p class="motorway__note">${esc(fill(c.disclosure, { n: String(MOTORWAY_FUEL_MAX), w: duration(lang, windowS) }))}</p>`) +
    `<ul class="motorway__list">${stations.map((s) => `<li>${stationRow(lang, s, now)}</li>`).join("")}</ul>` +
    `<footer class="pcard__foot">${sourcesFoot(lang, creditsOf(fuelCtx, [tk]))}</footer>` +
    `</div>`
  );
}

/** The sentence a request that is not a person's view gets: no datum, and nothing was asked. */
export const motorwayFuelRefused = (lang: Lang): string => `${ROOT}<p class="motorway__note">${esc(BLOCKS_COPY[lang].mw.fuel.refused)}</p></div>`;

const SEGMENT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const segmentOf = (v: string | null): string | null => (v !== null && v.length <= 80 && SEGMENT.test(v) ? v : null);

/**
 * `GET /fragment/motorway-fuel?road=A7&lang=de[&stretch=…][&towards=…]` on the API path: 404 for a malformed request,
 * the sentence with no read for a request that is not a person's view, 502 when a read did not answer or its answer
 * does not hold (today's API, the operation not served, included), else 200 with the layer. Never kept.
 */
export type MotorwayFuelApiOptions = {
  readonly cache: ApiCache;
  readonly timeoutMs: number;
  readonly now?: () => Date;
  /** #712: where a refresh is asked (viafrei-api's `POST /v1/refreshes`); absent: none is asked. */
  readonly refreshUrl?: RefreshTarget | undefined;
  readonly refreshFetch?: PostLike;
};

/** Whether an answer holds no current price at all (no station, or none with a price inside the window): the stretch is worth a refresh. */
export function noCurrentPrice(data: unknown): boolean {
  if (!isObj(data) || !Array.isArray(data["stations"])) return false;
  return !data["stations"].some((s) => isObj(s) && Array.isArray(s["prices"]) && s["prices"].some((p) => isObj(p) && p["current"] === true));
}

/**
 * #775 W3 (the main app's `fuelAskAnchor`): the stretch's public anchor a refresh is asked about, the junction nearest
 * the middle of the stretch (the whole road without one), rounded to four places; null with no junction.
 */
export function fuelAskAnchorOf(js: readonly ChoiceJunction[], choice: MotorwayChoice | null): string | null {
  const span = choice?.stretch == null ? js : js.slice(choice.stretch.lo, choice.stretch.hi + 1);
  if (span.length === 0) return null;
  const ord = span.map((j) => j.order);
  const mid = (Math.min(...ord) + Math.max(...ord)) / 2;
  const best = span.reduce((a, j) => (Math.abs(j.order - mid) < Math.abs(a.order - mid) ? j : a));
  return `pt:${best.lat.toFixed(4)},${best.lon.toFixed(4)}`;
}

export async function motorwayFuelApiRoute(req: Request, o: MotorwayFuelApiOptions): Promise<Response> {
  const reqUrl = new URL(req.url);
  const q = reqUrl.searchParams;
  const road = q.get("road") ?? "";
  const lang = q.get("lang") ?? "";
  if (!MOTORWAY_NUMBER.test(road) || !isLang(lang)) return fuelAnswer(404, "");
  const person = (req.headers.get(AGENT_CLASS_HEADER) ?? "").trim() === "" && personAsks({ method: req.method, headers: req.headers, url: req.url }, "fragment");
  if (!person) return fuelAnswer(200, motorwayFuelRefused(lang));
  const stretch = segmentOf(q.get("stretch"));
  const towards = segmentOf(q.get("towards"));
  let choice: { readonly from_exit?: string; readonly to_exit?: string } = {};
  let picked: { readonly js: readonly ChoiceJunction[]; readonly choice: MotorwayChoice | null } | null = null;
  const junctions = async (): Promise<readonly ChoiceJunction[] | null> => {
    const list = await readBlock(o.cache, lang, "/v1/motorways", { road }, { timeoutMs: o.timeoutMs });
    return list === null ? null : choiceJunctionsOf(list.data, road);
  };
  if (stretch !== null || towards !== null) {
    const js = await junctions();
    if (js === null) return fuelAnswer(502, "");
    const c = choiceOf(js, { stretch, towards });
    picked = { js, choice: c };
    // the stretch alone: the stations serve both carriageways, and the API takes no direction
    choice = { ...(c.query.from_exit === undefined ? {} : { from_exit: c.query.from_exit }), ...(c.query.to_exit === undefined ? {} : { to_exit: c.query.to_exit }) };
  }
  const read = async (): Promise<{ readonly html: string | null; readonly data: unknown } | null> => {
    const answer = await o.cache.get<unknown, typeof MOTORWAY_FUEL_API_PATH>(MOTORWAY_FUEL_API_PATH, { road, ...choice }, { apiLang: apiLangOf(lang), timeoutMs: o.timeoutMs });
    if (answer.state !== "fresh" && answer.state !== "stale") return null;
    const meta = metaOf(answer.envelope.meta);
    if (meta === null) return null;
    const block: BlockRead = { data: answer.envelope.data, meta, heldMs: answer.ageMs, stale: answer.state === "stale" };
    // each price's time is told against the answer's own instant (as every block's, `atOf`): today's a clock time,
    // yesterday's by its word, an older one with its day (0.11.7's `berlinWhenDay`)
    return { data: answer.envelope.data, html: renderMotorwayFuelFromApi(lang, road, block, o.now?.() ?? atOf(block)) };
  };
  const first = await read();
  if (first?.html == null) return fuelAnswer(502, "");
  // #712: a stretch with no current price, a person viewing it, a refresh door configured: ask about the stretch's
  // public anchor (#775 W3), then answer with what it did, the prices re-read when it refreshed
  if (o.refreshUrl === undefined || !noCurrentPrice(first.data)) return fuelAnswer(200, first.html);
  if (picked === null) {
    const js = await junctions();
    picked = js === null ? null : { js, choice: null };
  }
  const anchor = picked === null ? null : fuelAskAnchorOf(picked.js, picked.choice);
  if (anchor === null) return fuelAnswer(200, first.html);
  const note = await askRefresh(anchor, { url: o.refreshUrl, timeoutMs: FUEL_REFRESH_BG_MS, anchor: true, ...(o.refreshFetch === undefined ? {} : { fetchImpl: o.refreshFetch }) });
  if (note === null) return fuelAnswer(200, first.html);
  const second = note.state === "refreshed" ? await read() : first;
  const html = second?.html ?? first.html;
  const polls = fillCounter(Number(q.get("polls") ?? "0"), FUEL_FILL_POLLS_SEEN);
  const head = fillCounter(Number(q.get("head") ?? "0"), FUEL_FILL_HEAD_STEPS);
  const next = fillOf(note, polls > 0 ? "fill" : "manual", polls, head);
  const end = html.lastIndexOf("</div>");
  const body = html.slice(0, end) + fuelNoteHtml(lang, note) + html.slice(end);
  return fuelAnswer(200, next === null ? body : refillOf("motorway-fuel", body, next.delayMs ?? FUEL_FILL_MIN_MS, next.polls, next.head));
}
