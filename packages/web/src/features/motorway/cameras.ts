/** The card of the traffic cameras (`mwk-cameras`): never an image. */
import { esc } from "@viafrei/design";
import type { Asked } from "../../blocks/asked.js";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { cardHtml, freshHtml, listHtml } from "../../blocks/motorway-card.js";
import { showsOriginal } from "../../i18n/original.js";
import { creditsFor } from "../../shared/answer-credits.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { nonBlank, objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { junctionLinkHtml, junctionOf, mapOf, partCard, type Row, strOr } from "./along-parts.js";

/** The camera list the API has held so far: while it names no source on a camera, a credited one is this list. */
const FIRST_CAMERA_LIST = "hh_verkehrskameras";

/**
 * The sources of the cameras listed: those the rows name; where none does, the first camera list when the answer
 * credits it, else every line of the answer that no other part of it names (one line too many rather than cameras
 * without their credit).
 */
function cameraFamilies(r: BlockRead, items: readonly Record<string, unknown>[]): ReadonlySet<string> {
  const named = items.flatMap((x) => nonBlank(x["sourceFamily"]) ?? []);
  if (named.length > 0) return new Set(named);
  const all = r.meta.attribution.map((a) => a.family);
  if (all.includes(FIRST_CAMERA_LIST)) return new Set([FIRST_CAMERA_LIST]);
  const elsewhere = JSON.stringify(r.data);
  return new Set(all.filter((f) => !elsewhere.includes(`"${f}"`)));
}

function camerasHtml(lang: Lang, r: BlockRead, p: Row, now: Date): string {
  const items = objs(p["items"]);
  if (items.length === 0) return "";
  const c = BLOCKS_COPY[lang].mw;
  const rows = items.map((x, k) => {
    const j = junctionOf(x["junction"]);
    const at = j === null ? esc(c.parking.along) : fillHtml(c.parking.at, { junction: junctionLinkHtml(lang, j) });
    return `<li id="mw-cam${String(k)}">${nameHtml(strOr(x["label"], ""))} · ${at}${mapOf(lang, x["location"])}</li>`;
  });
  const viewOn = nonBlank(p["viewOn"]);
  // the portal's and the control centre's own names stay as their publisher writes them (#449): never translated
  const named = (t: string): string => (showsOriginal(lang) ? esc(t) : esc(t).replace(/Verkehrsportal Hamburg|Verkehrsleitzentrale/gu, (m) => `<span translate="no">${m}</span>`));
  const link = viewOn === null ? "" : `<a href="${esc(viewOn)}" rel="noopener noreferrer nofollow">${named(c.cameras.viewOn)}</a>. `;
  return cardHtml(lang, "cameras", c.cards.kind.cameras, rows.length, freshHtml(lang, r, now), listHtml(rows) + `<p class="motorway__note">${link}${named(c.cameras.caveat)}</p>` + creditsFor(lang, r, cameraFamilies(r, items)));
}

/** Hamburg's traffic cameras near the road: the location at its junction and its map link, the portal to view them on and the publisher's caveat — never an image. */
export const camerasCard = (lang: Lang, r: Asked, now: Date): string => partCard(lang, "cameras", r, "webcams", (a, p) => camerasHtml(lang, a, p, now));
