/** What lies at a Bundes- or Landesstraße of one kind (`GET /v1/roads/{road}/facts`): charging sites, car parks, filling stations. */
import { esc } from "@viafrei/design";
import { pagedRows } from "../lib/card-rows.js";
import { creditsOf } from "../shared/credit-lines.js";
import { nameHtml } from "../shared/html.js";
import { count, isObj, num, objs, str } from "../shared/json.js";
import { energyPath, isEnergySlug } from "../site/energy.js";
import type { Lang } from "../site/pages.js";
import { contextOf, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { mapPart } from "./map-app.js";

type RoadObject = { readonly name: string | null; readonly operator: string | null; readonly town: string | null; readonly slug: string | null; readonly lat: number | null; readonly lon: number | null; readonly family: string };
/** The objects of one kind: how many the API knows at the road, and the nearest of them. */
export type Objects = { readonly total: number; readonly nearest: readonly RoadObject[] };

/** The objects of one kind; null (not known for this key) reads as none. A row of a source the answer does not credit is not shown. */
export function objectsOf(read: BlockRead, kind: "charging" | "parking" | "fuel"): Objects {
  const v = isObj(read.data) ? read.data[kind] : null;
  const d = isObj(v) ? v : {};
  const known = new Set(read.meta.attribution.map((a) => a.family));
  const nearest = objs(d["nearest"]).flatMap((x): readonly RoadObject[] => {
    const family = str(x["sourceFamily"]) ?? "";
    if (!known.has(family)) return [];
    const slug = str(x["slug"]);
    return [{ name: str(x["name"]), operator: str(x["operator"]), town: str(x["town"]), slug: slug !== null && isEnergySlug(slug) ? slug : null, lat: num(x["lat"]), lon: num(x["lon"]), family }];
  });
  return { total: count(d["total"]) ?? 0, nearest };
}

/** One object's row: its name (its operator's, else what it is), linking its page, then its operator, its town and the map. */
function objectHtml(lang: Lang, o: RoadObject, word: string, page: "fuel" | "charging" | null): string {
  const named = o.name ?? o.operator;
  const plain = named === null ? esc(word) : nameHtml(named);
  const head = page === null || o.slug === null ? plain : `<a href="${esc(energyPath(page, lang, o.slug))}">${plain}</a>`;
  const more = [o.operator === named ? null : o.operator, o.town].flatMap((x) => (x === null ? [] : [nameHtml(x)]));
  return `<li>${[head, ...more].join(" · ")}${mapPart(lang, o.lat, o.lon)}</li>`;
}

/** The objects of one kind with their sources' lines; "" where none is shown. */
export function objectsHtml(lang: Lang, read: BlockRead, o: Objects, word: string, page: "fuel" | "charging" | null): string {
  if (o.nearest.length === 0) return "";
  const families = new Set(o.nearest.map((x) => x.family));
  const credits = creditsOf(contextOf(lang, read), read.meta.attribution.filter((a) => families.has(a.family)));
  const least = o.total > o.nearest.length ? `<p class="roadpage__note">${esc(fill(BLOCKS_COPY[lang].road.facts.atLeast, { n: o.total }))}</p>` : "";
  return `${least}${pagedRows(lang, o.nearest.map((x) => objectHtml(lang, x, word, page)), '<ul class="roadpage__facts">')}<footer class="roadpage__src">${credits}</footer>`;
}
