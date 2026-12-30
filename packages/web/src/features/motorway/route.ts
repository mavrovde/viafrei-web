/** The route: its ends, its Länder and every junction in order, each exit linked to its own page. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill, plural } from "../../blocks/copy.js";
import { junctionLinkHtml, junctionNameHtml, wholeJunction } from "../../blocks/junction-name.js";
import { mapPart } from "../../blocks/map-app.js";
import { junctionAnchor, landAnchor, type RoadJunction } from "../../blocks/motorway-first.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { restRow, rowsFold } from "../../lib/card-rows.js";
import { choiceJunctionsOf, type MotorwayChoice } from "../../lib/motorway-choice.js";
import { arr } from "../../shared/json.js";
import { motorwayExitPath, motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { exitSlug } from "../../site/slug.js";
import { roadLengthKm } from "./junctions.js";

export type Junction = RoadJunction;

/**
 * The route: its ends, its length and Länder (always the whole road's), then the junction strip — on a stretch's page only
 * the stretch's junctions (prod 0.11.7's digest `stripHtml` with `inStretch`), `keep` naming them by id.
 */
export function routeHtml(lang: Lang, road: string, junctions: readonly Junction[] | null, keep: ReadonlySet<string> | null = null, relative = false): string {
  const c = BLOCKS_COPY[lang].mw.page;
  const h = `<h2 class="motorway__h2" id="mw-route">${esc(c.route)}</h2>`;
  if (junctions === null) return `${h}<p class="pcard__note">${esc(c.staticError)}</p>`;
  if (junctions.length === 0) return `${h}<p class="pcard__note">${esc(c.noJunctions)}</p>`;
  const first = junctions[0];
  const last = junctions[junctions.length - 1];
  const ends = first === undefined || last === undefined ? "" : esc(fill(c.ends, { a: "\u0000a", b: "\u0000b" })).replace("\u0000a", () => junctionNameHtml(lang, wholeJunction(first))).replace("\u0000b", () => junctionNameHtml(lang, wholeJunction(last)));
  const lands = landsOf(lang, junctions);
  const landsLine = lands.length === 0 ? "" : `<p>${esc(fill(c.lands, { list: lands.join(", ") }))} <span class="motorway__note">(${esc(c.landsNote)})</span></p>`;
  const names = BLOCKS_COPY[lang].entries.lands as Readonly<Record<string, string>>;
  const marked = new Set<string>();
  const rows = (keep === null ? junctions : junctions.filter((j) => keep.has(j.id))).map((j, i) => {
    const no = j.number === null ? "" : `<span class="motorway__no">${esc(j.number)}</span> `;
    const label = `${no}${junctionNameHtml(lang, wholeJunction(j))}`;
    // today's landmark: the first junction of each Land says "from here <Land>", the Land's anchor for the intro and the search
    const land = j.state !== null && names[j.state] !== undefined && !marked.has(j.state) ? j.state : null;
    if (land !== null) marked.add(land);
    const mark = land === null ? "" : `<span class="motorway__landmark" id="${landAnchor(land)}">${esc(fill(c.landFrom, { land: names[land]! }))}</span> `;
    // on the motorway's own page each link is relative (`a7/exit-…`, as 0.11.7's strip): the road's path is the base
    const href = relative ? `${road.toLowerCase()}/${junctionSlug(j)}` : motorwayExitPath(lang, road, junctionSlug(j));
    return `<li id="${esc(junctionAnchor(j))}"${restRow(i)}>${mark}<a href="${esc(href)}">${label}</a>${mapPart(lang, j.lat, j.lon)}</li>`;
  });
  // today's `lengthHtml`: the road's schematic length, from the kilometre viafrei-api 2.7.1 states for its last junction
  const km = roadLengthKm(junctions);
  const length = km === null ? "" : `<p class="motorway__note">${esc(fill(c.length, { km: distanceText(lang, km * 1000) }))}</p>`;
  return `${h}<p>${ends} · ${esc(plural(lang, c.n.junctions, junctions.length))}</p>${length}${landsLine}<h3 class="motorway__h" id="mw-junctions">${esc(c.junctions)}</h3><ol class="motorway__junctions motorway__strip" id="mw-junctions-list">${rows.join("")}</ol>${rowsFold(lang, rows.length, "mw-junctions-list")}`;
}

/** The ids of the chosen stretch's junctions (the address's choice), or null for the whole road. */
export function stretchIdsOf(list: BlockRead | null, road: string, chosen: MotorwayChoice | null): ReadonlySet<string> | null {
  const st = chosen?.stretch ?? null;
  const js = st === null || list === null ? null : choiceJunctionsOf(list.data, road);
  return st === null || js === null ? null : new Set(js.slice(st.lo, st.hi + 1).map((j) => j.id));
}

/** An exit's path segment as the main app writes it: `exit-115-passau-nord` (the type prefix "AS " is not part of it). */
export const junctionSlug = (j: Pick<Junction, "number" | "name">): string => exitSlug({ no: j.number, name: j.name.replace(/^(?:AS|AK|AD|AD\.|AK\.)\s+/u, "") });

/** A junction beside another on the road, and how far it is; `metres` null where the register states no kilometre of one. */
type Beside = { readonly junction: Junction; readonly metres: number | null };
/** The junctions before and after one in road order; null at an end of the road, for a nameless one, and for a junction the list does not hold. */
export function junctionsBeside(junctions: readonly Junction[], exit: Junction): { readonly prev: Beside | null; readonly next: Beside | null } {
  const ordered = [...junctions].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const at = ordered.findIndex((j) => j.id === exit.id);
  const step = (k: number): Beside | null => {
    const y = at < 0 ? undefined : ordered[k];
    if (y === undefined || y.name.trim() === "") return null;
    const m = exit.km == null || y.km == null ? 0 : Math.abs(exit.km - y.km) * 1000;
    return { junction: y, metres: m === 0 ? null : m };
  };
  return { prev: step(at - 1), next: step(at + 1) };
}

/** An exit page's way along the motorway: the previous and the next junction, each linked to its own page, and the whole motorway. How far they are the page's lead says. */
export function exitNavHtml(lang: Lang, road: string, junctions: readonly Junction[], exit: Junction): string {
  const c = BLOCKS_COPY[lang].mw.exitSeo;
  const slot = (tpl: string, html: string): string => esc(fill(tpl, { junction: "\u0000", road: "\u0001" })).replace("\u0000", () => html).replace("\u0001", () => `<span translate="no">${esc(road)}</span>`);
  const { prev, next } = junctionsBeside(junctions, exit);
  const step = (x: Beside | null, tpl: string): string => (x === null ? "" : `<li>${slot(tpl, junctionLinkHtml(lang, wholeJunction(x.junction), motorwayExitPath(lang, road, junctionSlug(x.junction))))}</li>`);
  return `<nav class="motorway__exitnav" aria-label="${esc(fill(c.nav, { road }))}"><ul>${step(prev, c.prev)}${step(next, c.next)}<li><a href="${esc(motorwayPath(lang, road))}">${slot(c.whole, "")}</a></li></ul></nav>`;
}

export function junctionsOf(r: BlockRead | null, road: string): readonly Junction[] | null {
  if (r === null) return null;
  const row = (arr(r.data) as readonly Record<string, unknown>[]).find((x) => x["road"] === road);
  return row === undefined ? null : (arr(row["exits"]) as readonly Junction[]);
}

/** The Länder of the junctions, in route order, in the page's language. */
function landsOf(lang: Lang, junctions: readonly Junction[]): string[] {
  const names = BLOCKS_COPY[lang].entries.lands as Readonly<Record<string, string>>;
  return [...new Set(junctions.map((j) => j.state).filter((s): s is string => s !== null))].map((s) => names[s] ?? s);
}

/**
 * A card's link to a junction of the route list (`#mw-j-…`) is a link only while the list carries that junction: with
 * the junctions unread (the list's error line) or a junction the list does not name, the name stands as text, never a
 * link to nothing.
 */
export function unlinkAbsentJunctions(html: string): string {
  const ids = new Set([...html.matchAll(/\sid="(mw-j-[^"]+)"/gu)].map((m) => m[1]));
  return html.replace(/<a(?: class="mw-in")? href="#(mw-j-[^"]+)">(.*?)<\/a>/gsu, (all, id: string, inner: string) => (ids.has(id) ? all : inner));
}
