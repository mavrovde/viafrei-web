/** The rows of the road read, which the roads and the motorways card, the first block and the place's map share. */
import { atOf, type BlockRead } from "../../blocks/common.js";
import { type PlaceMapMark, roadMark } from "../../blocks/place-map.js";
import { limitsUnsaidHtml } from "../../blocks/work-facts.js";
import { showsOriginal } from "../../i18n/original.js";
import { foldRoadSites, siteSituation } from "../../lib/road-sites.js";
import { metresBetween } from "../../shared/geo.js";
import { isObj, objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { placePath } from "../../site/places.js";
import { entryHtml } from "../situation/entry.js";
import { publishedHeadline, whatText } from "../situation/headline.js";
import { messageAnchor, messageTextHtml, translatedNoteHtml } from "../situation/message.js";
import { byTime, rowNow } from "../situation/phase.js";
import type { Situation } from "../situation/situation.js";
import { sourcesOfSituation } from "../situation/sources.js";
import type { CardContext } from "./card.js";
import type { Point } from "./cells.js";
import { inRing } from "./rows.js";
import { PLACE_LIMITS, PLACE_SHOWN } from "./rules.js";

/**
 * Each road row's anchor: the event's (the same on every language's page, whatever the order); a row of no event, or a
 * second row of the same event, keeps its place (an id is never written twice).
 */
export function roadAnchorsOf(rows: readonly Situation[]): readonly string[] {
  const ids = new Set<string>();
  return rows.map((s, i) => {
    const key = (s.eventKey ?? "") === "" ? null : messageAnchor(s.eventKey ?? "");
    const id = key === null || ids.has(key) ? `pr-${String(i)}` : key;
    ids.add(id);
    return id;
  });
}

/** The operator's own sources: their rows on a motorway stand on the motorways card, not on the roads card. */
export const AUTOBAHN_CARD_FAMILIES: ReadonlySet<string> = new Set(["autobahn", "bab_messages"]);
export const isAutobahnCardRow = (s: Situation): boolean => AUTOBAHN_CARD_FAMILIES.has(s.sourceFamily) && /^A[1-9]\d{0,2}$/u.test((s.road ?? "").trim());

export type RoadRow = { readonly s: Situation; readonly anchor: string };
type RoadRows = {
  /** Every row of the roads card's kind, for its counts: what the circle holds, not only what is listed. */
  readonly roads: readonly RoadRow[];
  /** Those of them the roads card lists (`listedOf`). */
  readonly listed: readonly RoadRow[];
  /** The motorways card's. */
  readonly motorways: readonly RoadRow[];
};
/** The road read's rows, each card's first `PLACE_LIMITS.roads`, those whose time has come before those still to come; null when the read failed. The anchors are the whole answer's, so a row keeps its own whichever card lists it. */
export function roadRowsOf(r: BlockRead | null, now: Date, at: Point | null = null): RoadRows | null {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["situations"])) return null;
  const all = objs(r.data["situations"]) as unknown as readonly Situation[];
  const anchors = roadAnchorsOf(all);
  const rows = byTime(all.map((s, i) => ({ s, anchor: anchors[i]! })), (x) => x.s, now).flat();
  const roads = rows.filter((x) => !isAutobahnCardRow(x.s)).slice(0, PLACE_LIMITS.roads);
  return { roads, listed: listedOf(roads, at, now), motorways: rows.filter((x) => isAutobahnCardRow(x.s)).slice(0, PLACE_LIMITS.roads) };
}

/** The kinds that ask for attention: the nearest of them is listed even when it is not among the first rows. */
const ATTENTION_KINDS: ReadonlySet<Situation["kind"]> = new Set(["closure", "accident", "jam"]);
/** A text that starts with a motorway's number: `A1`, `A 3`, `BAB 7`. */
const MOTORWAY_WORDS = /^(?:BAB\s?|A\s?)\d{1,3}(?!\d)/u;
/** A message on no motorway, by its road's number or, where the publisher gives none, by its headline. */
const isStreetRow = (s: Situation): boolean => !MOTORWAY_WORDS.test(s.road ?? s.headline.trim());
const ALWAYS_LISTED = [(s: Situation): boolean => ATTENTION_KINDS.has(s.kind), isStreetRow];

/**
 * The rows the roads card lists: those with a point, nearest first, inside the ring of the nearest, one for each site;
 * the first `PLACE_SHOWN`, then the nearest closure, accident or jam when none of those is one, and the nearest street
 * message when none of them is one. Where the place's point is not known, the API's order under the same rule. The rows
 * still to come follow those whose time has come, in a ring of their own: a nearer one ahead never hides what holds now.
 */
function listedOf(rows: readonly RoadRow[], at: Point | null, now: Date): readonly RoadRow[] {
  const nearOf = (part: readonly RoadRow[]): readonly RoadRow[] => inRing(part, ({ s }) => (at === null ? 0 : s.location === null ? null : metresBetween(at, s.location)))?.rows ?? [];
  const sites = byTime(rows, (x) => x.s, now).flatMap((part) => foldRoadSites(nearOf(part), (x) => x.s)).map((site) => ({ s: siteSituation(site, (x) => x.s), anchor: site.first.anchor }));
  const listed = sites.slice(0, PLACE_SHOWN);
  for (const wanted of ALWAYS_LISTED) {
    if (listed.some((x) => wanted(x.s))) continue;
    const extra = sites.find((x) => wanted(x.s));
    if (extra !== undefined) listed.push(extra);
  }
  return listed;
}

/** Road situations as the roads card lists them (`listedOf`): the station's traffic card lists by it. */
export const listedRoadSituations = (rows: readonly Situation[], at: Point | null, now: Date): readonly Situation[] => listedOf(rows.map((s, i) => ({ s, anchor: String(i) })), at, now).map((x) => x.s);

/** Whether a row is a closure in force: what makes its card urgent. */
export const isShut = (s: Situation, now: Date): boolean => (s.kind === "closure" || s.blocked) && rowNow(s, now) === "in_force";

/**
 * A card's road rows, each the shared entry under its anchor. A message's own text is quoted on the German page; on
 * another language's page it is linked to its row on the German page of `page` (the same rows in the same order).
 */
export function roadItems(lang: Lang, r: BlockRead, rows: readonly RoadRow[], page: string | null): readonly string[] {
  const at = atOf(r);
  return rows.map(({ s, anchor }) => {
    // a row without a description says the publisher's headline as its message; a word of ViaFrei's own is none
    const title = publishedHeadline(s);
    const said = (s.description ?? "").trim() === "" ? { ...s, description: title } : s;
    const text = messageTextHtml(lang, said, page === null ? null : `${placePath("de", page)}#${anchor}`);
    // the German page quotes the description alone: the publisher's headline stands in the row's what line
    const headline = showsOriginal(lang) && text !== null && title !== (said.description ?? "").trim() ? title : "";
    const entry = { situation: s, sources: sourcesOfSituation(r.meta.attribution, s), ...(headline === "" ? {} : { what: `${whatText(lang, s)} · ${headline}` }), ...(text === null ? {} : { wordingHtml: text.line, tail: text.fold }) };
    return `<li id="${anchor}">${entryHtml(lang, entry, at)}</li>`;
  });
}

/** What stands once under a list of road rows: that a limit not stated is not published, and what the translations shown owe. */
export function roadNotesHtml(lang: Lang, rows: readonly RoadRow[]): string {
  const shown = rows.map((x) => x.s);
  const translated = translatedNoteHtml(lang, shown);
  return limitsUnsaidHtml(lang, shown) + (translated === null ? "" : `<p class="pcard__note">${translated}</p>`);
}

/** The marks of the road rows a card shows, each under its row's anchor. */
export const roadMarks = (card: "roads" | "motorways", rows: readonly RoadRow[] | undefined, read: BlockRead | null, c: CardContext): readonly PlaceMapMark[] => (read === null ? [] : (rows ?? []).flatMap((x) => roadMark(c.lang, x.s, x.anchor, card, read, c.now) ?? []));
