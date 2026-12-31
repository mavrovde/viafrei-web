/**
 * The filling stations of a whole town for a person's view (`GET /fragment/place-fuel?town=1`): one read in the API's
 * order of price. It stands in the fragment alone; the page itself (`fuel-view.ts`) holds no datum of a station.
 */
import { esc } from "@viafrei/design";
import type { ApiCache } from "../../api/cache.js";
import { apiLangOf } from "../../api/client.js";
import { atOf, blockReadOf, contextOf, type BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { FUEL_NONE, FUEL_ROOT, fuelFootHtml, type Grade, GRADE_ORDER, gradeSwitchHtml, placeFuelError, rulingLinesOf, stationHtml, stationOf } from "../../blocks/place-fuel.js";
import { pagedRows } from "../../lib/card-rows.js";
import { count, isObj } from "../../shared/json.js";
import { intl } from "../../shared/moments.js";
import { olderPricesText } from "../../shared/refreshed.js";
import type { Lang } from "../../site/pages.js";
import { TOWN_FUEL_ROWS } from "./rules.js";
import { TOWN_ENERGY_WORDS } from "./words.js";

/** The grade a town's list is sorted by until a person picks one: the one the board of all Germany is sorted by. */
export const TOWN_FUEL_GRADE: Grade = "e10";
/** A town's stations in the API's order of price, and how many it knows there. */
type TownFuel = { readonly read: BlockRead; readonly of: number | null };
/** The stations of a whole town for a person's view, those with a price of `grade` valid now first, the cheapest on top; null when the API did not answer. */
export async function readTownFuel(cache: ApiCache, lang: Lang, ags: string, grade: Grade, o: { readonly timeoutMs: number }): Promise<TownFuel | null> {
  const answer = await cache.get<unknown>("/v1/fuel-options", { ags, fuel: grade, sort: "price", limit: TOWN_FUEL_ROWS }, { apiLang: apiLangOf(lang), ...o });
  const read = blockReadOf("/v1/fuel-options", answer);
  if (read === null || (answer.state !== "fresh" && answer.state !== "stale")) return null;
  const town = answer.envelope.meta?.["town"];
  return { read, of: isObj(town) ? count(town["stations"]) : null };
}

/**
 * The list of a town's page on fuel: the API's order as it is, no station called the cheapest, for a list may lack one we
 * do not know. The same lines and notes as the fuel card's, without which no price is shown.
 */
export function renderTownFuel(lang: Lang, t: TownFuel, grade: Grade, now: Date = atOf(t.read)): string {
  const c = BLOCKS_COPY[lang].fuel;
  const tk = rulingLinesOf(t.read.meta);
  const stations = Array.isArray(t.read.data) ? t.read.data.map(stationOf) : [null];
  if (stations.length === 0) return FUEL_NONE;
  if (tk === null || !stations.every((s) => s !== null)) return placeFuelError(lang);
  const grades = [...new Set([grade, ...GRADE_ORDER])];
  const items = stations.map((s) => `<li>${stationHtml(lang, s, grades, new Set(), 0, now)}</li>`);
  const older = olderPricesText(lang, stations.flatMap((s) => (s.openingState === "closed" ? [] : s.prices)));
  const some = t.of !== null && t.of > stations.length ? [fill(TOWN_ENERGY_WORDS[lang].listed, { n: intl(lang, stations.length), m: intl(lang, t.of) })] : [];
  const notes = [...some, ...(older === null ? [] : [older]), ...(t.read.stale ? [c.stale] : [])].map((n) => `<p class="pcard__note">${esc(n)}</p>`).join("");
  return `${FUEL_ROOT}${gradeSwitchHtml(lang, GRADE_ORDER, grade)}${pagedRows(lang, items, '<ul class="pcard__list">')}${notes}${fuelFootHtml(lang, contextOf(lang, t.read), tk)}</div>`;
}
