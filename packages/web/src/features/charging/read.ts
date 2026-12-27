/**
 * The reads of a charging page:
 *   - `getChargingSite` by the page's slug. The page stands or falls with it: its 404 is the 404 page, another slug in
 *     the answer the gone page (410, never a 301), any other failure a 503.
 *   - `describeLocation` at the site's point, when the site's own answer does not carry it: the town, the Land, the
 *     nearest junction, each credited to the family the answer names for it.
 *   - `listChargingOptions` at the point, the charging card's own read (`chargingCardQuery`): its rows within
 *     `ENERGY_NEAR_M` are the other sites nearby, each a link to its own page, each with its own feed's line.
 */
import type { ApiCache } from "../../api/cache.js";
import { API_MAX_TIMEOUT_MS, apiLangOf } from "../../api/client.js";
import { keyNotFound } from "../../api/pending-operations.js";
import type { BlockRead } from "../../blocks/common.js";
import { gemeindeOf } from "../../blocks/place-fuel.js";
import { LOCATION_PATH, whereaboutsOf, whereaboutsReadOf } from "../../blocks/whereabouts.js";
import { metaOf } from "../../shared/answer-meta.js";
import { noteLocationAsked } from "../../lib/page-timing.js";
import type { Lang } from "../../site/pages.js";
import type { PlaceCardReads } from "../place/reads.js";
import { areaLabelOf } from "./head.js";
import { nearOf } from "./near.js";
import { renderChargingPage } from "./page.js";
import { CHARGING_NEAR_PATH, CHARGING_SITE_PATH, chargingCardQuery } from "./rules.js";
import { siteOf } from "./site.js";

/** What the page's address resolves to: the page, the 404 page, the gone page for an answer under another slug (410, never a 301), or a 503. */
type ChargingResolved =
  | {
      readonly kind: "page";
      readonly html: string;
      readonly at: string | null;
      readonly label: string;
      readonly place: { readonly label: string; readonly slug: string } | null;
      readonly own: { readonly slug: string };
      /** The around block's cards, when the page read them itself (`cardsOf`): its sites nearby are their charging card. */
      readonly cards?: PlaceCardReads;
    }
  /** `said`, here and below: the API said by a problem of its own that the slug names no site (`ApiCache`). */
  | { readonly kind: "missing"; readonly said?: true }
  /** The API answers the site under another slug (this address is an older one), or says by a 410 that the site it named is closed: gone for good. */
  | { readonly kind: "gone"; readonly said?: true }
  | { readonly kind: "failed" };

/** The around block's cards of the site's point, read once its Gemeinde is known (the bundled read), within `timeoutMs`. */
type ChargingCardsOf = (at: string, place: { readonly label: string; readonly slug: string } | null, timeoutMs: number) => Promise<PlaceCardReads>;

const blockOf = (answer: Awaited<ReturnType<ApiCache["get"]>>): BlockRead | null => {
  if (answer.state !== "fresh" && answer.state !== "stale") return null;
  const e = answer.envelope as { readonly data?: unknown; readonly meta?: unknown };
  const meta = metaOf(e.meta);
  return meta === null ? null : { data: e.data, meta, heldMs: answer.ageMs, stale: answer.state === "stale" };
};

/**
 * The reads and the fragment of one site by its page slug (the slug already checked by `isEnergySlug`). With `cardsOf`
 * (the bundled card read) the around block's cards are read here, once the whereabouts name the site's Gemeinde, and
 * the sites nearby are their charging card's rows: the very answer the single nearby read gets (`chargingCardQuery`),
 * so the page asks it once. The page renders as one response, nothing painted before the cards: waiting for them costs
 * the page nothing it did not wait for before, as the cards were asked after the whereabouts in either mode.
 */
export async function readChargingPage(cache: ApiCache, lang: Lang, slug: string, o: { readonly timeoutMs?: number; readonly now?: () => Date; readonly cardsOf?: ChargingCardsOf } = {}): Promise<ChargingResolved> {
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  // the page's one deadline: the reads after the site's are given what is left of it, so a queued read waits within
  // the page's time, never a deadline of its own after it
  const endsAt = Date.now() + (o.timeoutMs ?? API_MAX_TIMEOUT_MS);
  const apiLang = apiLangOf(lang);
  // the one read the page cannot stand without: a refusal (429) with nothing held is asked again (`essential`), so a
  // busy moment of the API's admission is a slower page, not a 503
  const answer = await cache.get<unknown, typeof CHARGING_SITE_PATH>(CHARGING_SITE_PATH, { chargingId: slug }, { apiLang, essential: true, ...t });
  // the API takes the slug, so its 404 is the 404 page (keyNotFound: the operation takes the slug since the contract at ecee25e5)
  if (answer.state === "not-found") {
    const said = answer.said === true ? { said: true as const } : {};
    return answer.gone === true ? { kind: "gone", ...said } : keyNotFound("getChargingSite") === "missing" ? { kind: "missing", ...said } : { kind: "failed" };
  }
  const site = blockOf(answer);
  const s = site === null ? null : siteOf(site.data);
  if (site === null || s === null) return { kind: "failed" };
  if (s.slug !== null && s.slug !== slug) return { kind: "gone" };
  const at = s.lat === null || s.lon === null ? null : `${s.lat.toFixed(5)},${s.lon.toFixed(5)}`;
  // the page's own whereabouts (its town, its Gemeinde): the site's answer carries them; one without them is asked for
  // them, started before any card read when calls queue
  const told = whereaboutsReadOf(site);
  const whereabouts = async (p: string): Promise<BlockRead | null> => {
    if (told !== null) return told;
    noteLocationAsked();
    return blockOf(await cache.get<unknown, typeof LOCATION_PATH>(LOCATION_PATH, { at: p }, { apiLang, first: true, timeoutMs: Math.max(1, endsAt - Date.now()) }));
  };
  let cards: PlaceCardReads | undefined;
  let location: BlockRead | null = null;
  let near: BlockRead | null = null;
  if (at !== null && o.cardsOf !== undefined) {
    location = await whereabouts(at);
    cards = await o.cardsOf(at, location === null ? null : gemeindeOf(location.data, { nearest: true }), Math.max(1, endsAt - Date.now()));
    near = nearOf(cards.charging);
  } else if (at !== null) {
    [location, near] = await Promise.all([
      whereabouts(at),
      // the charging card's own read (one cached answer for both): the sites nearby are its nearest rows
      cache.get<unknown, typeof CHARGING_NEAR_PATH>(CHARGING_NEAR_PATH, chargingCardQuery(at), { apiLang, timeoutMs: Math.max(1, endsAt - Date.now()) }).then((a) => nearOf(blockOf(a))),
    ]);
  }
  const html = renderChargingPage(lang, { site, slug, location, near }, o.now?.() ?? new Date());
  const town = location === null ? null : (whereaboutsOf(location.data).town?.name ?? null);
  const place = location === null ? null : gemeindeOf(location.data, { nearest: true });
  return html === null ? { kind: "failed" } : { kind: "page", html, at, label: areaLabelOf(s, town, slug), place, own: { slug }, ...(cards === undefined ? {} : { cards }) };
}
