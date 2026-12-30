/** The tile of the stations' lifts and escalators out of service. */
import { esc } from "@viafrei/design";
import { tt } from "../copy.js";
import { ownNotesHtml } from "../../shared/credit-lines.js";
import type { NowTiles } from "../germany-now.js";
import { framed, gapNote, isRendered, quietTile, section, type Rendered } from "./frame.js";
import { nowOf, stateOf } from "./part.js";
import type { RenderContext } from "../../shared/render-context.js";
import { berlinMoment, intl } from "../../shared/moments.js";

export function liftsTile(c: RenderContext, part: NowTiles["lifts"]): Rendered {
  const title = tt(c.lang, "facilities.heading");
  const f = framed("lifts", c, title, part);
  if (isRendered(f)) return f;
  const b = f.part.figures;
  if (b.total === 0) return quietTile("lifts", c, title, "empty", f.seen, gapNote(c.lang, f.part));
  const reported = f.seen.at === null ? "" : `<p class="tile__sub">${esc(tt(c.lang, "tile.lifts.asReported", { t: berlinMoment(c.lang, new Date(f.seen.at), nowOf(c)) }))}</p>`;
  const noWarranty = reported === "" ? "" : ownNotesHtml(c.lang, [{ html: esc(tt(c.lang, "tile.lifts.noWarranty")), german: tt("de", "tile.lifts.noWarranty") }]);
  return section("lifts", c, {
    title,
    outcome: "ok",
    state: stateOf("ok", f.seen.stale),
    seen: f.seen,
    figure: { value: intl(c.lang, b.outOfService), unit: tt(c.lang, "tile.lifts.unit") },
    body: `<p class="tile__sub">${esc(tt(c.lang, "tile.lifts.of", { total: intl(c.lang, b.total) }))}</p>` + reported + noWarranty,
    credits: f.credits,
  });
}
