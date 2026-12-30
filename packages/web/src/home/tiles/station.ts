/** The tile of the main stations' punctuality. */
import { esc } from "@viafrei/design";
import type { Lang } from "../../site/pages.js";
import { stationPath } from "../../site/stations.js";
import { tt } from "../copy.js";
import type { NowMainStation, NowTiles } from "../germany-now.js";
import { rowWords, withheldWords } from "./area-words.js";
import { framed, gapNote, isRendered, quietTile, section, type Rendered } from "./frame.js";
import { stateOf } from "./part.js";
import type { RenderContext } from "../../shared/render-context.js";
import { nameLink, percent } from "./words.js";

/** What the answer holds: no station the timetable knows, no trip observed at any, or rows to show. */
export function stationsShown(stations: readonly NowMainStation[]): "unknown" | "none" | "rows" {
  if (stations.length > 0 && stations.every((x) => x.stopsKnown === 0)) return "unknown";
  return stations.every((x) => x.observed === 0 && x.untimed === 0) ? "none" : "rows";
}

function stationRow(lang: Lang, x: NowMainStation, windowMinutes: number): string {
  const name = `<span class="station__name">${nameLink(x.name, x.slug == null ? null : stationPath(lang, x.slug))}</span>`;
  if (x.withheld !== null) return `<li class="station station--none">${name} <span class="station__fig">${esc(withheldWords(lang, x))}</span></li>`;
  if (x.stopsKnown === 0) return `<li class="station station--none station--unknown">${name} <span class="station__fig">${esc(tt(lang, "station.notInTimetable"))}</span></li>`;
  if (x.observed === 0) return `<li class="station station--none">${name} <span class="station__fig">${esc(tt(lang, "tile.punctuality.noData", { m: windowMinutes }))}</span></li>`;
  return `<li class="station">${name} <span class="station__pct num">${esc(percent(x.sharePct))}</span><span class="station__fig">${esc(rowWords(lang, x))}</span></li>`;
}

export function stationTile(c: RenderContext, part: NowTiles["station"]): Rendered {
  const { lang } = c;
  const title = tt(lang, "station.heading");
  const f = framed("station", c, title, part);
  if (isRendered(f)) return f;
  const { stations, windowMinutes } = f.part.figures;
  const shown = stationsShown(stations);
  if (shown === "unknown") return quietTile("station", c, title, "unavailable", null);
  if (shown === "none") return section("station", c, { title, outcome: "empty", state: "empty", seen: f.seen, body: `<p class="tile__sub station__none">${esc(tt(lang, "station.none"))}</p>`, credits: f.credits, ...gapNote(lang, f.part) });
  const body = `<ul class="station__list">${stations.map((x) => stationRow(lang, x, windowMinutes)).join("")}</ul><p class="tile__sub station__rule">${esc(tt(lang, "station.rule"))}</p>`;
  return section("station", c, { title, outcome: "ok", state: stateOf("ok", f.seen.stale), seen: f.seen, body, credits: f.credits });
}
