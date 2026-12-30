/** The card of the border crossings near the road (`mwk-borders`). */
import { esc } from "@viafrei/design";
import type { Asked } from "../../blocks/asked.js";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { cardHtml, freshHtml, listHtml } from "../../blocks/motorway-card.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { creditsFor } from "../../shared/answer-credits.js";
import { nameHtml } from "../../shared/html.js";
import { objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { familiesOf, mapOf, numOr, partCard, type Row, strOr } from "./along-parts.js";

function bordersHtml(lang: Lang, r: BlockRead, p: Row, now: Date): string {
  const items = objs(p["items"]);
  if (items.length === 0 && p["borderLand"] !== true) return "";
  const c = BLOCKS_COPY[lang].mw;
  const rows = items.map((x) => {
    const ferry = x["variant"] === "ferry" ? ` (${esc(c.borders.ferry)})` : "";
    return `<li>${nameHtml(strOr(x["name"], ""))}${ferry} · ${esc(distanceText(lang, numOr(x["distanceM"], 0)))}${mapOf(lang, x["location"])}</li>`;
  });
  const note = `<p class="motorway__note">${esc(c.borders.coverage)}</p>`;
  return cardHtml(lang, "borders", c.cards.kind.borders, rows.length, freshHtml(lang, r, now), (rows.length === 0 ? "" : listHtml(rows)) + note + (rows.length === 0 ? "" : creditsFor(lang, r, familiesOf(items))));
}

/** The border crossings near the road; the card stands when one is listed or the road runs through a border Land, as today's. */
export const bordersCard = (lang: Lang, r: Asked, now: Date): string => partCard(lang, "borders", r, "borders", (a, p) => bordersHtml(lang, a, p, now));
