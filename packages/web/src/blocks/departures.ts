/**
 * A departure board from viafrei-api's departures (viafrei-web#13), the main app's `departuresTable` in the site: the
 * place cards' stops (`listStopBoards`) and the station page's board (`listStationDepartures`) write the same table,
 * five columns a traveller scans down — when (the countdown, the clock beneath it; a moved time inserted before the
 * planned one struck through; a cancelled one's planned clock struck through), the line as a badge, where it goes, the
 * platform, and the state as a symbol AND a word, never a colour alone.
 *
 * The API answers each departure's GTFS route type, line and category; the board's travel mode (Fernverkehr,
 * Regionalverkehr, S-Bahn, U-Bahn, Straßenbahn, Bus, Ersatzverkehr) is the main app's one national rule over them
 * (`travelModeOf`), written here unchanged, so the page and the assistant name a departure with the same word.
 */
import { esc } from "@viafrei/design";
import { dateTimeFormat } from "../lib/intl-formats.js";
import { TAGS } from "../lib/dates.js";
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { isSpace, runStart } from "../lib/text-scan.js";

/** The travel modes a traveller recognises on a station board, in the board's order. */
export const TRAVEL_MODES = ["long", "regional", "sbahn", "subway", "tram", "bus", "sev"] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

/** The long-distance products a line or a category names. */
const LONG_NAME = /^(?:ICE|ICD|IC|EC|ECE|EN|NJ|RJ|RJX|FLX|TGV)(?:\s?\d|$)/u;
/** An S-Bahn line's name ("S 1", "S11"); a Schnellbus "SB66" is no S-Bahn. */
const SBAHN_NAME = /^S\s?\d/u;
const RAIL_LINE_NAME = /^(?:S|RE|RB|IRE|ICE|IC|EC|ECE|RJ|RJX|NJ|EN|FLX|MEX|TGV)\s?\d/u;
const REPLACEMENT_WORD = /(?:^|[^A-Za-z])(?:SEV(?:[^A-Za-z]|$)|Ersatz|Schienenersatz)/iu;
const EV_LINE = /^EV\s?\d/u;

/** The GTFS bus route types. */
export const isBusRouteType = (t: number): boolean => t === 3 || t === 11 || (t >= 200 && t <= 209) || (t >= 700 && t <= 716) || t === 800;
const isRailType = (t: number): boolean => t === 2 || (t >= 100 && t <= 117);

export type TravelModeInput = { readonly routeType: number | null; readonly line: string | null; readonly category: string | null };

/** A rail replacement bus: route type 714, an SEV/EV category, a bus named like a train or named a replacement. */
export function isReplacementBus(r: TravelModeInput): boolean {
  if (r.routeType === 714) return true;
  const category = (r.category ?? "").trim().toUpperCase();
  if (category === "SEV" || category === "EV") return true;
  const name = (r.line ?? "").trim().replace(/^Bus\s+/u, "");
  const bus = category === "BUS" || (r.routeType !== null && isBusRouteType(r.routeType));
  // a row known to be something else (a train's category, a tram's route type) is not made a bus by a word in its line
  const otherwise = (category !== "" && category !== "BUS") || (r.routeType !== null && !isBusRouteType(r.routeType));
  if (!otherwise && (REPLACEMENT_WORD.test(name) || EV_LINE.test(name))) return true;
  return bus && RAIL_LINE_NAME.test(name);
}

/** The travel mode a GTFS route type names (a rail type read with the line's name). */
function modeOfRouteType(t: number, line: string): TravelMode {
  if (t === 1 || (t >= 400 && t <= 405)) return "subway";
  if (t === 0 || (t >= 900 && t <= 906)) return "tram";
  if (isBusRouteType(t)) return "bus";
  if (t === 101 || t === 102 || t === 105) return "long";
  if (t === 109) return "sbahn";
  if (!isRailType(t)) return "regional";
  if ((t === 2 || t === 100 || t === 103) && LONG_NAME.test(line)) return "long";
  return SBAHN_NAME.test(line) ? "sbahn" : "regional";
}

/** The travel mode the category and the line's name say, where no route type is known. */
function modeOfNames(cat: string, line: string): TravelMode {
  if (cat === "BUS") return "bus";
  if (cat === "S" || SBAHN_NAME.test(line)) return "sbahn";
  if (LONG_NAME.test(cat) || LONG_NAME.test(line)) return "long";
  if (cat === "U" || /^U\s?\d/u.test(line)) return "subway";
  if (cat === "STR" || cat === "TRAM") return "tram";
  return "regional";
}

/** A departure's travel mode: the route type first, the line and the category where the type says no more. */
export function travelModeOf(r: TravelModeInput): TravelMode {
  if (isReplacementBus(r)) return "sev";
  const line = (r.line ?? "").trim();
  return r.routeType === null ? modeOfNames((r.category ?? "").trim().toUpperCase(), line) : modeOfRouteType(r.routeType, line);
}

/** One departure as the board writes it. */
export type Departure = {
  readonly aimed: Date;
  readonly delayMin: number | null;
  readonly cancelled: boolean;
  /** A live feed spoke for it; otherwise its time is the timetable's. */
  readonly live: boolean;
  readonly noForecast: boolean;
  readonly line: string | null;
  readonly destination: string | null;
  readonly platform: string | null;
  readonly travel: TravelMode;
  /** The route's own colour when the answer carries one that a badge's text reaches 4.5:1 on (`lineColourOf`); else null. */
  readonly colour?: LineColour | null;
};

/**
 * The fields of a departure that carry its route's colours (GTFS `route_color`, `route_text_color`; the API's Release B,
 * "#RRGGBB" or null, the key always present). Null, or an answer before that release, keeps the mode's token, as now.
 */
export const LINE_COLOUR_FIELD = "lineColor";
export const LINE_TEXT_COLOUR_FIELD = "lineTextColor";
/** The two inks a feed colour may carry its line name in: `--on-line` and `--on-line-ink` of the tokens. */
export const LINE_INK = { light: "#ffffff", dark: "#131a24" } as const;
/** WCAG's text floor, the one `web-contrast.mjs` applies. */
export const LINE_CONTRAST_MIN = 4.5;
export type LineColour = { readonly bg: string; readonly ink: "light" | "dark" };
const channel = (c: number): number => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const luminanceOf = (hex: string): number => {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};
const contrastOf = (a: string, b: string): number => {
  const [hi, lo] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
const hexOf = (raw: unknown): string | null => {
  if (typeof raw !== "string") return null;
  const m = /^#?([0-9a-f]{6})$/iu.exec(raw.trim());
  return m === null ? null : `#${m[1]!.toLowerCase()}`;
};
/**
 * The route's own colour (prod 0.11.7's `lineColourOf`), when it is a six-digit colour and white or ink reaches 4.5:1
 * on it; null otherwise: the badge then takes its mode's token, never a colour that fails. The line name is written in
 * the ink the route's text colour names (`text`: the ink nearer to it, white for a light text colour, ink for a dark
 * one) when that ink reaches 4.5:1, else in the better of the two (no fill reads 4.5:1 with both inks, so a text colour
 * that would not read never wins). The page allows no inline style: the text takes one of the two ink tokens, never
 * the feed's exact text colour.
 */
export function lineColourOf(raw: unknown, text: unknown = null): LineColour | null {
  const bg = hexOf(raw);
  if (bg === null) return null;
  const light = contrastOf(bg, LINE_INK.light);
  const dark = contrastOf(bg, LINE_INK.dark);
  if (Math.max(light, dark) < LINE_CONTRAST_MIN) return null;
  const fg = hexOf(text);
  const named: "light" | "dark" | null = fg === null ? null : contrastOf(fg, LINE_INK.light) <= contrastOf(fg, LINE_INK.dark) ? "light" : "dark";
  if (named !== null && (named === "light" ? light : dark) >= LINE_CONTRAST_MIN) return { bg, ink: named };
  return { bg, ink: light >= dark ? "light" : "dark" };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);

/** A departure of the API's answer (`Departure` of the contract), or null when it names no planned time. */
export function departureOf(x: unknown): Departure | null {
  if (!isObj(x)) return null;
  const at = str(x["plannedAt"]);
  const aimed = at === null ? Number.NaN : Date.parse(at);
  if (Number.isNaN(aimed)) return null;
  const line = str(x["line"]);
  const category = str(x["category"]);
  return {
    aimed: new Date(aimed),
    delayMin: int(x["delayMin"]),
    cancelled: x["cancelled"] === true,
    live: x["realtime"] === true,
    noForecast: x["noForecast"] === true,
    line,
    destination: str(x["destination"]),
    platform: str(x["platform"]),
    travel: travelModeOf({ routeType: int(x["routeType"]), line, category }),
    colour: lineColourOf(x[LINE_COLOUR_FIELD], x[LINE_TEXT_COLOUR_FIELD]),
  };
}

/** The departures of an answer's list, those that do not hold left out. */
export const departuresOf = (v: unknown): readonly Departure[] => (Array.isArray(v) ? v.map(departureOf).filter((d): d is Departure => d !== null) : []);

/** The Berlin clock time ("19:46"). */
export const clock = (lang: Lang, d: Date): string => dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
const timeTag = (lang: Lang, at: Date): string => `<time datetime="${at.toISOString()}">${esc(clock(lang, at))}</time>`;

/** The state of a departure: a class, a symbol and a word — every state has both. */
export type DepartureState = { readonly kind: "cancelled" | "timetable" | "noforecast" | "ontime" | "late" | "early"; readonly strong: boolean; readonly symbol: string; readonly word: string; readonly spoken: string };

export function departureState(lang: Lang, d: Pick<Departure, "cancelled" | "live" | "noForecast" | "delayMin">): DepartureState {
  const s = BLOCKS_COPY[lang].place.stations;
  if (d.cancelled) return { kind: "cancelled", strong: true, symbol: "✕", word: s.cancelled, spoken: s.cancelled };
  // a departure no live feed spoke for is the timetable's time, and says so — never "on time"
  if (!d.live) return { kind: "timetable", strong: false, symbol: "○", word: s.timetable, spoken: s.timetable };
  if (d.noForecast) return { kind: "noforecast", strong: false, symbol: "?", word: s.board.noForecast, spoken: s.noForecast };
  if (d.delayMin === null || d.delayMin === 0) return { kind: "ontime", strong: false, symbol: "✓", word: s.onTime, spoken: s.onTime };
  if (d.delayMin > 0) return { kind: "late", strong: d.delayMin >= 5, symbol: "▲", word: `+${String(d.delayMin)}`, spoken: fill(s.late, { m: d.delayMin }) };
  return { kind: "early", strong: false, symbol: "▼", word: `−${String(-d.delayMin)}`, spoken: fill(s.early, { m: -d.delayMin }) };
}

/** The time cell: the countdown over the clock; a moved time before the planned one struck through; a cancelled one's planned clock struck through. */
export function departureWhenHtml(lang: Lang, d: Pick<Departure, "aimed" | "delayMin" | "cancelled">, now: Date): string {
  const s = BLOCKS_COPY[lang].place.stations;
  const leaves = new Date(d.aimed.getTime() + (d.cancelled ? 0 : (d.delayMin ?? 0)) * 60_000);
  const mins = Math.max(0, Math.round((leaves.getTime() - now.getTime()) / 60_000));
  const countdown = `<strong class="pcard__in">${esc(mins === 0 ? s.now : fill(s.board.inMin, { m: mins }))}</strong>`;
  if (d.cancelled) return `${countdown}<del class="pcard__clock num">${timeTag(lang, d.aimed)}</del>`;
  const moved = d.delayMin !== null && d.delayMin !== 0;
  const clockHtml = moved ? `<ins>${timeTag(lang, leaves)}</ins> <del>${timeTag(lang, d.aimed)}</del>` : timeTag(lang, leaves);
  return `${countdown}<span class="pcard__clock num">${clockHtml}</span>`;
}

const HAUPTBAHNHOF = "Hauptbahnhof";
const LETTER_LAST = /\p{L}$/u;
const LETTER_FIRST = /^\p{L}/u;
/** Each "Hauptbahnhof" standing as a word written "Hbf", with the white space and one comma before it; read once. */
function hauptbahnhofShort(name: string): string {
  let out = "";
  let from = 0;
  for (let at = name.indexOf(HAUPTBAHNHOF); at >= 0; at = name.indexOf(HAUPTBAHNHOF, at + 1)) {
    const end = at + HAUPTBAHNHOF.length;
    if (LETTER_LAST.test(name.slice(Math.max(0, at - 2), at)) || LETTER_FIRST.test(name.slice(end, end + 2))) continue;
    let start = runStart(name, at, isSpace, from);
    if (start > from && name[start - 1] === ",") start = runStart(name, start - 1, isSpace, from);
    out += `${name.slice(from, start)}${start === 0 ? "Hbf" : " Hbf"}`;
    from = end;
  }
  return out + name.slice(from);
}

/** A destination as a board shows it: "Hauptbahnhof" written "Hbf", the comma before it gone with it. Display only. */
export function destinationShown(name: string): string {
  return hauptbahnhofShort(name)
    .replace(/\s{2,}/gu, " ")
    .trim();
}

/** A replacement stop named by a code ("Ersatz 621 1"), said to be one. */
const isReplacementStopCode = (name: string): boolean => /^\s*Ersatz(?:\s+\d+)+\s*$/u.test(name);
/** The rail modes, whose platform is a "Gleis"; a tram, U-Bahn, bus or replacement bus leaves from a "Steig". */
const TRACK_MODES: ReadonlySet<TravelMode> = new Set(["long", "regional", "sbahn"]);

/** The platform cell's words: "Gl. 7" for a train, "Steig 2" for a tram, U-Bahn or bus. */
export function platformText(lang: Lang, mode: TravelMode, p: string): string {
  const b = BLOCKS_COPY[lang].place.stations.board;
  return fill(TRACK_MODES.has(mode) ? b.platform : b.stand, { p });
}

/** The line as a badge, keyed on its mode. */
export function lineBadge(line: string, mode: TravelMode, colour: LineColour | null = null): string {
  const name = `<span class="pcard__badgetext" translate="no">${esc(line)}</span>`;
  if (colour === null) return `<span class="pcard__badge" data-mode="${mode}">${name}</span>`;
  // the line's own colour as an SVG fill, so a forced-colours page drops it (`.pcard__badgebg`) and keeps the outline
  return (
    `<span class="pcard__badge pcard__badge--own pcard__badge--${colour.ink}" data-mode="${mode}">` +
    `<svg class="pcard__badgebg" aria-hidden="true" focusable="false" viewBox="0 0 1 1" preserveAspectRatio="none"><rect width="1" height="1" fill="${colour.bg}"/></svg>${name}</span>`
  );
}

/** The rail-replacement badge: the bus pictogram and the word in the page's language. */
const sevBadge = (lang: Lang): string => `<span class="pcard__sev"><span aria-hidden="true">🚌</span> ${esc(BLOCKS_COPY[lang].place.stations.replacementBus)}</span>`;

/** The state cell: the symbol and the word, the spoken words for a screen reader where the shown one is short. */
export function departureStateHtml(lang: Lang, d: Pick<Departure, "cancelled" | "live" | "noForecast" | "delayMin">): string {
  const st = departureState(lang, d);
  const word = st.word === st.spoken ? esc(st.word) : `<span aria-hidden="true">${esc(st.word)}</span><span class="visually-hidden">${esc(st.spoken)}</span>`;
  return `<span class="pcard__state pcard__state--${st.kind}${st.strong ? " pcard__state--strong" : ""}"><span aria-hidden="true">${st.symbol}</span> ${word}</span>`;
}

/**
 * How a board writes its rows beyond the place card's table: the table's class, its caption (the station display's
 * head line, #1083) and the place column's words (#1092 item 3: "Gleis 8 D-G", "Steig 11", "Bussteig 85
 * (Ersatzverkehr)"; null keeps the short "Gl. 7").
 */
export type BoardTableOptions = {
  readonly tableClass?: string;
  readonly caption?: { readonly id: string; readonly html: string } | null;
  readonly place?: ((d: Departure) => string | null) | null;
  /** The rows past `shown` go in a second body (`tbody.pcard__rest#<id>`), the same columns, folded by the caller's toggle. */
  readonly fold?: { readonly shown: number; readonly id: string } | null;
  /** The line as the sign reads it (`signedLine`): the station page's board; the place card keeps the bare name. */
  readonly signed?: boolean;
};

/** The modes whose sign puts the mode word before the line's name; a train (and its replacement bus) keeps its line. */
const SIGNED_MODES = { subway: "subway", tram: "tram", bus: "bus" } as const;
/** The words a line's own name may start with that already say its mode, besides the page's word for it. */
const SIGN_WORDS: Readonly<Record<keyof typeof SIGNED_MODES, readonly string[]>> = { subway: ["U-Bahn"], tram: ["Tram", "STR", "Straßenbahn"], bus: ["Bus"] };

/**
 * A row's line as a person reads the sign (the main app's station board `lineHtml`, owner 2026-10-26: "U2", "U5",
 * "Tram M4"): the mode word in the page's language before a U-Bahn, tram or bus name that does not already say it
 * ("Straßenbahn 16", "Bus 3A"); a name already starting with its mode's word ("Bus 3A", "Tram 16", "STR 16") or with
 * "U" and a number, and any train, keep the line as given.
 */
export function signedLine(lang: Lang, line: string, mode: TravelMode): string {
  const name = line.trim();
  const word = mode in SIGNED_MODES ? SIGNED_MODES[mode as keyof typeof SIGNED_MODES] : null;
  if (word === null || /^U\s?\d/u.test(name)) return name;
  const said = BLOCKS_COPY[lang].place.stations.mode[word];
  // a name already starting with its mode's word (the page's, or the sign's own: "Bus 3A", "Tram 16", "STR 16") is the sign
  const lower = name.toLocaleLowerCase(lang);
  const says = [said, ...SIGN_WORDS[word]].some((x) => {
    const w = x.toLocaleLowerCase(lang);
    return lower.startsWith(w) && /^(?:$|[\s\d-])/u.test(lower.slice(w.length));
  });
  return says ? name : `${said} ${name}`;
}

/** One row of the board; `place` words the place column as the station display says it; `signed` the line as its sign reads (`signedLine`). */
export function departureRow(lang: Lang, d: Departure, now: Date, place: BoardTableOptions["place"] = null, signed = false): string {
  const s = BLOCKS_COPY[lang].place.stations;
  const line = d.line === null ? "–" : lineBadge(signed ? signedLine(lang, d.line, d.travel) : d.line, d.travel, d.colour ?? null);
  const pf = d.platform ?? "";
  const sev = d.travel === "sev" ? `<span class="pcard__sevline">${sevBadge(lang)}${pf === "" ? ` ${esc(s.replacementStop)}` : ""}</span>` : "";
  const dest = d.destination === null ? null : destinationShown(d.destination);
  const titled = (n: string): string => `<span translate="no" title="${esc(n)}">${esc(n)}</span>`;
  const destHtml =
    dest === null
      ? `<span class="pcard__dest">–</span>`
      : isReplacementStopCode(dest)
        ? `<span class="pcard__dest">${esc(fill(s.toReplacement, { d: "\u0000" })).replace("\u0000", () => titled(dest))}</span>`
        : `<span class="pcard__dest" translate="no" title="${esc(dest)}">${esc(dest)}</span>`;
  const said = pf === "" || place === null ? null : place(d);
  const platform = pf === "" ? "–" : said === null ? `<span translate="no">${esc(platformText(lang, d.travel, pf))}</span>` : `<span class="stlive__gleis" translate="no">${esc(said)}</span>`;
  return (
    `<tr class="pcard__dep${d.cancelled ? " pcard__dep--cancelled" : ""}" data-mode="${d.travel}"><td class="pcard__when">${departureWhenHtml(lang, d, now)}</td><td class="pcard__lc">${line}</td>` +
    `<td class="pcard__to">${sev}${destHtml}</td><td class="pcard__pf">${platform}</td><td class="pcard__st">${departureStateHtml(lang, d)}</td></tr>`
  );
}

/** The board: a table of five columns, its heads in the page's language; `fromWord` heads an arrivals board's origins. */
export function departuresTable(lang: Lang, deps: readonly Departure[], now: Date, fromWord: string | null = null, opts: BoardTableOptions = {}): string {
  const k = BLOCKS_COPY[lang].board;
  const head =
    `<thead><tr><th scope="col">${esc(k.colTime)}</th><th scope="col">${esc(k.colLine)}</th>` +
    `<th scope="col">${esc(fromWord ?? k.colTo)}</th><th scope="col">${esc(k.colPlatform)}</th><th scope="col">${esc(k.colNote)}</th></tr></thead>`;
  const cap = opts.caption ?? null;
  const caption = cap === null ? "" : `<caption class="stlive__cap" id="${cap.id}">${cap.html}</caption>`;
  const row = (d: Departure): string => departureRow(lang, d, now, opts.place ?? null, opts.signed === true);
  const fold = opts.fold ?? null;
  const shown = fold === null ? deps : deps.slice(0, fold.shown);
  const rest = fold === null ? [] : deps.slice(fold.shown);
  const restBody = fold === null || rest.length === 0 ? "" : `<tbody class="pcard__rest" id="${fold.id}">${rest.map(row).join("")}</tbody>`;
  return `<table class="${opts.tableClass ?? "pcard__board"}">${caption}${head}<tbody>${shown.map(row).join("")}</tbody>${restBody}</table>`;
}

/**
 * The mode chips over a board's rows: "alle" and one chip per travel mode the departures carry, in the board's order,
 * and nothing when fewer than two modes are there. Radios with no form and no script: `site.css` keys on `.tmchips`.
 */
export function modeChipsHtml(lang: Lang, id: string, deps: readonly Departure[]): string {
  const here = new Set(deps.map((d) => d.travel));
  const modes = TRAVEL_MODES.filter((m) => here.has(m));
  if (modes.length < 2) return "";
  const k = BLOCKS_COPY[lang].board;
  const chip = (value: string, word: string, checked: boolean): string => `<label class="chip"><input type="radio" name="tm-${id}" value="${value}"${checked ? " checked" : ""}> ${esc(word)}</label>`;
  return `<fieldset class="chips tmchips"><legend>${esc(k.filterMode)}</legend>${chip("", k.every, true)}${modes.map((m) => chip(m, k.modes[m], false)).join("")}</fieldset>`;
}
