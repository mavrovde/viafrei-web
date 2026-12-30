/** The rules of every motorway (`mw-rules`): the page's own curated lines, their review date and their credit line from the site's register. */
import { esc } from "@viafrei/design";
import { type BlockRead, contextOf, sourcesFoot } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import type { Attribution } from "../../shared/answer-meta.js";
import { TAGS } from "../../lib/dates.js";
import { dateTimeFormat } from "../../lib/intl-formats.js";
import { creditLines } from "../../shared/credit-lines.js";
import { nameHtml } from "../../shared/html.js";
import { type Lang, pathFor } from "../../site/pages.js";
import { EDITORIAL_LICENCE } from "../../shared/licence-class.js";
import { sourceCredit } from "../../site/source-list.js";

/** The day today's page's curated motorway rules were last read against their sources (its `RULES_LAST_REVIEWED`). */
const RULES_REVIEWED = "2026-09-19";

/** The statutes the rule lines cite: proper names, printed as the law writes them in every language. */
const CITATIONS: readonly string[] = ["Autobahn-Richtgeschwindigkeits-V", "Notrufverordnung (NotrufV)", "§ 11 Abs. 2 StVO", "§ 30 Abs. 3 StVO", "§ 30 Abs. 4 StVO"];

/** A rule line, its citation marked as a name. */
export function citedHtml(text: string): string {
  let out: string = esc(text);
  for (const c of CITATIONS) out = out.split(esc(c)).join(nameHtml(c));
  return out;
}

/** The register's line for the curated rules, as every credit line is written. */
export function rulesAttribution(): Attribution {
  const r = sourceCredit("viafrei_rules");
  if (r === undefined) throw new Error("the register holds no viafrei_rules line");
  return { family: "viafrei_rules", domain: "rules", publisher: r.text, text: r.text, licence: EDITORIAL_LICENCE, licenceUrl: "", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: r.url };
}

export const calendarDay = (lang: Lang, iso: string): string => dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${iso}T12:00:00Z`));

const RULES_ID = "mw-rules";
const rulesSection = (lang: Lang, body: string): string =>
  `<section class="motorway__layer motorway__rules" id="${RULES_ID}" aria-labelledby="${RULES_ID}-t"><h2 class="motorway__h2" id="${RULES_ID}-t">${esc(BLOCKS_COPY[lang].mw.rules.head)}</h2>${body}</section>`;

/** "On every motorway", on their index: the speed, the rescue lane and the emergency numbers, the review date and the credit line. */
export function everyMotorwayRulesHtml(lang: Lang, r: BlockRead): string {
  const c = BLOCKS_COPY[lang].mw.rules;
  const credit = sourcesFoot(lang, creditLines(contextOf(lang, r), [rulesAttribution()]).join(""));
  return rulesSection(
    lang,
    `<ul class="motorway__list"><li>${citedHtml(c.speed)}</li><li>${citedHtml(c.rescue)}</li><li>${citedHtml(c.numbers)}</li></ul>` +
    `<p class="motorway__note">${citedHtml(fill(c.reviewed, { d: calendarDay(lang, RULES_REVIEWED) }))}</p>` +
    `<footer class="motorway__foot">${credit}</footer>`,
  );
}

/** A road page's rules: the lorry ban of its Länder (`ban`, "" for none) and the link to those of every motorway. */
export const roadRulesHtml = (lang: Lang, ban: string): string =>
  rulesSection(lang, `${ban}<p class="motorway__note"><a href="${esc(pathFor("motorways", lang))}#${RULES_ID}">${esc(BLOCKS_COPY[lang].mw.rules.link)}</a></p>`);
