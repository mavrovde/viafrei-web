/**
 * An example question as printed (#449): the German place names a translated question keeps as Germany writes them
 * (the station "Münster Hbf", the Land "Bayern", "Frankfurt am Main"), each marked as a name a page does not translate,
 * as every name the answers carry is. The German page prints the question as it is.
 */
import { escQuoted } from "../shared/html.js";
import type { Lang } from "../site/pages.js";
import { showsOriginal } from "../i18n/original.js";

const KEPT_NAMES = /Frankfurt am Main|(?:Münster|Köln|Hannover|Nürnberg) Hbf|Bayern/gu;

export function questionHtml(lang: Lang, text: string): string {
  return showsOriginal(lang) ? escQuoted(text) : escQuoted(text).replace(KEPT_NAMES, (m) => `<span translate="no">${m}</span>`);
}
