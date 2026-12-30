/** The charging sites near a site: which rows of the charging card's answer they are, and their list items. */
import { esc } from "@viafrei/design";
import { type BlockRead, withRows } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { arr, isObj, num, str } from "../../shared/json.js";
import { energyPath } from "../../site/energy.js";
import type { Lang } from "../../site/pages.js";
import { ENERGY_ALTERNATIVES_SHOWN, ENERGY_NEAR_M } from "./rules.js";
import type { Site } from "./site.js";

/**
 * The sites nearby off the charging card's answer: its rows within `ENERGY_NEAR_M`, nearest first, as many as a read of
 * them would give, with those rows' credits (`withRows`). The API's contract requires every row's `distanceM` (an
 * integer, never null, in the published ChargingSite schema), so a row without one is malformed and not listed.
 */
export function nearOf(card: BlockRead | null): BlockRead | null {
  if (card === null || !Array.isArray(card.data)) return card;
  const rows = card.data
    .filter(isObj)
    .flatMap((x) => {
      const m = num(x["distanceM"]);
      return m === null || m > ENERGY_NEAR_M ? [] : [{ x, m }];
    })
    .sort((a, b) => a.m - b.m)
    .slice(0, ENERGY_ALTERNATIVES_SHOWN + 1)
    .map((r) => r.x);
  return withRows(card, rows);
}

/** The other sites nearby, each a page: the site itself and a site without a page left out, the nearest first. */
export type NearSite = { readonly slug: string; readonly label: string; readonly metres: number; readonly family: string };
export function nearSitesOf(data: unknown, own: Pick<Site, "slug" | "id"> | null): readonly NearSite[] {
  return arr(data)
    .filter(isObj)
    .flatMap((x): NearSite[] => {
      const slug = str(x["slug"]);
      const metres = num(x["distanceM"]);
      const family = str(x["sourceFamily"]);
      if (slug === null || (own !== null && (slug === own.slug || str(x["id"]) === own.id)) || metres === null || family === null) return [];
      const a = isObj(x["address"]) ? x["address"] : {};
      const who = str(x["operator"]) ?? str(x["name"]) ?? "";
      const label = [who, str(a["street"]) ?? ""].filter((s) => s !== "").join(", ");
      return [{ slug, label: label === "" ? slug : label, metres, family }];
    })
    .sort((a, b) => a.metres - b.metres);
}

/** The sites nearby the page lists: the nearest, only those whose own feed's line the answer carries (a row that cannot be credited is not shown). */
export function nearShown(near: BlockRead | null, own: Site): readonly NearSite[] {
  const credited = new Set((near?.meta.attribution ?? []).map((a) => a.family));
  return near === null ? [] : nearSitesOf(near.data, own).filter((n) => credited.has(n.family)).slice(0, ENERGY_ALTERNATIVES_SHOWN);
}

const link = (href: string, text: string): string => `<a href="${esc(href)}" translate="no">${esc(text)}</a>`;

/** The sites nearby as a page of a charging site or of a fuel station lists them, nearest first; "" for none. */
export const nearHtml = (lang: Lang, near: readonly NearSite[]): string =>
  near.length === 0 ? "" : `<h2>${esc(BLOCKS_COPY[lang].energy.nearCharging)}</h2><ul class="energypage__near">${near.map((n) => nearItem(lang, n)).join("")}</ul>`;

/** A nearby site's list item: its page link and its distance. */
function nearItem(lang: Lang, n: NearSite): string {
  return `<li>${link(energyPath("charging", lang, n.slug), n.label)} <span class="energypage__dist">${esc(distanceText(lang, n.metres))}</span></li>`;
}
