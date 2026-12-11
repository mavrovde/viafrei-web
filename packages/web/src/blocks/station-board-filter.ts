/**
 * The station board's filters from the API (viafrei-web#13), the main app's #1092 form: the person's choices in the
 * address (`stationLiveChoice`'s shapes: side, mode, platform, to, line, time or at, issues, stepfree) become the
 * `listStationDepartures` filter parameters, and the form is written from `BoardWindow.choices` (asked with
 * `choices=true`), so every option says how many rows it keeps under the other choices and an
 * option that keeps none is not offered. The API filters and counts: the site never filters a page of fifteen rows
 * and calls it the board.
 *
 * Without `choices` (the answer's `choices` null, or not of its shape) no form is written: a form whose choices the answer
 * cannot keep would claim what the board does not do.
 */
import { esc } from "@viafrei/design";
import { dateTimeFormat } from "../lib/intl-formats.js";
import type { Lang } from "../site/pages.js";
import { stationPath } from "../site/stations.js";
import { stationLiveChoice } from "../lib/station.js";
import { BLOCKS_COPY, fill } from "./copy.js";

export const BOARD_TRAVEL = ["long", "regional", "sbahn", "subway", "tram", "bus", "sev"] as const;
export type BoardTravel = (typeof BOARD_TRAVEL)[number];
export type BoardSide = "dep" | "arr";
export type BoardTime = { readonly kind: "now" } | { readonly kind: "in"; readonly min: 30 | 60 } | { readonly kind: "at"; readonly hhmm: string };

export type BoardFilter = {
  readonly side: BoardSide;
  readonly mode: BoardTravel | null;
  readonly platform: string | null;
  readonly to: string | null;
  readonly line: string | null;
  readonly time: BoardTime;
  readonly issues: boolean;
  readonly stepFree: boolean;
};

export const NO_FILTER: BoardFilter = { side: "dep", mode: null, platform: null, to: null, line: null, time: { kind: "now" }, issues: false, stepFree: false };

/** The address keys the board takes (the page's refresh script's `BOARD_KEYS`). */
export const BOARD_KEYS: readonly string[] = ["side", "mode", "platform", "to", "line", "time", "at", "issues", "stepfree"];

/** The person's choices, each by its own shape (`stationLiveChoice`); anything else is dropped. */
export function boardFilterOf(params: URLSearchParams): BoardFilter {
  const q = new URLSearchParams(stationLiveChoice(params));
  const mode = q.get("mode");
  const at = q.get("at");
  const time = q.get("time");
  return {
    side: q.get("side") === "arr" ? "arr" : "dep",
    mode: mode !== null && (BOARD_TRAVEL as readonly string[]).includes(mode) ? (mode as BoardTravel) : null,
    platform: q.get("platform"),
    to: q.get("to"),
    line: q.get("line"),
    time: at !== null ? { kind: "at", hhmm: at } : time === "30" || time === "60" ? { kind: "in", min: time === "30" ? 30 : 60 } : { kind: "now" },
    issues: q.get("issues") === "1",
    stepFree: q.get("stepfree") === "1",
  };
}

export const isFiltered = (f: BoardFilter): boolean =>
  f.side === "arr" || f.mode !== null || f.platform !== null || f.to !== null || f.line !== null || f.time.kind !== "now" || f.issues || f.stepFree;

/** The address of a choice, in the main app's fixed order (`boardFilterQuery`). */
export function boardFilterQuery(f: BoardFilter): [string, string][] {
  const out: [string, string][] = [];
  if (f.side === "arr") out.push(["side", "arr"]);
  if (f.mode !== null) out.push(["mode", f.mode]);
  if (f.platform !== null) out.push(["platform", f.platform]);
  if (f.to !== null) out.push(["to", f.to]);
  if (f.line !== null) out.push(["line", f.line]);
  if (f.time.kind === "in") out.push(["time", String(f.time.min)]);
  if (f.time.kind === "at") out.push(["at", f.time.hhmm]);
  if (f.issues) out.push(["issues", "1"]);
  if (f.stepFree) out.push(["stepfree", "1"]);
  return out;
}

export const BOARD_ANCHOR = "pcard-station-board";

/** The page's own address under a choice, at the board. */
export function boardHref(lang: Lang, slug: string, f: BoardFilter): string {
  const q = new URLSearchParams(boardFilterQuery(f)).toString();
  return `${stationPath(lang, slug)}${q === "" ? "" : `?${q}`}#${BOARD_ANCHOR}`;
}

const berlinParts = (at: Date): Record<string, number> =>
  Object.fromEntries(
    dateTimeFormat("en-GB", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(at)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, Number(p.value)]),
  );

/** The instant of a Berlin wall clock on the day of `day` plus `addDays` (the offset of that wall time, DST included). */
export function berlinInstant(day: Date, addDays: number, h: number, m: number): Date {
  const d = berlinParts(day);
  const guess = Date.UTC(d["year"]!, d["month"]! - 1, d["day"]! + addDays, h, m);
  const offsetAt = (t: number): number => {
    const p = berlinParts(new Date(t));
    return Date.UTC(p["year"]!, p["month"]! - 1, p["day"], p["hour"], p["minute"], p["second"]) - Math.floor(t / 1000) * 1000;
  };
  const first = guess - offsetAt(guess);
  return new Date(guess - offsetAt(first));
}

/**
 * The board's start under a time choice (the main app's `boardStartOf`): now (null); in 30 or 60 minutes; or the next
 * HH:MM on the Berlin clock (today, or tomorrow once it has passed). Every such start lies within a day, inside the 48
 * hours the timetable is held for certain (the main app's GUARANTEED_HOURS), so none is refused here.
 */
export function boardStartOf(t: BoardTime, now: Date): Date | null {
  if (t.kind === "now") return null;
  let at: Date;
  if (t.kind === "in") at = new Date(now.getTime() + t.min * 60_000);
  else {
    const [h, m] = t.hhmm.split(":").map(Number) as [number, number];
    at = berlinInstant(now, 0, h, m);
    if (at.getTime() < now.getTime() - 60_000) at = berlinInstant(now, 1, h, m);
  }
  return at;
}

/** The filter parameters of one side's read under a choice; the name is the chosen side's alone (a destination is no origin). */
export function boardParams(f: BoardFilter, side: BoardSide, now: Date): Readonly<Record<string, string | boolean>> {
  const start = boardStartOf(f.time, now);
  return {
    ...(side === "arr" ? { direction: "arrivals" } : {}),
    ...(f.mode === null ? {} : { travel: f.mode }),
    ...(f.platform === null ? {} : { platform: f.platform }),
    ...(f.to === null || side !== f.side ? {} : { to: f.to }),
    ...(f.line === null ? {} : { line: f.line }),
    ...(f.issues ? { issues: true } : {}),
    ...(f.stepFree ? { step_free: true } : {}),
    ...(start === null ? {} : { from: start.toISOString() }),
  };
}

// ---------------------------------------------------------------- the answer's choices

export type PlaceKind = "track" | "stop" | "stand" | "plain";
export type BoardChoices = {
  readonly total: number;
  readonly travel: readonly { readonly mode: BoardTravel; readonly n: number }[];
  readonly places: readonly { readonly value: string; readonly kind: PlaceKind; readonly key: string; readonly n: number }[];
  readonly destinations: readonly { readonly name: string; readonly n: number }[];
  readonly names: readonly string[];
  readonly issues: number;
  readonly stepFree: number | null;
  readonly dropped: { readonly value: string; readonly kind: PlaceKind | null; readonly key: string | null } | null;
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const KINDS: readonly PlaceKind[] = ["track", "stop", "stand", "plain"];
const kindOf = (v: unknown): PlaceKind | null => (typeof v === "string" && (KINDS as readonly string[]).includes(v) ? (v as PlaceKind) : null);

/** The `BoardWindow.choices` of a board's answer; null when it holds none or a part is not of its shape. */
export function boardChoicesOf(data: unknown): BoardChoices | null {
  const c = isObj(data) && isObj(data["window"]) ? data["window"]["choices"] : null;
  if (!isObj(c)) return null;
  const total = count(c["total"]);
  const issues = count(c["issues"]);
  const stepFree = c["stepFree"] === null ? null : count(c["stepFree"]);
  if (total === null || issues === null || (stepFree === null && c["stepFree"] !== null)) return null;
  const list = (k: string): readonly Record<string, unknown>[] | null => (Array.isArray(c[k]) ? (c[k] as unknown[]).filter(isObj) : null);
  const travel = list("travel");
  const places = list("places");
  const destinations = list("destinations");
  const names = Array.isArray(c["names"]) ? (c["names"] as unknown[]).flatMap((x) => (text(x) === null ? [] : [x as string])) : null;
  if (travel === null || places === null || destinations === null || names === null) return null;
  const d = c["dropped"];
  return {
    total,
    issues,
    stepFree,
    names,
    travel: travel.flatMap((x) => {
      const n = count(x["n"]);
      return typeof x["mode"] === "string" && (BOARD_TRAVEL as readonly string[]).includes(x["mode"]) && n !== null && n > 0 ? [{ mode: x["mode"] as BoardTravel, n }] : [];
    }),
    places: places.flatMap((x) => {
      const n = count(x["n"]);
      const value = text(x["value"]);
      const kind = kindOf(x["kind"]);
      const key = text(x["key"]);
      return value === null || kind === null || key === null || n === null || n === 0 ? [] : [{ value, kind, key, n }];
    }),
    destinations: destinations.flatMap((x) => {
      const n = count(x["n"]);
      const name = text(x["name"]);
      return name === null || n === null || n === 0 ? [] : [{ name, n }];
    }),
    dropped: isObj(d) && text(d["value"]) !== null ? { value: d["value"] as string, kind: kindOf(d["kind"]), key: text(d["key"]) } : null,
  };
}

// ---------------------------------------------------------------- the form

/** A place as the board says it: Gleis 5, Steig 3, Bussteig 1; a plain place as the timetable writes it. */
export function placeText(lang: Lang, kind: PlaceKind, key: string): string {
  const f = BLOCKS_COPY[lang].station.live.f;
  return kind === "plain" ? key : fill(f[kind], { p: key });
}

/** The next half hours of a day from `now` on the Berlin clock ("HH:MM"): the time choice's clock options. */
export function clockChoices(now: Date, n = 48): string[] {
  const step = 30 * 60_000;
  const first = Math.ceil(now.getTime() / step) * step;
  const hhmm = dateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return Array.from({ length: n }, (_, i) => hhmm.format(new Date(first + i * step)));
}

const radio = (name: string, value: string, checked: boolean, label: string): string =>
  `<label class="chip"><input type="radio" name="${name}" value="${esc(value)}"${checked ? " checked" : ""}> ${label}</label>`;
const counted = (label: string, n: number): string => `${esc(label)} <span class="stlive__n">${String(n)}</span>`;

type FilterCopy = { readonly l: (typeof BLOCKS_COPY)[Lang]["station"]["live"]; readonly k: (typeof BLOCKS_COPY)[Lang]["station"]["live"]["f"]; readonly words: (typeof BLOCKS_COPY)[Lang]["board"] };
const filterCopy = (lang: Lang): FilterCopy => ({ l: BLOCKS_COPY[lang].station.live, k: BLOCKS_COPY[lang].station.live.f, words: BLOCKS_COPY[lang].board });

/** 2. the travel modes present, each with its count; "" with one mode and none chosen. */
function modeSetHtml(lang: Lang, f: BoardFilter, c: BoardChoices): string {
  const { l, words } = filterCopy(lang);
  return (
    c.travel.length < 2 && f.mode === null
      ? ""
      : `<fieldset class="chips stlive__modes"><legend>${esc(words.filterMode)}</legend>` +
        radio("mode", "", f.mode === null, esc(l.filterModeAll)) +
        c.travel.map((m) => radio("mode", m.mode, m.mode === f.mode, counted(words.modes[m.mode], m.n))).join("") +
        `</fieldset>`
  );
}

/** 3. the places of the chosen mode, grouped Gleis / Steig / Bussteig, each with its count; "" with none and none chosen. */
function placeSelectHtml(lang: Lang, f: BoardFilter, c: BoardChoices): string {
  const { k, words } = filterCopy(lang);
  const option = (o: BoardChoices["places"][number]): string => `<option value="${esc(o.value)}"${o.value === f.platform ? " selected" : ""}>${esc(placeText(lang, o.kind, o.key))} (${String(o.n)})</option>`;
  const groups: [string, BoardChoices["places"]][] = [
    [k.groups.track, c.places.filter((o) => o.kind === "track" || o.kind === "plain")],
    [k.groups.stop, c.places.filter((o) => o.kind === "stop")],
    [k.groups.stand, c.places.filter((o) => o.kind === "stand")],
  ];
  const used = groups.filter(([, os]) => os.length > 0);
  const options = used.length === 1 ? used[0]![1].map(option).join("") : used.map(([g, os]) => `<optgroup label="${esc(g)}">${os.map(option).join("")}</optgroup>`).join("");
  return c.places.length === 0 && f.platform === null ? "" : `<label>${esc(k.place)} <select name="platform"><option value="">${esc(words.every)}</option>${options}</select></label> `;
}

/** The note that the chosen place has no row of the chosen mode and was dropped. */
function droppedNoteHtml(lang: Lang, f: BoardFilter, c: BoardChoices): string {
  const { k, words } = filterCopy(lang);
  return (
    c.dropped === null || f.mode === null
      ? ""
      : `<p class="stpage__note" role="status">${esc(fill(k.dropped, { p: c.dropped.kind === null || c.dropped.key === null ? c.dropped.value : placeText(lang, c.dropped.kind, c.dropped.key), mode: words.modes[f.mode] }))}</p>`
  );
}

/** 4. the name box with its suggestions (the board's own names as links that apply the filter). */
function nameBoxHtml(lang: Lang, slug: string, f: BoardFilter, c: BoardChoices): string {
  const { l, k } = filterCopy(lang);
  const sugId = `${BOARD_ANCHOR}-names`;
  // its own id: a page's comboboxes are each named (the header's, the station search's, this one)
  const boxId = `${BOARD_ANCHOR}-to`;
  const opt = (name: string): string => `<li class="place-sug"><a class="place-opt" href="${esc(boardHref(lang, slug, { ...f, to: name }))}" rel="nofollow"><span class="place-opt__name" translate="no">${esc(name)}</span></a></li>`;
  return (
    `<label>${esc(f.side === "arr" ? k.from : l.filterTo)} <input class="sheet__input" id="${boxId}" name="to" type="search" maxlength="40" autocomplete="off" value="${f.to === null ? "" : esc(f.to)}"` +
    (c.names.length === 0
      ? `></label> `
      : ` role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="${sugId}"></label>` +
        `<div class="sheet__results" id="${sugId}" aria-live="polite" hidden><div class="place-suggest"><ul class="place-suggest__list" aria-label="${esc(f.side === "arr" ? k.suggestFrom : k.suggest)}">${c.names.map(opt).join("")}</ul></div></div> `)
  );
}

/** The frequent names as chips that apply the filter; "" with none. */
function destinationChips(lang: Lang, slug: string, f: BoardFilter, c: BoardChoices): string {
  const { k } = filterCopy(lang);
  return (
    c.destinations.length === 0
      ? ""
      : `<p class="chips stlive__dests"><span class="stlive__dests-label">${esc(f.side === "arr" ? k.suggestFrom : k.suggest)}:</span> ` +
        c.destinations.map((d) => `<a class="chip"${d.name === f.to ? ' aria-current="true"' : ""} href="${esc(boardHref(lang, slug, { ...f, to: d.name }))}" rel="nofollow"><span translate="no">${esc(d.name)}</span> <span class="stlive__n">${String(d.n)}</span></a>`).join(" ") +
        `</p>`
  );
}

/** 5. the time: now, in 30 min, in 1 h, or a clock time of the next day. */
function timeSelectHtml(lang: Lang, f: BoardFilter, now: Date): string {
  const { k } = filterCopy(lang);
  const at = f.time.kind === "at" ? f.time.hhmm : null;
  const clocks = clockChoices(now);
  if (at !== null && !clocks.includes(at)) clocks.unshift(at);
  return (
    `<label>${esc(k.time)} <select name="time">` +
    `<option value=""${f.time.kind === "now" ? " selected" : ""}>${esc(k.now)}</option>` +
    `<option value="30"${f.time.kind === "in" && f.time.min === 30 ? " selected" : ""}>${esc(k.in30)}</option>` +
    `<option value="60"${f.time.kind === "in" && f.time.min === 60 ? " selected" : ""}>${esc(k.in60)}</option>` +
    `<optgroup label="${esc(k.at)}">${clocks.map((x) => `<option value="${x}"${x === at ? " selected" : ""}>${x}</option>`).join("")}</optgroup>` +
    `</select></label> `
  );
}

/** 6. and 7. the two checkboxes, offered while they would keep a row (or are chosen). */
function checkSetHtml(lang: Lang, f: BoardFilter, c: BoardChoices): string {
  const { k } = filterCopy(lang);
  const check = (name: string, on: boolean, label: string, n: number | null): string =>
    !on && (n === null || n === 0) ? "" : `<label class="chip"><input type="checkbox" name="${name}" value="1"${on ? " checked" : ""}> ${counted(label, n ?? 0)}</label>`;
  const checks = check("issues", f.issues, k.issues, c.issues) + check("stepfree", f.stepFree, k.stepFree, c.stepFree);
  return checks === "" ? "" : `<p class="chips stlive__checks">${checks}</p>${f.stepFree ? `<p class="stpage__note">${esc(k.stepFreeNote)}</p>` : ""}`;
}

/**
 * The board's filter form (the main app's `filterForm`, #1092 items 1–7): no Apply button — every choice sends the form
 * at once through the page's refresh script, the name box on Enter; the submit is in `<noscript>`. Every option says
 * how many rows it keeps under the other choices; an option with none is not offered.
 */
export function boardFilterForm(lang: Lang, slug: string, f: BoardFilter, c: BoardChoices, now: Date): string {
  const { l, k } = filterCopy(lang);
  // 1. the side: the tabs over the two panels carry it; the form keeps the chosen one
  const sideSet = f.side === "arr" ? `<input type="hidden" name="side" value="arr">` : "";
  const modeSet = modeSetHtml(lang, f, c);
  const placeSel = placeSelectHtml(lang, f, c);
  const droppedNote = droppedNoteHtml(lang, f, c);
  const nameBox = nameBoxHtml(lang, slug, f, c);
  const chips = destinationChips(lang, slug, f, c);
  const timeSel = timeSelectHtml(lang, f, now);
  const checkSet = checkSetHtml(lang, f, c);
  return (
    `<form class="stlive__filter" method="get" action="${esc(stationPath(lang, slug))}#${BOARD_ANCHOR}">` +
    `<fieldset><legend>${esc(l.filterLegend)}</legend>` +
    sideSet +
    modeSet +
    placeSel +
    nameBox +
    timeSel +
    checkSet +
    (f.line === null ? "" : `<input type="hidden" name="line" value="${esc(f.line)}">`) +
    `<noscript><button type="submit">${esc(l.filterGo)}</button></noscript>` +
    (isFiltered(f) ? ` <a class="stlive__reset" href="${esc(boardHref(lang, slug, NO_FILTER))}">${esc(k.reset)}</a>` : "") +
    `</fieldset></form>` +
    droppedNote +
    chips
  );
}
