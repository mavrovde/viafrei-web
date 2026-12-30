/** What a place is called: its name, or for a car park without one the street it lies near ("near" it, never "in" it: the street may be the next one). */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";

type Row = Readonly<Record<string, unknown>>;

/** As text, for a label or a search hit; null for a place with neither. */
export function placeName(lang: Lang, x: Row): string | null {
  const [name, street] = [str(x["name"]), str(x["nearStreet"])];
  return name ?? (street === null ? null : fill(BLOCKS_COPY[lang].facts.near, { street }));
}
/** As markup, its proper name kept from translation; a place with neither is a car park in one word. */
export function placeNameHtml(lang: Lang, x: Row): string {
  const [name, street] = [str(x["name"]), str(x["nearStreet"])];
  if (name !== null) return nameHtml(name);
  return street === null ? esc(BLOCKS_COPY[lang].place.parking.kind.other) : fillHtml(BLOCKS_COPY[lang].facts.near, { street: nameHtml(street) });
}
