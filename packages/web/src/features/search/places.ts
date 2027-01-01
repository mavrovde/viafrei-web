/**
 * The hits of the place list's reads: Gemeinden, city districts, postcodes, addresses and points of interest. An
 * address is a person's: its hit is the home at its POSTCODE, never at the point, and it travels in no URL.
 */
import { landNameOf } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { int, isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { placePath } from "../../site/places.js";
import { calledOf, placeName } from "../facts/name.js";
import { ruleOf, ruleText } from "../facts/rule.js";
import { distinct, homeAt, type SourcedHit } from "./hit.js";
import { DISTRICT_SUGGEST_LIMIT } from "./limits.js";
import { matchScore, type SearchQuery } from "./query.js";

/** The Kreis said beside a Gemeinde: none for a kreisfreie Stadt or one named like the place, else the district's name. */
export function kreisOf(kreis: string | null, name: string): string | null {
  if (kreis === null) return null;
  const k = kreis.replace(/^kreisfreie Stadt\s*/u, "").replace(/^Kreis\s+/u, "").trim();
  return k === "" || k === name ? null : k;
}

/** The Gemeinden (`listPlaces`, municipalities): their page, the home's cards at them beside it. */
export function placeHits(lang: Lang, r: BlockRead, q: SearchQuery): readonly SourcedHit[] {
  return distinct(
    objs(r.data).flatMap((p): readonly SourcedHit[] => {
      const name = str(p["name"]);
      const slug = str(p["slug"]);
      const ags = str(p["ags"]);
      if (p["kind"] !== "municipality" || name === null || slug === null || ags === null || !/^\d{8}$/.test(ags)) return [];
      const where = [kreisOf(str(p["kreis"]), name), landNameOf(lang, ags.slice(0, 2))].filter((x): x is string => x !== null);
      return [{ kind: "place", name, where, href: placePath(lang, slug), alt: homeAt(lang, `ags:${ags}`), score: matchScore(name, q.keys), family: str(p["sourceFamily"]), read: r }];
    }),
  );
}

/** The points of interest (`listPois`): the home at each (`?at=poi:<id>`), its town beside it. One without a name is called by its kind, its operator or brand, and its street. */
export function poiHits(lang: Lang, r: BlockRead, q: SearchQuery): readonly SourcedHit[] {
  return distinct(
    objs(r.data).flatMap((p): readonly SourcedHit[] => {
      const name = placeName(lang, calledOf(p));
      const id = p["id"];
      const key = typeof id === "number" || typeof id === "string" ? String(id) : "";
      if (!/^[1-9]\d{0,12}$/.test(key)) return [];
      const town = str(p["place"]);
      // a car park is never named without its rule
      const where = [ruleText(lang, ruleOf(p)), town].filter((x) => x !== null);
      return [{ kind: "poi", name, where, href: homeAt(lang, `poi:${key}`), score: matchScore(name, q.keys), family: str(p["sourceFamily"]), read: r }];
    }),
  );
}

/** "00000" stands for no postcode. */
const isPostcode = (v: string | null): v is string => v !== null && /^\d{5}$/.test(v) && v !== "00000";

/**
 * The postcode a query names (`listPlaces`, kind postcode, at most one row): "code town" (the code alone when no town
 * names it), the home at it, ranked as an exact name. A row whose `postcode` is not the one asked is not listed.
 */
export function postcodeHits(lang: Lang, r: BlockRead, q: SearchQuery): readonly SourcedHit[] {
  const asked = q.text.trim();
  return objs(r.data)
    .flatMap((p): readonly SourcedHit[] => {
      const code = str(p["postcode"]);
      if (p["kind"] !== "postcode" || !isPostcode(code) || code !== asked) return [];
      const town = str(p["name"]);
      return [{ kind: "area", name: town === null || town === code ? code : `${code} ${town}`, where: [], href: homeAt(lang, `plz:${code}`), score: 3, family: str(p["sourceFamily"]), read: r, derived: true }];
    })
    .slice(0, 1);
}

/** The addresses a typed street and number find (`listAddresses`): the home at their postcode. */
export function addressHits(lang: Lang, r: BlockRead, q: SearchQuery): readonly SourcedHit[] {
  const joined = (parts: readonly (string | null)[], by: string): string => parts.filter((x) => x !== null).join(by);
  return distinct(
    objs(isObj(r.data) ? r.data["addresses"] : null).flatMap((a): readonly SourcedHit[] => {
      const street = str(a["street"]);
      const postcode = str(a["postcode"]);
      if (street === null || !isPostcode(postcode)) return [];
      const place = str(a["place"]);
      const name = joined([joined([street, str(a["number"])], " "), place], ", ");
      return [{ kind: "area", name, where: [joined([postcode, place], " ")], href: homeAt(lang, `plz:${postcode}`), score: matchScore(name, q.keys), family: str(a["sourceFamily"]), read: r }];
    }),
  );
}

/**
 * The city districts (`listPlaces`, kind locality): "name, town", the home's cards for the district
 * (`?at=dst:<geonameid>`). Only a name that IS the text or begins with it is listed (the API also answers names holding
 * the text as a part). Exact names first, then the larger district, else the API's order.
 *
 * The key is `PlaceItem.geonameId`, which the API gives every city district and only those: a locality without it is
 * none (an island is a locality too).
 */
export function districtHits(lang: Lang, r: BlockRead, q: SearchQuery): readonly SourcedHit[] {
  const found = objs(r.data).flatMap((p): readonly { readonly hit: SourcedHit; readonly population: number }[] => {
    const name = str(p["name"]);
    const key = String(int(p["geonameId"]) ?? "");
    if (p["kind"] !== "locality" || name === null || !/^[1-9]\d{0,9}$/.test(key)) return [];
    const score = matchScore(name, q.keys);
    if (score < 2) return [];
    const town = str(p["partOf"]);
    const label = town === null || town === name ? name : `${name}, ${town}`;
    return [{ hit: { kind: "area", name: label, where: [], href: homeAt(lang, `dst:${key}`), score, family: str(p["sourceFamily"]), read: r }, population: num(p["population"]) ?? -1 }];
  });
  found.sort((a, b) => b.hit.score - a.hit.score || b.population - a.population);
  return distinct(found.map((x) => x.hit)).slice(0, DISTRICT_SUGGEST_LIMIT);
}
