/** The places tiles: charging, lorry parking and car parks, each source with its own count and credit line. */
import { esc } from "@viafrei/design";
import { sourceNameOf } from "../../blocks/common.js";
import { pagedRows } from "../../lib/card-rows.js";
import { creditedRows } from "../../shared/credit-lines.js";
import type { Lang } from "../../site/pages.js";
import { tt, type TileKey } from "../copy.js";
import type { NowSourceCount, NowTiles } from "../germany-now.js";
import type { Attribution } from "../../shared/answer-meta.js";
import { nameHtml } from "../../shared/html.js";
import { framed, isRendered, quietTile, section, uncredited, type Rendered } from "./frame.js";
import { aged, attributionsOf } from "./part.js";
import type { RenderContext } from "../../shared/render-context.js";
import { TILE_SOURCE_ROWS } from "./rules.js";
import { intl } from "../../shared/moments.js";
import { ageWords } from "./words.js";

const PLACES = {
  charging: { title: "places.charging", unit: "tile.charging.unit", sites: "tile.charging.sites" },
  lorry: { title: "places.parking", unit: "tile.lorry.unit", sites: "tile.lorry.sites" },
  carparks: { title: "places.carparks", unit: "tile.carparks.unit", sites: "tile.carparks.sites" },
} as const satisfies Record<string, { readonly title: TileKey; readonly unit: TileKey; readonly sites: TileKey }>;
type PlaceWords = (typeof PLACES)[keyof typeof PLACES];

/** What a source counts: its units where it states them, else its sites. */
const countOf = (e: NowSourceCount): number => e.units ?? e.sites;

/** The sources of a places tile, most first. */
type RankedSources = {
  /** The first one, whose figure the tile shows. */
  readonly lead: NowSourceCount;
  /** The rows shown: the first ones and every stale one. */
  readonly shown: readonly NowSourceCount[];
  readonly total: number;
  readonly hidden: number;
  readonly stuck: number;
  /** The tile is no longer fresh: its lead is not, or most of its sources are not. */
  readonly stale: boolean;
};

/** The sources in their order, their ages grown by the time the answer was held; null without one. */
export function rankSources(counts: readonly NowSourceCount[], heldS: number): RankedSources | null {
  const rows = counts.map((e) => ({ ...e, seen: aged(e.seen, heldS) })).sort((a, b) => countOf(b) - countOf(a) || a.sourceFamily.localeCompare(b.sourceFamily, "en"));
  const lead = rows[0];
  if (lead === undefined) return null;
  const stuck = rows.filter((e) => e.seen.stale).length;
  const shown = rows.filter((e, i) => i < TILE_SOURCE_ROWS || e.seen.stale);
  return { lead, shown, total: rows.length, hidden: rows.length - shown.length, stuck, stale: lead.seen.stale || stuck * 2 > rows.length };
}

const unitWords = (lang: Lang, k: PlaceWords, e: NowSourceCount): string => tt(lang, e.units === null ? k.sites : k.unit);

function sourceRow(lang: Lang, k: PlaceWords, e: NowSourceCount, whose: string, credit: string): string {
  const staleWords = e.seen.stale ? ` · ${esc(tt(lang, "tile.stale"))}` : "";
  return (
    `<li class="srcrow${e.seen.stale ? " srcrow--stale" : ""}">` +
    `<p class="srcrow__fig">${nameHtml(whose)}: <span class="num">${esc(intl(lang, countOf(e)))}</span> ${esc(unitWords(lang, k, e))}` +
    `<span class="srcrow__age"> · ${esc(ageWords(lang, e.seen))}${staleWords}</span></p>` +
    credit +
    `</li>`
  );
}

/** That the figure is the lead source's, of how many, and how many of them stand still. */
function leadWords(lang: Lang, r: RankedSources): string {
  const lead = r.hidden > 0 ? tt(lang, "tile.leadSourceSome", { n: r.total, k: r.shown.length }) : tt(lang, "tile.leadSource", { n: r.total });
  return r.stuck > 0 ? `${lead} · ${tt(lang, "tile.sourcesStuck", { fresh: intl(lang, r.total - r.stuck), stuck: intl(lang, r.stuck) })}` : lead;
}

/**
 * A places tile: the lead source's figure, never a sum (two sources can count the same sites), and one row per source,
 * each with its own credit line. A tile whose every source publishes states only is not shown (null): nothing it has
 * may stand as a figure.
 */
export function placesTile(c: RenderContext, id: keyof typeof PLACES, part: NowTiles["charging"]): Rendered | null {
  const { lang } = c;
  const k = PLACES[id];
  const title = tt(lang, k.title);
  const f = framed(id, c, title, part);
  if (isRendered(f)) return f;
  const { counts } = f.part.figures;
  const ranked = rankSources(counts, c.heldS);
  if (ranked === null) return quietTile(id, c, title, "empty", f.seen);
  if (counts.every((e) => e.statusOnly)) return null;
  const byFamily = attributionsOf(c, counts.map((e) => e.sourceFamily));
  if (byFamily === null) return uncredited(quietTile(id, c, title, "unavailable", null));
  const { lead, shown, hidden } = ranked;
  const creditOf = (e: NowSourceCount): Attribution => byFamily.find((a) => a.family === e.sourceFamily)!;
  const credits = shown.map(creditOf);
  const more = hidden > 0 ? `<p class="tile__sub">${esc(tt(lang, "tile.moreSources", { n: intl(lang, hidden) }))}</p>` : "";
  return section(id, c, {
    title,
    outcome: "ok",
    state: ranked.stale ? "stale" : "ok",
    seen: lead.seen,
    figure: { value: intl(lang, countOf(lead)), unit: `${unitWords(lang, k, lead)} · ${leadWords(lang, ranked)}` },
    body: "",
    credits,
    creditHtml: creditedRows(c, credits, (line) => pagedRows(lang, shown.map((e) => sourceRow(lang, k, e, sourceNameOf(creditOf(e)), line(creditOf(e)))), '<ul class="srcrows">') + more),
  });
}
