/**
 * The name line of a station's fragment: written there, and read off it for the page's H1, title and description (#1041).
 * The fragment escaped the name; it is unescaped here and Astro escapes it again where it is printed.
 */
import { esc } from "@viafrei/design";

const NAME = /<p class="stpage__name" translate="no">([^<]{1,200})<\/p>/;

const ENTITIES: Readonly<Record<string, string>> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&#x27;": "'" };

export function stationHeadOf(fragment: string): { readonly name: string | null; readonly html: string } {
  const m = NAME.exec(fragment);
  if (m === null) return { name: null, html: fragment };
  const name = m[1]!.replace(/&(?:amp|lt|gt|quot|#39|#x27);/g, (e) => ENTITIES[e] ?? e).trim();
  return { name: name === "" ? null : name, html: fragment.replace(m[0], "") };
}

/** The fragment's name line, which the layout reads the page's name off (`stationHeadOf`). */
export function stationNameHtml(name: string): string {
  return `<p class="stpage__name" translate="no">${esc(name)}</p>`;
}
