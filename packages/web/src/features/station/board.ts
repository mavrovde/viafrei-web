/** The board card: the departures and the arrivals as two tabs over one table shape, with the form of the person's choices. */
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { isObj, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { type BoardChoices, boardChoicesOf } from "./board-choices.js";
import { type BoardFilter, boardStartOf, isFiltered, NO_FILTER } from "./board-filter.js";
import { boardFilterForm } from "./board-form.js";
import { boardFold, instantOf, nextOf } from "./board-more.js";
import { matchedOf, placeWords, type Side, sideWordsOf } from "./board-words.js";
import { card, footOf, headSign, leadP } from "./card-parts.js";
import { departuresOf } from "./departures.js";
import { departuresTable, modeChipsHtml } from "./departures-table.js";
import { BOARD_SHOWN } from "./rules.js";

/** The board's view: the station's slug (its address) and the person's choices; absent, the bare board without a form. */
type BoardView = { readonly slug: string; readonly filter: BoardFilter };

/** The minutes the board's window spans; the API's default hour when it names none. */
function windowMinutes(data: Record<string, unknown>): number {
  const w = isObj(data["window"]) ? data["window"] : {};
  const from = Date.parse(str(w["from"]) ?? "");
  const until = Date.parse(str(w["until"]) ?? "");
  return Number.isNaN(from) || Number.isNaN(until) || until <= from ? 60 : Math.round((until - from) / 60_000);
}
/**
 * 2026-12-15: the window's rows past the board's read, behind the pager's fold (`station-board-more.ts`): read on from
 * the last row's instant to the window's end when the person opens it. Null when the board has no address (no slug)
 * or its answer names no window end or no row instant: then the rest is counted as before.
 */
function boardRestFold(lang: Lang, side: Side, data: Readonly<Record<string, unknown>>, rows: readonly Readonly<Record<string, unknown>>[], f: BoardFilter, slug: string | null, label: string): string | null {
  const w = isObj(data["window"]) ? data["window"] : {};
  const until = typeof w["until"] === "string" ? instantOf(w["until"]) : null;
  const next = nextOf(rows);
  if (slug === null || until === null || next === null || next.after >= until) return null;
  return boardFold({ lang, station: slug, filter: { ...f, side }, after: next.after, skip: next.skip, until, steps: 1 }, side, label);
}

/** " · from 14:30" when the filter starts the board later than now; "" otherwise. */
function startsAtText(lang: Lang, f: BoardFilter, now: Date): string {
  const start = boardStartOf(f.time, now);
  return start === null ? "" : ` · ${fill(BLOCKS_COPY[lang].station.live.f.startsAt, { t: berlinWhen(lang, start, now) })}`;
}

/** The station's name its board answer carries (`station.name`); null when it carries none. */
const stationNameOf = (data: Record<string, unknown>): string | null => {
  const s = data["station"];
  return isObj(s) && typeof s["name"] === "string" && s["name"].trim() !== "" ? s["name"].trim() : null;
};

/**
 * The board's head line (#1083, prod 0.11.7's digest `boardCaption`), as the display on the platform carries it: the
 * side word ("Abfahrt" / "Ankunft"), the station's name (never translated) and the clock it was read at, "Stand 10:00".
 */
export function boardCaption(lang: Lang, word: string, at: Date, name: string | null, now: Date): string {
  const named = name === null ? "" : ` <span class="stlive__cap-name" translate="no">${esc(name)}</span>`;
  const time = `<time datetime="${at.toISOString()}">${esc(berlinWhen(lang, at, now))}</time>`;
  return `<span class="stlive__side-word">${esc(word)}</span>${named} <span class="stlive__stand">${esc(BLOCKS_COPY[lang].station.page.stand).replace("{t}", () => time)}</span>`;
}

/**
 * One side's panel body, the families its rows name (`null`: the read failed) and the answer's choices
 * (`BoardWindow.choices`; null when it holds none). Under a choice the panel counts what it keeps of the window
 * ("12 of 38") and says when nothing does; the mode chips over the rows are the form's once the answer has choices.
 */
function boardPanel(lang: Lang, side: Side, r: BlockRead | null, now: Date, f: BoardFilter = NO_FILTER, slug: string | null = null): { readonly html: string; readonly families: readonly unknown[] | null; readonly choices: BoardChoices | null } {
  const l = BLOCKS_COPY[lang].station.live;
  const sw = sideWordsOf(l, side);
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["departures"])) return { html: leadP(sw.error), families: null, choices: null };
  const choices = boardChoicesOf(r.data);
  const mine: BoardFilter = side === f.side ? f : { ...f, side, to: null };
  const filtered = choices !== null && isFiltered({ ...mine, side: "dep" });
  const rows = r.data["departures"].filter(isObj);
  // an arrival's row names where its trip comes from (`Departure.origin`): the board's "from" column
  const deps = departuresOf(side === "arr" ? rows.map((x) => ({ ...x, destination: x["origin"] ?? null })) : rows);
  const families = rows.flatMap((x) => [x["sourceFamily"], x["realtimeSource"]]);
  const matched = matchedOf(r.data, deps.length);
  if (deps.length === 0) {
    const none = filtered && choices.total > 0 ? l.filteredNone : fill(sw.none, { m: windowMinutes(r.data) });
    return { html: leadP(none) + staleHtml(lang, r, now), families, choices };
  }
  const more = matched - deps.length;
  const capId = `pcard-station-board-${side}-cap`;
  // #1091/#1175 (prod 0.11.7's digest `boardTable`): ten rows shown, the rest folded in the same table under one toggle
  const restId = `pcard-station-${side === "arr" ? "arrivals" : "board"}-rest`;
  // one count of the departures past those shown (0.11.7 read the whole window and folded all of them under one
  // "Weitere Abfahrten: n"): the board asks the API's most rows (`STATION_BOARD_ROWS`), so its fold holds the window's
  // rest and its summary counts exactly the rows folded; a window longer than even that answer names its rest after the table
  const folded = Math.max(0, deps.length - BOARD_SHOWN);
  const toggle = folded === 0 ? "" : `<details class="pcard__more pcard__more--rows"><summary class="pcard__moresum" aria-controls="${restId}">${esc(fill(sw.more, { n: folded }))}</summary></details>`;
  const html =
    leadP(fill(sw.lead, { t: berlinWhen(lang, atOf(r), now) }) + startsAtText(lang, f, now)) +
    (filtered ? `<p class="stlive__count" role="status">${esc(fill(l.filtered, { n: matched, total: choices.total }))}</p>` : "") +
    (choices === null ? modeChipsHtml(lang, sw.chipsId, deps) : "") +
    // the station's display (#1083, #1180; prod 0.11.7's digest board): a dark panel whose wide table scrolls inside it
    // its caption the display's head line (#1083): the side word, the station's name and the Stand, naming the region
    `<div class="stpage__scroll stlive__display" tabindex="0" role="region" aria-labelledby="${capId}">${departuresTable(lang, deps, now, sw.col, { tableClass: "stpage__table pcard__board stlive__board", caption: { id: capId, html: boardCaption(lang, side === "arr" ? l.arrivalsTitle : l.boardTitle, atOf(r), stationNameOf(r.data), now) }, place: (d) => placeWords(lang, choices, d), fold: { shown: BOARD_SHOWN, id: restId }, signed: true })}</div>` +
    toggle +
    (more > 0 ? (boardRestFold(lang, side, r.data, rows, mine, slug, fill(sw.more, { n: more })) ?? `<p class="pcard__note">${esc(fill(sw.more, { n: more }))}</p>`) : "") +
    staleHtml(lang, r, now);
  return { html, families, choices };
}

/**
 * The board (`listStationDepartures`), the main app's card since #1147: the departures and the arrivals
 * (`direction=arrivals`) as two tabs over one table shape, the tab list hidden until the page's script shows it, both
 * panels standing under their headings without one. Each panel judges its own read: a failed side says so, the other
 * stands. The credit lines are the families either side's rows name.
 */
export function boardCard(lang: Lang, r: BlockRead | null, now: Date, arrivals: BlockRead | null = null, view: BoardView | null = null): string {
  const l = BLOCKS_COPY[lang].station.live;
  const f = view?.filter ?? NO_FILTER;
  const dep = boardPanel(lang, "dep", r, now, f, view?.slug ?? null);
  const arrPanel = boardPanel(lang, "arr", arrivals, now, f, view?.slug ?? null);
  const id = "pcard-station-board";
  const word = (sd: Side): string => esc(sd === "arr" ? l.arrivalsTitle : l.boardTitle);
  const tab = (sd: Side): string =>
    `<button type="button" role="tab" class="chip stlive__tab" id="${id}-tab-${sd}" aria-controls="${id}-${sd}" aria-selected="${String(sd === f.side)}" tabindex="${sd === f.side ? "0" : "-1"}">${word(sd)}</button>`;
  const pane = (sd: Side, html: string): string => `<div class="stlive__panel" role="tabpanel" id="${id}-${sd}" aria-labelledby="${id}-tab-${sd}" tabindex="0"><h3 class="stlive__panelh">${word(sd)}</h3>${html}</div>`;
  // the form over the tabs, written from the chosen side's choices (the API filtered and counted them)
  const chosen = f.side === "arr" ? arrPanel.choices : dep.choices;
  const form = view === null || chosen === null ? "" : boardFilterForm(lang, view.slug, f, chosen, now);
  const body = form + `<div class="chips stlive__tabs" role="tablist" aria-label="${esc(l.side)}" hidden>${tab("dep")}${tab("arr")}</div>${pane("dep", dep.html)}${pane("arr", arrPanel.html)}`;
  const foot = [r === null || dep.families === null ? "" : footOf(lang, r, dep.families), arrivals === null || arrPanel.families === null ? "" : footOf(lang, arrivals, arrPanel.families)];
  // the card is titled by the chosen side (prod 0.11.7's digest `boardCard`): "Ankunft" over the arrivals
  const shown = (f.side === "arr" ? arrivals : r) ?? r ?? arrivals;
  return card(lang, "board", f.side === "arr" ? l.arrivalsTitle : l.boardTitle, body, foot[0] === foot[1] ? foot[0] ?? "" : foot.join(""), false, shown === null ? "" : headSign(lang, shown, now));
}
