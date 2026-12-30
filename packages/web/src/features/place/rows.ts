/** Which rows a listing card shows, and what its rows share with the place's map: their anchors and their marks. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { type PlaceMapMark, svgNameHtml } from "../../blocks/place-map.js";
import { num, str } from "../../shared/json.js";
import type { CardContext } from "./card.js";
import { pointAt } from "./cells.js";
import type { Row } from "./parts.js";

/** The rings, metres: a card shows the rows inside the ring its nearest row falls in. */
export const RINGS = [5_000, 15_000, 50_000] as const;

const byDistance = <T>(rows: readonly T[], metresOf: (x: T) => number | null): readonly { readonly x: T; readonly m: number }[] =>
  rows
    .flatMap((x) => {
      const m = metresOf(x);
      return m === null ? [] : [{ x, m }];
    })
    .sort((a, b) => a.m - b.m);
const statedMetres = (x: Row): number | null => num(x["distanceM"]);

/** The rows inside the ring the nearest one falls in, nearest first, and that ring; one without a distance is none of them. Null when nothing lies inside the last ring. */
export function inRing<T>(rows: readonly T[], metresOf: (x: T) => number | null): { readonly ringM: number; readonly rows: readonly T[] } | null {
  const placed = byDistance(rows, metresOf);
  const ringM = RINGS.find((r) => (placed[0]?.m ?? Infinity) <= r);
  return ringM === undefined ? null : { ringM, rows: placed.filter((r) => r.m <= ringM).map((r) => r.x) };
}

/** The same of an answer's rows, by the distance it states, at most `max` of them. */
export function withinRing<T extends Row>(rows: readonly T[], max: number): { readonly ringM: number; readonly rows: readonly T[] } | null {
  const near = inRing(rows, statedMetres);
  return near === null ? null : { ...near, rows: near.rows.slice(0, max) };
}
/** The nearest rows within `metres`, at most `max`. */
export const nearestWithin = <T extends Row>(rows: readonly T[], metres: number, max: number): readonly T[] => byDistance(rows, statedMetres).filter((r) => r.m <= metres).slice(0, max).map((r) => r.x);

/** The sources rows name as their own. */
export const familiesOf = (rows: readonly Row[]): ReadonlySet<string> => new Set(rows.flatMap((x) => str(x["sourceFamily"]) ?? []));

type MarkedCard = "stations" | "parking" | "lorry" | "charging";
/** The anchor of a card's k-th row, which its mark on the map links. */
export const rowAnchor = (card: MarkedCard, k: number): string => `${card}-r${String(k)}`;
/** A card's items, each under its anchor. */
export const anchored = (card: MarkedCard, items: readonly string[]): readonly string[] => items.map((x, k) => x.replace(/^<li>/u, `<li id="${rowAnchor(card, k)}">`));

/** Whether the map may draw a row of `family`: never OpenStreetMap's or a register that is kept off the map, never a share-alike database's. */
function drawable(r: BlockRead, family: string | null): family is string {
  if (family === null || /^osm|^tuc_|^lorry_(sevas|ivm)/u.test(family)) return false;
  return !r.meta.attribution.some((a) => a.family === family && a.shareAlike === true);
}

type MarksOf = {
  readonly name?: (x: Row) => string | null;
  /** The source its place on the map is credited to; null: the row is not drawn. */
  readonly family?: (x: Row) => string | null;
  /** What a mark says after the name: who may use the place. */
  readonly said?: (x: Row) => string | null;
};
/** The marks of the rows a card shows, in their order: each under its row's anchor, titled with its name after the card's title. */
export function rowMarks(c: CardContext, card: MarkedCard, kind: PlaceMapMark["kind"], read: BlockRead, rows: readonly Row[], { name = (x) => str(x["name"]), family = (x) => str(x["sourceFamily"]), said = () => null }: MarksOf = {}): readonly PlaceMapMark[] {
  const word = BLOCKS_COPY[c.lang].place.title[card];
  return rows.flatMap((x, k) => {
    const at = pointAt(x);
    const source = family(x);
    if (at === null || !drawable(read, source)) return [];
    const [called, more] = [name(x), said(x)];
    return [{ kind, card, state: "neutral" as const, at, anchor: rowAnchor(card, k), titleHtml: [esc(word), ...(called === null ? [] : [svgNameHtml(called)]), ...(more === null ? [] : [esc(more)])].join(" · "), word, family: source, read }];
  });
}
