/** One jam near a city as a row, and whether the page may show it. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { showsOriginal } from "../../i18n/original.js";
import { TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { notesOf } from "../../shared/credit-lines.js";
import { isRvwd } from "../../shared/credit-notes.js";
import { nameHtml } from "../../shared/html.js";
import { foreignHtml, translationOf, type ForeignText } from "../../shared/translation.js";
import type { Lang } from "../../site/pages.js";
import { placePath } from "../../site/places.js";
import { slugify } from "../../site/slug.js";
import { HOME_COPY, tt, type CityKey } from "../copy.js";
import type { NowJam } from "../germany-now.js";
import { autobahnHeading, wayOf } from "../report-text.js";
import { nowOf } from "./part.js";
import type { RenderContext } from "../../shared/render-context.js";
import { shield, type ReportRow } from "./report-row.js";
import { CITY_JAM_ROWS, JAM_DELAY_MIN_S } from "./rules.js";
import { berlinClock } from "../../shared/moments.js";
import { fillTile, nameLink } from "./words.js";

/** The city's name in the page's language. */
export const cityName = (lang: Lang, key: string): string => (HOME_COPY[lang].cityNames as Readonly<Record<string, string>>)[key] ?? (HOME_COPY.en.cityNames as Readonly<Record<string, string>>)[key] ?? key;

/** The city's page: its German name's slug (the ten cities are each the only place of their name). */
export const cityPath = (lang: Lang, key: string): string => placePath(lang, slugify((HOME_COPY.de.cityNames as Readonly<Record<string, string>>)[key as CityKey] ?? key));

/** Whether the page may show the jam: a police line whose licence attaches a condition (the Baden-Württemberg RVWD messages) stands on the German page only. */
const mayShow = (c: RenderContext, j: NowJam): boolean => showsOriginal(c.lang) || j.origin !== "police" || !notesOf(c.meta, j.sourceFamily).some(isRvwd);
/** The longest jams the tile names, in the answer's order. */
export const shownJams = (c: RenderContext, longest: readonly NowJam[]): readonly NowJam[] => longest.filter((j) => mayShow(c, j)).slice(0, CITY_JAM_ROWS);

/** That it is a jam, its length, its delay and its city. */
function jamWords(lang: Lang, j: NowJam): string {
  const parts: string[] = [esc(tt(lang, "kind.jam"))];
  if (j.queueKm !== null) parts.push(esc(tt(lang, "jams.km", { km: numberFormat(TAGS[lang], { maximumFractionDigits: 1 }).format(j.queueKm) })));
  if (j.delaySeconds !== null && j.delaySeconds >= JAM_DELAY_MIN_S) parts.push(esc(tt(lang, "jams.delay", { m: Math.round(j.delaySeconds / 60) })));
  parts.push(fillTile(lang, "jams.near", { city: nameLink(cityName(lang, j.city), cityPath(lang, j.city)) }));
  return parts.join(" · ");
}

/** The way the jam goes, in the page's words; "" where the answer names none. */
function wayHtml(lang: Lang, j: NowJam): string {
  const way = wayOf(j.origin === "police" ? j.direction : autobahnHeading(j.where.split(" · ")[1] ?? null));
  if (way?.both === true) return esc(BLOCKS_COPY[lang].entries.dir.both);
  const heading = way?.to ?? "";
  return heading === "" ? "" : fillTile(lang, "jams.towards", { x: nameHtml(heading) });
}

/** Where the jam is: the publisher's words in German; else a police message's translation, whole, its direction in it, or the way alone. */
function jamWhere(lang: Lang, j: NowJam): { readonly where: string } & Omit<ReportRow, "html"> {
  if (showsOriginal(lang)) return { where: esc(j.where), omitted: false, translated: [] };
  if (j.origin !== "police") return { where: wayHtml(lang, j), omitted: false, translated: [] };
  const t: ForeignText = { original: j.text ?? j.where, translation: translationOf(j.textTranslation) };
  const words = foreignHtml(lang, t);
  return words === null ? { where: wayHtml(lang, j), omitted: true, translated: [] } : { where: words, omitted: false, translated: [t] };
}

/** One jam. */
export function jamRow(c: RenderContext, j: NowJam): ReportRow {
  const { lang } = c;
  const { where, omitted, translated } = jamWhere(lang, j);
  const since = j.since === null ? "" : `<p class="report__time">${esc(tt(lang, "jams.since", { t: berlinClock(lang, new Date(j.since), nowOf(c)) }))}</p>`;
  const whereHtml = where === "" ? "" : `<p class="report__where">${where}</p>`;
  const html = `<li class="report report--jam">${shield(lang, j.roads[0] ?? null)}<div><p class="report__kind">${jamWords(lang, j)}</p>${whereHtml}</div>${since}</li>`;
  return { html, omitted, translated };
}
