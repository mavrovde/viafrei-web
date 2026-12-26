/**
 * The form of a board's choices, written from the answer's own counts: an option that keeps no row is not offered.
 * Without them no form is written: a form whose choices the answer cannot keep would claim what the board does not do.
 */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { dateTimeFormat } from "../../lib/intl-formats.js";
import type { Lang } from "../../site/pages.js";
import { stationPath } from "../../site/stations.js";
import type { BoardChoices, PlaceKind } from "./board-choices.js";
import { BOARD_ANCHOR, type BoardFilter, boardHref, isFiltered, NO_FILTER } from "./board-filter.js";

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
