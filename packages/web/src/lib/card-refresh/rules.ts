/**
 * What the refresh of a card decides, as values: how long it waits, which address it asks, what the page's own address
 * says after a filter was used, which link belongs to the board. No page and no network here.
 */
import { CHARGING_PAIR } from "../charging-pair.js";

/** A card's cadence in ms, from its `data-refresh` (seconds); 0 for a card that never refreshes by itself. */
export const cadenceOf = (seconds: string | null): number => {
  const n = Number(seconds);
  return n > 0 ? n * 1000 : 0;
};
/** The wait before the next refresh: the cadence, doubled once per failure. */
export const waitOf = (cadence: number, fails: number): number => cadence * 2 ** fails;

/** One choice of a form or a link: a key and its value. */
export type Pair = readonly [key: string, value: string];
const pairsIn = (query: string): string[] => query.split("&").filter((p) => p !== "");
const pageQuery = (search: string): string[] => pairsIn(search.replace(/^\?/, ""));
const queryOf = (pairs: readonly string[]): string => (pairs.length > 0 ? `?${pairs.join("&")}` : "");

/**
 * The address a refresh asks: the card's own, with the pages it shows (#938: an expanded card stays expanded) and, for
 * the charging card, the address's filter (#1081: it stays filtered). Only a fragment of this origin is ever asked: the
 * path's start is written here, what the page says comes after it.
 */
export const askOf = (card: string, pages: number, charging: boolean, search: string): string => {
  const [path = "", ...query] = card.split("?");
  const filter = charging ? pageQuery(search).filter((p) => CHARGING_PAIR.test(p)) : [];
  return `/fragment/${path.replace(/^\/fragment\//, "")}?${[query.join("?"), ...(pages > 1 ? [`pages=${String(pages)}`] : []), ...filter].join("&")}`;
};

/** The page's query with the charging form's choices in place of the ones it had. */
export const withCharging = (search: string, form: Pick<FormData, "get" | "getAll">): string => {
  const list = (key: string): string[] => {
    const xs = form.getAll(key) as string[];
    return xs.length > 0 ? [`${key}=${xs.join(",")}`] : [];
  };
  const operator = form.get("ev_op");
  return queryOf([
    ...pageQuery(search).filter((p) => !p.startsWith("ev_")),
    ...(operator ? [`ev_op=${encodeURIComponent(operator as string)}`] : []),
    ...list("ev_kw"),
    ...list("ev_plug"),
    ...(form.get("ev_free") === "1" ? ["ev_free=1"] : []),
    ...list("ev_term"),
  ]);
};

const decoded = (s: string): string | null => {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
};
/** The address keys of a station board's choices (`features/station/choice.ts`). */
export const BOARD_KEYS: readonly string[] = ["side", "mode", "platform", "to", "line", "time", "at", "issues", "stepfree"];
const isBoardPair = (pair: string): boolean => {
  const key = pair.split("=")[0] ?? "";
  return BOARD_KEYS.includes(decoded(key) ?? key);
};
const chosen = (pairs: readonly Pair[]): string[] => pairs.filter(([k, v]) => v !== "" && BOARD_KEYS.includes(k)).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
/** The page's query with the board's choices in place of the ones it had. */
export const withBoard = (search: string, pairs: readonly Pair[]): string => queryOf([...pageQuery(search).filter((p) => !isBoardPair(p)), ...chosen(pairs)]);
/** The board card's address with the choices in place of the ones it had. */
export const boardCardOf = (card: string, pairs: readonly Pair[]): string => {
  const at = card.indexOf("?") + 1;
  return [card.slice(0, at) + pairsIn(card.slice(at)).filter((p) => !isBoardPair(p)).join("&"), ...chosen(pairs)].join("&");
};

/** The choices a link carries in its query; one that does not decode is dropped. */
export const pairsOf = (href: string): readonly Pair[] => {
  const [, query = ""] = /^[^#?]*\?([^#]*)/.exec(href) ?? [];
  const pairs: Pair[] = [];
  for (const p of pairsIn(query)) {
    const at = p.indexOf("=");
    const key = decoded(at < 0 ? p : p.slice(0, at));
    const value = decoded(at < 0 ? "" : p.slice(at + 1).replace(/\+/g, " "));
    if (key !== null && value !== null) pairs.push([key, value]);
  }
  return pairs;
};
/** Whether a link leads to this page's own board (a suggested name, a line of "Linien hier", the reset). */
export const isOwnBoard = (href: string, path: string): boolean => {
  const at = href.indexOf("#");
  return at > 0 && href.slice(at) === "#pcard-station-board" && href.slice(0, at).split("?")[0] === path;
};

/** The tab a key leads to from the `at`-th of `count` (the WAI-ARIA tabs pattern); -1 for any other key. */
export const tabAfter = (key: string, at: number, count: number): number => {
  if (key === "ArrowRight") return (at + 1) % count;
  if (key === "ArrowLeft") return (at - 1 + count) % count;
  return key === "Home" ? 0 : key === "End" ? count - 1 : -1;
};
