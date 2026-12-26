/** Where a situation is and which direction it holds for. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { junctionNameHtml, wholeJunction } from "../../blocks/junction-name.js";
import { wayOf } from "../../home/report-text.js";
import { showsOriginal } from "../../i18n/original.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { ROUTE_WORDS } from "../../site/slug.js";
import { noteText } from "./message.js";
import type { Situation } from "./situation.js";

/** A road page's link of a junction the row names to that junction's exit page (its name, its register number); null: plain. */
export type JunctionHref = (name: string, no: string | null | undefined) => string | null;

/**
 * A city roadwork's place as published: German on every page and marked so, never translated; "" when the row has none,
 * and on the German page when the description quoted below says it already: as its whole, or as its start ("place · text").
 */
function placeHtml(lang: Lang, s: Situation): string {
  const place = typeof s.place === "string" ? noteText(s.place) : "";
  const said = noteText(s.description ?? "");
  return place === "" || (showsOriginal(lang) && (said === place || said.startsWith(`${place} · `))) ? "" : `<span lang="de" translate="no">${esc(place)}</span>`;
}

/** Line 1: where. */
export function whereHtml(lang: Lang, s: Situation, junctionHref: JunctionHref | undefined = undefined): string {
  const c = BLOCKS_COPY[lang].entries;
  const p = s.position;
  const a = p?.junctionFrom ?? null;
  const b = p?.junctionTo ?? null;
  // two equal numbers say nothing (the register numbers an exit and its interchange alike): the pair is named bare
  const bare = (p?.junctionFromNumber ?? null) !== null && p?.junctionFromNumber === p?.junctionToNumber;
  // a junction named whole ("AS Köln-Mülheim") in the page's own words (#449): the type word never stands on a translated page
  // (0.11.7's `junctionNamed`): its type word from the kind the API states beside the bare name, then its number
  const plain = (n: string, no: string | null | undefined, kind: string | null | undefined): string => {
    const whole = junctionNameHtml(lang, wholeJunction({ name: n, kind: kind ?? null }));
    return bare || no === null || no === undefined || no === "" ? whole : `${whole} (${nameHtml(no)})`;
  };
  // on a road page, today's row links the junction to its exit page
  const named = (n: string, no: string | null | undefined, kind: string | null | undefined): string => {
    const href = junctionHref?.(n, no) ?? null;
    return href === null ? plain(n, no, kind) : `<a href="${esc(href)}">${plain(n, no, kind)}</a>`;
  };
  const head =
    a !== null && b !== null && a !== b
      ? fillHtml(c.where.between, { a: named(a, p?.junctionFromNumber, p?.junctionFromKind), b: named(b, p?.junctionToNumber, p?.junctionToKind) })
      : a !== null
        ? fillHtml(c.where.at, { a: named(a, p?.junctionFromNumber, p?.junctionFromKind) })
        : b !== null
          ? fillHtml(c.where.at, { a: named(b, p?.junctionToNumber, p?.junctionToKind) })
          : "";
  const town = s.town === null || s.town === undefined ? "" : fillHtml(c.where.near, { town: s.town.slug === null ? nameHtml(s.town.name) : `<a href="/${lang}/${ROUTE_WORDS.place}/${esc(s.town.slug)}">${nameHtml(s.town.name)}</a>` });
  const land = s.state === null || s.state === undefined ? "" : esc((c.lands as Readonly<Record<string, string>>)[s.state] ?? "");
  return [head, placeHtml(lang, s), town, land].filter((x) => x !== "").join(" · ");
}

/** Line 2: which direction; the destination is the publisher's place name, marked as a name. */
export function directionHtml(lang: Lang, s: Situation): string {
  const c = BLOCKS_COPY[lang].entries.dir;
  const way = wayOf(s.directionText);
  if (way !== null) return way.both ? esc(c.both) : fillHtml(c.toward, { to: nameHtml(way.to) });
  return esc(s.direction === "both" ? c.both : c.unknown);
}
