/** One report as a row: its road's shield, its kind, its words and place, since when, and what its translations owe. */
import { esc, motorwayBadge } from "@viafrei/design";
import { mapLink } from "../../blocks/map-app.js";
import { showsOriginal } from "../../i18n/original.js";
import { foreignHtml, foreignNotes, translationOf, type ForeignText } from "../../shared/translation.js";
import { MOTORWAY_REGISTER, motorwayPath } from "../../site/motorways.js";
import { pathFor, type Lang } from "../../site/pages.js";
import { HOME_COPY, tt, type TileKey } from "../copy.js";
import type { NowReport } from "../germany-now.js";
import { normPhrase } from "../report-text.js";
import { nowOf } from "./part.js";
import type { RenderContext } from "../../shared/render-context.js";
import { germanPlaceHtml, structuredPlace } from "./report-place.js";
import { momentText } from "../../shared/moments.js";

/** A row of a tile: whether a German text of it is left out, and the texts it shows translated. */
export type ReportRow = { readonly html: string; readonly omitted: boolean; readonly translated: readonly ForeignText[] };

/** The road's shield, linked to its page when it is a motorway of the register; an empty one without a road. */
export function shield(lang: Lang, road: string | null): string {
  if (road === null) return `<span class="shield shield--none" aria-hidden="true"></span>`;
  return motorwayBadge(esc(road), { href: MOTORWAY_REGISTER.includes(road) ? motorwayPath(lang, road) : null, label: HOME_COPY[lang].motorwayBadge.replace("{road}", () => road) });
}

/** The roadworks phrase in the page's language, or null when the glossary does not hold it. */
function glossaryPhrase(lang: Lang, what: string): string | null {
  const g = HOME_COPY[lang].roadworks as Readonly<Record<string, string>> | null;
  return g?.[normPhrase(what)] ?? null;
}

const KINDS = ["closure", "accident", "jam", "roadworks", "restriction", "warning"] as const;
const kindKey = (kind: string): TileKey => ((KINDS as readonly string[]).includes(kind) ? (`kind.${kind}` as TileKey) : "kind.other");

/** A report's words in German: the publisher's own, and the place with its ends linked. */
function germanWhere(item: NowReport): string {
  const place = germanPlaceHtml(item.place, item.road);
  return [item.what === null || item.what === "" ? null : esc(item.what), place === "" ? null : place].filter((x): x is string => x !== null).join(" · ");
}

/** A report's words in another language: the glossary's phrase and the structured place, each else the API's translation, marked as one; omitted where there is neither. */
function foreignWhere(lang: Lang, item: NowReport): { readonly where: string } & Omit<ReportRow, "html"> {
  const parts: string[] = [];
  const translated: ForeignText[] = [];
  /** The translation of a text the page has no words of its own for; whether there is one. */
  const said = (original: string | null, v: unknown): boolean => {
    const t: ForeignText = { original: original ?? "", translation: translationOf(v) };
    const words = original === null ? null : foreignHtml(lang, t);
    if (words === null) return false;
    parts.push(words);
    translated.push(t);
    return true;
  };
  const phrase = item.what === null ? null : glossaryPhrase(lang, item.what);
  if (phrase !== null) parts.push(esc(phrase));
  const whatOut = item.what !== null && phrase === null && !said(item.what, item.whatTranslation);
  const place = structuredPlace(lang, item.place, item.road);
  if (place.html !== null) parts.push(place.html);
  const placeOut = place.omitted && !said(item.place.text, item.place.textTranslation);
  return { where: parts.join(" · "), omitted: whatOut || placeOut, translated };
}

/** What stands under the rows of a tile on a page in another language: what its translations owe, with the way to the German tile, then that some text is left out. */
export function rowNotes(lang: Lang, rows: readonly ReportRow[], tile: string, title: string): string {
  const notes = foreignNotes(lang, rows.flatMap((x) => x.translated), { href: `${pathFor("start", "de")}#${tile}`, of: title, germanOnly: "" });
  return [...notes, ...(rows.some((x) => x.omitted) ? [esc(tt(lang, "tile.reports.germanOnly"))] : [])].map((n) => `<p class="tile__sub">${n}</p>`).join("");
}

/** One report. */
export function reportRow(c: RenderContext, item: NowReport): ReportRow {
  const lang = c.lang;
  const { where, omitted, translated } = showsOriginal(lang) ? { where: germanWhere(item), omitted: false, translated: [] } : foreignWhere(lang, item);
  const since = item.since === null ? "" : `<p class="report__time">${esc(tt(lang, "digest.since", { t: momentText(lang, new Date(item.since), nowOf(c)) }))}</p>`;
  // the report's own point on the map and in the visitor's map app, as every row with a point carries them; none without one
  const map = item.location === null ? "" : mapLink(lang, item.location.lat, item.location.lon);
  const sep = where === "" || map === "" ? "" : " · ";
  const whereLine = where === "" && map === "" ? "" : `<p class="report__where">${where}${sep}${map}</p>`;
  const html =
    `<li class="report report--${esc(item.kind)}">` +
    shield(lang, item.road) +
    `<div><p class="report__kind">${esc(tt(lang, kindKey(item.kind)))}</p>` +
    whereLine +
    `</div>${since}</li>`;
  return { html, omitted, translated };
}
