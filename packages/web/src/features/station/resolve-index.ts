/** What the station catalogue's address resolves to. */
import { readStationIndex, renderStationIndex } from "../../blocks/station-index.js";
import type { Lang } from "../../site/pages.js";
import { stationIndexChoice } from "./choice.js";
import type { StationApiPath } from "./resolve.js";

type StationIndexAnswer = { readonly kind: "unavailable" } | { readonly kind: "page"; readonly html: string; readonly variant: boolean };

/**
 * viafrei-web#13: the station catalogue from the API: the person's choice read as the
 * digest's catalogue reads it (`stationIndexChoice`: the cleaned search, a Land's key), the list from
 * GET /v1/catalogue/stations (`blocks/station-index.ts`). A choice is a variant, as the digest's is; no catalogue, or
 * one listing a matched station it does not credit, is the 503.
 */
export async function resolveStationIndexFromApi(lang: Lang, api: StationApiPath, params: URLSearchParams = new URLSearchParams()): Promise<StationIndexAnswer> {
  const choice = new URLSearchParams(stationIndexChoice(params));
  const r = await readStationIndex(api.cache, api.timeoutMs);
  const html = r === null ? null : renderStationIndex(lang, r, { q: choice.get("q") ?? "", land: choice.get("land") });
  return html === null ? { kind: "unavailable" } : { kind: "page", html, variant: [...params.keys()].length > 0 };
}
