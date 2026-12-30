/** The tile of the jams near the ten largest cities. */
import { esc } from "@viafrei/design";
import { isQuiet } from "../../blocks/quiet.js";
import { pagedRows } from "../../lib/card-rows.js";
import type { Lang } from "../../site/pages.js";
import { tt } from "../copy.js";
import type { NowTiles } from "../germany-now.js";
import { framed, gapHtml, gapNote, isRendered, quietTile, section, type Rendered } from "./frame.js";
import { cityName, cityPath, jamRow, shownJams } from "./jam-row.js";
import { stateOf } from "./part.js";
import type { RenderContext } from "../../shared/render-context.js";
import { rowNotes } from "./report-row.js";
import { intl } from "../../shared/moments.js";

type CityCount = NonNullable<NonNullable<NowTiles["jams"]>["figures"]>["cities"][number];
/** The cities, most jams first; equal ones in the answer's order. */
export const rankedCities = (cities: readonly CityCount[]): readonly CityCount[] => [...cities].sort((x, y) => y.count - x.count);

const cityRow = (lang: Lang, x: CityCount): string =>
  `<li class="jams__city${x.count === 0 ? " jams__city--none" : ""}"><span class="jams__city-name" translate="no"><a href="${esc(cityPath(lang, x.key))}">${esc(cityName(lang, x.key))}</a></span> <span class="jams__city-n num">${esc(intl(lang, x.count))}</span></li>`;

const heading = (words: string): string => `<h4 class="tile__title jams__heading">${esc(words)}</h4>`;

export function jamsTile(c: RenderContext, part: NowTiles["jams"]): Rendered {
  const { lang } = c;
  const title = tt(lang, "jams.heading");
  const f = framed("jams", c, title, part);
  if (isRendered(f)) return f;
  const b = f.part.figures;
  if (!b.current) return quietTile("jams", c, title, "unavailable", null, { body: `<p class="tile__sub jams__not-current">${esc(tt(lang, "jams.notCurrent"))}</p>` });
  const rule = `<p class="tile__sub jams__rule">${esc(tt(lang, "jams.rule", { km: b.radiusKm }))}</p>`;
  const gap = gapHtml(lang, f.part);
  if (b.cities.every((x) => x.count === 0)) {
    // with a source missing, none held is no "no jam": the tile's note says why instead
    const none = isQuiet(lang, { gap: gap !== "" }) ? `<p class="tile__sub jams__none">${esc(tt(lang, "jams.none"))}</p>` : "";
    return section("jams", c, { title, outcome: "empty", state: "empty", seen: f.seen, body: none + rule, credits: f.credits, ...gapNote(lang, f.part) });
  }
  const cities = heading(tt(lang, "jams.perCity")) + pagedRows(lang, rankedCities(b.cities).map((x) => cityRow(lang, x)), '<ul class="jams__cities">');
  const rows = shownJams(c, b.longest).map((j) => jamRow(c, j));
  const longest = rows.length === 0 ? "" : `${heading(tt(lang, "jams.longest"))}<ul class="reports">${rows.map((x) => x.html).join("")}</ul>${rowNotes(lang, rows, "tile-jams", title)}`;
  return section("jams", c, { title, outcome: "ok", state: stateOf("ok", f.seen.stale), seen: f.seen, body: cities + longest + gap + rule, credits: f.credits });
}
