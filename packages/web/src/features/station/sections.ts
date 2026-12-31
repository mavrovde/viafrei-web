/** The page's own answer (`getStationPage`), read by its sections: the register's record, the point, the platforms, and the facts for the title and the structured data. */
import { LAND_KEYS, landNameOf } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { whereaboutsOf } from "../../blocks/whereabouts.js";
import type { BlockRead } from "../../blocks/common.js";
import { namesOsm, osmNoticeOf } from "./osm-notice.js";
import type { Attribution } from "../../shared/answer-meta.js";
import { arr, int, isObj, str, strs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import type { StationFacts } from "./facts.js";

/** The page's answer by section id (`getStationPage`: header, rail_ampel, …, each present). */
export type StationSections = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

export function sectionsOf(data: unknown): StationSections | null {
  if (!isObj(data) || !Array.isArray(data["sections"])) return null;
  const out: Record<string, Record<string, unknown>> = {};
  for (const s of data["sections"]) if (isObj(s) && typeof s["id"] === "string") out[s["id"]] = s;
  return isObj(out["header"]) && isObj(out["header"]["header"]) && str(out["header"]["header"]["name"]) !== null ? out : null;
}

/** The register's record (`PageHeader`), read strictly. */
export type StationHeader = { readonly name: string; readonly slug: string | null; readonly eva: string | null; readonly ds100: string | null; readonly ifopt: string | null; readonly stationNo: string | null; readonly street: string | null; readonly zipcode: string | null; readonly city: string | null; readonly land: string | null; readonly category: number | null };

export function headerOf(s: StationSections): StationHeader {
  const h = (s["header"]?.["header"] ?? {}) as Record<string, unknown>;
  const eva = str(h["eva"]);
  return {
    name: str(h["name"]) ?? "",
    slug: str(h["slug"]),
    eva: eva !== null && /^\d{7}$/u.test(eva) ? eva : null,
    ds100: str(h["ds100"]),
    ifopt: str(h["ifopt"]),
    stationNo: str(h["stationNo"]),
    street: str(h["street"]),
    zipcode: str(h["zipcode"]),
    city: str(h["city"]),
    land: str(h["land"]),
    category: int(h["category"]),
  };
}

/** The station's point (`parking_charging.facilities.location`); null when the register gives none. */
export function pointOf(s: StationSections): { readonly lat: number; readonly lon: number } | null {
  const f = s["parking_charging"]?.["facilities"];
  const loc = isObj(f) ? f["location"] : null;
  return isObj(loc) && typeof loc["lat"] === "number" && typeof loc["lon"] === "number" ? { lat: loc["lat"], lon: loc["lon"] } : null;
}

/** The Land's key from its name in the answer's language (de or en), so the crumbs and the lead name it in the page's. */
function landOf(lang: Lang, name: string | null): { readonly land: string | null; readonly landKey: string | null } {
  if (name === null) return { land: null, landKey: null };
  const key = LAND_KEYS.find((k) => landNameOf("de", k) === name || landNameOf("en", k) === name) ?? null;
  return { land: key === null ? name : (landNameOf(lang, key) ?? name), landKey: key };
}

const STEPLESS = new Set(["yes", "partial", "no"]);

export const standOf = (v: unknown): Date | null => {
  const ms = typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/u.test(v) ? Date.parse(v) : Number.NaN;
  return Number.isFinite(ms) ? new Date(ms) : null;
};
/** The facts the title, the description and the structured data say (`StationFacts`), from the register's record. */
export function factsOf(lang: Lang, s: StationSections): StationFacts {
  const h = headerOf(s);
  const p = pointOf(s);
  const step = str(s["step_free_now"]?.["stepFreeNow"] === undefined ? null : (s["step_free_now"]["stepFreeNow"] as Record<string, unknown>)["steplessAccess"]);
  const f = s["parking_charging"]?.["facilities"];
  const names: Readonly<Record<string, string>> = BLOCKS_COPY[lang].station.facilities.flags;
  return {
    street: h.street,
    zip: h.zipcode,
    city: h.city,
    lat: p?.lat ?? null,
    lon: p?.lon ?? null,
    stepless: step !== null && STEPLESS.has(step) ? (step as "yes" | "partial" | "no") : null,
    amenities: isObj(f) ? strs(f["flags"]).flatMap((x) => (Object.hasOwn(names, x) ? (names[x] ?? []) : [])) : [],
    phone: h.stationNo === null || !isObj(f) ? null : str(f["servicePhone"]),
    source: h.stationNo === null ? "delfi_zhv" : "db_stada",
    ...landOf(lang, h.land),
    place: null,
    // #1095: the record's Stand (the register's header section stands at it), the WebPage's `dateModified`
    stand: standOf(s["header"]?.["asOf"]),
  };
}

/**
 * The station's facts for the title, the description, the trail and the structured data: StaDa's, and (#1095) the town
 * the station lies in (the point's Gemeinde, `describeLocation`), the trail's step before the station. Both are the
 * page's own reads, so the page's head is written from them before its cards are read (`resolveStationPageStreamed`).
 */
export function stationFactsOf(lang: Lang, s: StationSections, location: BlockRead | null): StationFacts {
  const town = location === null ? null : whereaboutsOf(location.data).town;
  return { ...factsOf(lang, s), place: typeof town?.slug === "string" ? { slug: town.slug, name: town.name } : null };
}

/**
 * The OpenStreetMap match of the page answer: its credit when `data.odblDatabases` names it, null when it names none,
 * "unshowable" when it names it without crediting it (then the page may not be shown: its notice could not be).
 */
export const stationOsmOf = (page: BlockRead): Attribution | null | "unshowable" => osmNoticeOf(namesOsm(isObj(page.data) ? page.data["odblDatabases"] : undefined), page.meta);

/** The platforms the page's `platforms` section lists, every station's. */
export function platformsOf(s: StationSections): readonly Readonly<Record<string, unknown>>[] {
  const sec = s["platforms"];
  const stations = isObj(sec?.["platforms"]) ? arr(sec["platforms"]["stations"]).filter(isObj) : [];
  return stations.flatMap((st) => arr(st["list"]).filter(isObj));
}
