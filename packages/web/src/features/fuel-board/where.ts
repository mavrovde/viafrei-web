/** The station under a price: its name and address, linked to its town where the answer names the town's page. */
import { esc } from "@viafrei/design";
import type { Lang } from "../../site/pages.js";
import { placePath } from "../../site/places.js";
import { FUEL_CARD_ANCHOR } from "./rules.js";
import type { BoardTown } from "./types.js";
import { addressText, stationText } from "./words.js";

type Where = { readonly brand: string | null; readonly name: string | null; readonly street: string | null; readonly houseNo: string | null; readonly postcode: string | null; readonly city: string | null; readonly town: BoardTown | null };

/** The address with its town (the last occurrence, where `addressText` put it) linked to the town's page. */
function addressHtml(w: Where, href: string | null): string {
  const addr = addressText(w);
  const city = w.city?.trim() ?? "";
  const i = href === null || city === "" ? -1 : addr.lastIndexOf(city);
  if (href === null || i < 0) return esc(addr);
  return `${esc(addr.slice(0, i))}<a href="${esc(href)}">${esc(city)}</a>${esc(addr.slice(i + city.length))}`;
}

/**
 * The station under a price: its name and address, both proper names (`translate="no"`). The name links to its town's
 * page at the fuel card and the town to its page, when the answer names the town's page; else both are text.
 */
export function stationHtml(lang: Lang, w: Where, cls: string): string {
  const name = stationText(w.brand, w.name);
  const addr = addressText(w);
  if (name === "" && addr === "") return "";
  const page = w.town?.slug == null ? null : placePath(lang, w.town.slug);
  return (
    `<span class="${cls}" translate="no">` +
    (name === "" ? "" : `<span class="${cls}-name">${page === null ? esc(name) : `<a href="${esc(`${page}#${FUEL_CARD_ANCHOR}`)}">${esc(name)}</a>`}</span>`) +
    (name === "" || addr === "" ? "" : " · ") +
    (addr === "" ? "" : `<span class="${cls}-address">${addressHtml(w, page)}</span>`) +
    `</span>`
  );
}
