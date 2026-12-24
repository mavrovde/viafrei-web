/**
 * The fuel page's tile with the national station board, written by the site from viafrei-api's `GET /v1/fuel/board`
 * (`getFuelBoard`, the site's key only, `private, no-store`): the shape and the words the
 * main app's digest rendered it with (`presentation/tiles.ts` `fuelTile(…, "board")`, `renderFuelBoard`), so the page
 * means what it meant. `test/fuel-board-parity.test.ts` renders the pinned digest over the same answer and holds the two
 * equal.
 *
 * The board is held only as the API's answer says (`ANSWER_HELD`, owner 2026-12-11, the data steward's FB8 amended):
 * the one latest copy for its max-age minus its Age, kept ahead of its end by the keeper (`home/national-keeper.ts`
 * `watchHeld`); under no-store (the API since 2026-12-08) it is read on every view and never kept. A held copy is the
 * API's answer unchanged: its `generatedAt`, every row's `observedAt` and `current` as they came.
 *
 * What the data steward's rulings attach to the board arrives in the answer (its structured lines in `meta.credits`,
 * the MTS-K note in `meta.notes.purpose`), and no price stands without it:
 *  - the Tankerkönig line, linked, with the MTS-K purpose note in the SAME element (R6): an answer without the ruling's
 *    line and note verbatim (`rulingLinesOf`) renders nothing, and the page says the board is not available;
 *  - the BKG line the Länder are derived from, with exactly the links its licensor prescribes ("BKG",
 *    "dl-de/by-2-0", the register's `parts`): no BKG line, no board (the summary alone, as the digest did);
 *  - every row's observation time, and no "current" for the held window: each count names the window it was taken
 *    over.
 *
 * The summary (cheapest and median per grade, the sample and its window, the qualifier) is the answer's `summary`; a
 * cheapest price's station is named with its town, linked to the town's page at its fuel card when the answer gives the
 * town's slug.
 */
import { agePill, creditLine as creditFrame, esc, landNameOf, raw, tileNote, tileShell, type RenderedState } from "@viafrei/design";
import { sourceCredit } from "../site/source-list.js";
import type { ApiCache } from "../api/cache.js";
import { API_MAX_TIMEOUT_MS, apiLangOf } from "../api/client.js";
import type { NationalKeeper } from "../home/national-keeper.js";
import { CLARITY_STOP_CLASS } from "../analytics/clarity.js";
import { HOME_COPY, tt, type TileKey } from "../home/copy.js";
import { metaOf, type Attribution, type NowMeta } from "../home/germany-now.js";
import { berlinClock, berlinMoment, duration } from "../home/tiles-render.js";
import { TAGS } from "../lib/dates.js";
import { dateTimeFormat, numberFormat } from "../lib/intl-formats.js";
import { SETTINGS } from "../lib/settings.js";
import { datedCredit } from "../site/attribution-year.js";
import { isPlaceSlug, placePath } from "../site/places.js";
import type { Lang } from "../site/pages.js";
import { entryLinkHtml } from "../site/source-entry.js";
import { rulingLinesOf } from "./place-fuel.js";

export const FUEL_BOARD_PATH = "/v1/fuel/board" as const;
/** The answer's bound on each Land's stations (`FuelBoardLand.stations`, maxItems 3): the note states it. */
export const FUEL_BOARD_PER_LAND = 3;
/** A price older than this is no longer fresh (the digest's `DEFAULT_STALE_AFTER.fuel`): its row is dated as older. */
export const FUEL_STALE_AFTER_S = SETTINGS.fuelStaleAfterS;
/** The family whose line names the Länder (the BKG's administrative units). */
export const GAZETTEER_FAMILY = "bkg_gvisys";
/** Where a station's name links: its town's page, at the fuel card (the digest's `FUEL_CARD_ANCHOR`). */
export const FUEL_CARD_ANCHOR = "pcard-fuel";

/**
 * The three grades, in the order the digest's register read printed them (`order by pr.code`), with the label and unit
 * the register seeds for them: the German page prints the label, every other its own words (`fuelWords`).
 */
const BOARD_GRADES = [
  { code: "diesel", label: "Diesel", unit: "EUR/l" },
  { code: "e10", label: "Super E10", unit: "EUR/l" },
  { code: "e5", label: "Super E5", unit: "EUR/l" },
] as const;
type Grade = (typeof BOARD_GRADES)[number]["code"];
const GRADES: readonly string[] = BOARD_GRADES.map((g) => g.code);
const isGrade = (x: unknown): x is Grade => typeof x === "string" && GRADES.includes(x);
/** The German page writes the euro sign; keyed by the register's unit. */
const FUEL_UNIT_DE: Readonly<Record<string, string>> = { "EUR/l": "€/l", "EUR/kg": "€/kg" };

export type BoardTown = { readonly ags: string; readonly name: string; readonly slug: string | null };
export type BoardStation = {
  readonly brand: string | null;
  readonly name: string | null;
  readonly street: string | null;
  readonly houseNo: string | null;
  readonly postcode: string | null;
  readonly city: string | null;
  readonly town: BoardTown | null;
  readonly prices: Readonly<Record<Grade, string | null>>;
  readonly observedAt: string;
  readonly current: boolean;
};
export type BoardLand = { readonly ags: string; readonly name: string; readonly nameEn: string; readonly heldCount: number; readonly stations: readonly BoardStation[] };
export type SummaryCheapest = {
  readonly price: string;
  readonly stationName: string | null;
  readonly brand: string | null;
  readonly street: string | null;
  readonly houseNo: string | null;
  readonly postcode: string | null;
  readonly city: string | null;
  readonly town: BoardTown | null;
  readonly land: string | null;
  readonly observedAt: string;
};
/** One grade of the summary: its register label and unit, the cheapest price, the median, and the newest price of it held (null: none). */
export type SummaryGrade = { readonly grade: Grade; readonly label: string; readonly unit: string; readonly cheapest: SummaryCheapest | null; readonly median: string | null; readonly newestPriceAt: string | null };
/** The sample the medians are of: its station count and the instants it spans (both null: no observation in it). */
export type BoardSummary = { readonly grades: readonly SummaryGrade[]; readonly sampleStations: number; readonly sampleFrom: string | null; readonly sampleTo: string | null; readonly windowSeconds: number; readonly qualifier: string };
export type FuelBoard = {
  readonly lands: readonly BoardLand[];
  readonly unplacedCount: number;
  readonly windowSeconds: number;
  readonly heldSeconds: number;
  readonly summary: BoardSummary | null;
  readonly meta: NowMeta;
};

// ---------------------------------------------------------------------------
// The answer's shape
// ---------------------------------------------------------------------------

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const strOrNull = (x: unknown): x is string | null => x === null || typeof x === "string";
const count = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;
const instant = (x: unknown): x is string => typeof x === "string" && !Number.isNaN(Date.parse(x));
const PRICE = /^\d{1,2}\.\d{1,3}$/u;
const priceOrNull = (x: unknown): x is string | null => x === null || (typeof x === "string" && PRICE.test(x));

function townOf(x: unknown): BoardTown | null | undefined {
  if (x === null) return null;
  if (!isObj(x) || typeof x["ags"] !== "string" || typeof x["name"] !== "string") return undefined;
  const slug = x["slug"];
  return { ags: x["ags"], name: x["name"], slug: typeof slug === "string" && isPlaceSlug(slug) ? slug : null };
}

function stationOf(x: unknown): BoardStation | null {
  if (!isObj(x)) return null;
  const words = ["brand", "name", "street", "houseNo", "postcode", "city"] as const;
  if (!words.every((k) => strOrNull(x[k]))) return null;
  const town = townOf(x["town"]);
  const p = x["prices"];
  if (town === undefined || !isObj(p) || !GRADES.every((g) => priceOrNull(p[g])) || !instant(x["observedAt"]) || typeof x["current"] !== "boolean") return null;
  return {
    brand: x["brand"] as string | null,
    name: x["name"] as string | null,
    street: x["street"] as string | null,
    houseNo: x["houseNo"] as string | null,
    postcode: x["postcode"] as string | null,
    city: x["city"] as string | null,
    town,
    prices: { diesel: p["diesel"] as string | null, e10: p["e10"] as string | null, e5: p["e5"] as string | null },
    observedAt: x["observedAt"],
    current: x["current"],
  };
}

function landOf(x: unknown): BoardLand | null {
  if (!isObj(x) || typeof x["ags"] !== "string" || typeof x["name"] !== "string" || typeof x["nameEn"] !== "string" || !count(x["heldCount"]) || !Array.isArray(x["stations"])) return null;
  const stations = x["stations"].map(stationOf);
  if (stations.length > FUEL_BOARD_PER_LAND || stations.some((s) => s === null)) return null;
  return { ags: x["ags"], name: x["name"], nameEn: x["nameEn"], heldCount: x["heldCount"], stations: stations as BoardStation[] };
}

const CHEAPEST_WORDS = ["stationName", "brand", "street", "houseNo", "postcode", "city", "land"] as const;
function cheapestOf(x: unknown): SummaryCheapest | null | undefined {
  if (x === null) return null;
  if (!isObj(x) || typeof x["price"] !== "string" || !PRICE.test(x["price"]) || !CHEAPEST_WORDS.every((k) => strOrNull(x[k])) || !instant(x["observedAt"])) return undefined;
  const town = townOf(x["town"]);
  const w = (k: (typeof CHEAPEST_WORDS)[number]): string | null => x[k] as string | null;
  return town === undefined
    ? undefined
    : { price: x["price"], stationName: w("stationName"), brand: w("brand"), street: w("street"), houseNo: w("houseNo"), postcode: w("postcode"), city: w("city"), town, land: w("land"), observedAt: x["observedAt"] };
}

/** The sample's instants: both, or neither (a sample with no observation in it); undefined when they do not hold together. */
function sampleSpanOf(x: Record<string, unknown>): { readonly from: string | null; readonly to: string | null } | undefined {
  const from = x["sampleFrom"];
  const to = x["sampleTo"];
  if (from === null && to === null) return { from: null, to: null };
  return instant(from) && instant(to) ? { from, to } : undefined;
}

function summaryOf(x: unknown): BoardSummary | null | undefined {
  if (x === null || x === undefined) return null;
  if (!isObj(x) || !Array.isArray(x["grades"]) || !count(x["sampleStations"]) || !count(x["windowSeconds"]) || typeof x["qualifier"] !== "string") return undefined;
  const sample = sampleSpanOf(x);
  if (sample === undefined) return undefined;
  const grades: SummaryGrade[] = [];
  for (const g of x["grades"]) {
    if (!isObj(g) || !isGrade(g["grade"]) || !priceOrNull(g["median"]) || typeof g["label"] !== "string" || typeof g["unit"] !== "string" || !(g["newestPriceAt"] === null || instant(g["newestPriceAt"]))) return undefined;
    const cheapest = cheapestOf(g["cheapest"]);
    if (cheapest === undefined) return undefined;
    grades.push({ grade: g["grade"], label: g["label"], unit: g["unit"], cheapest, median: g["median"], newestPriceAt: g["newestPriceAt"] });
  }
  return { grades, sampleStations: x["sampleStations"], sampleFrom: sample.from, sampleTo: sample.to, windowSeconds: x["windowSeconds"], qualifier: x["qualifier"] };
}

/**
 * The board's meta as every other answer's: its structured lines are `meta.credits` (`meta.attribution` stays the two
 * plain lines, as in 2.9.0), its one note `meta.notes.purpose`, the MTS-K's, verbatim. Null when any of them does not hold.
 */
function boardMetaOf(m: unknown): NowMeta | null {
  if (!isObj(m) || !Array.isArray(m["attribution"]) || !m["attribution"].every((x) => typeof x === "string")) return null;
  const notes = m["notes"];
  if (!isObj(notes)) return null;
  // metaOf holds the rest: the credits a list of lines, the note a string
  // the board sends no split of notes by family: its one note is the prices'
  return metaOf({ ...m, attribution: m["credits"], notes: { condition: [], purpose: [notes["purpose"]] }, notesByFamily: undefined });
}

/** The answer as the board renders it, or null when its shape does not hold (then nothing of it is shown). */
export function fuelBoardOf(envelope: unknown): FuelBoard | null {
  if (!isObj(envelope) || !isObj(envelope["data"])) return null;
  const d = envelope["data"];
  const meta = boardMetaOf(envelope["meta"]);
  if (meta === null || !Array.isArray(d["lands"]) || !count(d["unplacedCount"]) || !count(d["windowSeconds"]) || !count(d["heldSeconds"])) return null;
  const lands = d["lands"].map(landOf);
  if (lands.some((l) => l === null)) return null;
  const summary = summaryOf(d["summary"]);
  if (summary === undefined) return null;
  return { lands: lands as BoardLand[], unplacedCount: d["unplacedCount"], windowSeconds: d["windowSeconds"], heldSeconds: d["heldSeconds"], summary, meta };
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

const s = (x: string): string => esc(x);
const intl = (lang: Lang, n: number): string => numberFormat(TAGS[lang], { maximumFractionDigits: 0 }).format(n);

/** "2,139": the published digits kept, only the decimal mark the page's language writes (no rounding, no Number). */
export function priceText(lang: Lang, price: string): string {
  const mark = numberFormat(TAGS[lang]).formatToParts(1.5).find((p) => p.type === "decimal")?.value ?? ".";
  return price.replace(".", () => mark);
}

const gradeOf = (lang: Lang, code: Grade): string => HOME_COPY[lang].fuelWords?.grades[code] ?? BOARD_GRADES.find((g) => g.code === code)?.label ?? code;
const unitOf = (lang: Lang, unit: string): string => {
  const words = HOME_COPY[lang].fuelWords;
  return words === null ? (FUEL_UNIT_DE[unit] ?? unit) : (words.units[unit] ?? unit);
};

/** A Land as the page's language names it: the answer's German or English name, else the site's own. */
const landName = (lang: Lang, l: BoardLand): string => (lang === "de" ? l.name : lang === "en" ? l.nameEn : (landNameOf(lang, l.ags) ?? l.nameEn));

/** "Hauptstr. 12, 80331 Musterstadt": the parts the station's master data has. */
function addressText(a: { readonly street: string | null; readonly houseNo: string | null; readonly postcode: string | null; readonly city: string | null }): string {
  const present = (x: string | null): x is string => x !== null && x.trim() !== "";
  const line1 = [a.street, a.houseNo].filter(present).map((x) => x.trim()).join(" ");
  const line2 = [a.postcode, a.city].filter(present).map((x) => x.trim()).join(" ");
  return [line1, line2].filter((x) => x !== "").join(", ");
}

/** "ARAL Musterstation": brand and name, the brand left out when the name already starts with it. */
function stationText(brand: string | null, name: string | null): string {
  const n = (name ?? "").trim();
  const b = (brand ?? "").trim();
  if (b === "") return n;
  if (n === "" || n.toLowerCase().startsWith(b.toLowerCase())) return n === "" ? b : n;
  return `${b} ${n}`;
}

type Where = { readonly brand: string | null; readonly name: string | null; readonly street: string | null; readonly houseNo: string | null; readonly postcode: string | null; readonly city: string | null; readonly town: BoardTown | null };

/** The address with its town (the last occurrence, where `addressText` put it) linked to the town's page. */
function addressHtml(w: Where, href: string | null): string {
  const addr = addressText(w);
  const city = w.city?.trim() ?? "";
  const i = href === null || city === "" ? -1 : addr.lastIndexOf(city);
  if (href === null || i < 0) return s(addr);
  return `${s(addr.slice(0, i))}<a href="${s(href)}">${s(city)}</a>${s(addr.slice(i + city.length))}`;
}

/**
 * The station under a price: its name and address, both proper names (`translate="no"`). The name links to its town's
 * page at the fuel card and the town to its page, when the answer names the town's page; else both are text.
 */
function stationHtml(lang: Lang, w: Where, cls: string): string {
  const name = stationText(w.brand, w.name);
  const addr = addressText(w);
  if (name === "" && addr === "") return "";
  const page = w.town?.slug == null ? null : placePath(lang, w.town.slug);
  return (
    `<span class="${cls}" translate="no">` +
    (name === "" ? "" : `<span class="${cls}-name">${page === null ? s(name) : `<a href="${s(`${page}#${FUEL_CARD_ANCHOR}`)}">${s(name)}</a>`}</span>`) +
    (name === "" || addr === "" ? "" : " · ") +
    (addr === "" ? "" : `<span class="${cls}-address">${addressHtml(w, page)}</span>`) +
    `</span>`
  );
}

const clock = (d: Date): string => dateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
const berlinDay = (d: Date): string => dateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** A window's two ends: clock times on one Berlin day, else each with its date (the digest's `windowEnds`). */
function windowEnds(lang: Lang, from: Date, to: Date, now: Date): { readonly from: string; readonly to: string } {
  if (berlinDay(from) !== berlinDay(to)) return { from: berlinMoment(lang, from, now), to: berlinMoment(lang, to, now) };
  return { from: clock(from), to: clock(to) };
}

// ---------------------------------------------------------------------------
// States
// ---------------------------------------------------------------------------

type Seen = { readonly at: Date; readonly ageS: number; readonly stale: boolean };
const seenOf = (at: string, now: Date): Seen => {
  const d = new Date(Date.parse(at));
  const ageS = Math.max(0, Math.round((now.getTime() - d.getTime()) / 1000));
  return { at: d, ageS, stale: ageS > FUEL_STALE_AFTER_S };
};
const newestOf = (list: readonly Seen[]): Seen | null => list.reduce<Seen | null>((best, x) => (best === null || x.at > best.at ? x : best), null);
const quiet = (state: RenderedState): boolean => state === "error" || state === "empty";

function ageWords(lang: Lang, seen: Seen): string {
  if (seen.ageS < 45) return tt(lang, "tile.justNow");
  return tt(lang, "tile.ago", { d: duration(lang, seen.ageS) });
}

function pill(lang: Lang, state: RenderedState, seen: Seen | null): string {
  const showsAge = (state === "ok" || state === "stale") && seen !== null;
  return agePill({ word: raw(s(tt(lang, `tile.${state}` as TileKey))), ...(showsAge ? { time: raw(s(ageWords(lang, seen))) } : {}) });
}

const NOTE_KEY: Readonly<Record<Exclude<RenderedState, "ok">, TileKey>> = { stale: "tile.staleNote", empty: "tile.emptyNote", error: "tile.errorNote" };

// ---------------------------------------------------------------------------
// Credits
// ---------------------------------------------------------------------------

const https = (u: string | null | undefined): u is string => typeof u === "string" && u.startsWith("https://");

/** A licence-text link beside a line whose licensor prescribes none. */
const licenceLink = (lang: Lang, a: Attribution): string =>
  https(a.licenceUrl) ? ` · <a class="credit__licence" href="${s(a.licenceUrl)}" rel="license noopener noreferrer" lang="${lang}">${s(tt(lang, "tile.licenceText"))}</a>` : "";

/** The prices' notes, verbatim: the board's answer carries one, the MTS-K's (`meta.notes.purpose`). */
const notesOf = (meta: NowMeta): readonly string[] => [...meta.notes.condition, ...meta.notes.purpose];

/** The prices' line, linked, with the MTS-K note in the same element (R6). */
function pricesCredit(lang: Lang, meta: NowMeta, a: Attribution): string {
  const body = https(a.sourceUrl) ? `<a href="${s(a.sourceUrl)}" rel="license noopener noreferrer">${s(a.text)}</a>` : s(a.text);
  const notes = notesOf(meta).map((n) => ` <span class="credit__note">${s(n)}</span>`).join("");
  return creditFrame({ body: raw(body), after: raw(licenceLink(lang, a) + entryLinkHtml(lang, a) + notes), ...(notes === "" ? {} : { modifier: "credit--fuel" }) });
}

/** The gazetteer's line: the register's prescribed links when its text is the register's, else linked as any line. */
function gazetteerCredit(lang: Lang, a: Attribution, now: Date): string {
  const text = datedCredit(a.text, now);
  const reg = sourceCredit(a.family);
  const parts = reg !== undefined && datedCredit(reg.text, now) === text ? reg.parts : null;
  if (parts !== null) {
    const dated = parts.map((p) => ({ ...p, text: datedCredit(p.text, now) }));
    return creditFrame({ body: raw(dated.map((p) => (p.href === null ? s(p.text) : `<a href="${s(p.href)}" rel="license noopener noreferrer">${s(p.text)}</a>`)).join("")), after: raw(entryLinkHtml(lang, a)) });
  }
  const body = https(a.sourceUrl) ? `<a href="${s(a.sourceUrl)}" rel="license noopener noreferrer">${s(text)}</a>` : s(text);
  return creditFrame({ body: raw(body), after: raw(licenceLink(lang, a) + entryLinkHtml(lang, a)) });
}

// ---------------------------------------------------------------------------
// The tile
// ---------------------------------------------------------------------------

function boardHtml(lang: Lang, b: FuelBoard, now: Date): string {
  const withPrice = b.lands.filter((l) => l.heldCount > 0).length;
  const held = b.lands.reduce((n, l) => n + l.heldCount, 0);
  const windowWords = duration(lang, b.heldSeconds);
  const stationLi = (st: BoardStation): string => {
    const seen = seenOf(st.observedAt, now);
    const prices = BOARD_GRADES.flatMap((g) => {
      const p = st.prices[g.code];
      return p === null ? [] : [`<span class="fuel-board__price"><span class="fuel-board__grade">${s(gradeOf(lang, g.code))}</span> <span class="num">${s(priceText(lang, p))}</span> <span class="fuel-board__unit">${s(unitOf(lang, g.unit))}</span></span>`];
    }).join(" ");
    const when = `<span class="fuel-board__seen">${s(tt(lang, "fuel.board.seen", { t: berlinClock(lang, seen.at, now) }))}</span>`;
    return (
      `<li class="fuel-board__station${seen.stale || !st.current ? " fuel-board__station--older" : ""}">` +
      stationHtml(lang, st, "fuel-board__where") +
      `<p class="fuel-board__prices">${prices} · ${when}</p>` +
      `</li>`
    );
  };
  const landHtml = (l: BoardLand): string =>
    `<li class="fuel-board__land${l.heldCount === 0 ? " fuel-board__land--none" : ""}">` +
    `<p class="fuel-board__land-head"><span class="fuel-board__land-name">${s(landName(lang, l))}</span> ` +
    `<span class="fuel-board__land-count">${s(l.heldCount === 0 ? tt(lang, "fuel.board.none", { w: windowWords }) : tt(lang, "fuel.board.landCount", { n: intl(lang, l.heldCount), w: windowWords }))}</span></p>` +
    (l.stations.length === 0 ? "" : `<ul class="fuel-board__stations">${l.stations.map(stationLi).join("")}</ul>`) +
    `</li>`;
  const unplaced = b.unplacedCount === 0 ? "" : `<p class="tile__sub fuel-board__unplaced">${s(tt(lang, "fuel.board.unplaced", { n: intl(lang, b.unplacedCount), w: windowWords }))}</p>`;
  return (
    `<div class="fuel-board">` +
    `<p class="fuel-board__summary">${s(tt(lang, "fuel.board.summary", { n: intl(lang, held), l: withPrice, w: windowWords }))}</p>` +
    `<ul class="fuel-board__lands">${b.lands.map(landHtml).join("")}</ul>` +
    unplaced +
    `<p class="tile__sub fuel-board__note">${s(tt(lang, "fuel.board.note", { k: FUEL_BOARD_PER_LAND, grade: gradeOf(lang, "e10"), w: duration(lang, b.windowSeconds) }))}</p>` +
    `</div>`
  );
}

/** The summary's rows and its state: cheapest and median per grade, the sample and its window, then the qualifier. */
function summaryPart(lang: Lang, summary: BoardSummary | null, now: Date): { readonly html: string; readonly state: RenderedState; readonly seen: Seen | null } {
  const order = (g: SummaryGrade): number => GRADES.indexOf(g.grade);
  const withFigure = (summary?.grades ?? []).filter((g) => g.cheapest !== null || g.median !== null).sort((x, y) => order(x) - order(y));
  // the pill dates the newest price the summary holds: a grade's newest held one or its cheapest one (today's tile)
  const seens = withFigure.flatMap((g) => [...(g.newestPriceAt === null ? [] : [seenOf(g.newestPriceAt, now)]), ...(g.cheapest === null ? [] : [seenOf(g.cheapest.observedAt, now)])]);
  // a grade is stale by its cheapest price, else by its newest held one; none seen claims no freshness
  const allStale = withFigure.every((g) => (g.cheapest !== null ? seenOf(g.cheapest.observedAt, now).stale : g.newestPriceAt === null || seenOf(g.newestPriceAt, now).stale));
  const state: RenderedState = withFigure.length === 0 ? "empty" : allStale ? "stale" : "ok";
  const seen = newestOf(seens);
  if (summary === null || quiet(state)) return { html: "", state, seen };
  // the figure and its unit held together on one line (a no-break space)
  const priced = (price: string | null, unit: string): string => (price === null ? "—" : `${s(priceText(lang, price))}\u00a0${s(unitOf(lang, unit))}`);
  // a translated page names the grade in its words, German the register's label (today's `gradeOf`)
  const label = (g: SummaryGrade): string => HOME_COPY[lang].fuelWords?.grades[g.grade] ?? g.label;
  const HOLE = "\u0000";
  const rows = withFigure
    .map((g) => {
      const median = g.median === null ? "" : ` <span class="fuel__median">${s(tt(lang, "fuel.medianOf", { p: HOLE })).replace(HOLE, priced(g.median, g.unit))}</span>`;
      const c = g.cheapest;
      const station = c === null ? "" : stationHtml(lang, { brand: c.brand, name: c.stationName, street: c.street, houseNo: c.houseNo, postcode: c.postcode, city: c.city, town: c.town }, "fuel__station");
      const when = c === null ? "" : `<span class="fuel__seen">${s(tt(lang, "fuel.board.seen", { t: berlinClock(lang, new Date(Date.parse(c.observedAt)), now) }))}</span>`;
      return (
        `<li class="fuel__row">` +
        `<p class="fuel__line"><span class="fuel__grade">${s(label(g))}</span> <span class="fuel__price num">${priced(c?.price ?? null, g.unit)}</span>${median}</p>` +
        (station === "" && when === "" ? "" : `<p class="fuel__where">${station}${station === "" || when === "" ? "" : " · "}${when}</p>`) +
        `</li>`
      );
    })
    .join("");
  // the medians' sample: its count, then the window it was observed over, its "Stand" end the newest price the summary shows (today's tile)
  const withMedian = withFigure.some((g) => g.median !== null);
  const to = summary.sampleTo === null ? null : new Date(Date.parse(summary.sampleTo));
  const newest = to === null ? null : seen !== null && seen.at > to ? seen.at : to;
  const window = summary.sampleFrom === null || newest === null ? "" : tt(lang, "fuel.window", windowEnds(lang, new Date(Date.parse(summary.sampleFrom)), newest, now));
  const sample = withMedian ? `<p class="tile__sub">${s(tt(lang, "fuel.sample", { n: summary.sampleStations }))}${window === "" ? "" : ` · ${s(window)}`}</p>` : "";
  const html =
    `<p class="fuel__legend">${s(tt(lang, "fuel.cheapest"))} · ${s(tt(lang, "fuel.median"))}</p>` +
    `<ul class="fuel">${rows}</ul>` +
    sample +
    `<p class="tile__sub">${s(tt(lang, "fuel.qualifier"))}</p>`;
  return { html, state, seen };
}

/** The board view's state when the summary is quiet: empty with no station at all, ok when one is fresh, else stale. */
function boardState(b: FuelBoard, now: Date): { readonly state: RenderedState; readonly seen: Seen | null } {
  const stations = b.lands.flatMap((l) => l.stations).map((st) => ({ st, seen: seenOf(st.observedAt, now) }));
  const seen = newestOf(stations.map((x) => x.seen));
  if (stations.length === 0 && b.unplacedCount === 0) return { state: "empty", seen };
  return { state: stations.some((x) => x.st.current && !x.seen.stale) ? "ok" : "stale", seen };
}

/**
 * The fuel page's tile from the answer: the summary, the board and the credits. Null when the answer does not carry the
 * prices' line and note (no price without them).
 */
export function renderFuelBoardTile(lang: Lang, b: FuelBoard): string | null {
  const prices = rulingLinesOf(b.meta);
  if (prices === null) return null;
  const now = new Date(Date.parse(b.meta.generatedAt));
  const gazetteer = b.meta.attribution.find((a) => a.family === GAZETTEER_FAMILY) ?? null;
  const summary = summaryPart(lang, b.summary, now);
  // the board derives each station's Land from the BKG gazetteer: no BKG line, no board
  const board = gazetteer === null ? "" : boardHtml(lang, b, now);
  const shown = quiet(summary.state) && board !== "" ? boardState(b, now) : summary;
  const note = board === "" && summary.state === "empty" ? tt(lang, "fuel.asked", { w: duration(lang, b.windowSeconds) }) : null;
  const credits = pricesCredit(lang, b.meta, prices) + (gazetteer === null ? "" : gazetteerCredit(lang, gazetteer, new Date()));
  const state = shown.state;
  return tileShell({
    id: "fuel",
    state,
    title: raw(s(tt(lang, "fuel.heading"))),
    pill: raw(pill(lang, state, shown.seen)),
    note: raw(note !== null ? tileNote(raw(s(note))) : state === "ok" ? "" : tileNote(raw(s(tt(lang, NOTE_KEY[state]))))),
    body: raw(summary.html + board),
    credits: [raw(credits)],
    marker: CLARITY_STOP_CLASS,
  });
}

/**
 * The board, held while its answer allows it or read on this view, and rendered; null when the API did not answer it
 * or its answer does not hold, and the page then says the board is not available. `keeper`: the one that keeps it
 * ahead of its end (the page passes the site cache's).
 */
export async function fuelBoardFromApi(cache: ApiCache, lang: Lang, o: { readonly timeoutMs?: number; readonly keeper?: NationalKeeper | null } = {}): Promise<string | null> {
  o.keeper?.watchHeld(FUEL_BOARD_PATH, o.timeoutMs ?? API_MAX_TIMEOUT_MS);
  const answer = await cache.get<unknown>(FUEL_BOARD_PATH, undefined, { apiLang: apiLangOf(lang), ...(o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs }) });
  if (answer.state !== "fresh" && answer.state !== "stale") return null;
  const b = fuelBoardOf(answer.envelope);
  return b === null ? null : renderFuelBoardTile(lang, b);
}
