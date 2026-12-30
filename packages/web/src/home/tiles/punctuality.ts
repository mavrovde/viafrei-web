/** The punctuality tile: the lead Land's share, the cities and the Länder, each panel with its own credit lines. */
import { unsaidOf } from "../../lib/sources-line.js";
import { esc, tileFigure, tileHead } from "@viafrei/design";
import { landName, landPath } from "../../shared/lands.js";
import { pagedRows } from "../../lib/card-rows.js";
import { tileCredits } from "../../shared/credit-lines.js";
import type { Lang } from "../../site/pages.js";
import { placePath } from "../../site/places.js";
import { tt } from "../copy.js";
import type { NowArea, NowTiles } from "../germany-now.js";
import { rowWords, withheldWords } from "./area-words.js";
import { framed, gapNote, isRendered, pill, quietTile, sourceUrlsOf, stateNote, type Rendered } from "./frame.js";
import { nowOf, stateOf, type ShownPart } from "./part.js";
import type { RenderContext } from "../../shared/render-context.js";
import { barScale, rankedLands, silentLands, withheldLands } from "./punctuality-lands.js";
import { berlinClock, intl } from "../../shared/moments.js";
import { ageWords, nameLink, percent } from "./words.js";

type Shown = ShownPart<NonNullable<NowTiles["punctuality"]>>;
const TITLE_ID = "tile-punctuality-title";

function panel(cls: string, head: string, body: string, credits: string): string {
  return `<div class="tile__panel ${cls}">${head}${body}<footer class="tile__foot">${credits}</footer></div>`;
}

/** What the shares are taken over: when, the window, the trips counted, who reports. */
function liveWords(c: RenderContext, f: Shown): readonly string[] {
  const { lang } = c;
  const b = f.part.figures;
  return [
    ...(f.seen.at === null ? [] : [tt(lang, "tile.punctuality.updated", { t: berlinClock(lang, new Date(f.seen.at), nowOf(c)), age: ageWords(lang, f.seen) })]),
    tt(lang, "tile.punctuality.windowShort", { m: b.windowMinutes }),
    ...(b.trips === null ? [] : [tt(lang, "tile.punctuality.counted", { trips: intl(lang, b.trips), stops: intl(lang, b.stops) })]),
    tt(lang, "tile.punctuality.reporting", { n: b.reporting }),
    tt(lang, "tile.punctuality.feed"),
  ];
}

/** The lead Land's share. */
function headlinePanel(c: RenderContext, f: Shown, lead: NowArea, credits: string): string {
  const { lang } = c;
  const state = stateOf("ok", f.seen.stale);
  const live = liveWords(c, f).map((p) => `<span class="punctuality__live-item">${esc(p)}</span>`).join(" · ");
  return panel(
    "punctuality__headline",
    tileHead(TITLE_ID, esc(tt(lang, "tile.punctuality.title")), pill(lang, "ok", state, f.seen)) +
      tileFigure(esc(percent(lead.sharePct)), esc(tt(lang, "tile.punctuality.unit", { land: landName(lang, lead.code) }))) +
      stateNote(lang, "ok", state),
    `<div class="tile__body"><p class="tile__sub punctuality__live">${live}</p><p class="tile__sub">${esc(tt(lang, "tile.punctuality.window"))}</p></div>`,
    credits,
  );
}

const cityRow = (lang: Lang, a: NowArea): string =>
  `<li class="punctuality__city"><span class="punctuality__city-name">${nameLink(a.name ?? a.code, a.slug == null ? null : placePath(lang, a.slug))}</span> ` +
  `<span class="punctuality__city-pct num">${esc(percent(a.sharePct))}</span><span class="punctuality__city-fig">${esc(rowWords(lang, a))}</span></li>`;

function citiesPanel(lang: Lang, cities: readonly NowArea[], credits: string): string {
  const body =
    cities.length === 0
      ? `<p class="tile__sub punctuality__cities-none">${esc(tt(lang, "tile.punctuality.noCities"))}</p>`
      : `<ul class="punctuality__city-list">${cities.map((a) => cityRow(lang, a)).join("")}</ul><p class="tile__sub punctuality__cities-rule">${esc(tt(lang, "tile.punctuality.citiesRule"))}</p>`;
  return panel("punctuality__cities", `<h4 class="tile__title">${esc(tt(lang, "tile.punctuality.citiesHeading"))}</h4>`, `<div class="tile__body">${body}</div>`, credits);
}

const plainName = (lang: Lang, l: NowArea): string => `<span class="punctuality__land-name">${esc(landName(lang, l.code))}</span>`;
/** A ranked Land's name opens its Land page (owner 2026-12-18); the withheld and silent rows keep the plain name. */
function linkedName(lang: Lang, l: NowArea): string {
  // the first two digits of an AGS code are its Land
  const href = landPath(lang, l.code.slice(0, 2));
  return href === null ? plainName(lang, l) : `<a class="punctuality__land-name" href="${esc(href)}">${esc(landName(lang, l.code))}</a>`;
}

const rankedRow = (lang: Lang, l: NowArea, scale: number): string =>
  `<li class="punctuality__land">${linkedName(lang, l)}<span class="punctuality__land-pct num">${esc(percent(l.sharePct))}</span>` +
  `<meter class="punctuality__bar" min="0" max="${String(scale)}" value="${String(l.sharePct)}">${esc(percent(l.sharePct))}</meter>` +
  `<span class="punctuality__land-fig">${esc(rowWords(lang, l))}</span></li>`;

const withheldRow = (lang: Lang, l: NowArea): string =>
  `<li class="punctuality__land punctuality__land--withheld">${plainName(lang, l)}<span class="punctuality__land-none">${esc(withheldWords(lang, l))}</span></li>`;

/** One row for all Länder without a trip observed. */
const silentRow = (lang: Lang, lands: readonly NowArea[], windowMinutes: number): string =>
  `<li class="punctuality__land punctuality__land--none"><span class="punctuality__land-none">${esc(tt(lang, "tile.punctuality.noData", { m: windowMinutes }))}: ${lands.map((l) => plainName(lang, l)).join(", ")}</span></li>`;

function landsPanel(lang: Lang, b: Shown["part"]["figures"], ranked: readonly NowArea[], credits: string): string {
  const scale = barScale(ranked);
  const silent = silentLands(b.lands);
  const rows = [
    ...ranked.map((l) => rankedRow(lang, l, scale)),
    ...withheldLands(b.lands).map((l) => withheldRow(lang, l)),
    ...(silent.length === 0 ? [] : [silentRow(lang, silent, b.windowMinutes)]),
  ];
  return panel(
    "punctuality__lands-panel",
    `<h4 class="tile__title">${esc(tt(lang, "tile.punctuality.landsSummary"))}</h4>`,
    `<div class="tile__body"><p class="tile__sub">${esc(tt(lang, "tile.punctuality.landsRanked"))}</p>${pagedRows(lang, rows, '<ol class="punctuality__lands">')}` +
      `<p class="tile__sub punctuality__lands-note">${esc(tt(lang, "tile.punctuality.landsNote"))}</p></div>`,
    credits,
  );
}

export function punctualityTile(c: RenderContext, part: NowTiles["punctuality"]): Rendered {
  const { lang } = c;
  const title = tt(lang, "tile.punctuality.title");
  const f = framed("punctuality", c, title, part);
  if (isRendered(f)) return f;
  const b = f.part.figures;
  const ranked = rankedLands(b.lands);
  const lead = ranked[0];
  if (lead === undefined) return quietTile("punctuality", c, title, "empty", f.seen, gapNote(c.lang, f.part));
  const state = stateOf("ok", f.seen.stale);
  const places = f.credits.filter((a) => a.domain === "places");
  const feeds = f.credits.filter((a) => a.domain !== "places");
  const delfi = unsaidOf(feeds.length, tileCredits(c, feeds));
  // the cities stand by the source of their areas: without its credit line there is no cities panel
  const cities = places.length === 0 ? "" : citiesPanel(lang, b.cities, delfi + (b.cities.length === 0 ? "" : tileCredits(c, places)));
  const panels = headlinePanel(c, f, lead, delfi) + cities + landsPanel(lang, b, ranked, delfi);
  const html = `<section class="tile is-${state}" id="tile-punctuality" aria-labelledby="${TITLE_ID}"><div class="tile__panels">${panels}</div></section>`;
  return { html, credits: f.credits.map((a) => a.family), sourceUrls: sourceUrlsOf(f.credits), state, outcome: "ok" };
}
