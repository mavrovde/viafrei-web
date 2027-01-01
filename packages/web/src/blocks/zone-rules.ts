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
 * cannot know that, so it is not shown. This can go some days after viafrei-database 0.50.1 is live, whose rules were
 * read after that day: once no held answer and no rollback gives an older one.
 */
const EXEMPT_SINCE = "2026-10-01";

/** The day the site's own sentence (`place.zone.plaque`) was last read against the law. */
const OWN_REVIEWED = "2027-01-01";

type Rule = Readonly<Record<string, unknown>>;
/** A rule as shown, and the day it was last read against its source. */
type ShownRule = { readonly html: string; readonly reviewedOn: string };

/** A rule in the page's language with its provision; null when it was read before the exemption or is not told in that language. */
function shownRule(lang: Lang, rule: Rule | undefined): ShownRule | null {
  if (rule === undefined) return null;
  const reviewedOn = str(rule["reviewedOn"]);
  if (reviewedOn === null || reviewedOn < EXEMPT_SINCE) return null;
  const text = lang === apiLangOf(lang) ? rule["text"] : translationOf(rule["textTranslation"])?.text;
  const said = str(text);
  if (said === null) return null;
  const basis = str(rule["legalBasis"]);
  const doubt = str(rule["unconfirmed"]) === null ? "" : ` ${esc(BLOCKS_COPY[lang].place.zone.doubt)}`;
  return { html: `${esc(said)}${basis === null ? "" : ` (${nameHtml(basis)})`}${doubt}`, reviewedOn };
}

/** The oldest of the days that are given (ISO dates compare as text), null where none is. */
export const oldestDay = (days: readonly (string | null | undefined)[]): string | null =>
  days.reduce<string | null>((oldest, day) => (day != null && (oldest === null || day < oldest) ? day : oldest), null);

/** The sentences on entering a zone (the API's rules, else the site's one), and the oldest day one of them was last read: never the whole topic's, which counts rules that are not shown. */
export function zoneRulesOf(lang: Lang, data: Readonly<Record<string, unknown>>): { readonly rules: readonly string[]; readonly reviewedOn: string | null } {
  const all = objs(data["rules"]);
  const of = (id: string): ShownRule | null => shownRule(lang, all.find((x) => x["id"] === id));
  const entry = of(ENTRY_RULE);
  if (entry === null) return { rules: [esc(BLOCKS_COPY[lang].place.zone.plaque)], reviewedOn: OWN_REVIEWED };
  const shown = [entry, ...NEXT_RULES.map(of).filter((x) => x !== null)];
  return { rules: shown.map((x) => x.html), reviewedOn: oldestDay(shown.map((x) => x.reviewedOn)) };
}
