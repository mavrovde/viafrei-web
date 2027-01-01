/** The Land's motorway roadworks and closures of the next seven days. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { gapIn, isQuiet } from "../../blocks/quiet.js";
import { limitsUnsaidHtml } from "../../blocks/work-facts.js";
import { ownNotesHtml } from "../../shared/credit-lines.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { isObj, nonEmpty, objs } from "../../shared/json.js";
import { motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { entryHtml } from "../situation/entry.js";
import type { Situation } from "../situation/situation.js";
import { familiesOfSituation, sourcesOfSituation } from "../situation/sources.js";
import { landName } from "../../shared/lands.js";
import { cutNote, failedP, foot, link, noneP, subhead } from "./parts.js";
import type { ListRead } from "./read.js";
import { SHORT_TERM_PLANS, STATE_LIMITS } from "./rules.js";
import { byRoad } from "./situations.js";

const roadOf = (x: Situation): string => nonEmpty((x as { readonly road?: unknown }).road) ?? "";
const startOf = (x: Situation): number => Date.parse(x.validity.from);

/** The roadworks and closures that begin after now and within seven days, the earliest first; null when the answer lists none it could be read from. */
export function weekOf(r: BlockRead | null, now: Date): readonly Situation[] | null {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["situations"])) return null;
  const until = now.getTime() + STATE_LIMITS.weekDays * 86_400_000;
  return (objs(r.data["situations"]) as unknown as readonly Situation[])
    .filter((x) => (x.kind === "roadworks" || x.kind === "closure") && isObj(x.validity) && startOf(x) > now.getTime() && startOf(x) <= until)
    .sort((a, b) => startOf(a) - startOf(b) || byRoad(roadOf(a), roadOf(b)) || a.id.localeCompare(b.id));
}

/**
 * Every planned works of the week, the first five open, the rest in a fold; each the shared entry (its start in the
 * entry's own words); the short-term plans' note under a list that holds one. A read that failed says so; none says none.
 */
export function weekBlock(lang: Lang, code: string, r: ListRead | null, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  const head = subhead(t.weekHead);
  const works = weekOf(r, now);
  if (r === null || works === null) return head + failedP(t.sectionFailed);
  // a list not read to its end is not said to be empty
  if (works.length === 0 && r.cut === true && !gapIn(r)) return head + cutNote(lang, r);
  if (works.length === 0) return head + noneP(isQuiet(lang, { gap: gapIn(r) }) ? fillHtml(t.weekNone, { land: nameHtml(landName(lang, code)) }) : esc(BLOCKS_COPY[lang].gap.note));
  const rows = works.map((x) => {
    const road = roadOf(x);
    const shield = road === "" ? "" : `${link(motorwayPath(lang, road), road)} `;
    return `<li>${shield}${entryHtml(lang, { situation: x, sources: sourcesOfSituation(r.meta.attribution, x) }, now)}</li>`;
  });
  const list = (xs: readonly string[]): string => `<ul class="statepage__week">${xs.join("")}</ul>`;
  const rest = rows.slice(STATE_LIMITS.week);
  const fold = rest.length === 0 ? "" : `<details class="pcard__more statepage__more"><summary class="pcard__moresum">${esc(fill(BLOCKS_COPY[lang].mw.cards.showAll, { n: rows.length }))}</summary>${list(rest)}</details>`;
  const note = works.some((x) => x.sourceFamily === SHORT_TERM_PLANS) ? ownNotesHtml(lang, [{ html: esc(t.akd.note), german: BLOCKS_COPY.de.state.akd.note }]) : "";
  return head + list(rows.slice(0, STATE_LIMITS.week)) + fold + cutNote(lang, r) + limitsUnsaidHtml(lang, works) + note + foot(lang, r, new Set(works.flatMap(familiesOfSituation)));
}
