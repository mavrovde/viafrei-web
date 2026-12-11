/**
 * The map links of the API's pages (viafrei-web#13): the main app's — an object's own point on
 * openstreetmap.org, and beside it ONE link that opens the same point in the visitor's map app (Google Maps, the
 * Android default map app or Apple's). Every URL is built by `@viafrei/design`; nothing here writes one.
 *
 * The platform link is a SLOT, as in the main app: a block renders the OSM link and an HTML comment naming the language
 * and the point, never the platform, and the middleware turns every slot into the request's platform link as the page
 * leaves (`resolveMapApps`). A block's HTML is the same for every visitor; the bytes that leave differ per platform,
 * and so does every key that keeps them (`lib/page-held.ts` keys by the platform). The slot's form is the main app's,
 * so a fragment of either resolves the same.
 */
import { appMapLink, encodeQuery, esc, mapPoint, osmMapLink, raw, type MapPlatform, type MapTarget } from "@viafrei/design";
import { BLOCKS_COPY } from "./copy.js";
import { LIVE_LANGS, type Lang } from "../site/pages.js";

/** The slot a block leaves for the platform link: `<!--vf-map:<lang>:p:<lat>,<lon>-->` or `…:q:<encoded address>-->`. */
const SLOT = /<!--vf-map:([a-z]{2}):(p|q):([^-<>]*)-->/gu;
const POINT = /^(\d{1,2}\.\d{5}),(\d{1,2}\.\d{5})$/u;

/** The slot of one target. The address is percent-encoded, `-` too, so the comment holds no `-`, `<` or `>` of its own. */
export function mapAppSlot(t: MapTarget, lang: Lang): string {
  return t.kind === "point" ? `<!--vf-map:${lang}:p:${t.lat},${t.lon}-->` : `<!--vf-map:${lang}:q:${encodeQuery(t.query).replaceAll("-", "%2D")}-->`;
}

/**
 * Every slot in `html` as the platform's link (" · Google Maps", " · Apple Karten", " · In Karten-App öffnen"), in the
 * slot's language. A slot that does not parse is dropped, never echoed: no comment of ours reaches a page.
 */
export function resolveMapApps(html: string, platform: MapPlatform): string {
  if (!html.includes("<!--vf-map:")) return html;
  return html.replace(SLOT, (_m, lang: string, kind: string, v: string) => {
    if (!(LIVE_LANGS as readonly string[]).includes(lang)) return "";
    let t: MapTarget;
    if (kind === "p") {
      const m = POINT.exec(v);
      if (m === null) return "";
      t = { kind: "point", lat: m[1]!, lon: m[2]! };
    } else {
      let query: string;
      try {
        query = decodeURIComponent(v);
      } catch {
        return "";
      }
      if (query.trim() === "") return "";
      t = { kind: "search", query };
    }
    return ` · ${String(appMapLink(t, platform, BLOCKS_COPY[lang as Lang].entries.mapApp))}`;
  });
}

/**
 * The main app's `mapLink`: openstreetmap.org at the row's own point (five decimals, zoom 15, the page's "Karte") and
 * the slot of its platform link. Empty for a row without a point, a non-finite coordinate or a point outside Germany's
 * box (`@viafrei/design`'s `mapPoint`).
 */
export function mapLink(lang: Lang, lat: number | null | undefined, lon: number | null | undefined): string {
  const p = mapPoint(lat, lon);
  if (p === null) return "";
  const t: MapTarget = { kind: "point", ...p };
  return `${String(osmMapLink(t, raw(esc(BLOCKS_COPY[lang].entries.map))))}${mapAppSlot(t, lang)}`;
}

/**
 * The main app's `mapSearchLink`: openstreetmap.org searching an address (the page's "Karte") and the slot of its
 * platform link; empty for no address.
 */
export function mapSearchLink(lang: Lang, address: string | null): string {
  if (address === null || address.trim() === "") return "";
  const t: MapTarget = { kind: "search", query: address.trim() };
  return `${String(osmMapLink(t, raw(esc(BLOCKS_COPY[lang].entries.map))))}${mapAppSlot(t, lang)}`;
}

/** {@link mapLink} as the last part of a row's line: " · Karte", or nothing. */
export function mapPart(lang: Lang, lat: number | null | undefined, lon: number | null | undefined): string {
  const a = mapLink(lang, lat, lon);
  return a === "" ? "" : ` · ${a}`;
}
