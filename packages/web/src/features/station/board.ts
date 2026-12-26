/** The board card: the departures and the arrivals as two tabs over one table shape, with the form of the person's choices. */
import { esc } from "@viafrei/design";
import { berlinWhen, type BlockRead, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import type { Lang } from "../../site/pages.js";
import { type BoardFilter, boardStartOf, NO_FILTER } from "./board-filter.js";
import { boardFilterForm } from "./board-form.js";
import { boardFold } from "./board-more.js";
import { filterOfSide, type SideView, sideViewOf } from "./board-view.js";
import { placeWords, type Side, sideWordsOf } from "./board-words.js";
import { card, footOf, headSign, leadP } from "./card-parts.js";
import { departuresTable, modeChipsHtml } from "./departures-table.js";
import { BOARD_SHOWN } from "./rules.js";

/** What the board is written for: the station's slug (its address) and the person's choices; absent, the bare board without a form. */
type BoardAsk = { readonly slug: string; readonly filter: BoardFilter };

/**
 * 2026-12-15: the window's rows past the board's read, behind the pager's fold (`board-more.ts`): read on from the last
 * row's instant to the window's end when the person opens it. Without an address (no slug) or a place to read on from
 * the rest is only counted.
 */
function boardRestHtml(lang: Lang, side: Side, rest: SideView["rest"], f: BoardFilter, slug: string | null): string {
  if (rest.n <= 0) return "";
  const label = fill(sideWordsOf(BLOCKS_COPY[lang].station.live, side).more, { n: rest.n });
  if (slug === null || rest.from === null) return `<p class="pcard__note">${esc(label)}</p>`;
  return boardFold({ lang, station: slug, filter: filterOfSide(side, f), ...rest.from, steps: 1 }, side, label);
}

/** " · from 14:30" when the filter starts the board later than now; "" otherwise. */
function startsAtText(lang: Lang, f: BoardFilter, now: Date): string {
  const start = boardStartOf(f.time, now);
  return start === null ? "" : ` · ${fill(BLOCKS_COPY[lang].station.live.f.startsAt, { t: berlinWhen(lang, start, now) })}`;
}

/**
 * The board's head line (#1083, prod 0.11.7's digest `boardCaption`), as the display on the platform carries it: the
 * side word ("Abfahrt" / "Ankunft"), the station's name (never translated) and the clock it was read at, "Stand 10:00".
 */
export function boardCaption(lang: Lang, word: string, at: Date, name: string | null, now: Date): string {
  const named = name === null ? "" : ` <span class="stlive__cap-name" translate="no">${esc(name)}</span>`;
  const time = `<time datetime="${at.toISOString()}">${esc(berlinWhen(lang, at, now))}</time>`;
  return `<span class="stlive__side-word">${esc(word)}</span>${named} <span class="stlive__stand">${esc(BLOCKS_COPY[lang].station.page.stand).replace("{t}", () => time)}</span>`;
}

/** The station's display (#1083, #1180): a dark panel whose wide table scrolls inside it, its caption (`boardCaption`) naming the region; past ten rows the rest folded in the same table. */
function displayHtml(lang: Lang, side: Side, v: SideView, now: Date, restId: string): string {
  const l = BLOCKS_COPY[lang].station.live;
  const id = `pcard-station-board-${side}-cap`;
  const caption = { id, html: boardCaption(lang, side === "arr" ? l.arrivalsTitle : l.boardTitle, v.readAt, v.station, now) };
  const table = departuresTable(lang, v.departures, now, sideWordsOf(l, side).col, { tableClass: "stpage__table pcard__board stlive__board", caption, place: (d) => placeWords(lang, v.choices, d), fold: { shown: BOARD_SHOWN, id: restId }, signed: true });
  return `<div class="stpage__scroll stlive__display" tabindex="0" role="region" aria-labelledby="${id}">${table}</div>`;
}

/**
 * One side's panel body. Under a choice the panel counts what it keeps of the window ("12 of 38") and says when
 * nothing does; the mode chips over the rows are the form's once the answer has choices.
 */
function panelHtml(lang: Lang, side: Side, v: SideView | null, now: Date, f: BoardFilter, slug: string | null): string {
  const l = BLOCKS_COPY[lang].station.live;
  const sw = sideWordsOf(l, side);
  if (v === null) return leadP(sw.error);
  if (v.departures.length === 0) return leadP(v.kept !== null && v.kept.total > 0 ? l.filteredNone : fill(sw.none, { m: v.minutes }));
  // #1091/#1175 (prod 0.11.7's digest `boardTable`): ten rows shown, the rest folded in the same table under one toggle
  const restId = `pcard-station-${side === "arr" ? "arrivals" : "board"}-rest`;
  const toggle = v.folded === 0 ? "" : `<details class="pcard__more pcard__more--rows"><summary class="pcard__moresum" aria-controls="${restId}">${esc(fill(sw.more, { n: v.folded }))}</summary></details>`;
  return (
    leadP(fill(sw.lead, { t: berlinWhen(lang, v.readAt, now) }) + startsAtText(lang, f, now)) +
    (v.kept === null ? "" : `<p class="stlive__count" role="status">${esc(fill(l.filtered, v.kept))}</p>`) +
    (v.choices === null ? modeChipsHtml(lang, sw.chipsId, v.departures) : "") +
    displayHtml(lang, side, v, now, restId) +
    toggle +
    boardRestHtml(lang, side, v.rest, f, slug)
  );
}

/**
 * The board (`listStationDepartures`), the main app's card since #1147: the departures and the arrivals
 * (`direction=arrivals`) as two tabs over one table shape, the tab list hidden until the page's script shows it, both
 * panels standing under their headings without one. Each panel judges its own read: a failed side says so, the other
 * stands. The credit lines are the families either side's rows name.
 */
export function boardCard(lang: Lang, r: BlockRead | null, now: Date, arrivals: BlockRead | null = null, ask: BoardAsk | null = null): string {
  const l = BLOCKS_COPY[lang].station.live;
  const f = ask?.filter ?? NO_FILTER;
  const reads = { dep: r, arr: arrivals };
  const views = { dep: sideViewOf("dep", r, f), arr: sideViewOf("arr", arrivals, f) };
  const id = "pcard-station-board";
  const title = (sd: Side): string => (sd === "arr" ? l.arrivalsTitle : l.boardTitle);
  const tab = (sd: Side): string =>
    `<button type="button" role="tab" class="chip stlive__tab" id="${id}-tab-${sd}" aria-controls="${id}-${sd}" aria-selected="${String(sd === f.side)}" tabindex="${sd === f.side ? "0" : "-1"}">${esc(title(sd))}</button>`;
  const pane = (sd: Side): string => {
    const read = reads[sd];
    const html = panelHtml(lang, sd, views[sd], now, f, ask?.slug ?? null) + (read === null || views[sd] === null ? "" : staleHtml(lang, read, now));
    return `<div class="stlive__panel" role="tabpanel" id="${id}-${sd}" aria-labelledby="${id}-tab-${sd}" tabindex="0"><h3 class="stlive__panelh">${esc(title(sd))}</h3>${html}</div>`;
  };
  // the form over the tabs, written from the chosen side's choices (the API filtered and counted them)
  const chosen = views[f.side]?.choices ?? null;
  const form = ask === null || chosen === null ? "" : boardFilterForm(lang, ask.slug, f, chosen, now);
  const body = form + `<div class="chips stlive__tabs" role="tablist" aria-label="${esc(l.side)}" hidden>${tab("dep")}${tab("arr")}</div>${pane("dep")}${pane("arr")}`;
  const foot = (sd: Side): string => {
    const read = reads[sd];
    const families = views[sd]?.families ?? null;
    return read === null || families === null ? "" : footOf(lang, read, families);
  };
  // the card is titled by the chosen side (prod 0.11.7's digest `boardCard`): "Ankunft" over the arrivals
  const shown = reads[f.side] ?? r ?? arrivals;
  return card(lang, "board", title(f.side), body, [...new Set([foot("dep"), foot("arr")])].join(""), false, shown === null ? "" : headSign(lang, shown, now));
}
