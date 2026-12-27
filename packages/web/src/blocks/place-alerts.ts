/**
 * The stops card's service alerts, as 0.11.7's `stationsPiece` wrote them (`alertSentence`, its "Alle Meldungen" block):
 * the first alert in one line under the stops ("⚠" and the German headline, cut to a line; elsewhere the facts in the
 * page's words), then, when there is more to say than that line, "Alle Meldungen (N)" in a fold: every listed alert with
 * its lines, the stops it names and its end, and how many more there are. On a page in another language the headline is
 * the API's translation, marked as one; without one the alert is its facts alone.
 *
 * The API (`listStopBoards`) gives each stop's alerts (`StopBoard.alerts`): a message carried on several stops is one
 * alert here, its lines and the stops it names joined. Only an alert whose `namesStop` is true says "an" that stop; one a
 * stop carries for its lines or its Kreis (0.11.7's selection, `namesStop` false) is listed without it. The fold lists
 * every alert the answer carries (the API reads at most 12; `WEB_STATION_ALERTS_SHOWN`): N is `alertsTotal`, and
 * "Weitere Meldungen" names only its part past the alerts listed. Each listed alert is credited by the families that
 * carry it (`sourceFamilies`) in the card's foot; an alert not listed is not credited.
 */
import { esc } from "@viafrei/design";
import { berlinWhen, type BlockRead, instant } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { SETTINGS } from "../lib/settings.js";
import type { Lang } from "../site/pages.js";
import { showsOriginal } from "../i18n/original.js";
import { foreignHtml, foreignNotes, foreignWords, translationOf, type ForeignText, type MessageTranslation } from "../shared/translation.js";
import { int, isObj, nonEmpty, objOf, objs, str, strs } from "../shared/json.js";
import { nameHtml } from "../shared/html.js";
import { moreFold } from "../shared/folds.js";

const STATION_ALERTS_SHOWN = SETTINGS.stationAlertsShown;
const ALERT_SHORT = SETTINGS.alertHeadlineShort;
const ALERT_FULL = SETTINGS.alertHeadlineFull;

type Alert = { readonly header: string; readonly lines: readonly string[]; readonly stops: readonly string[]; readonly until: Date | null; readonly families: readonly string[]; readonly translation: MessageTranslation | null };


/** A headline past `max` characters, cut at the last whole word before it, with " …" (0.11.7's `cutHeadline`). */
export const cutHeadline = (h: string, max: number): string => (h.length > max ? `${h.slice(0, max).replace(/\s+\S*$/u, "")} …` : h);

/** The answer's alerts, one per message (its headline and end), in the order the stops carry them. */
export function alertsOf(data: unknown): readonly Alert[] {
  const stops = isObj(data) ? objs(data["stops"]) : [];
  const byMessage = new Map<string, { header: string; lines: Set<string>; stops: string[]; until: Date | null; families: Set<string>; translation: MessageTranslation | null }>();
  for (const st of stops) {
    const name = nonEmpty(st["name"]);
    for (const a of objs(st["alerts"])) {
      const header = str(a["header"]);
      if (header === null) continue;
      const until = instant(a["until"]);
      const key = `${header}\u0000${String(until?.getTime())}`;
      const m = byMessage.get(key) ?? { header, lines: new Set<string>(), stops: [], until, families: new Set<string>(), translation: translationOf(a["headerTranslation"]) };
      for (const l of strs(a["lines"])) m.lines.add(l);
      for (const f of strs(a["sourceFamilies"])) m.families.add(f);
      if (a["namesStop"] === true && name !== null && !m.stops.includes(name)) m.stops.push(name);
      byMessage.set(key, m);
    }
  }
  return [...byMessage.values()].map((m) => ({ header: m.header, lines: [...m.lines].sort((a, b) => a.localeCompare(b, "de", { numeric: true })), stops: m.stops, until: m.until, families: [...m.families], translation: m.translation }));
}

/** An alert's headline as a text to translate. */
const headlineOf = (a: Alert): ForeignText => ({ original: a.header, translation: a.translation });

/** An alert in one sentence: the German headline on the German page; elsewhere its translation and the facts in the page's words. */
function alertSentence(lang: Lang, a: Alert, now: Date, full: boolean): string {
  const s = BLOCKS_COPY[lang].place.stations;
  const lines = a.lines.length === 0 ? "" : esc(fill(s.alertLines, { lines: "\u0000" })).replace("\u0000", () => a.lines.map(nameHtml).join(", "));
  const at = a.stops.length === 0 ? "" : esc(fill(s.alertAt, { stops: "\u0000" })).replace("\u0000", () => a.stops.map(nameHtml).join(", "));
  const until = a.until === null ? "" : esc(fill(s.alertUntil, { t: berlinWhen(lang, a.until, now) }));
  if (showsOriginal(lang)) {
    const facts = full ? [lines, at, until].filter((x) => x !== "").join(" · ") : "";
    return `<span class="pcard__official" lang="de">${esc(cutHeadline(a.header, full ? ALERT_FULL : ALERT_SHORT))}</span>${facts === "" ? "" : ` · ${facts}`}`;
  }
  const said = foreignHtml(lang, headlineOf(a), { cut: (t) => cutHeadline(t, full ? ALERT_FULL : ALERT_SHORT) });
  return `<strong>${esc(s.alert)}</strong>${[said ?? "", lines, at, until]
    .filter((x) => x !== "")
    .map((x) => ` · ${x}`)
    .join("")}`;
}

/** The card's alerts: the first-alert note, the "Alle Meldungen (N)" fold, and the families to credit (those shown). `germanHref`: the card on the German page. */
export function stopAlertsHtml(lang: Lang, r: BlockRead, now: Date, germanHref: string | null = null): { readonly html: string; readonly families: readonly string[] } {
  const s = BLOCKS_COPY[lang].place.stations;
  const all = alertsOf(r.data);
  const first = all[0];
  if (first === undefined) return { html: "", families: [] };
  // these are credited: without the fold there is but the first
  const shown = all.slice(0, STATION_ALERTS_SHOWN);
  const total = Math.max(int(objOf(r.data)?.["alertsTotal"]) ?? 0, all.length);
  // the German note is the headline alone (cut to a line); elsewhere it already carries every fact
  const words = showsOriginal(lang) ? first.header : (foreignWords(lang, headlineOf(first)) ?? "");
  const firstSaysAll = words.length <= ALERT_SHORT && (!showsOriginal(lang) || (first.lines.length === 0 && first.stops.length === 0 && first.until === null));
  const more = total - shown.length;
  const rows = shown.map((a) => `<li>${alertSentence(lang, a, now, true)}</li>`).join("");
  const rest = more > 0 ? `<p class="pcard__note">${esc(fill(s.alertsMore, { n: more }))}</p>` : "";
  const fold =
    total > 1 || !firstSaysAll
      ? moreFold(esc(fill(s.alertsAll, { n: total })), `<ul class="pcard__list">${rows}</ul>${rest}`)
      : "";
  const notes = [`<span aria-hidden="true">⚠</span> ${alertSentence(lang, first, now, false)}`, ...foreignNotes(lang, shown.map(headlineOf), { href: germanHref, of: BLOCKS_COPY[lang].place.title.stations, germanOnly: s.germanOnly })];
  return { html: `${notes.map((n) => `<p class="pcard__note">${n}</p>`).join("")}${fold}`, families: [...new Set(shown.flatMap((a) => a.families))] };
}
