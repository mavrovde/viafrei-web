/**
 * Who may drive into a low-emission zone: the API's own curated rules (`getDrivingRules`, topic lez), each with its
 * provision. The site has one sentence of its own (`place.zone.plaque`) for an answer that holds no such rule in the
 * page's language: an older API, or a language the rules are not told in.
 */
import { esc } from "@viafrei/design";
import { apiLangOf } from "../api/client.js";
import { nameHtml } from "../shared/html.js";
import { objs, str } from "../shared/json.js";
import { translationOf } from "../shared/translation.js";
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY } from "./copy.js";

/** The rule that says who may enter and who is exempt; without it the others say nothing by themselves. */
const ENTRY_RULE = "lez.zones_exist";
/** What a driver asks next: whether a sticker of another country counts, and where the plaque is to be had. */
const NEXT_RULES = ["lez.foreign_stickers", "lez.where_to_buy"] as const;
/**
 * Since this day a vehicle marked as electric needs no plaque (35. BImSchV, Annex 3 No. 11). A rule last read before it
 * cannot know that, so it is not shown.
 */
const EXEMPT_SINCE = "2026-10-01";

type Rule = Readonly<Record<string, unknown>>;

/** A rule in the page's language with its provision; null when it was read before the exemption or is not told in that language. */
function ruleHtml(lang: Lang, rule: Rule | undefined): string | null {
  if (rule === undefined || (str(rule["reviewedOn"]) ?? "") < EXEMPT_SINCE) return null;
  const text = lang === apiLangOf(lang) ? rule["text"] : translationOf(rule["textTranslation"])?.text;
  const said = str(text);
  if (said === null) return null;
  const basis = str(rule["legalBasis"]);
  const doubt = str(rule["unconfirmed"]) === null ? "" : ` ${esc(BLOCKS_COPY[lang].place.zone.doubt)}`;
  return `${esc(said)}${basis === null ? "" : ` (${nameHtml(basis)})`}${doubt}`;
}

/** The sentences on entering a zone, each as HTML: the API's rules, else the site's one. */
export function zoneRulesHtml(lang: Lang, data: Readonly<Record<string, unknown>>): readonly string[] {
  const rules = objs(data["rules"]);
  const of = (id: string): string | null => ruleHtml(lang, rules.find((x) => x["id"] === id));
  const entry = of(ENTRY_RULE);
  if (entry === null) return [esc(BLOCKS_COPY[lang].place.zone.plaque)];
  return [entry, ...NEXT_RULES.map(of).filter((x) => x !== null)];
}
