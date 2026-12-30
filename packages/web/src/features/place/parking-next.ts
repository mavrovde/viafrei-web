/**
 * The next pages of the parking card's two long lists, each behind one line: the publishers' sites and OpenStreetMap's car
 * parks. The page holds the first page of a list alone; opening the line asks `/fragment/more?card=parking` for the next
 * rows, one read of the API (`parking-more.ts`), and the answer ends with the line for those after it.
 */
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { isLang } from "../../i18n/index.js";
import { stepFold } from "../../shared/folds.js";
import type { Lang } from "../../site/pages.js";
import { placePath } from "../../site/places.js";
import { atText, type Point, pointOf } from "./cells.js";

/** The card's name, in its anchor and in the address of a step. */
export const CARD = "parking";
const LISTS = ["sites", "mapped"] as const;
/** `from`: how many rows of the answer stand before it; `ride`: of the sites, how many of the share-alike database's, whose block comes after them; `after`: the cursor of the page of OpenStreetMap's car parks it goes on in, null for the first. */
export type ParkingAsk = { readonly list: (typeof LISTS)[number]; readonly at: Point; readonly from: number; readonly ride: number; readonly after: string | null };

const POINT = /^-?\d{1,2}(?:\.\d{1,14})?,-?\d{1,3}(?:\.\d{1,14})?$/u;
/** A cursor as the API gives and takes it (`osm_cursor`). */
const CURSOR = /^\d{1,4}$/u;
const COUNT = /^\d{1,3}$/u;

/** The line that opens the next rows. The script reads out no count, for none is known before. Without it the line holds a link: to the card on its place's page (`page`, its slug), else to the rows themselves. */
export function parkingFold(lang: Lang, ask: ParkingAsk, page: string | null): string {
  const asked = new URLSearchParams({ card: CARD, list: ask.list, lang, at: atText(ask.at), from: String(ask.from), ...(ask.list === "sites" ? { ride: String(ask.ride) } : {}), ...(ask.after === null ? {} : { after: ask.after }) });
  const url = `/fragment/more?${asked.toString()}`;
  const c = BLOCKS_COPY[lang];
  return stepFold(c.place.parking.next, url, page === null ? url : `${placePath(lang, page)}#pcard-${CARD}`, { ...c.pager, loaded: "" });
}

/** The public request read, or null when it is malformed. */
export function parkingAskOf(params: URLSearchParams): (ParkingAsk & { readonly lang: Lang }) | null {
  const v = (k: string): string => params.get(k) ?? "";
  const [lang, at, from, ride, after] = [v("lang"), v("at"), v("from"), params.get("ride") ?? "0", params.get("after")];
  const list = LISTS.find((l) => l === v("list"));
  const point = POINT.test(at) ? pointOf(at) : null;
  if (v("card") !== CARD || list === undefined || !isLang(lang) || point === null || !COUNT.test(from) || !COUNT.test(ride)) return null;
  if (after !== null && (list !== "mapped" || !CURSOR.test(after))) return null;
  return { lang, list, at: point, from: Number(from), ride: Number(ride), after };
}
