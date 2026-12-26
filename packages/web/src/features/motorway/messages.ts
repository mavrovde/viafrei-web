/**
 * The card of the police and Land messages (`mwk-messages`). A publisher's German words stay on the German page; a translated
 * page says what kind of row it is and where the wording is, and a message's detail in the page's language once the API's
 * translation is made (`detailTranslation`), marked pending while it is made and linked to the same row on the German page.
 */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill, plural } from "../../blocks/copy.js";
import { messageTextHtml, phaseOf, type Situation, sourceNames, translatedNoteHtml, weekdayWhen, whenText } from "../../blocks/entry.js";
import { cardHtml, freshHtml } from "../../blocks/motorway-card.js";
import { creditsFor } from "../../blocks/motorway-layers.js";
import { showsOriginal } from "../../i18n/original.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { nonBlank, num, objs } from "../../shared/json.js";
import { translationOf } from "../../shared/translation.js";
import { motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { failed, familiesOf, junctionOf, mapOf, numOr, partOf, placedWhere, strOr, withheld } from "./along-parts.js";

/** "Aktuelle Polizei- und Landesmeldungen lesen wir hier für: …": the Länder whose police the page reads fresh, and those it does not. */
export function coverageHtml(lang: Lang, sight: readonly Record<string, unknown>[]): string {
  const c = BLOCKS_COPY[lang].mw.messages;
  const lands = BLOCKS_COPY[lang].entries.lands as Readonly<Record<string, string>>;
  const name = (l: unknown): string | null => (typeof l === "string" ? (lands[l] ?? null) : null);
  const held = sight.filter((x) => x["sight"] === "fresh").map((x) => name(x["land"])).filter((x): x is string => x !== null);
  const missing = sight.filter((x) => x["sight"] !== "fresh").map((x) => name(x["land"])).filter((x): x is string => x !== null);
  if (held.length === 0) return `<p class="motorway__note">${esc(c.coverageNone)}</p>`;
  return `<p class="motorway__note">${esc(fill(c.coverage, { held: held.join(", ") }))}${missing.length === 0 ? "" : ` ${esc(fill(c.coverageMissing, { missing: missing.join(", ") }))}`}</p>`;
}

/**
 * A message's detail on a page in another language than German (viafrei-api#105 A1): the API's translation, marked
 * automatic and linked to the row's German original, or, while it is made, the German-only line marked pending
 * (`messageTextHtml`, the place cards' own). Empty on the German page, for a message with no detail, and when the API
 * translates nothing here (no translation, or none): the row then reads as it did before the translation.
 */
export function messageDetailHtml(lang: Lang, road: string, m: Record<string, unknown>, k: number): { readonly line: string; readonly fold: string } {
  const tr = translationOf(m["detailTranslation"]);
  if (showsOriginal(lang) || tr === null || tr.state === "none") return { line: "", fold: "" };
  // a message with no detail (absent, or white space alone) has no line: `messageTextHtml` says null
  const detail = typeof m["detail"] === "string" ? m["detail"] : null;
  const said = messageTextHtml(lang, { description: detail, descriptionTranslation: tr, road, kind: strOr(m["kind"], "other") as Situation["kind"] }, `${motorwayPath("de", road)}#mw-m${String(k)}`);
  return said === null ? { line: "", fold: "" } : { line: `<span class="pcard__sub">${said.line}</span>`, fold: said.fold };
}

/** One message: what, where (its junction linked to the route), when, the delay and the folded copies, the German wording on the German page (on another page its translated detail), and who else told it. */
function messageRow(lang: Lang, road: string, r: BlockRead, m: Record<string, unknown>, k: number, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.messages;
  const kinds = c.kinds as Readonly<Record<string, string>>;
  const kind = `<strong>${esc(kinds[strOr(m["kind"], "other")] ?? c.kinds.other)}</strong>`;
  const j = junctionOf(m["junction"]);
  const where = j === null ? "" : placedWhere(lang, j, j);
  const delayS = num(m["delaySeconds"]);
  const delay = delayS !== null && delayS >= 60 ? esc(fill(c.delay, { m: Math.round(delayS / 60) })) : "";
  const both = m["bothDirections"] === true ? esc(c.both) : "";
  const copies = numOr(m["copies"], 1);
  const fold = copies > 1 ? `<span class="motorway__fold">${esc(plural(lang, c.fold, copies))}</span>` : "";
  const facts = [kind, delay, both, fold].filter((x) => x !== "").join(" · ");
  const words = [...new Set([m["title"], m["place"], m["detail"]].map(nonBlank).filter((x): x is string => x !== null).map((x) => x.trim()))].join(" — ");
  const author = nonBlank(m["authorFamily"]) ?? strOr(m["sourceFamily"], "");
  const authorName = sourceNames(r.meta.attribution, author)[0] ?? author;
  const translated = messageDetailHtml(lang, road, m, k);
  const wording = showsOriginal(lang) && words !== "" ? `<span class="pcard__sub">${fillHtml(c.wording, { source: nameHtml(authorName) })} <q lang="de">${esc(words)}</q></span>` : translated.line;
  const credited = Array.isArray(m["creditedFamilies"]) ? (m["creditedFamilies"] as unknown[]).filter((x): x is string => typeof x === "string") : [];
  // a family the answer credits no line to is named by its family, as today's `sourceTitle` falls back to the id
  const others = [...new Set(credited.filter((f) => f !== author && f !== m["sourceFamily"] && f !== "bast_lcl").flatMap((f) => { const t = sourceNames(r.meta.attribution, f); return t.length === 0 ? [f] : t; }))];
  const also = others.length === 0 ? "" : `<span class="pcard__sub">${fillHtml(c.alsoBy, { list: others.map(nameHtml).join(", ") })}</span>`;
  const since = nonBlank(m["since"]);
  // the words of one phase of the works stand with that phase's time, then the whole works' as such
  const phased = phaseOf(m) !== null;
  const time = phased ? whenText(lang, { validity: { from: since ?? "", until: nonBlank(m["until"]) }, wordsPhase: m["wordsPhase"] as Situation["wordsPhase"] ?? null }, now) : since === null ? "" : weekdayWhen(lang, new Date(since), now);
  const when = time === "" ? "" : `<span class="entry__l entry__when">${esc(time)}</span>`;
  const map = mapOf(lang, m["location"]).replace(/^ · /u, "");
  return (
    `<li id="mw-m${String(k)}"><div class="entry">` +
    (where === "" ? "" : `<span class="entry__l entry__where">${where}</span>`) +
    when +
    `<span class="entry__l entry__what">${facts}</span>` +
    // its map links on the source line, as every entry carries them (production's `entryHtml`, #1061)
    (map === "" ? "" : `<span class="entry__l entry__src">${map}</span>`) +
    wording +
    also +
    translated.fold +
    `</div></li>`
  );
}

/** The police and Land messages' card: every row (the card pager folding the rest), the notes and the Länder read, or why there is none. */
export function messagesCard(lang: Lang, road: string, r: BlockRead | null, now: Date): string {
  const p = partOf(r, "messages");
  if (r === null || p === null || withheld(p)) return "";
  const c = BLOCKS_COPY[lang].mw;
  const m = c.messages;
  const title = c.cards.kind.messages;
  const sight = objs(p["policeSight"]);
  if (failed(p)) return cardHtml(lang, "messages", title, null, freshHtml(lang, r, now), `<p class="motorway__error">${esc(m.error)}</p>${coverageHtml(lang, sight)}`);
  const items = objs(p["items"]);
  // every message is listed, the card pager folding the rows past its first (prod 2026-12-15: a card listed 40 and
  // only counted the rest)
  const listed = items;
  const german = !showsOriginal(lang) && listed.length > 0 ? `<p class="motorway__note">${esc(m.wordingGerman)}</p>` : "";
  const toldN = numOr(p["toldByLand"], 0);
  const told = toldN > 0 ? `<p class="motorway__note">${esc(fill(m.toldByLand, { n: toldN }))}</p>` : "";
  const cut = p["truncated"] === true ? `<p class="motorway__note">${esc(m.truncated)}</p>` : "";
  const body = listed.length === 0 ? `<p class="pcard__note">${esc(fill(m.none, { road }))}</p>` : `<ul class="pcard__list motorway__list">${listed.map((x, k) => messageRow(lang, road, r, x, k, now)).join("")}</ul>`;
  const credits = creditsFor(lang, r, familiesOf(listed, ["sourceFamily", "creditedFamilies"]));
  // the translation's note under the list when a row shows one (ours, automatic, the German binding, the models' credit)
  const note = translatedNoteHtml(lang, listed.map((x) => ({ description: nonBlank(x["detail"]), descriptionTranslation: nonBlank(x["detail"]) === null ? null : translationOf(x["detailTranslation"]) })));
  const translatedNote = note === null ? "" : `<p class="motorway__note">${note}</p>`;
  return cardHtml(lang, "messages", title, items.length, freshHtml(lang, r, now), body + german + translatedNote + told + cut + coverageHtml(lang, sight) + credits);
}
