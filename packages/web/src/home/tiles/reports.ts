/** The tile of the ranked reports: the first of them, the rest folded. */
import { esc } from "@viafrei/design";
import { tt } from "../copy.js";
import type { NowTiles } from "../germany-now.js";
import { framed, gapHtml, gapNote, isRendered, quietTile, section, type Rendered } from "./frame.js";
import { stateOf } from "./part.js";
import type { RenderContext } from "../../shared/render-context.js";
import { reportRow, rowNotes } from "./report-row.js";
import { REPORT_ROWS } from "./rules.js";

export function reportsTile(c: RenderContext, part: NowTiles["reports"]): Rendered {
  const title = tt(c.lang, "digest.heading");
  const f = framed("reports", c, title, part);
  if (isRendered(f)) return f;
  const items = f.part.figures.items;
  const gap = gapHtml(c.lang, f.part);
  // with a source missing, none held is no "nothing reported": the tile says why instead
  if (items.length === 0) return quietTile("reports", c, title, "empty", f.seen, gapNote(c.lang, f.part));
  const rows = items.map((i) => reportRow(c, i));
  const rest = rows.slice(REPORT_ROWS);
  const more =
    rest.length === 0
      ? ""
      : `<details class="disclosure disclosure--plain"><summary class="disclosure__summary">${esc(tt(c.lang, "tile.reports.more", { n: items.length }))}</summary>` +
        `<div class="disclosure__body"><ul class="reports">${rest.map((x) => x.html).join("")}</ul></div></details>`;
  const germanOnly = rowNotes(c.lang, rows, "tile-reports", title);
  const body = `<ul class="reports">${rows.slice(0, REPORT_ROWS).map((x) => x.html).join("")}</ul>` + more + germanOnly + gap;
  return section("reports", c, { title, outcome: "ok", state: stateOf("ok", f.seen.stale), seen: f.seen, body, credits: f.credits });
}
