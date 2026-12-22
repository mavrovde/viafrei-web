/**
 * What a place key in a fragment's request may be read at (`POST /fragment/place`, `POST /fragment/motorway-around`):
 * decided before any read, so a refusal costs no API call.
 *
 * The two routes take the key from the request's body, and part of what asks them is built on the visitor's device
 * and was never seen by the server: the cell of "use my location" (rounded on the device, a privacy rule that stays),
 * a place remembered in the browser. So a signature cannot be asked of every request. The rule instead:
 *
 *  - a key the SERVER issued (a page's placeholder, `lib/fill.ts`; a suggestion's own point, `blocks/site-search.ts`)
 *    carries an expiry and a signature (`lib/fragment-token.ts`): read as asked, whoever sends it;
 *  - anything else must be a request from a page of this site by its shape (`asksFromPage`; `approvedAgentAsks`: a
 *    search engine's or an AI assistant's renderer, Lighthouse; or a verified crawler's class), and then only two kinds of key are read:
 *      - a catalogue key (`ags:`, `slug:`, `plz:`, `dst:`, `poi:`): it names a place the site has a public page or
 *        card for, and returns what that page shows; a remembered place keeps working for any length of time;
 *      - a point (`pt:`) inside the box around Germany, read at its cell of the site's grid (`cellKey`, the cell a
 *        device rounds to), never finer. A point on the grid is its own cell; one off the grid (a place remembered
 *        on the device, a suggestion whose signature ran out) is read at its cell, not refused: a visitor does not
 *        lose a remembered place. So the points read without a signature are a finite set the site defines.
 *    A point outside the box is far from Germany: answered so without a read.
 *  - anything else is refused: 403, empty, nothing read.
 *
 * The rounding is done here and not in the page's script: the location island has no bytes left for it (its budget,
 * `test/location.test.ts`), and here it also holds for a script an open tab still runs.
 * A signature that ran out or was changed is no refusal by itself: the key is judged as an unsigned one, so a page
 * left open recovers by itself. The device's point is never signed, never logged, and never written to a URL.
 */
import { currentAgentClass } from "./agent-class.js";
import { fragmentKeys, fragmentExpiry, signFragment, verifyFragment, type FragmentKeys } from "./fragment-token.js";
import { approvedAgentAsks, asksFromPage, type AskingRequest } from "./fuel-refresh.js";
import { cellKey } from "../location/ladder.js";

/** The scope of a body a page's placeholder carries for `POST /fragment/place`: its language, key and snap. */
export const PLACE_FILL_SCOPE = "place";
export const PLACE_FRAGMENT_PATH = "/fragment/place";
export const AROUND_FRAGMENT_PATH = "/fragment/motorway-around";
/**
 * The scope of a point the server hands to the location island (a suggestion's own point), which asks the place
 * cards or a motorway's surroundings with it.
 */
export const PLACE_KEY_SCOPE = "place-key";

/**
 * The box around Germany a point must lie in to be read: the country's extent (47.27 to 55.06 N, 5.87 to 15.04 E)
 * widened by one degree on every side, more than the border rule's reach (`BORDER_NEAR_M`), so every position the
 * place cards answer with a border town is inside it. Geography, not a tunable limit.
 */
export const POINT_BOX = { south: 46.27, north: 56.06, west: 4.87, east: 16.04 } as const;

const POINT = /^pt:(-?\d{1,2}(?:\.\d{1,6})?),(-?\d{1,3}(?:\.\d{1,6})?)$/u;

/** What a test names instead of the process's keys and clock. */
export type AskSigning = { readonly keys?: FragmentKeys | undefined; readonly nowMs?: number };

/**
 * What the server puts beside `values` under `scope`: `g`, the expiry and the signature as one text
 * (`<expiry>.<signature>`, one field so the island carries it at the least bytes); nothing without a key.
 */
export function signedAsk(scope: string, values: readonly string[], o: AskSigning = {}): { readonly g?: string } {
  const keys = "keys" in o ? o.keys : fragmentKeys();
  if (keys === undefined) return {};
  const x = fragmentExpiry(o.nowMs ?? Date.now());
  return { g: `${String(x)}.${signFragment(keys.current, scope, values, x)}` };
}

/** Whether `body` carries (`g`) the server's unexpired signature for `values` under `scope`. */
export function askSigned(scope: string, values: readonly string[], body: Readonly<Record<string, unknown>>, o: AskSigning = {}): boolean {
  const g = body["g"];
  if (typeof g !== "string") return false;
  const dot = g.indexOf(".");
  return verifyFragment({ keys: "keys" in o ? o.keys : fragmentKeys(), scope, values, expires: g.slice(0, Math.max(dot, 0)), signature: g.slice(dot + 1), nowMs: o.nowMs ?? Date.now() }) === "ok";
}

export type KeyAsk =
  /** Read `at`: the key as asked, or an unsigned point's cell. `signed`: the server issued it. */
  | { readonly kind: "read"; readonly at: string; readonly signed: boolean }
  /** A point outside the box around Germany: far, answered without a read. */
  | { readonly kind: "far" }
  /** Neither signed nor a page's request: nothing is read. */
  | { readonly kind: "refused" };

/**
 * The key a request may be read at. `at` is a place key by its shape already (`isPlaceKey`, the route's own check);
 * `signed`: the body carries the server's signature for it.
 */
export function keyAskOf(req: AskingRequest, at: string, signed: boolean): KeyAsk {
  if (signed) return { kind: "read", at, signed: true };
  if (currentAgentClass() !== "search" && !asksFromPage(req) && !approvedAgentAsks(req)) return { kind: "refused" };
  const m = POINT.exec(at);
  if (m === null) return { kind: "read", at, signed: false };
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  if (lat < POINT_BOX.south || lat > POINT_BOX.north || lon < POINT_BOX.west || lon > POINT_BOX.east) return { kind: "far" };
  const cell = cellKey(lat, lon);
  // a point on the grid keeps its own spelling (the island compares the answer's key with the one it asked)
  return { kind: "read", at: cell === `pt:${String(lat)},${String(lon)}` ? at : cell, signed: false };
}
