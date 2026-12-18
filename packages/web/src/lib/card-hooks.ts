/**
 * Rows #13 and #26 of the move off the digest: the refresh hooks of the cards viafrei-api renders. A card the person may
 * refresh in place carries its fragment address (`data-card`, `/fragment/card?…`, which re-reads the API), its cadence
 * when it has one (`data-refresh`, the digest's table: the departures by the minute, the road events every two, the
 * charger, car-park and warning states every five; a static list only by hand), its two sentences and the ↻ in its
 * head — a real link to the page at the card, so a page without script reloads there. The fuel card is never one (its
 * prices are the page script's, #1065). The Ampel (#1114) is one too: a region, not an article, refreshed with the roads.
 */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../blocks/copy.js";
import type { Lang } from "../site/pages.js";
import { placePath } from "../site/places.js";
import { stationPath } from "../site/stations.js";
import { SETTINGS } from "./settings.js";

/** The public route of a card's refresh (the digest's `CARD_FRAGMENT_PATH`). */
export const CARD_REFRESH_ROUTE = "/fragment/card";

/** The place cards' cadences, seconds (the digest's `CARD_REFRESH_SECONDS`); null: refreshed by hand only. */
export const PLACE_REFRESH_SECONDS: Readonly<Record<string, number | null>> = {
  ampel: SETTINGS.cardRefreshRoadsS,
  stations: SETTINGS.cardRefreshDeparturesS,
  roads: SETTINGS.cardRefreshRoadsS,
  motorways: SETTINGS.cardRefreshRoadsS,
  charging: SETTINGS.cardRefreshStatesS,
  parking: SETTINGS.cardRefreshStatesS,
  warnings: SETTINGS.cardRefreshStatesS,
  lorry: null,
  groceries: null,
  health: null,
  money: null,
  food: null,
  lodging: null,
  garage: null,
  police: null,
  toilets: null,
  neighbours: null,
  speed: null,
};

/** A station page's live cards' cadences, seconds (the digest's `STATION_LIVE_REFRESH_SECONDS`). */
export const STATION_REFRESH_SECONDS: Readonly<Record<string, number>> = {
  board: SETTINGS.cardRefreshDeparturesS,
  arrivals: SETTINGS.cardRefreshDeparturesS,
  alerts: SETTINGS.cardRefreshRoadsS,
  nearby: SETTINGS.cardRefreshDeparturesS,
  lifts: SETTINGS.cardRefreshStatesS,
  platforms: SETTINGS.cardRefreshStatesS,
  around: SETTINGS.cardRefreshStatesS,
};

/** Where the cards come from: a place page's slug, a station page's live cards, or the place cards of a station's position. */
export type CardOrigin = { readonly place: string } | { readonly station: string; readonly area?: true; readonly choice?: string };

/** The cards of one origin: the article id's prefix, the cadence table, the fragment's own parameters. */
function shapeOf(origin: CardOrigin): { readonly prefix: string; readonly table: Readonly<Record<string, number | null>>; readonly query: string } {
  if ("place" in origin) return { prefix: "pcard-", table: PLACE_REFRESH_SECONDS, query: `place=${encodeURIComponent(origin.place)}` };
  if (origin.area === true) return { prefix: "pcard-", table: PLACE_REFRESH_SECONDS, query: `station=${encodeURIComponent(origin.station)}&area=1` };
  return { prefix: "pcard-station-", table: STATION_REFRESH_SECONDS, query: `station=${encodeURIComponent(origin.station)}${origin.choice === undefined || origin.choice === "" ? "" : `&${origin.choice}`}` };
}

/** A card's anchor on its page: the Ampel's own (`place-ampel`), else the article's. */
export const cardAnchorOf = (prefix: string, card: string): string => (card === "ampel" ? "place-ampel" : `${prefix}${card}`);

/** The card's own fragment: what `/fragment/card` answers for it. */
export const cardFragmentOf = (lang: Lang, origin: CardOrigin, card: string): string => `${CARD_REFRESH_ROUTE}?${shapeOf(origin).query}&card=${card}&lang=${lang}`;

/**
 * Every refreshable card of `html` with its hooks: its data on the article, its ↻ before the head closes. A card already
 * hooked, or one outside the origin's table, is left as it is.
 */
export function withRefreshHooks(lang: Lang, html: string, origin: CardOrigin): string {
  const { prefix, table } = shapeOf(origin);
  const page = "place" in origin ? placePath(lang, origin.place) : stationPath(lang, origin.station);
  const c = BLOCKS_COPY[lang].refresh;
  const open = new RegExp(`<(article|div role="region") class="pcard[^"]*" id="(?:${prefix}([a-z]+)|(place-ampel))"`, "gu");
  let out = "";
  let from = 0;
  for (const m of html.matchAll(open)) {
    const card = m[3] === undefined ? (m[2] ?? "") : "ampel";
    const start = m.index;
    if (!(card in table) || start < from) continue;
    const headEnd = html.indexOf("</header>", start);
    const tagEnd = html.indexOf(">", start);
    if (headEnd < 0 || tagEnd < 0 || html.slice(start, tagEnd).includes("data-card=")) continue;
    const every = table[card] ?? null;
    const attrs = ` data-card="${esc(cardFragmentOf(lang, origin, card))}"${every === null ? "" : ` data-refresh="${every}"`} data-updated="${esc(c.updated)}" data-failed="${esc(c.failed)}"`;
    const link = `<a class="pcard__refresh" href="${esc(`${page}#${cardAnchorOf(prefix, card)}`)}" rel="nofollow" aria-label="${esc(c.label)}" title="${esc(c.label)}"><span aria-hidden="true">↻</span></a>`;
    const tag = tagEnd;
    out += html.slice(from, tag) + attrs + html.slice(tag, headEnd) + link + "</header>";
    from = headEnd + "</header>".length;
  }
  return out + html.slice(from);
}

/** One card of a page's HTML by its id (an article, or the Ampel's region), with all it holds; null when the page shows none. */
export function articleOf(html: string, id: string): string | null {
  const open = new RegExp(`<(article|div)\\b[^>]* id="${id}"`, "u").exec(html);
  if (open === null) return null;
  const name = open[1] ?? "article";
  let depth = 0;
  const tags = new RegExp(`<\\/?${name}\\b`, "gu");
  tags.lastIndex = open.index;
  for (let m = tags.exec(html); m !== null; m = tags.exec(html)) {
    depth += m[0].startsWith("</") ? -1 : 1;
    if (depth === 0) {
      const end = html.indexOf(">", m.index);
      return end < 0 ? null : html.slice(open.index, end + 1);
    }
  }
  return null;
}
