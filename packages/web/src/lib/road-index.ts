/**
 * The road hub (GSC 2026-12-21: road pages "URL is unknown" or "Discovered - currently not indexed", reached from the
 * sitemap alone): `/<lang>/road` lists every road page the road catalogue lists (`readCatalogue`, kind `roads`: the
 * lasting roads, which the road sitemap holds, and those with something reported now) — the Bundesstraßen first, then each Land's roads under its name, in the Länder's official order.
 * `?land=<two-digit key>` is that Land's roads alone (a variant: `noindex, follow`, the bare hub its canonical), the
 * address a Land page links. Only ids that are road pages (`isRoadId`) are linked; a Land with none says so.
 */
import { landNameOf } from "@viafrei/design";
import { escQuoted } from "../shared/html.js";
import { pagedRows } from "./card-rows.js";
import { t } from "../i18n/index.js";
import type { Lang } from "../site/pages.js";
import { ROAD_LAND_SLUGS, isRoadId, roadLabelOfId, roadPath } from "../site/roads.js";

/** The hub's address, or a Land's part of it (`key`: the Land's two-digit key). */
export const roadIndexPath = (lang: Lang, key: string | null = null): `/${string}` => (key === null ? `/${lang}/road` : `/${lang}/road?land=${key}`);

/** The Land's two-digit key of `?land=`, or null for none or anything else. */
export const roadIndexLand = (params: URLSearchParams): string | null => {
  const v = params.get("land");
  return v !== null && /^(0[1-9]|1[0-6])$/u.test(v) ? v : null;
};

/** The two-digit key of a Land's road id (`he/l3047` → "06"); null for a Bundesstraße. */
export function landKeyOfRoad(id: string): string | null {
  const i = (ROAD_LAND_SLUGS as readonly string[]).indexOf(id.split("/")[0] ?? "");
  return id.includes("/") && i >= 0 ? String(i + 1).padStart(2, "0") : null;
}

/** A road's number for sorting: B 2 before B 10, L 3047 after L 249. */
const numberOf = (id: string): number => Number(/(\d+)/u.exec(id.split("/").at(-1) ?? "")?.[1] ?? 0);
const byNumber = (a: string, b: string): number => numberOf(a) - numberOf(b) || a.localeCompare(b);

const list = (lang: Lang, ids: readonly string[]): string =>
  pagedRows(lang, ids.map((id) => `<li><a href="${escQuoted(roadPath(lang, id))}" translate="no">${escQuoted(roadLabelOfId(id))}</a></li>`), '<ul class="stpage-list stpage-list--cols">');

/** The hub's body from the catalogue's road ids: every group, or the one Land's (`land`). */
export function roadIndexHtml(lang: Lang, ids: readonly string[], land: string | null): string {
  const roads = ids.filter(isRoadId);
  const lead = `<p class="lead">${escQuoted(t(lang, "roadPages.lead"))}</p>`;
  const landGroup = (key: string, heading: "h2" | "none"): string => {
    const name = landNameOf(lang, key) ?? key;
    const mine = roads.filter((id) => landKeyOfRoad(id) === key).sort(byNumber);
    const head = heading === "h2" ? `<h2 id="land-${key}" translate="no">${escQuoted(name)}</h2>` : "";
    return mine.length === 0 ? (heading === "h2" ? "" : `<p class="stpage__note">${escQuoted(t(lang, "roadPages.landNone", { land: name }))}</p>`) : `${head}${list(lang, mine)}`;
  };
  if (land !== null) return `<section class="stpage" id="roadindex">${lead}${landGroup(land, "none")}<p><a href="${escQuoted(roadIndexPath(lang))}">${escQuoted(t(lang, "roadPages.all"))} →</a></p></section>`;
  const federal = roads.filter((id) => landKeyOfRoad(id) === null).sort(byNumber);
  const lands = ROAD_LAND_SLUGS.map((_, i) => landGroup(String(i + 1).padStart(2, "0"), "h2")).join("");
  return `<section class="stpage" id="roadindex">${lead}${federal.length === 0 ? "" : `<h2 id="federal">${escQuoted(t(lang, "roadPages.federal"))}</h2>${list(lang, federal)}`}${lands}</section>`;
}
