/**
 * What a city or Land states of its roadworks beyond words and dates (viafrei-api#546, `RoadSituation.workFacts` since
 * API 2.28.0): the width left, the weight and speed limit, the closed paths, the length, the stretch, the hours of work
 * and the publisher's page. A figure not published is not said. The hours are the publisher's words, said as the hours
 * of work, never as "closed now"; a path is closed only while the works last (`rowNow`), and will be before. The explanation is a text of its own (`explanationOf`), folded like a message's.
 */
import { esc } from "@viafrei/design";
import { TAGS } from "../lib/dates.js";
import { numberFormat } from "../lib/intl-formats.js";
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { rowNow } from "../features/situation/phase.js";
import type { Situation } from "../features/situation/situation.js";
import { pageWords, saysTheSame, showsOriginal } from "../i18n/original.js";
import { objOf, strs, textOnLine } from "../shared/json.js";
import { fillHtml, nameHtml } from "../shared/html.js";
import { translationOf, type MessageTranslation } from "../shared/translation.js";

type Facts = Readonly<Record<string, unknown>>;
const factsOf = (s: Pick<Situation, "workFacts">): Facts | null => objOf(s.workFacts);

/** The API's translations of the facts' texts, for the note under a list that shows one. */
export function workTranslations(s: Pick<Situation, "workFacts">): readonly MessageTranslation[] {
  const f = factsOf(s);
  return (["hoursText", "explanation"] as const).flatMap((k) => {
    const t = translationOf(f?.[`${k}Translation`]);
    return t === null || saysTheSame(textOnLine(f?.[k]), t.text) ? [] : [t];
  });
}

/** What is built and why, as a message's text with its translation; null when none is published or the description says the same. */
export function explanationOf(s: Pick<Situation, "workFacts" | "description" | "road" | "kind">): Pick<Situation, "description" | "descriptionTranslation" | "road" | "kind"> | null {
  const f = factsOf(s);
  const said = textOnLine(f?.["explanation"]);
  return said === "" || said === textOnLine(s.description) ? null : { description: said, descriptionTranslation: translationOf(f?.["explanationTranslation"]), road: s.road ?? null, kind: s.kind };
}

/** Under a list whose publisher states facts of works, once: a width or weight not said is not published, which is no "no limit". */
export const limitsUnsaidHtml = (lang: Lang, rows: readonly Pick<Situation, "workFacts">[]): string => (rows.some((s) => factsOf(s) !== null) ? `<p class="pcard__note">${esc(BLOCKS_COPY[lang].entries.workFacts.unsaid)}</p>` : "");

/** The hours of work in the page's words: the translation, else the publisher's German, marked as German beyond the German page. */
function hoursHtml(lang: Lang, hours: string, translation: MessageTranslation | null): string {
  const said = pageWords(lang, hours, translation);
  if (said.by === "translation") return esc(said.text);
  if (showsOriginal(lang)) return esc(hours);
  const german = `<span lang="de">${esc(hours)}</span>`;
  return said.by === "publisher" ? german : `${german} (${esc(BLOCKS_COPY[lang].entries.inGerman)})`;
}

/** The words for a closed path: that it is closed while the works last, that it will be before; none once they are over. */
function pathWords(lang: Lang, s: Situation, now: Date): Readonly<Record<string, string>> {
  const c = BLOCKS_COPY[lang].entries.workFacts;
  const stands = rowNow(s, now);
  if (stands === "over") return {};
  return stands === "to_come" ? c.pathsToCome : c.paths;
}

/** A name as published (a street, a house number, an office): never translated. */
const germanName = (t: string): string => `<span lang="de" translate="no">${esc(t)}</span>`;
/** The works' stretch, or the one end of it that is published; none without either. */
function stretchOf(lang: Lang, from: string, to: string): readonly string[] {
  const c = BLOCKS_COPY[lang].entries.workFacts;
  const [one = null, other = null] = [from, to].filter((t) => t !== "");
  if (one === null) return [];
  if (other === null) return [fillHtml(c.at, { a: germanName(one) })];
  return [fillHtml(c.between, { a: germanName(one), b: germanName(other) })];
}

/** The facts of a row, its limits first; "" where the publisher states none. `publisher`: whose page the link names. */
export function workFactsHtml(lang: Lang, s: Situation, publisher: string | null, now: Date): string {
  const f = factsOf(s);
  if (f === null) return "";
  const c = BLOCKS_COPY[lang].entries.workFacts;
  const figure = (v: unknown, copy: string, strong: boolean): string[] => {
    if (typeof v !== "number" || !(v > 0)) return [];
    const said = esc(fill(copy, { n: numberFormat(TAGS[lang], { maximumFractionDigits: 2 }).format(v) }));
    return [strong ? `<strong>${said}</strong>` : said];
  };
  const paths = pathWords(lang, s, now);
  const hours = textOnLine(f["hoursText"]);
  const page = textOnLine(f["publisherPage"]);
  return [
    ...figure(f["remainingWidthM"], c.width, true),
    ...figure(f["maxWeightT"], c.weight, true),
    ...figure(f["speedLimitKmh"], c.speed, true),
    ...strs(f["closedPaths"]).flatMap((p) => (Object.hasOwn(paths, p) ? [esc(paths[p]!)] : [])),
    ...figure(s.lengthM, c.length, false),
    ...stretchOf(lang, textOnLine(f["from"]), textOnLine(f["to"])),
    ...(hours === "" ? [] : [fillHtml(c.hours, { text: hoursHtml(lang, hours, translationOf(f["hoursTextTranslation"])) })]),
    ...(publisher === null || !/^https?:\/\//iu.test(page) ? [] : [`<a href="${esc(page)}" rel="noopener" hreflang="de">${fillHtml(c.page, { publisher: nameHtml(publisher) })}</a>`]),
  ].join(" · ");
}
