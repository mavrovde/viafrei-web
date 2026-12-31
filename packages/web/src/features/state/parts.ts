/** What the cards of a Land page write alike: their frame, their sentences, a link to a named thing, the time of an answer and the credits at the foot. */
import { unsaidOf } from "../../lib/sources-line.js";
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead, contextOf, staleSourcesHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { standOf as answerStand } from "../../shared/answer-meta.js";
import { creditsOf, oncePerText } from "../../shared/credit-lines.js";
import type { Lang } from "../../site/pages.js";
import { SWEEP, TOWN_REGISTER } from "./rules.js";
import { reportsOf } from "./situations.js";

/** What a block does not know, said where it is asked. */
export const honestP = (text: string): string => `<p class="statepage__honest">${esc(text)}</p>`;
type StateCardId = "rail" | "weather" | "elsewhere" | "cities" | "places" | "facts" | "map";
/** A card `state-<id>` under its title. */
export const card = (id: StateCardId, title: string, body: string): string => `<section class="statepage__card" id="state-${id}"><h2>${esc(title)}</h2>${body}</section>`;
export const subhead = (text: string): string => `<h3>${esc(text)}</h3>`;
export const failedP = (text: string): string => `<p class="statepage__failed">${esc(text)}</p>`;
/** "There is none": the sentence comes as markup, a Land's name in it is not to be translated. */
export const noneP = (html: string): string => `<p class="statepage__none">${html}</p>`;
export const methodP = (text: string): string => `<p class="statepage__method">${esc(text)}</p>`;

/** A link whose words are a proper name. */
export const link = (href: string, name: string): string => `<a href="${esc(href)}" translate="no">${esc(name)}</a>`;

/** When an answer stands: its freshest delivering source's instant, else the time it was written at. */
export function whenText(lang: Lang, r: BlockRead, now: Date): string {
  const s = answerStand(r.meta);
  return berlinWhen(lang, s === null ? atOf(r) : new Date(s.at), now);
}
export const standText = (lang: Lang, r: BlockRead, now: Date): string => fill(BLOCKS_COPY[lang].state.stand, { t: whenText(lang, r, now) });

/** The credit lines of the families a card shows (null: every family of its answer), each text once. */
export function foot(lang: Lang, r: BlockRead, families: ReadonlySet<string> | null): string {
  const list = oncePerText(r.meta, r.meta.attribution.filter((a) => families === null || families.has(a.family)));
  return list.length === 0 ? "" : `${staleSourcesHtml(lang, r, list)}<footer class="statepage__src">${families === null ? unsaidOf(list.length, creditsOf(contextOf(lang, r), list)) : creditsOf(contextOf(lang, r), list)}</footer>`;
}

/** The sources of a Land's road figures: the motorways' sweep, the districts' register, and every source of a report the answer lists. */
export const roadFamilies = (r: BlockRead): ReadonlySet<string> => new Set([SWEEP, TOWN_REGISTER, ...reportsOf(r).map((x) => x.family)]);

/** Under a list not read to its end (`blocks/long-list.ts`): entries may be missing. */
export const cutNote = (lang: Lang, r: { readonly cut?: boolean }): string => (r.cut === true ? honestP(BLOCKS_COPY[lang].gap.note) : "");
