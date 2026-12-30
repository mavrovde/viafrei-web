/**
 * The lead of an object's page (viafrei-web#358): what lastingly holds of this one object, in plain sentences, right under
 * its status line and what is reported now, before every menu, map and help text.
 *
 * What holds for every kind of page:
 *   - a sentence is written only from a fact an answer states; without one it is left out, never filled up;
 *   - what is reported now is not said here but beside it, with its since, its until and the page's own time;
 *   - each sentence is a pattern of its own in every language (`copy/<lang>.json`, `lead`), whose holes take names, figures
 *     and lists as they are: a name stands where its language needs no other form of it.
 */
import { esc } from "@viafrei/design";
import { TAGS } from "../lib/dates.js";
import { listFormat } from "../lib/intl-formats.js";
import { fillHtml } from "../shared/html.js";
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY } from "./copy.js";

/** Pieces of markup as a list in the page's language: "A, B und C". */
export function listHtml(lang: Lang, items: readonly string[]): string {
  const keys = items.map((_, k) => `\u0001${String(k)}\u0001`);
  let list: string = esc(listFormat(TAGS[lang], { type: "conjunction" }).format(keys));
  items.forEach((item, k) => {
    list = list.replace(keys[k]!, () => item);
  });
  return list;
}

type ListSentence = "town" | "junction" | "plugs" | "exits" | "joins" | "address" | "lines" | "tracks" | "motorways" | "stations" | "towns" | "lands" | "closures" | "jams" | "works" | "cities" | "landsBeside" | "townsBeside";
/**
 * A sentence of the lead that names a list; "" for an empty one. `most`: how many it names at the most. A list is cut
 * nowhere but here, so that a cut one always says that there are more.
 */
export function listSentence(lang: Lang, key: ListSentence, items: readonly string[], most = items.length): string {
  if (items.length === 0) return "";
  const c = BLOCKS_COPY[lang].lead;
  const list = listHtml(lang, items.slice(0, most));
  return fillHtml(c[key], { list: items.length > most ? fillHtml(c.among, { list }) : list });
}

/** The lead's paragraph from its sentences (markup); "" when no fact gave one. */
export function leadHtml(sentences: readonly string[]): string {
  const said = sentences.filter((s) => s !== "");
  return said.length === 0 ? "" : `<p class="lead pagelead">${said.join(" ")}</p>`;
}
