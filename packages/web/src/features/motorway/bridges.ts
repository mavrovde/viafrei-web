/** The card of the bridge states (`mwk-bridges`). */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { cardHtml, freshHtml, listHtml } from "../../blocks/motorway-card.js";
import { creditsFor } from "../../blocks/motorway-layers.js";
import { showsOriginal } from "../../i18n/original.js";
import { TAGS } from "../../lib/dates.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { nonBlank, objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { failed, familiesOf, mapOf, partOf, strOr, withheld } from "./along-parts.js";

/** The bridge states: each bridge, closed or restricted, the Landesbetrieb's words on the German page; the coverage note always. */
export function bridgesCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const p = partOf(r, "bridges");
  if (r === null || p === null || withheld(p) || failed(p)) return "";
  const c = BLOCKS_COPY[lang].mw;
  const b = c.bridges;
  const items = objs(p["items"]);
  const rows = items.map((x, k) => {
    // a bridge its publisher names nothing for (API 2.22, `nameBy`): the page's own word, never marked as a name
    const own = BLOCKS_COPY[lang].mw.roadWeather.segment.bridge;
    const named = x["nameBy"] === "viafrei" ? esc(own.charAt(0).toLocaleUpperCase(TAGS[lang]) + own.slice(1)) : nameHtml(strOr(x["name"], ""));
    const state = `<strong>${esc(x["state"] === "closed" ? b.closed : b.restricted)}</strong>`;
    const text = nonBlank(x["text"]);
    const words = showsOriginal(lang) && text !== null ? ` · ${fillHtml(b.state, { state: `<q lang="de">${esc(text)}</q>` })}` : "";
    return `<li id="mw-b${String(k)}">${named} · ${state}${words}${mapOf(lang, x["location"])}</li>`;
  });
  const note = `<p class="motorway__note">${esc(b.coverage)}</p>`;
  return cardHtml(lang, "bridges", c.cards.kind.bridges, rows.length, freshHtml(lang, r, now), (rows.length === 0 ? "" : listHtml(rows)) + note + (rows.length === 0 ? "" : creditsFor(lang, r, familiesOf(items))));
}
