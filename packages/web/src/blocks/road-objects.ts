/** What lies at a Bundes- or Landesstraße of one kind (`GET /v1/roads/{road}/facts`): charging sites, car parks, filling stations. */
import { esc } from "@viafrei/design";
import { pagedRows } from "../lib/card-rows.js";
import type { Attribution } from "../shared/answer-meta.js";
import { creditsOf } from "../shared/credit-lines.js";
import { nameHtml } from "../shared/html.js";
import { count, isObj, num, objs, str } from "../shared/json.js";
import { energyPath, isEnergySlug } from "../site/energy.js";
import type { Lang } from "../site/pages.js";
import { contextOf, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { mapPart } from "./map-app.js";

type RoadObject = { readonly name: string | null; readonly operator: string | null; readonly town: string | null; readonly slug: string | null; readonly lat: number | null; readonly lon: number | null; readonly family: string };
/**
 * The objects of one kind: the nearest, the sources credited beside them, and how many the API knows at the road; null
 * where that is not said, or where a source may be counted in it that is not credited here.
 */
export type Objects = { readonly total: number | null; readonly nearest: readonly RoadObject[]; readonly credits: readonly Attribution[] };

/** The domains whose sources hold such objects. */
const OBJECT_DOMAINS: readonly string[] = ["energy", "parking"];

/**
 * The objects of one kind; null (not known for this key) reads as none. A row of a source the answer does not credit is
 * not shown.
 *
 * The API counts over every source it has, and credits them all in one list that does not say which source is counted in
 * which kind. The block credits the sources of its rows, the car parks' block every parking source; the count stands
 * only where the rows are all there is, or where no other source of such objects is credited, which may be counted too.
 */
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
  const shown = new Set(nearest.map((x) => x.family));
  const credits = nearest.length === 0 ? [] : read.meta.attribution.filter((a) => shown.has(a.family) || (kind === "parking" && a.domain === "parking"));
  const total = count(d["total"]);
  const allCredited = read.meta.attribution.every((a) => credits.includes(a) || !OBJECT_DOMAINS.includes(a.domain));
  return { total: total !== null && (total <= nearest.length || allCredited) ? total : null, nearest, credits };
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
  const credits = creditsOf(contextOf(lang, read), o.credits);
  const least = o.total !== null && o.total > o.nearest.length ? `<p class="roadpage__note">${esc(fill(BLOCKS_COPY[lang].road.facts.atLeast, { n: o.total }))}</p>` : "";
  return `${least}${pagedRows(lang, o.nearest.map((x) => objectHtml(lang, x, word, page)), '<ul class="roadpage__facts">')}<footer class="roadpage__src">${credits}</footer>`;
}
