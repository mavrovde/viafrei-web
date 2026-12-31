/**
 * The route of a place's fuel prices (`GET /fragment/place-fuel`, viafrei-web#13): who may see them, what is asked first,
 * and which list is read, the stations around the place (`place-fuel.ts`) or those of a whole town (`features/town-energy`).
 */
import type { ApiCache } from "../api/cache.js";
import { readTownFuel, renderTownFuel, TOWN_FUEL_GRADE } from "../features/town-energy/fuel-list.js";
import { fuelAnswer, refillOf } from "../lib/fuel-fragment.js";
import { askRefresh, fillCounter, fillOf, FUEL_FILL_HEAD_STEPS, FUEL_FILL_MIN_MS, FUEL_FILL_POLLS_SEEN, FUEL_REFRESH_BG_MS, personAsks, type PostLike, type RefreshTarget } from "../lib/fuel-refresh.js";
import { PLACE_FUEL_FRAGMENT_ON, placeFuelQuery } from "../lib/place-fuel.js";
import { isObj } from "../shared/json.js";
import type { Lang } from "../site/pages.js";
import { FUEL_NONE, type FuelRead, fuelNoteHtml, isGrade, placeFuelRefused, placePointOf, readPlaceFuel, renderPlaceFuel } from "./place-fuel.js";

/** The read without the station whose page slug is `slug` (rows of another shape stay, for `renderPlaceFuel` to judge). */
function withoutStation(f: FuelRead, slug: string): FuelRead {
  if (!Array.isArray(f.read.data)) return f;
  const data: unknown[] = f.read.data.filter((r: unknown) => !(isObj(r) && r["slug"] === slug));
  return { ...f, read: { ...f.read, data } };
}

type PlaceFuelApiOptions = {
  readonly cache: ApiCache;
  readonly timeoutMs: number;
  readonly now?: () => Date;
  /** #712: the site door a person's view asks first (none: nothing asked), and an injectable POST for the tests. */
  readonly refreshUrl?: RefreshTarget | undefined;
  readonly refreshFetch?: PostLike;
  /** The official key of a town by its page's slug, for its page on fuel (`town=1`); null: it has none, undefined: not known now. */
  readonly agsOf?: (slug: string) => Promise<string | null | undefined>;
};

/**
 * `GET /fragment/place-fuel` on the API path: 404 for a malformed request or a slug that is no place, the sentence with
 * no read for a request that is not a person's view, 503 when the place could not be read, 502 when the prices could
 * not, else 200 with the card. A pager's page (`from`) is not this path's: its card lists no more than it shows.
 */
export async function placeFuelApiRoute(req: Request, o: PlaceFuelApiOptions): Promise<Response> {
  const q = placeFuelQuery(new URL(req.url));
  if (q?.page !== "") return fuelAnswer(404, "");
  const lang = q.lang as Lang;
  // (h) the off switch and (c) the D4 gate: anything but a person's view is the sentence, and the API is asked nothing
  const person = PLACE_FUEL_FRAGMENT_ON && personAsks({ method: req.method, headers: req.headers, url: req.url }, "fragment");
  if (!person) return fuelAnswer(200, placeFuelRefused(lang));
  const [at, ags] = await Promise.all([placePointOf(o.cache, lang, q.slug, { timeoutMs: o.timeoutMs }), q.town ? o.agsOf?.(q.slug) : null]);
  if (at === null || (q.town && ags === null)) return fuelAnswer(404, "");
  if (at === undefined || ags === undefined) return fuelAnswer(503, "");
  // #712: a person's view asks the site door first, about the place's point answered as its Gemeinde (`snap`, #564);
  // `held=1` (the home's automatic reload) asks nothing. A refresh still pending in the queue is wrapped to be re-read
  // (`data-vf-refill`) until it settles.
  const reqUrl = new URL(req.url);
  const note = q.held ? null : await askRefresh(`pt:${at}`, { url: o.refreshUrl, timeoutMs: FUEL_REFRESH_BG_MS, snap: true, ...(o.refreshFetch === undefined ? {} : { fetchImpl: o.refreshFetch }) });
  const polls = fillCounter(Number(reqUrl.searchParams.get("polls")), FUEL_FILL_POLLS_SEEN);
  const head = fillCounter(Number(reqUrl.searchParams.get("head")), FUEL_FILL_HEAD_STEPS);
  const next = fillOf(note, polls > 0 ? "fill" : "page", polls, head);
  const grade = /grade=([a-z0-9_]{1,16})/.exec(q.grade)?.[1] ?? null;
  // the card under the refresh's outcome, wrapped to be asked again while the refresh still waits in the queue
  const answered = (drawn: string): Response => {
    const card = drawn === FUEL_NONE ? drawn : withFuelNote(drawn, fuelNoteHtml(lang, note));
    // an empty card has no place for the wait, and is not asked again
    return fuelAnswer(200, next === null ? card : refillOf("place-fuel", card, next.delayMs ?? FUEL_FILL_MIN_MS, next.polls, next.head));
  };
  if (ags !== null) {
    const sorted = isGrade(grade) ? grade : TOWN_FUEL_GRADE;
    const town = await readTownFuel(o.cache, lang, ags, sorted, { timeoutMs: o.timeoutMs });
    return town === null ? fuelAnswer(502, "") : answered(renderTownFuel(lang, town, sorted, o.now?.()));
  }
  const f = await readPlaceFuel(o.cache, lang, at, { timeoutMs: o.timeoutMs });
  if (f === null) return fuelAnswer(502, "");
  // #1188 AC 2: under a fuel station's own page its station is no row of the card (`not`, a page slug by its shape)
  const own = q.not === "" ? null : q.not.slice("&not=".length);
  return answered(renderPlaceFuel(lang, own === null ? f : withoutStation(f, own), grade, o.now?.()));
}

/** The card with the note as its last line (inside its root element); no note leaves it as it is. */
function withFuelNote(card: string, note: string): string {
  const end = card.lastIndexOf("</div>");
  return card.slice(0, end) + note + card.slice(end);
}
