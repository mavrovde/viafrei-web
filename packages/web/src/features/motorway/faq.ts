/** The road's questions (`mw-faq-h`), answered from the road-wide counts and the junctions the reports are placed on. */
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill, plural } from "../../blocks/copy.js";
import { isQuiet } from "../../blocks/quiet.js";
import { junctionLinkHtml, wholeJunction } from "../../blocks/junction-name.js";
import type { RoadJunction } from "../../blocks/motorway-first.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import type { Heard } from "./heard.js";
import { bareName, exitHref, type PlacedReport, type RoadCounts } from "./junctions.js";

/** At most this many junctions named per answer, in road order (today's page's `FAQ_JUNCTIONS_MAX`). */
const FAQ_JUNCTIONS_MAX = 3;

/** The junctions of `junctions` a report of `card` is placed on, in road order, each once. */
function junctionsOf(junctions: readonly RoadJunction[], reports: readonly PlacedReport[], card: PlacedReport["card"]): RoadJunction[] {
  const names = new Set(reports.filter((r) => r.card === card).flatMap((r) => [r.s.position?.junctionFrom ?? null, r.s.position?.junctionTo ?? null]).filter((n): n is string => n !== null).map(bareName));
  return junctions.filter((j) => names.has(bareName(j.name)));
}

/**
 * "Is the A7 closed?", "Where are roadworks on the A7?", "Is there a jam on the A7?" (today's page's `motorwayFaqHtml`),
 * each answered from this read with its Stand, the junctions it names each a link to that exit's page. Only over a
 * fresh read: an old answer has no questions, never a "no" that was not read. The bare road's page only.
 */
export function faqHtml(lang: Lang, road: string, counts: RoadCounts, junctions: readonly RoadJunction[] | null, reports: readonly PlacedReport[], cond: BlockRead, heard: Pick<Heard, "gap" | "reports">, now: Date): string {
  if (cond.stale) return "";
  const c = BLOCKS_COPY[lang].mw.faq;
  const n = BLOCKS_COPY[lang].mw.page.n;
  const stand = fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, atOf(cond), now) });
  const qs = [
    { card: "closures", count: counts.closures, q: c.closedQ, yes: c.closedYes, no: c.closedNo, word: n.closures },
    { card: "roadworks", count: counts.roadworks, q: c.worksQ, yes: c.worksYes, no: c.worksNo, word: n.roadworks },
    { card: "jams", count: counts.jams, q: c.jamQ, yes: c.jamYes, no: c.jamNo, word: n.jams },
  ] as const;
  const items = qs.map((x) => {
    const dt = `<dt>${esc(fill(x.q, { road }))}</dt>`;
    // the messages of the police and the Länder count where the operator reports none
    const count = x.count === 0 ? heard.reports[x.card] : x.count;
    if (count === 0) return `${dt}<dd>${isQuiet(lang, heard) ? fillHtml(x.no, { road: nameHtml(road) }, { stand }) : esc(BLOCKS_COPY[lang].gap.note)}</dd>`;
    const at = junctionsOf(junctions ?? [], reports, x.card)
      .slice(0, FAQ_JUNCTIONS_MAX)
      .map((j) => junctionLinkHtml(lang, wholeJunction(j), exitHref(lang, road, j)));
    const where = at.length === 0 ? "" : ` ${fillHtml(c.at, { list: at.join(", ") })}`;
    return `${dt}<dd>${fillHtml(x.yes, { road: nameHtml(road) }, { stand, counts: plural(lang, x.word, count) })}${where}</dd>`;
  });
  return `<section class="motorway-faq" aria-labelledby="mw-faq-h"><h2 class="motorway__h2" id="mw-faq-h">${fillHtml(c.head, { road: nameHtml(road) })}</h2><dl>${items.join("")}</dl></section>`;
}
