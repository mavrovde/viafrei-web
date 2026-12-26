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
import { oneSpaced } from "../shared/text.js";
import { translationOf, type MessageTranslation } from "../shared/translation.js";

type Facts = Readonly<Record<string, unknown>>;
const factsOf = (s: Pick<Situation, "workFacts">): Facts | null => (typeof s.workFacts === "object" && s.workFacts !== null ? (s.workFacts as Facts) : null);
const text = (v: unknown): string => (typeof v === "string" ? oneSpaced(v) : "");

/** The API's translations of the facts' texts, for the note under a list that shows one. */
export function workTranslations(s: Pick<Situation, "workFacts">): readonly MessageTranslation[] {
  const f = factsOf(s);
  return (["hoursText", "explanation"] as const).flatMap((k) => {
    const t = translationOf(f?.[`${k}Translation`]);
    return t === null || saysTheSame(text(f?.[k]), t.text) ? [] : [t];
  });
}

/** What is built and why, as a message's text with its translation; null when none is published or the description says the same. */
export function explanationOf(s: Pick<Situation, "workFacts" | "description" | "road" | "kind">): Pick<Situation, "description" | "descriptionTranslation" | "road" | "kind"> | null {
  const f = factsOf(s);
  const said = text(f?.["explanation"]);
  return said === "" || said === text(s.description) ? null : { description: said, descriptionTranslation: translationOf(f?.["explanationTranslation"]), road: s.road ?? null, kind: s.kind };
}

/** Under a list whose publisher states facts of works, once: a width or weight not said is not published, which is no "no limit". */
export const limitsUnsaidHtml = (lang: Lang, rows: readonly Pick<Situation, "workFacts">[]): string => (rows.some((s) => factsOf(s) !== null) ? `<p class="pcard__note">${esc(BLOCKS_COPY[lang].entries.workFacts.unsaid)}</p>` : "");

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
  const [from, to] = [text(f["from"]), text(f["to"])];
  // a street or a house number as published: a name, never translated
  const named = (copy: string, a: string, b: string): string => esc(fill(copy, { a: "\u0001", b: "\u0002" })).replace("\u0001", () => `<span lang="de" translate="no">${esc(a)}</span>`).replace("\u0002", () => `<span lang="de" translate="no">${esc(b)}</span>`);
  const one = from === "" ? to : from;
  const stands = rowNow(s, now);
  const paths: Readonly<Record<string, string>> = stands === "to_come" ? c.pathsToCome : stands === "over" ? {} : c.paths;
  const hours = text(f["hoursText"]);
  const said = pageWords(lang, hours, translationOf(f["hoursTextTranslation"]));
  const hoursHtml = said.by === "translation" || showsOriginal(lang) ? esc(said.by === "none" ? hours : said.text) : said.by === "publisher" ? `<span lang="de">${esc(hours)}</span>` : `<span lang="de">${esc(hours)}</span> (${esc(BLOCKS_COPY[lang].entries.inGerman)})`;
  const page = text(f["publisherPage"]);
  return [
    ...figure(f["remainingWidthM"], c.width, true),
    ...figure(f["maxWeightT"], c.weight, true),
    ...figure(f["speedLimitKmh"], c.speed, true),
    ...(Array.isArray(f["closedPaths"]) ? f["closedPaths"] : []).flatMap((p) => (typeof p === "string" && Object.hasOwn(paths, p) ? [esc(paths[p]!)] : [])),
    ...figure(s.lengthM, c.length, false),
    ...(from !== "" && to !== "" ? [named(c.between, from, to)] : one === "" ? [] : [named(c.at, one, "")]),
    ...(hours === "" ? [] : [esc(fill(c.hours, { text: "\u0000" })).replace("\u0000", () => hoursHtml)]),
    ...(publisher === null || !/^https?:\/\//iu.test(page) ? [] : [`<a href="${esc(page)}" rel="noopener" hreflang="de">${esc(fill(c.page, { publisher: "\u0000" })).replace("\u0000", () => `<span translate="no">${esc(publisher)}</span>`)}</a>`]),
  ].join(" · ");
}
