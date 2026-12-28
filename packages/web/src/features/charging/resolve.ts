/** What a charging page's address resolves to: the page, the 404 page, the gone page, a 301 to its current address, or a 503. */
import type { ApiCache } from "../../api/cache.js";
import { API_MAX_TIMEOUT_MS } from "../../api/client.js";
import { energyHeadOf, type EnergyPageAnswer } from "../../lib/energy-page.js";
import type { ObjectArea } from "../../lib/object-area.js";
import { cardsLater, cardsLaterArea } from "../../lib/place-cards-later.js";
import { energyPath, isEnergySlug } from "../../site/energy.js";
import type { Lang } from "../../site/pages.js";
import { readPlaceCardsBundle } from "../place/reads.js";
import { placeCardsArea } from "../place/set.js";
import { readChargingPage } from "./read.js";

type ChargingApiPath = {
  readonly cache: ApiCache;
  readonly timeoutMs?: number;
  readonly now?: () => Date;
};

/**
 * viafrei-web#13: a charging site's page from the API, the same answers as the
 * digest's: a slug that cannot be a page → the 404 page, nothing asked; the API's 404 → the 404 page; another slug in
 * the answer → a 301 to it, nothing else read (owner 2026-12-28); the API's 410 → the gone page; any other failure → 503. The page's around block is the place
 * cards of the site's point (`placeCardsArea`), asked once the site's point is known, headed as today's page heads
 * it (`areaLabelOf`: "In der Nähe von <operator>, <street>, <town>") and with the site itself left out of its
 * charging card, as today's page leaves it out.
 */
export async function resolveChargingPageFromApi(lang: Lang, raw: string, api: ChargingApiPath): Promise<EnergyPageAnswer> {
  if (!isEnergySlug(raw)) return { kind: "missing" };
  // one deadline for the page: the cards are given what is left of it after the site's reads
  const endsAt = Date.now() + (api.timeoutMs ?? API_MAX_TIMEOUT_MS);
  // the cards are read with the site's whereabouts, and the sites nearby are their charging card (one read)
  // owner 2026-12-21: anyone but a verified crawler gets the cards in the browser (`lib/place-cards-later.ts`): no bundle here
  const later = cardsLater();
  const cardsOf = !later
    ? (at: string, p: { readonly label: string; readonly slug: string } | null, timeoutMs: number) => readPlaceCardsBundle(api.cache, lang, at, { timeoutMs, ...(p === null ? {} : { placeId: p.slug, town: p.label }) })
    : undefined;
  const r = await readChargingPage(api.cache, lang, raw, { ...(api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs }), ...(api.now === undefined ? {} : { now: api.now }), ...(cardsOf === undefined ? {} : { cardsOf }) });
  if (r.kind === "missing" || r.kind === "gone") return { kind: r.kind, ...(r.said === true ? { gonePath: energyPath("charging", lang, raw) } : {}) };
  if (r.kind === "moved") return { kind: "redirect", to: energyPath("charging", lang, r.slug), gonePath: energyPath("charging", lang, raw) };
  if (r.kind === "failed") return { kind: "unavailable" };
  const area: ObjectArea = r.at === null ? { kind: "none" } : later ? await cardsLaterArea({ lang, kind: "charging", at: r.at, label: r.label, ...(r.own === undefined || r.own === null ? {} : { own: r.own.slug }) }, r.place ?? null) : await placeCardsArea(api.cache, lang, r.at, r.label, { place: r.place, ownCharging: r.own, ...(r.cards === undefined ? {} : { reads: r.cards }), timeoutMs: Math.max(1, endsAt - Date.now()), ...(api.now === undefined ? {} : { now: api.now() }) });
  return { kind: "page", slug: raw, path: energyPath("charging", lang, raw), head: energyHeadOf(r.html, "charging", raw), area };
}
