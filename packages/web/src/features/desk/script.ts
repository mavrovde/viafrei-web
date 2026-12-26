/**
 * #1180: the desktop dashboard's one script (from 1024 px; a phone runs nothing of it). The page is a `.desk` grid —
 * its blocks in the left column in their DOM order, its map sticky in the right (`site.css`, "desktop"). This script
 * does three things there, and none below 1024 px:
 *
 *   1. **Collapse.** The sections named by the page's `fold` selector stand as their head, their count and their
 *      sources line, with one "alle N anzeigen" button (`aria-expanded`, `aria-controls`); the lists named by `cap` show
 *      their first rows (the rest carry `desk__cut`) and the same button. A section holding its own fold (a place's card,
 *      #1176) is closed by that native `<details>` instead (`data-desk="native"`), whose summary carries the FS3 line. What must be seen is never in either selector (a road's closures
 *      and jams, its DWD warnings, the fuel card, FS-2026-11-06: fuel never folds), and a credit line folds only WITH its
 *      data: the sources line of a folded section stays in view, the rest of its credits go with its rows. Without a
 *      script, or below 1024 px, every section stands whole, as before.
 *   2. **Row ↔ marker.** The map's marks are links to their rows (`a.map-link[href="#<row id>"]`, #1043), or (a
 *      station's stops) to the page the row's own link names; the link itself is the pairing, so no row id is exported
 *      in the map (rule M7). Hovering or focusing a row lights its
 *      marks (`is-hot`); hovering or focusing a mark lights its row; activating a mark opens the section that holds its
 *      row, scrolls to it and marks it (`is-hit`) until the next one.
 *   3. **The map follows.** The section in the middle of the window has its rows' marks lit softly (`is-near`).
 *
 * The map sticks under the site's sticky header: the script writes the header's height as `--desk-top` on the root
 * (a CSSOM property, which the page's CSP allows; the stylesheet's fallback is 7rem), again whenever the header's own
 * box changes (a `ResizeObserver`: the place bar opened). Below 1024 px it writes nothing and observes nothing, and
 * takes the property away when the window narrows. The height is never read while the script runs: the script runs
 * as the page is parsed, and a layout read there laid out the whole half-parsed page at once (the perf round of
 * 2026-12-02: a forced reflow of ~100 ms on the desktop home). The observer's first answer, after the browser's own
 * layout, carries the height (`borderBoxSize`); a browser without the observer reads it in the next frame.
 *
 * **The first paint is the stylesheet's, not this script's** (LCP 1, owner 2026-12-20): no block of the grid waits for it.
 * The home's heat strip is filled by its own small script right after "Deutschland jetzt" is parsed (`deskHeatScript`),
 * while the band waits unseen for it (the first row does not), and every fold and cap of a page stands closed from its first paint by the rules `deskFirstPaintCss` writes from the same configuration
 * (`site.css`, "desk first paint"), which hold only until the script's first run is over (`data-desk-on`). The
 * script then adds the buttons (each one's line already kept by those rules) and the pairing. The star and the ask box
 * it puts under a map are not shown on a desktop until they stand there (`site.css`): they enter the side column below
 * the map, where nothing stands under them, so nothing moves.
 *
 * It stores nothing and asks nothing. The fragment of a road page is swapped whole by the place island (`vf:main`):
 * the listeners sit on the `.desk` element, which is not swapped, and the collapse and the observer are run again. A
 * section the reader opened stays open across such a run when it carries an id of its own (it is remembered by that
 * id for the page's life); a section without one is a new element to the script and folds again.
 */
import { INLINE_SCRIPTS } from "../../lib/inline-scripts.js";
import type { DeskConfig } from "./pages.js";
import { FOLDS_JS } from "./script-folds.js";
import { MARKS_JS } from "./script-marks.js";
import { MOVES_JS } from "./script-moves.js";
import { RUN_JS } from "./script-run.js";

/** The script's readable source, one function of the page's configuration (minified into `src/generated/inline-scripts.json` as `desk`, #1064). */
export const DESK_JS = [FOLDS_JS, MOVES_JS, MARKS_JS, RUN_JS].join("\n");

/** The text a desk page carries: the minified function called with the page's configuration. */
export function deskScript(c: DeskConfig): string {
  return `(${INLINE_SCRIPTS.desk})(${JSON.stringify(c).replace(/</g, "\\u003c")});`;
}
