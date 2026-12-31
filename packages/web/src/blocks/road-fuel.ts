/** The filling stations at a Bundes- or Landesstraße, without prices: the slot in its page and the fragment that fills it for a person. */
import { esc } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import { apiLangOf } from "../api/client.js";
import { isLang } from "../i18n/index.js";
import { fuelAnswer } from "../lib/fuel-fragment.js";
import { personsFragment } from "../lib/fuel-refresh.js";
import { ROAD_FUEL_ROOT, ROAD_FUEL_SLOT } from "../lib/road-fuel.js";
import { fillHtml, nameHtml } from "../shared/html.js";
import type { Lang } from "../site/pages.js";
import { isRoadId, roadLabelOfId } from "../site/roads.js";
import { blockReadOf } from "./common.js";
import { BLOCKS_COPY } from "./copy.js";
import { objectsHtml, objectsOf } from "./road-objects.js";
import { roadQueryOf } from "./road-query.js";

/** The slot of a road's page: nothing to read in it, and the sentence for a person whose answer failed, hidden. */
export const roadFuelSlot = (lang: Lang, id: string): string =>
  `<div class="${ROAD_FUEL_SLOT}" data-road="${esc(id)}"><div class="${ROAD_FUEL_SLOT}out"></div><p class="${ROAD_FUEL_SLOT}failed roadpage__note" hidden>${esc(BLOCKS_COPY[lang].road.facts.fuelUnread)}</p></div>`;

const block = (html: string): Response => fuelAnswer(200, `<div class="${ROAD_FUEL_ROOT}">${html}</div>`);

/**
 * `GET /fragment/road-fuel?road=<id>&lang=<l>`: 404 for a malformed request; the empty block for a request that is no
 * person's view (nothing is read) and for a road the API knows no station at; 502 when the answer could not be read; else
 * the stations under their head, with their own source's line and its notes.
 */
export async function roadFuelRoute(req: Request, o: { readonly cache: ApiCache; readonly timeoutMs: number }): Promise<Response> {
  const url = new URL(req.url);
  const id = url.searchParams.get("road") ?? "";
  const lang = url.searchParams.get("lang") ?? "";
  const q = isRoadId(id) ? roadQueryOf(id) : null;
  if (q === null || !isLang(lang)) return fuelAnswer(404, "");
  if (!personsFragment(req)) return block("");
  // the view's own read: the answer whole, and nothing of it held (`visitor`)
  const answer = await o.cache.get<unknown>("/v1/roads/{road}/facts", { road: q.road, ...(q.state === null ? {} : { state: q.state }) }, { apiLang: apiLangOf(lang), visitor: true, timeoutMs: o.timeoutMs });
  if ("said" in answer) return block("");
  const read = blockReadOf("/v1/roads/{road}/facts", answer);
  if (read === null) return fuelAnswer(502, "");
  const c = BLOCKS_COPY[lang];
  const rows = objectsHtml(lang, read, objectsOf(read, "fuel"), c.mw.amenity.words.fuel, "fuel");
  return block(rows === "" ? "" : `<h2 class="roadpage__group" id="road-fuel">${fillHtml(c.road.facts.fuel, { road: nameHtml(roadLabelOfId(id)) })}</h2>${rows}`);
}
