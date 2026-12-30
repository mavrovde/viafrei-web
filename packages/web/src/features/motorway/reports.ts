/** The cards of what is reported now: closures, jams, roadworks and warnings, then the planned closures. */
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead, instant, lacksSources } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { isQuiet, NO_REPORTS, reportsText, saidOr } from "../../blocks/quiet.js";
import { mapPart } from "../../blocks/map-app.js";
import { CUT_CARD_CLASS, wholeListLink } from "../../blocks/motorway-card-pager.js";
import { cardHtml, freshHtml, listHtml } from "../../blocks/motorway-card.js";
import { jamHtml, jamsOf } from "../../blocks/motorway-jam.js";
import { conditionStrategies, strategiesHtml, strategyCredits } from "../../blocks/motorway-strategies.js";
import { eventAlong, type PageYou, youListHtml } from "../../blocks/motorway-you.js";
import { limitsUnsaidHtml } from "../../blocks/work-facts.js";
import { MOTORWAY_STAND_FAMILY } from "../../shared/answer-meta.js";
import { creditLinesFor } from "../../shared/answer-credits.js";
import { withoutUnowned } from "../../shared/credit-lines.js";
import { nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { entryHtml, footnoteHtml } from "../situation/entry.js";
import { familiesOfSituation, sourcesOfSituation } from "../situation/sources.js";
import { staleOf } from "./card-parts.js";
import { CARD_ORDER, type Conditions, countsOf, type RoadStatusItem } from "./conditions.js";
import type { SwitchedBlock } from "./detours.js";
import type { Heard } from "./heard.js";
import type { PlacedReport, RoadCounts } from "./junctions.js";
import { isPlannedClosure, plannedSituation } from "./planned.js";

/** The exit page of a junction a report names (its name and register number), or null when the road lists none of that name. */
export type JunctionHref = (name: string, no: string | null | undefined) => string | null;

/**
 * The live cards: closures, jams, roadworks, warnings, each row the shared entry. As on today's page the closures, the
 * jams and the roadworks always stand, an empty one saying "none" (it folds into the quiet line), and a road-wide count
 * beyond the rows listed is said ("and N more"); the further warnings only when there are any.
 */
function situationCards(lang: Lang, placed: readonly PlacedReport[], counts: RoadCounts & { readonly warnings: number }, r: BlockRead & { readonly more?: boolean }, heard: Pick<Heard, "gap" | "reports">, now: Date, junctionHref: JunctionHref = () => null, you: PageYou | null = null): { readonly cards: string[]; readonly foot: string } {
  const c = BLOCKS_COPY[lang].mw;
  const fresh = freshHtml(lang, r, now, MOTORWAY_STAND_FAMILY);
  const at = atOf(r);
  const jams = jamsOf(r.data);
  const { gap } = heard;
  const out: string[] = [];
  let unplaced = 0;
  // a note no source of the answer carries stands once, with the page's sources
  const own = { ...r, meta: withoutUnowned(r.meta) };
  for (const kind of CARD_ORDER) {
    // a card counts the rows it lists (prod 2026-12-15: a stretch's or a position's rows under the whole road's count
    // said "1 entry", listed none and sent the rest to the AI assistant): the site answers in full, never "and N more"
    const rows = placed.filter((x) => x.card === kind);
    // the page's one read cut the list (web 0.12.11, `more`): a card that lists rows, or whose kind the road-wide count
    // holds past them, counts the rows it lists and links its whole list (`?<card>=99`), never "none" for a kind whose
    // rows may stand past the read; a kind the road-wide count holds none of stays "none", as on web 0.12.8
    const cutHere = r.more === true && (rows.length > 0 || counts[kind] > 0);
    const cut = cutHere ? { cls: CUT_CARD_CLASS } : {};
    const all = cutHere ? wholeListLink(lang, kind) : "";
    if (rows.length === 0) {
      if (cutHere) out.push(cardHtml(lang, kind, c.cards.kind[kind], null, fresh, all, cut));
      // a source did not answer: no kind is said to have none, and the first card says why
      else if (gap && kind === "closures") out.push(cardHtml(lang, kind, c.cards.kind[kind], null, fresh, `<p class="motorway__none">${esc(BLOCKS_COPY[lang].gap.note)}</p>`));
      // the messages' card lists one: it is not said here that there is none
      else if (kind !== "warnings" && isQuiet(lang, { gap, others: reportsText(lang, { ...NO_REPORTS, [kind]: heard.reports[kind] }) })) out.push(cardHtml(lang, kind, c.cards.kind[kind], 0, fresh, `<p class="motorway__none">${esc(c.page.noneHere)}</p>`));
      continue;
    }
    const items = rows.map(({ s, anchor }) => {
      if (s.location === null) unplaced += 1;
      return `<li id="${anchor}">${entryHtml(lang, { situation: s, sources: sourcesOfSituation(r.meta.attribution, s), junctionHref, tail: kind === "jams" ? jamHtml(lang, jams.get(s.id), at) : "" }, at)}</li>`;
    });
    // D13: on a page rendered for a position every list stands in the travel order around it, the divider between
    const list = you === null ? listHtml(items) : youListHtml(lang, you, items.map((li, k) => ({ li, d: eventAlong(you, rows[k]!.s.id, rows[k]!.s.location) })));
    const families = new Set(rows.flatMap(({ s }) => familiesOfSituation(s)));
    out.push(cardHtml(lang, kind, c.cards.kind[kind], rows.length, fresh, list + all + limitsUnsaidHtml(lang, rows.map((x) => x.s)) + staleOf(lang, r, families) + creditLinesFor(lang, own, families), cut));
  }
  return { cards: out, foot: footnoteHtml(lang, unplaced) };
}

/**
 * A planned closure's lead: the publisher's title, or, for an item without one, the kind's word ("Sperrung"). The
 * main app keeps such an item and names it by its kind (its title read as empty: no stretch, no words), so it is
 * listed here too, never dropped and never an empty row.
 */
export function plannedWhat(lang: Lang, x: RoadStatusItem): string {
  if (x.title !== null && x.title.trim() !== "") return nameHtml(x.title);
  return esc(isPlannedClosure(x) ? BLOCKS_COPY[lang].mw.kind.closure : x.term === "roadworks" ? BLOCKS_COPY[lang].mw.kind.roadworks : BLOCKS_COPY[lang].entries.kinds.restriction);
}

/**
 * One planned closure's row: the entry (where, direction, window, impact, what), as prod's v0.11.7 lists it on every
 * page (#1061), the publisher's German title left out (#449); a title naming no stretch: its lead, then its subtitle
 * and its start, each only when it has one.
 */
function plannedRow(lang: Lang, x: RoadStatusItem, i: number, r: BlockRead, now: Date): string {
  // the API still calls it planned: a time of its own that holds now is its plan's, never "in force now"
  const s = { ...plannedSituation(x, i), planOnly: true };
  const sources = x.sourceFamily === undefined ? [] : sourcesOfSituation(r.meta.attribution, s);
  if (s.position?.junctionFrom != null) return `<li id="mw-p${String(i)}">${entryHtml(lang, { situation: s, sources, wordingHidden: true }, now)}</li>`;
  const parts = [plannedWhat(lang, x)];
  if ((x.subtitle ?? "") !== "") parts.push(nameHtml(x.subtitle ?? ""));
  const from = instant(x.from);
  if (from !== null) parts.push(esc(fill(BLOCKS_COPY[lang].mw.planned.from, { t: berlinWhen(lang, from, now) })));
  parts.push(...sources.map(nameHtml));
  return `<li id="mw-p${String(i)}">${parts.join(" · ")}${mapPart(lang, x.lat, x.lon)}</li>`;
}

/** The planned closures and works of the coming days (`roadStatus`, status planned), each called what it is and with its source. */
function plannedCard(lang: Lang, d: Conditions, r: BlockRead, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.planned;
  if (d.roadStatus === null) return "";
  const at = atOf(r);
  const days = d.roadStatus.windowEnd === null ? 14 : Math.max(1, Math.round((Date.parse(d.roadStatus.windowEnd) - at.getTime()) / 86_400_000));
  const rows = d.roadStatus.items.filter((x) => x.status === "planned");
  const t = berlinWhen(lang, at, now);
  // 0.11.7's card: titled by its kind (a chip of the quiet line stays one short word), the window a note inside it
  const headNote = `<p class="motorway__note mwk__span">${esc(fill(c.head, { d: days }))}</p>`;
  const body =
    headNote +
    (rows.length === 0
      ? `<p class="pcard__note">${esc(saidOr(lang, { gap: lacksSources(r) }, fill(c.none, { d: days, t })))}</p>`
      : `<p class="pcard__note">${esc(fill(c.intro, { t }))}</p>${listHtml(
          rows.map((x, i) => plannedRow(lang, x, i, r, now)),
        )}`);
  return cardHtml(lang, "planned", BLOCKS_COPY[lang].mw.cards.kind.planned, rows.length === 0 && lacksSources(r) ? null : rows.length, freshHtml(lang, r, now), body + creditLinesFor(lang, { ...r, meta: withoutUnowned(r.meta) }, new Set(rows.flatMap((x) => x.sourceFamily ?? []))));
}

/** The live cards of a fresh answer: the reports' cards and the planned closures; none for an old one. */
export function liveCards(lang: Lang, d: Conditions, placed: readonly PlacedReport[], cond: BlockRead, heard: Heard, now: Date, junctionHref: JunctionHref, you: PageYou | null = null): { readonly cards: string[]; readonly foot: string } {
  if (cond.stale) return { cards: [], foot: "" };
  const live = situationCards(lang, placed, countsOf(d, now), cond, heard, now, junctionHref, you);
  return { cards: [...live.cards, plannedCard(lang, d, cond, now)], foot: live.foot };
}

/** The strategies the conditions state in force, as the detours card's block; null when there is nothing to say of them. */
export function switchedOf(lang: Lang, cond: BlockRead, now: Date): SwitchedBlock | null {
  const s = conditionStrategies(cond.data, now);
  const html = strategiesHtml(lang, s, cond, now, false);
  return html === "" ? null : { n: s.rows.length, html: html + strategyCredits(lang, cond, s) };
}
