/** The head of a station's fragment: the register's kicker and identifiers, and the page's jump list. Its address is the lead's (`lead.ts`). */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import type { Lang } from "../../site/pages.js";
import type { StationHeader } from "./sections.js";

/** The station's identifiers as today's head names them: "EVA 8000207 · DS100 KK · IFOPT de:05315:11201", each it holds. */
export const codesOf = (h: StationHeader): readonly string[] => [...(h.eva === null ? [] : [`EVA ${h.eva}`]), ...(h.ds100 === null ? [] : [`DS100 ${h.ds100}`]), ...(h.ifopt === null ? [] : [`IFOPT ${h.ifopt}`])];

/** The register's kicker (Bahnhof · category) and its identifiers. */
export function headHtml(lang: Lang, h: StationHeader, cards: Readonly<Record<string, string>>): string {
  const c = BLOCKS_COPY[lang].station.page;
  const kicker = [c.kicker, ...(h.category === null ? [] : [fill(c.category, { c: h.category })])].join(" · ");
  const ids = codesOf(h);
  const codes = ids.length === 0 ? "" : `<p class="stpage__block"><span class="stpage__label">${esc(c.codes)}:</span> <span translate="no">${esc(ids.join(" · "))}</span></p>`;
  return (
    `<p class="stpage__kicker">${esc(kicker)}</p>` +
    codes +
    jumpNavHtml(lang, cards)
  );
}

/**
 * The page's jump list (today's `stpage__jump`): the platforms (the live card), then each static card the page shows,
 * in its order, by its title.
 */
function jumpNavHtml(lang: Lang, cards: Readonly<Record<string, string>>): string {
  const c = BLOCKS_COPY[lang].station;
  const titles: Readonly<Record<string, string>> = { platforms: c.platforms.title, facilities: c.facilities.title, around: c.around.title, connections: c.connections.title, sources: c.sources.title };
  const targets: Readonly<Record<string, string>> = { platforms: "pcard-station-platforms", facilities: "station-facilities", around: "station-around", connections: "station-connections", sources: "station-sources" };
  const present = Object.keys(titles).filter((id) => (cards[id] ?? "") !== "");
  const item = (id: string): string => `<li><a href="#${targets[id] ?? ""}">${esc(titles[id] ?? "")}</a></li>`;
  return `<nav class="stpage__jump" aria-label="${esc(c.page.jump)}"><ul>${present.map(item).join("")}</ul></nav>`;
}
