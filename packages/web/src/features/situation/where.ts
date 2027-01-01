/** Where a situation is and which direction it holds for. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { junctionNameHtml, wholeJunction } from "../../blocks/junction-name.js";
import { wayOf } from "../../home/report-text.js";
import { showsOriginal } from "../../i18n/original.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { textOnLine } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { ROUTE_WORDS } from "../../site/slug.js";
import type { Situation } from "./situation.js";

/** A road page's link of a junction the row names to that junction's exit page (its name, its register number); null: plain. */
export type JunctionHref = (name: string, no: string | null | undefined) => string | null;

/**
 * A city roadwork's place as published: German on every page and marked so, never translated; "" when the row has none,
 * and on the German page when the description quoted below says it already: as its whole, or as its start ("place · text").
 */
function placeHtml(lang: Lang, s: Situation): string {
  const place = textOnLine(s.place);
  const said = textOnLine(s.description);
  return place === "" || (showsOriginal(lang) && (said === place || said.startsWith(`${place} · `))) ? "" : `<span lang="de" translate="no">${esc(place)}</span>`;
}

/** A junction the situation lies at: its bare name, its number in the register, and what it is. */
type End = { readonly name: string; readonly no: string | null | undefined; readonly kind: string | null };
/**
 * The two junctions a situation lies between, or the one it lies at; none where the answer names none. `numbered`: their
 * numbers are said; two equal ones say nothing (the register numbers an exit and its interchange alike).
 */
export function endsOf(p: Situation["position"]): { readonly ends: readonly End[]; readonly numbered: boolean } {
  // an answer that leaves a field out says as little as one with a null
  const [a, b] = [p?.junctionFrom ?? null, p?.junctionTo ?? null];
  const from: readonly End[] = a === null ? [] : [{ name: a, no: p?.junctionFromNumber, kind: p?.junctionFromKind ?? null }];
  const to: readonly End[] = b === null || b === a ? [] : [{ name: b, no: p?.junctionToNumber, kind: p?.junctionToKind ?? null }];
  const no = p?.junctionFromNumber ?? null;
  return { ends: [...from, ...to], numbered: no === null || no !== p?.junctionToNumber };
}

/**
 * A junction named whole ("AS Köln-Mülheim") in the page's own words (#449), its type word from the kind the API states
 * beside the bare name, then its number; on a road page linked to its exit page, as today's row links it.
 */
function endHtml(lang: Lang, x: End, numbered: boolean, junctionHref: JunctionHref | undefined): string {
  const whole = junctionNameHtml(lang, wholeJunction(x));
  const named = numbered && (x.no ?? "") !== "" ? `${whole} (${nameHtml(x.no ?? "")})` : whole;
  const href = junctionHref?.(x.name, x.no) ?? null;
  return href === null ? named : `<a href="${esc(href)}">${named}</a>`;
}

/** The place a situation is told by: "near" the town of its stretch, else "in" the municipality its point lies in, or "near" the nearest; "" for none. `linked`: its name leads to its page. */
export function townHtml(lang: Lang, s: Pick<Situation, "town" | "nearMunicipality">, linked = true): string {
  const c = BLOCKS_COPY[lang].entries.where;
  const near = s.nearMunicipality ?? null;
  const town = s.town ?? near;
  if (town === null) return "";
  const name = nameHtml(town.name);
  const named = town.slug === null || !linked ? name : `<a href="/${lang}/${ROUTE_WORDS.place}/${esc(town.slug)}">${name}</a>`;
  return fillHtml(town === near && near.inside ? c.in : c.near, { town: named });
}

/** Line 1: where. */
export function whereHtml(lang: Lang, s: Situation, junctionHref: JunctionHref | undefined = undefined): string {
  const c = BLOCKS_COPY[lang].entries;
  const { ends, numbered } = endsOf(s.position);
  const [a, b] = ends.map((x) => endHtml(lang, x, numbered, junctionHref));
  const head = a === undefined ? "" : b === undefined ? fillHtml(c.where.at, { a }) : fillHtml(c.where.between, { a, b });
  const land = s.state === null || s.state === undefined ? "" : esc((c.lands as Readonly<Record<string, string>>)[s.state] ?? "");
  return [head, placeHtml(lang, s), townHtml(lang, s), land].filter((x) => x !== "").join(" · ");
}

/** Line 2: which direction; the destination is the publisher's place name, marked as a name. */
export function directionHtml(lang: Lang, s: Situation): string {
  const c = BLOCKS_COPY[lang].entries.dir;
  const way = wayOf(s.directionText);
  if (way !== null) return way.both ? esc(c.both) : fillHtml(c.toward, { to: nameHtml(way.to) });
  return esc(s.direction === "both" ? c.both : c.unknown);
}
