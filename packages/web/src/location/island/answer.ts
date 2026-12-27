/**
 * What is asked for a place's cards, and what an answer must be before anything of it goes into the page. Values in,
 * values out; the asking itself is `cards.ts`.
 */
import type { IslandRunConfig } from "./config.js";

type Around = IslandRunConfig["around"];
type Ask = {
  readonly at_: string;
  /** The signature the server put beside a suggestion's own point: with it the point is read as it is and not at its cell. */
  readonly signed_: string | undefined;
  readonly how_: string;
  /** The address's charging filter (`chargingIn`). */
  readonly charging_: string;
  /** Whether the place is the visitor's own position; only that one has the radius `radius_` and changes the main block. */
  readonly own_: boolean;
  readonly radius_: number;
};
/** The ask's body: the area key travels in it, never in the address (the edge's log records addresses). */
export const askBody = (lang: string, around: Around, a: Ask): string =>
  JSON.stringify({
    at: a.at_,
    g: a.signed_,
    lang,
    how: a.how_,
    ...(a.charging_ ? { ev: a.charging_ } : {}),
    ...(around ? { road: around.road, r: a.radius_, s: around.s, ...(around.l ? { l: around.l } : {}), ...(a.own_ ? {} : { main: false }) } : {}),
  });

/**
 * Whether an answer is the cards' markup: the place cards, a motorway's block, or the filler's placeholder, whose class
 * list may go on (`place-fill place-fill--loading`, #1224). A dot stands for its opening quote, so the file's quotes
 * stay paired for the class-vocabulary scan (#922 D2).
 */
export const isCards = (html: string): boolean => /^<(?:section class="(?:place" id="place-cards|mwa" id="motorway-around)"|div class=.place-fill)/.test(html);

type Headers = { readonly headers: { get(name: string): string | null } };
/** A name in an answer's header, percent-encoded there; "" for none or one that does not decode. */
export const nameIn = (res: Headers, header: string): string => {
  try {
    return decodeURIComponent(res.headers.get(header) ?? "");
  } catch {
    return "";
  }
};
/** #1070: where the answer says the position lies, when that is outside Germany. */
export const outsideIn = (res: Headers): string | null => {
  const o = res.headers.get("place-outside");
  return o === "far" || o === "border" ? o : null;
};

/** #1171: the object an answer says the visitor stands at. */
export type Spot = { readonly href_: string; readonly name_: string };
/** The object's page and name; null unless the answer names a page of ours of one of the four kinds. */
export const spotIn = (res: Headers & { readonly status: number }): Spot | null => {
  const href_ = res.headers.get("spot-href") ?? "";
  return res.status === 200 && /^\/[a-z]{2}\/(?:station|fuel|charging|autobahn)\/[a-z0-9][a-z0-9-]*$/.test(href_) ? { href_, name_: nameIn(res, "spot-label") } : null;
};

/** Whether an answer is the suggestions' own list. */
export const isSuggestions = (html: string): boolean => /^<div class="place-suggest[ "]/.test(html);
