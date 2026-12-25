/**
 * The stops card's service alerts, as 0.11.7's `stationsPiece` wrote them (`alertSentence`, its "Alle Meldungen" block):
 * the first alert in one line under the stops ("⚠" and the German headline, cut to a line; elsewhere the facts in the
 * page's words), then, when there is more to say than that line, "Alle Meldungen (N)" in a fold: every listed alert with
 * its lines, the stops it names and its end, and how many more there are.
 *
 * The API (`listStopBoards`) gives each stop's alerts (`StopBoard.alerts`): a message carried on several stops is one
 * alert here, its lines and the stops it names joined. Only an alert whose `namesStop` is true says "an" that stop; one a
 * stop carries for its lines or its Kreis (0.11.7's selection, `namesStop` false) is listed without it. The fold lists
 * every alert the answer carries (the API reads at most 12; `WEB_STATION_ALERTS_SHOWN`): N is `alertsTotal`, and
 * "Weitere Meldungen" names only its part past the alerts listed. Each listed alert is credited by the families that
 * carry it (`sourceFamilies`) in the card's foot; an alert not listed is not credited.
 */
import { esc } from "@viafrei/design";
import { berlinWhen, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { SETTINGS } from "../lib/settings.js";
import type { Lang } from "../site/pages.js";
import { showsOriginal } from "../i18n/original.js";

const STATION_ALERTS_SHOWN = SETTINGS.stationAlertsShown;
const ALERT_SHORT = SETTINGS.alertHeadlineShort;
const ALERT_FULL = SETTINGS.alertHeadlineFull;

type Alert = { readonly header: string; readonly lines: readonly string[]; readonly stops: readonly string[]; readonly until: Date | null; readonly families: readonly string[] };

const isObj = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === "object" && v !== null && !Array.isArray(v);
const strs = (v: unknown): readonly string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : []);
const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;

/** A headline past `max` characters, cut at the last whole word before it, with " …" (0.11.7's `cutHeadline`). */
export const cutHeadline = (h: string, max: number): string => (h.length > max ? `${h.slice(0, max).replace(/\s+\S*$/u, "")} …` : h);

/** The answer's alerts, one per message (its headline and end), in the order the stops carry them. */
export function alertsOf(data: unknown): readonly Alert[] {
  const stops = isObj(data) && Array.isArray(data["stops"]) ? data["stops"].filter(isObj) : [];
  const byMessage = new Map<string, { header: string; lines: Set<string>; stops: string[]; until: Date | null; families: Set<string> }>();
  for (const st of stops) {
    const name = typeof st["name"] === "string" ? st["name"] : "";
    for (const a of Array.isArray(st["alerts"]) ? st["alerts"].filter(isObj) : []) {
      const header = typeof a["header"] === "string" ? a["header"].trim() : "";
      if (header === "") continue;
      const until = typeof a["until"] === "string" && Number.isFinite(Date.parse(a["until"])) ? new Date(a["until"]) : null;
      const key = `${header}\u0000${until?.toISOString() ?? ""}`;
      const m = byMessage.get(key) ?? { header, lines: new Set<string>(), stops: [], until, families: new Set<string>() };
      for (const l of strs(a["lines"])) m.lines.add(l);
      for (const f of strs(a["sourceFamilies"])) m.families.add(f);
      if (a["namesStop"] === true && name !== "" && !m.stops.includes(name)) m.stops.push(name);
      byMessage.set(key, m);
    }
  }
  return [...byMessage.values()].map((m) => ({ header: m.header, lines: [...m.lines].sort((a, b) => a.localeCompare(b, "de", { numeric: true })), stops: m.stops, until: m.until, families: [...m.families] }));
}

/** An alert in one sentence: the German headline on the German page, the facts in the page's words elsewhere. */
function alertSentence(lang: Lang, a: Alert, now: Date, full: boolean): string {
  const s = BLOCKS_COPY[lang].place.stations;
  const lines = a.lines.length === 0 ? "" : esc(fill(s.alertLines, { lines: "\u0000" })).replace("\u0000", () => a.lines.map(nameHtml).join(", "));
  const at = a.stops.length === 0 ? "" : esc(fill(s.alertAt, { stops: "\u0000" })).replace("\u0000", () => a.stops.map(nameHtml).join(", "));
  const until = a.until === null ? "" : esc(fill(s.alertUntil, { t: berlinWhen(lang, a.until, now) }));
  if (showsOriginal(lang)) {
    const facts = full ? [lines, at, until].filter((x) => x !== "").join(" · ") : "";
    return `<span class="pcard__official" lang="de">${esc(cutHeadline(a.header, full ? ALERT_FULL : ALERT_SHORT))}</span>${facts === "" ? "" : ` · ${facts}`}`;
  }
  return `<strong>${esc(s.alert)}</strong>${[lines, at, until]
    .filter((x) => x !== "")
    .map((x) => ` · ${x}`)
    .join("")}`;
}

/** The card's alerts: the first-alert note, the "Alle Meldungen (N)" fold, and the families to credit (those shown). */
export function stopAlertsHtml(lang: Lang, r: BlockRead, now: Date): { readonly html: string; readonly families: readonly string[] } {
  const s = BLOCKS_COPY[lang].place.stations;
  const all = alertsOf(r.data);
  const first = all[0];
  if (first === undefined) return { html: "", families: [] };
  const shown = all.slice(0, STATION_ALERTS_SHOWN);
  const stated = isObj(r.data) && typeof r.data["alertsTotal"] === "number" && Number.isInteger(r.data["alertsTotal"]) ? r.data["alertsTotal"] : null;
  const total = Math.max(stated ?? all.length, all.length);
  const notes = [`<span aria-hidden="true">⚠</span> ${alertSentence(lang, first, now, false)}`, ...(s.germanOnly === "" ? [] : [esc(s.germanOnly)])];
  // the German note is the headline alone (cut to a line); elsewhere it already carries every fact
  const firstSaysAll = !showsOriginal(lang) || (first.header.length <= ALERT_SHORT && first.lines.length === 0 && first.stops.length === 0 && first.until === null);
  const more = total - shown.length;
  const fold =
    total > 1 || !firstSaysAll
      ? `<details class="pcard__more"><summary class="pcard__moresum">${esc(fill(s.alertsAll, { n: total }))}</summary><div class="pcard__morebody"><ul class="pcard__list">${shown.map((a) => `<li>${alertSentence(lang, a, now, true)}</li>`).join("")}</ul>${more > 0 ? `<p class="pcard__note">${esc(fill(s.alertsMore, { n: more }))}</p>` : ""}</div></details>`
      : "";
  // what is shown is credited: the first alert always, the listed ones when the fold lists them
  const credited = fold === "" ? [first] : shown;
  return { html: `${notes.map((n) => `<p class="pcard__note">${n}</p>`).join("")}${fold}`, families: [...new Set(credited.flatMap((a) => a.families))] };
}
