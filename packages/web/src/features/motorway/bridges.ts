/** The card of the bridge states (`mwk-bridges`). */
import { esc } from "@viafrei/design";
import type { Asked } from "../../blocks/asked.js";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { cardHtml, freshHtml, listHtml } from "../../blocks/motorway-card.js";
import { showsOriginal } from "../../i18n/original.js";
import { TAGS } from "../../lib/dates.js";
import { creditsFor } from "../../shared/answer-credits.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { nonBlank, objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { familiesOf, mapOf, partCard, type Row, strOr } from "./along-parts.js";

function bridgesHtml(lang: Lang, r: BlockRead, p: Row, now: Date): string {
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

/** The bridge states: each bridge, closed or restricted, the Landesbetrieb's words on the German page; the coverage note always. */
export const bridgesCard = (lang: Lang, r: Asked, now: Date): string => partCard(lang, "bridges", r, "bridges", (a, p) => bridgesHtml(lang, a, p, now));
