/**
 * What the address of a town's page on fuel or charging resolves to (`lib/page-answer.ts`).
 *
 * The town, its official key and how many sites or stations we know in it stand in the place index the process holds, so
 * the page on fuel reads nothing and the one on charging its lists alone. An API that has not counted them yet is asked
 * for the town.
 *
 * THE RULE FOR A TOWN WITHOUT ONE: the address is no page (404), which links the town's own page. The API names no nearest
 * site outside of the town in the same answer, so a page there could say nothing but that there is nothing; the town's
 * page has the nearest ones around it. A count nobody could read is never taken for none (503).
 */
import type { ApiCache } from "../../api/cache.js";
import { apiLangOf } from "../../api/client.js";
import { fill } from "../../blocks/copy.js";
import { keptByReader } from "../../lib/degraded.js";
import type { AskingRequest } from "../../lib/fuel-refresh.js";
import { movedOf, type ObjectKind, type PageAnswer, toldBy } from "../../lib/page-answer.js";
import { cachedPlaceIndex, type PlaceIndexEntry } from "../../lib/place-catalogue.js";
import { withNear } from "../../lib/place-page.js";
import { count, objOf } from "../../shared/json.js";
import { intl } from "../../shared/moments.js";
import { type EnergyKind, townEnergyPath } from "../../site/energy.js";
import type { Lang } from "../../site/pages.js";
import { isPlaceSlug, placePath } from "../../site/places.js";
import { cameWhole, readTownCharging } from "./charging-read.js";
import { type ListedSite, townChargingHtml } from "./charging-view.js";
import { townFuelHtml } from "./fuel-view.js";
import { COUNTED_AS } from "./rules.js";
import { TOWN_ENERGY_WORDS } from "./words.js";

type TownEnergyApi = { readonly cache: ApiCache; readonly index: ApiCache; readonly timeoutMs: number; readonly request: AskingRequest };
export type TownEnergyPageData = {
  readonly town: { readonly slug: string; readonly name: string };
  readonly description: string;
  readonly html: string;
  /** The sites the page links, for its graph; none on the page on fuel. */
  readonly sites: readonly ListedSite[];
  /** Whether the town has the page on the other kind too. */
  readonly other: boolean;
};
type Answer = PageAnswer<TownEnergyPageData>;
type Town = PlaceIndexEntry & { readonly ags: string };

const OTHER: Readonly<Record<EnergyKind, EnergyKind>> = { fuel: "charging", charging: "fuel" };
/** The page's kind of object (`OBJECT_KINDS`). */
const TOWN_ENERGY_OBJECT = { fuel: "townFuel", charging: "townCharging" } as const satisfies Readonly<Record<EnergyKind, ObjectKind>>;

/** No page there, and the town's own. */
const none = (lang: Lang, town: PlaceIndexEntry): Answer => ({ state: "unknown", near: [{ name: town.name, path: placePath(lang, town.slug) }] });

/** A slug the index does not hold: a former one moved, or no place. */
async function notHeld(kind: EnergyKind, lang: Lang, slug: string, o: TownEnergyApi): Promise<Answer> {
  const ov = await o.cache.get<unknown>("/v1/places/{placeId}/overview", { placeId: slug }, { apiLang: apiLangOf(lang), timeoutMs: o.timeoutMs, first: true });
  if (ov.state === "fresh" || ov.state === "stale") return movedOf(ov, TOWN_ENERGY_OBJECT[kind], lang, { slug }) ?? { state: "untold" };
  const told = toldBy(ov);
  return told.state === "unknown" ? withNear(lang, slug, o.index, o.timeoutMs) : told;
}

/** How many stations we know in a town the index has no count of; null when the API does not say. */
async function stationsOf(lang: Lang, town: Town, o: TownEnergyApi): Promise<number | null> {
  const a = await o.cache.get<unknown>("/v1/fuel-options", { ags: town.ags, limit: 1 }, { apiLang: apiLangOf(lang), timeoutMs: o.timeoutMs, first: true });
  return a.state === "fresh" || a.state === "stale" ? count(objOf(a.envelope.meta?.["town"])?.["stations"]) : null;
}

/** A page as it leaves. */
const page = (kind: EnergyKind, lang: Lang, town: Town, p: Pick<TownEnergyPageData, "description" | "html" | "sites">): Answer => ({
  state: "current",
  path: townEnergyPath(kind, lang, town.slug),
  town: { slug: town.slug, name: town.name },
  other: (town[COUNTED_AS[OTHER[kind]]] ?? 0) > 0,
  ...p,
});

const PAGE: Readonly<Record<EnergyKind, (lang: Lang, town: Town, o: TownEnergyApi) => Promise<Answer>>> = {
  fuel: async (lang, town, o) => {
    const n = town.fuelStations ?? (await stationsOf(lang, town, o));
    if (n === null) return { state: "untold" };
    if (n === 0) return none(lang, town);
    return page("fuel", lang, town, { description: fill(TOWN_ENERGY_WORDS[lang].fuel.description, { town: town.name, n: intl(lang, n) }), html: townFuelHtml(lang, town.name, n), sites: [] });
  },
  charging: async (lang, town, o) => {
    const t = await readTownCharging(o, lang, town.ags);
    // whoever keeps the page gets it whole or not at all; a person sees which list did not come
    if (t === null || (keptByReader(o.request) && !cameWhole(t))) return { state: "untold" };
    const { sites, points } = t.area;
    if (sites === 0) return none(lang, town);
    const c = TOWN_ENERGY_WORDS[lang].charging;
    const counted = fill(c.description, { town: town.name, sites: intl(lang, sites), points: intl(lang, points) });
    // the lowest prices are named where one is compared
    const offer = t.area.prices.some((p) => p.lowest !== null) ? `${c.offer} ${c.offerBare}` : c.offerBare;
    return page("charging", lang, town, { description: `${counted} ${offer}`, ...townChargingHtml(lang, town.name, t) });
  },
};

export async function resolveTownEnergy(kind: EnergyKind, lang: Lang, slug: string, o: TownEnergyApi): Promise<Answer> {
  if (!isPlaceSlug(slug)) return withNear(lang, slug, o.index, o.timeoutMs);
  const index = await cachedPlaceIndex(o.index, o.timeoutMs);
  if (index === null) return { state: "untold" };
  const town = index.find((e) => e.slug === slug);
  if (town === undefined) return notHeld(kind, lang, slug, o);
  const { ags } = town;
  // without its official key, or counted without one: the town has no such page
  if (ags === null || town[COUNTED_AS[kind]] === 0) return none(lang, town);
  return PAGE[kind](lang, { ...town, ags }, o);
}
