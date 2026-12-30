/**
 * The card of the police and Land messages (`mwk-messages`). A publisher's German words stay on the German page; a translated
 * page says what kind of row it is and where the wording is, and a message's detail in the page's language once the API's
 * translation is made (`detailTranslation`), marked pending while it is made and linked to the same row on the German page.
 */
import { esc } from "@viafrei/design";
import type { Asked } from "../../blocks/asked.js";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill, plural } from "../../blocks/copy.js";
import { gapIn, saidOr } from "../../blocks/quiet.js";
import { cardHtml, freshHtml } from "../../blocks/motorway-card.js";
import { showsOriginal } from "../../i18n/original.js";
import { creditsFor } from "../../shared/answer-credits.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { nonBlank, num, objs, strs } from "../../shared/json.js";
import { translationOf } from "../../shared/translation.js";
import { motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { messageTextHtml, translatedNoteHtml } from "../situation/message.js";
import { phaseOf } from "../situation/phase.js";
import type { Situation } from "../situation/situation.js";
import { sourceNames } from "../situation/sources.js";
import { weekdayWhen, whenText } from "../situation/when.js";
import { type AlongJunction, familiesOf, junctionOf, mapOf, partCard, partOf, placedWhere, type Row } from "./along-parts.js";

/** The Länder whose police the page reads fresh, and those it does not; a Land without a name is neither. */
export function coverageOf(lang: Lang, sight: readonly Row[]): { readonly held: readonly string[]; readonly missing: readonly string[] } {
  const lands = BLOCKS_COPY[lang].entries.lands as Readonly<Record<string, string>>;
  const named = (rows: readonly Row[]): readonly string[] => rows.flatMap((x) => (typeof x["land"] === "string" ? (lands[x["land"]] ?? []) : []));
  return { held: named(sight.filter((x) => x["sight"] === "fresh")), missing: named(sight.filter((x) => x["sight"] !== "fresh")) };
}

/** "Aktuelle Polizei- und Landesmeldungen lesen wir hier für: …". */
export function coverageHtml(lang: Lang, sight: readonly Row[]): string {
  const c = BLOCKS_COPY[lang].mw.messages;
  const { held, missing } = coverageOf(lang, sight);
  if (held.length === 0) return noteHtml(c.coverageNone);
  return noteHtml([fill(c.coverage, { held: held.join(", ") }), ...(missing.length === 0 ? [] : [fill(c.coverageMissing, { missing: missing.join(", ") })])].join(" "));
}
const noteHtml = (text: string): string => `<p class="motorway__note">${esc(text)}</p>`;

/**
 * A message's detail on a page in another language than German (viafrei-api#105 A1): the API's translation, marked
 * automatic and linked to the row's German original, or, while it is made, the German-only line marked pending
 * (`messageTextHtml`, the place cards' own). Empty on the German page, for a message with no detail, and when the API
 * translates nothing here (no translation, or none): the row then reads as it did before the translation.
 */
export function messageDetailHtml(lang: Lang, road: string, m: Row, k: number): { readonly line: string; readonly fold: string } {
  const tr = translationOf(m["detailTranslation"]);
  if (showsOriginal(lang) || tr === null || tr.state === "none") return { line: "", fold: "" };
  // a message with no detail (absent, or white space alone) has no line: `messageTextHtml` says null
  const detail = typeof m["detail"] === "string" ? m["detail"] : null;
  const said = messageTextHtml(lang, { description: detail, descriptionTranslation: tr, road, kind: (nonBlank(m["kind"]) ?? "other") as Situation["kind"] }, `${motorwayPath("de", road)}#mw-m${String(k)}`);
  return said === null ? { line: "", fold: "" } : { line: `<span class="pcard__sub">${said.line}</span>`, fold: said.fold };
}

/** What a message's row says, but for its translated detail (`messageDetailHtml`). */
type MessageLine = {
  readonly kind: string;
  readonly junction: AlongJunction | null;
  /** Whole minutes; null below one, or where none is stated. */
  readonly delayMin: number | null;
  readonly both: boolean;
  /** How many messages of one site it folds. */
  readonly copies: number;
  readonly time: string;
  /** The publisher's own German words, on the page that shows originals alone; null for none. */
  readonly words: string | null;
  readonly author: string;
  /** Who else told it, by name; a family the answer credits no line to by its id. */
  readonly others: readonly string[];
};
export function messageLine(lang: Lang, r: BlockRead, m: Row, now: Date): MessageLine {
  const kinds: Readonly<Record<string, string>> = BLOCKS_COPY[lang].mw.messages.kinds;
  const names = (family: string): readonly string[] => sourceNames(r.meta.attribution, family);
  const [delayS, since] = [num(m["delaySeconds"]), nonBlank(m["since"])];
  const words = [...new Set([m["title"], m["place"], m["detail"]].flatMap((x) => nonBlank(x)?.trim() ?? []))].join(" — ");
  const author = nonBlank(m["authorFamily"]) ?? nonBlank(m["sourceFamily"]) ?? "";
  const others = strs(m["creditedFamilies"]).filter((f) => f !== author && f !== m["sourceFamily"] && f !== "bast_lcl");
  // the words of one phase of the works stand with that phase's time, then the whole works' as such
  const phased = (): string => whenText(lang, { validity: { from: since ?? "", until: nonBlank(m["until"]) }, wordsPhase: (m["wordsPhase"] as Situation["wordsPhase"]) ?? null }, now);
  return {
    kind: kinds[nonBlank(m["kind"]) ?? "other"] ?? BLOCKS_COPY[lang].mw.messages.kinds.other,
    junction: junctionOf(m["junction"]),
    delayMin: delayS !== null && delayS >= 60 ? Math.round(delayS / 60) : null,
    both: m["bothDirections"] === true,
    copies: num(m["copies"]) ?? 1,
    time: phaseOf(m) !== null ? phased() : since === null ? "" : weekdayWhen(lang, new Date(since), now),
    words: showsOriginal(lang) && words !== "" ? words : null,
    author: names(author)[0] ?? author,
    others: [...new Set(others.flatMap((f) => (names(f).length === 0 ? [f] : names(f))))],
  };
}

/** One message: where (its junction linked to the route), when, what with the delay and the folded copies, the wording, and who else told it. */
function messageRow(lang: Lang, road: string, r: BlockRead, m: Row, k: number, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.messages;
  const l = messageLine(lang, r, m, now);
  const facts = [
    `<strong>${esc(l.kind)}</strong>`,
    l.delayMin === null ? "" : esc(fill(c.delay, { m: l.delayMin })),
    l.both ? esc(c.both) : "",
    l.copies > 1 ? `<span class="motorway__fold">${esc(plural(lang, c.fold, l.copies))}</span>` : "",
  ].filter((x) => x !== "");
  const translated = messageDetailHtml(lang, road, m, k);
  const line = (cls: string, html: string): string => (html === "" ? "" : `<span class="entry__l entry__${cls}">${html}</span>`);
  const sub = (html: string): string => `<span class="pcard__sub">${html}</span>`;
  return (
    `<li id="mw-m${String(k)}"><div class="entry">` +
    line("where", l.junction === null ? "" : placedWhere(lang, l.junction, l.junction)) +
    line("when", esc(l.time)) +
    line("what", facts.join(" · ")) +
    // its map links on the source line, as every entry carries them (production's `entryHtml`, #1061)
    line("src", mapOf(lang, m["location"]).replace(/^ · /u, "")) +
    (l.words === null ? translated.line : sub(`${fillHtml(c.wording, { source: nameHtml(l.author) })} <q lang="de">${esc(l.words)}</q>`)) +
    (l.others.length === 0 ? "" : sub(fillHtml(c.alsoBy, { list: l.others.map(nameHtml).join(", ") }))) +
    translated.fold +
    `</div></li>`
  );
}

/** That the messages could not be read, with the Länder whose police the answer still names. */
function messagesUnreadHtml(lang: Lang, r: Asked): string {
  const sight = objs(partOf(r ?? null, "messages")?.["policeSight"]);
  return `<p class="motorway__error">${esc(BLOCKS_COPY[lang].mw.messages.error)}</p>${sight.length === 0 ? "" : coverageHtml(lang, sight)}`;
}

function messagesHtml(lang: Lang, road: string, r: BlockRead, p: Row, now: Date): string {
  const c = BLOCKS_COPY[lang].mw;
  const m = c.messages;
  const coverage = coverageHtml(lang, objs(p["policeSight"]));
  const items = objs(p["items"]);
  const told = num(p["toldByLand"]) ?? 0;
  // the translation's note under the list when a row shows one (ours, automatic, the German binding, the models' credit)
  const translated = translatedNoteHtml(lang, items.map((x) => ({ description: nonBlank(x["detail"]), descriptionTranslation: nonBlank(x["detail"]) === null ? null : translationOf(x["detailTranslation"]) })));
  const body = [
    items.length === 0 ? `<p class="pcard__note">${esc(saidOr(lang, { gap: gapIn(r) }, fill(m.none, { road })))}</p>` : `<ul class="pcard__list motorway__list">${items.map((x, k) => messageRow(lang, road, r, x, k, now)).join("")}</ul>`,
    !showsOriginal(lang) && items.length > 0 ? noteHtml(m.wordingGerman) : "",
    translated === null ? "" : `<p class="motorway__note">${translated}</p>`,
    told > 0 ? noteHtml(fill(m.toldByLand, { n: told })) : "",
    p["truncated"] === true ? noteHtml(m.truncated) : "",
    coverage,
    creditsFor(lang, r, familiesOf(items, ["sourceFamily", "creditedFamilies"])),
  ];
  return cardHtml(lang, "messages", c.cards.kind.messages, items.length === 0 && gapIn(r) ? null : items.length, freshHtml(lang, r, now), body.join(""));
}

/** The police and Land messages' card: every row (the card pager folding the rest), the notes and the Länder read, or why there is none. */
export const messagesCard = (lang: Lang, road: string, r: Asked, now: Date): string => partCard(lang, "messages", r, "messages", (a, p) => messagesHtml(lang, road, a, p, now), messagesUnreadHtml(lang, r));
