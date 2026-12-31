/**
 * The overview of charging in Germany (`/<lang>/charging`): how many charging points each source counts, the largest
 * towns, and the next largest of each Land beside the Land's own page. A town is linked where we know a charging site in
 * it: to its page on charging, or to its own page while the API has not counted them. No town stands twice.
 */
import { esc } from "@viafrei/design";
import type { ApiCache } from "../../api/cache.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { ctxOf } from "../../home/from-api.js";
import { type NationalRead, readNational } from "../../home/national.js";
import { placesTile } from "../../home/tiles/places.js";
import { pagedRows } from "../../lib/card-rows.js";
import { cachedPlaceIndex, type PlaceIndexEntry } from "../../lib/place-catalogue.js";
import { nameHtml } from "../../shared/html.js";
import { landName, LANDS } from "../../shared/lands.js";
import { townEnergyPath } from "../../site/energy.js";
import type { Lang } from "../../site/pages.js";
import { isPlaceSlug, placePath } from "../../site/places.js";
import { statePath } from "../../site/states.js";
import { lead } from "../place/card.js";
import { energyCard, townsCredit } from "./card.js";
import { OVERVIEW_LAND_TOWNS, OVERVIEW_TOWNS } from "./rules.js";
import { TOWN_ENERGY_WORDS } from "./words.js";

const link = (href: string, name: string): string => `<li><a href="${esc(href)}">${nameHtml(name)}</a></li>`;
const townLink = (lang: Lang, t: PlaceIndexEntry): string => link(t.chargingSites === undefined ? placePath(lang, t.slug) : townEnergyPath("charging", lang, t.slug), t.name);
const townList = (lang: Lang, towns: readonly PlaceIndexEntry[]): string => pagedRows(lang, towns.map((t) => townLink(lang, t)), '<ul class="townenergy__towns">');

/** A Land with the link to its page, and its towns below it; the Land alone where no town is left to name. */
function landHtml(lang: Lang, land: (typeof LANDS)[number], towns: readonly PlaceIndexEntry[]): string {
  const own = towns.filter((t) => t.ags?.startsWith(land.code) === true).slice(0, OVERVIEW_LAND_TOWNS);
  const head = `<h3 class="pcard__subhead"><a href="${esc(statePath(lang, land.slug))}">${nameHtml(landName(lang, land.code))}</a></h3>`;
  return own.length === 0 ? head : head + townList(lang, own);
}

/** The lists of towns and of the Länder, each its first page and the rest behind its line; `index`: every place, the largest first. */
export function overviewTowns(lang: Lang, index: readonly PlaceIndexEntry[]): string {
  const c = TOWN_ENERGY_WORDS[lang].overview;
  const towns = index.filter((t) => t.chargingSites !== 0 && t.ags !== null && isPlaceSlug(t.slug));
  const largest = towns.slice(0, OVERVIEW_TOWNS);
  const rest = towns.slice(OVERVIEW_TOWNS);
  const lands = pagedRows(lang, LANDS.map((land) => `<li>${landHtml(lang, land, rest)}</li>`), '<ul class="townenergy__lands">');
  return energyCard("towns", c.largest, townList(lang, largest), townsCredit(lang)) + energyCard("lands", c.lands, lands);
}

/** What each source counts in all Germany, or that it cannot be read now. */
export function overviewFigures(lang: Lang, r: NationalRead | null): string {
  if (r === null) return energyCard("figures", BLOCKS_COPY[lang].place.title.charging, lead(BLOCKS_COPY[lang].place.error));
  return placesTile(ctxOf(lang, r.national.meta, r.heldMs), "charging", r.national.tiles.charging)?.html ?? "";
}

/** The page's body; null when the towns could not be read: a page without them would lead nowhere. */
export async function resolveChargingOverview(lang: Lang, o: { readonly cache: ApiCache; readonly index: ApiCache; readonly timeoutMs: number }): Promise<string | null> {
  const [index, national] = await Promise.all([cachedPlaceIndex(o.index, o.timeoutMs), readNational(o.cache, lang, { timeoutMs: o.timeoutMs })]);
  return index === null ? null : overviewTowns(lang, index) + overviewFigures(lang, national);
}
