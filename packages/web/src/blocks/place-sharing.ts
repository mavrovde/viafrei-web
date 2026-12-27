/**
 * The shared bikes under a place's stops (#711, prod 0.11.7's `sharingHtml` in the digest's stations card): the nearest
 * stations with a bike to take now and how many (the e-bikes among them), the free-floating bikes of the current
 * snapshot, or — stations near and none with a bike — how many; the time of the newest count; each publisher's line
 * beside the list it sources. Written from the stops card's `sharing` part (`listStopBoards` with `include=sharing`,
 * the owner's option A of 2026-12-14: the bundle's stops card carries it), the shape `listSharingOptions` answers.
 */
import { PAGE_ROWS, pagedRows } from "../lib/card-rows.js";
import { esc } from "@viafrei/design";
import { berlinWhen, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill, plural, pluralWith } from "./copy.js";
import { mapPart } from "./map-app.js";
import { creditLinesFor } from "../shared/answer-credits.js";
import { distanceText } from "./place-fuel.js";
import { SETTINGS } from "../lib/settings.js";
import type { Lang } from "../site/pages.js";
import { isNum, isObj, num, objOf, objs, str, strs } from "../shared/json.js";
import { nameHtml } from "../shared/html.js";

/** The most stations the block lists, nearest first (0.11.7's `SHARING_CARD_ROWS`). */
export const SHARING_SHOWN = SETTINGS.sharingShown;

type Floating = { readonly count: number; readonly atLeast: boolean; readonly electric: number | null; readonly nearestM: number; readonly families: readonly string[] };
/** The bikes that stand on their own: how many, how far the nearest is, and whose they are; null when none is near. */
function floatingOf(v: Readonly<Record<string, unknown>>): Floating | null {
  const count = num(v["count"]);
  const nearest = objs(v["nearest"]);
  const nearestM = num(nearest[0]?.["distanceM"]);
  if (count === null || count <= 0 || nearestM === null) return null;
  return { count, atLeast: v["atLeast"] === true, electric: num(v["electric"]), nearestM, families: strs([...nearest.map((x) => x["sourceFamily"]), ...strs(v["sourceFamilies"])]) };
}

/** The block under the stops card's foot, or "" when the answer carries no sharing part or it states nothing near. */
export function sharingHtml(lang: Lang, r: BlockRead, now: Date): string {
  const d = isObj(r.data) ? r.data["sharing"] : undefined;
  if (!isObj(d)) return "";
  const w = BLOCKS_COPY[lang].place.sharing;
  const all = objs(d["stations"]);
  const shown = all.filter((x) => x["available"] === true).slice(0, SHARING_SHOWN);
  const inRadius = num(d["stationsInRadius"]) ?? all.length;
  // the ring the answer was read in (`radiusM`); an answer that states none leaves the distance out
  const stated = num(d["radiusM"]);
  const radius = stated !== null && stated > 0 ? stated : null;
  const floating = floatingOf(objOf(d["vehicles"]) ?? {});
  const empty = shown.length === 0 && inRadius > 0;
  if (shown.length === 0 && floating === null && !empty) return "";
  const electricOf = (n: number | null): string => (n === null || n <= 0 ? "" : plural(lang, w.electric, n));
  const items = shown.map((x) => {
    const system = str(x["systemLabel"]);
    const sub = system === null ? "" : ` <span class="pcard__sub">${nameHtml(system)}</span>`;
    // a figure the answer does not state is left out, never said as none
    const bikes = num(x["bikes"]);
    const free = [bikes === null ? "" : plural(lang, w.bikes, bikes), electricOf(num(x["electricBikes"]))].filter((s) => s !== "").join(", ");
    const m = num(x["distanceM"]);
    const parts = [`${nameHtml(str(x["name"]) ?? str(x["id"]) ?? "")}${sub}`, esc(free), m === null ? "" : esc(distanceText(lang, m))].filter((s) => s !== "");
    const loc = objOf(x["location"]);
    return `<li>${parts.join(" · ")}${mapPart(lang, num(loc?.["lat"]), num(loc?.["lon"]))}</li>`;
  });
  const notes: string[] = [];
  if (empty) notes.push(plural(lang, w.noneAvailable, inRadius));
  if (floating !== null) {
    const { count, nearestM } = floating;
    const n = floating.atLeast ? fill(w.atLeast, { n: count }) : String(count);
    const ev = electricOf(floating.electric);
    notes.push(`${pluralWith(lang, w.floating, count, { n, d: distanceText(lang, nearestM) })}${ev === "" ? "" : ` (${ev})`}`);
  }
  const seen = shown.map((x) => Date.parse(str(x["countedAt"]) ?? "")).filter(isNum);
  if (seen.length > 0) notes.push(fill(w.at, { t: berlinWhen(lang, new Date(Math.max(...seen)), now) }));
  // each publisher whose station or bike is stated; a printed count is the fact of every feed it counts
  // (`stationsSourceFamilies`, `vehicles.sourceFamilies`), whether a listed row comes from it or not
  const families = new Set([...strs((empty ? all : shown).map((x) => x["sourceFamily"])), ...(empty ? strs(d["stationsSourceFamilies"]) : []), ...(floating?.families ?? [])]);
  return (
    `<div class="pcard__sharing">` +
    `<p class="pcard__note"><strong>${esc(radius === null ? w.leadNear : fill(w.lead, { d: distanceText(lang, radius) }))}</strong></p>` +
    (items.length === 0 ? "" : pagedRows(lang, items, '<ul class="pcard__list">', PAGE_ROWS, "pcard-sharing-rest")) +
    notes.map((n) => `<p class="pcard__note">${esc(n)}</p>`).join("") +
    creditLinesFor(lang, r, families) +
    `</div>`
  );
}
