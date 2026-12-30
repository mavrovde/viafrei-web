/** The card of the disruptions at a station, and how an alert is said in the page's language (a stop's alerts say it alike). */
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead, lacksSources } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { saidOr } from "../../blocks/quiet.js";
import { freshHtml } from "../../blocks/motorway-card.js";
import { showsOriginal } from "../../i18n/original.js";
import { pagedRows } from "../../lib/card-rows.js";
import { arr, isObj, str } from "../../shared/json.js";
import { foreignHtml, foreignNotes, type ForeignText, translationOf } from "../../shared/translation.js";
import type { Lang } from "../../site/pages.js";
import { askedFoot, card, germanCard, leadP, sectionFoot, STATIC_LIST } from "./card-parts.js";
import { headerOf, type StationSections } from "./sections.js";

/** A headline cut at a word boundary before `ALERT_FULL` characters, with "…" (today's `cutHeadline`). */
export const ALERT_FULL = 280;
export const cutHeadline = (h: string, max = ALERT_FULL): string => (h.length > max ? `${h.slice(0, max).replace(/\s+\S*$/u, "")} …` : h);
/** The word for a disruption with its headline's translation, on a page in another language. */
export function alertWords(lang: Lang, x: ForeignText): string {
  const said = foreignHtml(lang, x, { cut: cutHeadline });
  return `<strong>${esc(BLOCKS_COPY[lang].state.alert.alert)}</strong>${said === null ? "" : ` · ${said}`}`;
}
/** What stands under alerts on a page in another language (`foreignNotes`), each in a paragraph. `href`: the same list on the German page. */
export const alertNotes = (lang: Lang, texts: readonly ForeignText[], href: string | null, of: string): string =>
  foreignNotes(lang, texts, { href, of, germanOnly: BLOCKS_COPY[lang].state.alert.germanOnly }).map((n) => `<p class="pcard__note">${n}</p>`).join("");

type PageAlert = { readonly headline: ForeignText; readonly lines: readonly string[]; readonly atStation: boolean };
const pageAlertOf = (a: Readonly<Record<string, unknown>>): PageAlert => ({
  headline: { original: str(a["header"]) ?? "", translation: translationOf(a["headerTranslation"]) },
  lines: arr(a["lines"]).filter((x): x is string => typeof x === "string"),
  atStation: a["atStation"] === true,
});

/**
 * One disruption: the publisher's headline is German, so the German page prints it, every other page the word for a
 * disruption (#449, as a stop's alerts say it, `stopAlertsHtml`) with its translation; then the lines it names.
 */
function pageAlertHtml(lang: Lang, a: PageAlert): string {
  const c = BLOCKS_COPY[lang].station;
  const where = [...(a.atStation ? [c.live.alertsAtStation] : []), ...(a.lines.length === 0 ? [] : [fill(c.alertLines, { lines: a.lines.join(", ") })])];
  const head = showsOriginal(lang) ? `<strong>${esc(a.headline.original)}</strong>` : alertWords(lang, a.headline);
  return `<li>${head}${where.length === 0 ? "" : ` <span class="stpage__note">· ${esc(where.join(" · "))}</span>`}</li>`;
}

/** The disruptions (`service_alerts` of the page): each publisher's headline, the lines it names, at the station or not. */
export function alertsCard(lang: Lang, page: BlockRead, s: StationSections, now: Date): string {
  const c = BLOCKS_COPY[lang].station;
  const sec = s["service_alerts"];
  if (sec === undefined || !Array.isArray(sec["alerts"])) return card(lang, "alerts", c.live.alertsTitle, leadP(c.live.alertsError));
  const alerts = sec["alerts"].filter(isObj).map(pageAlertOf);
  const asOf = Date.parse(str(sec["asOf"]) ?? "");
  const t = berlinWhen(lang, Number.isNaN(asOf) ? atOf(page) : new Date(asOf), now);
  if (alerts.length === 0) return card(lang, "alerts", c.live.alertsTitle, leadP(saidOr(lang, { gap: lacksSources(page) }, fill(c.live.alertsNone, { t }))), sectionFoot(lang, page, sec, askedFoot), false, freshHtml(lang, page, now));
  const notes = alertNotes(lang, alerts.map((a) => a.headline), germanCard(headerOf(s).slug, "alerts"), c.live.alertsTitle);
  const items = alerts.map((a) => pageAlertHtml(lang, a));
  return card(lang, "alerts", c.live.alertsTitle, pagedRows(lang, items, STATIC_LIST) + notes, sectionFoot(lang, page, sec), true, freshHtml(lang, page, now));
}
