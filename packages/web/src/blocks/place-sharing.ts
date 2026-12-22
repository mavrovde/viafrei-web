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
import { creditLinesFor } from "./motorway-layers.js";
import { distanceText } from "./place-fuel.js";
import { SETTINGS } from "../lib/settings.js";
import type { Lang } from "../site/pages.js";

/** The most stations the block lists, nearest first (0.11.7's `SHARING_CARD_ROWS`). */
export const SHARING_SHOWN = SETTINGS.sharingShown;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;
const familiesOf = (v: unknown): readonly string[] => arr(v).flatMap((f) => (str(f) === null ? [] : [str(f) ?? ""]));

/** The block under the stops card's foot, or "" when the answer carries no sharing part or it states nothing near. */
export function sharingHtml(lang: Lang, r: BlockRead, now: Date): string {
  const d = isObj(r.data) ? r.data["sharing"] : undefined;
  if (!isObj(d)) return "";
  const w = BLOCKS_COPY[lang].place.sharing;
  const all = arr(d["stations"]).filter(isObj);
  const shown = all.filter((x) => x["available"] === true).slice(0, SHARING_SHOWN);
  const inRadius = num(d["stationsInRadius"]) ?? all.length;
  // the ring the answer was read in (`radiusM`); an answer that states none leaves the distance out
  const stated = num(d["radiusM"]);
  const radius = stated !== null && stated > 0 ? stated : null;
  const v = isObj(d["vehicles"]) ? d["vehicles"] : null;
  const nearest = v === null ? [] : arr(v["nearest"]).filter(isObj);
  const count = v === null ? 0 : (num(v["count"]) ?? 0);
  const first = count > 0 ? num(nearest[0]?.["distanceM"]) : null;
  if (shown.length === 0 && first === null && inRadius <= 0) return "";
  const items = shown.map((x) => {
    const system = str(x["systemLabel"]);
    const sub = system === null ? "" : ` <span class="pcard__sub">${nameHtml(system)}</span>`;
    const bikes = num(x["bikes"]) ?? 0;
    const e = num(x["electricBikes"]);
    const electric = e === null || e <= 0 ? "" : `, ${plural(lang, w.electric, e)}`;
    const loc = isObj(x["location"]) ? x["location"] : {};
    return `<li>${nameHtml(str(x["name"]) ?? str(x["id"]) ?? "")}${sub} · ${esc(`${plural(lang, w.bikes, bikes)}${electric}`)} · ${esc(distanceText(lang, num(x["distanceM"]) ?? 0))}${mapPart(lang, num(loc["lat"]), num(loc["lon"]))}</li>`;
  });
  const notes: string[] = [];
  if (shown.length === 0 && inRadius > 0) notes.push(plural(lang, w.noneAvailable, inRadius));
  if (v !== null && first !== null) {
    const n = v["atLeast"] === true ? fill(w.atLeast, { n: count }) : String(count);
    const ev = num(v["electric"]) ?? 0;
    notes.push(`${pluralWith(lang, w.floating, count, { n, d: distanceText(lang, first) })}${ev > 0 ? ` (${plural(lang, w.electric, ev)})` : ""}`);
  }
  const seen = shown.map((x) => Date.parse(str(x["countedAt"]) ?? "")).filter((t) => Number.isFinite(t));
  if (seen.length > 0) notes.push(fill(w.at, { t: berlinWhen(lang, new Date(Math.max(...seen)), now) }));
  // each publisher whose station or bike is stated; a printed count is the fact of every feed it counts
  // (`stationsSourceFamilies`, `vehicles.sourceFamilies`), whether a listed row comes from it or not
  const counted = [...(shown.length === 0 && inRadius > 0 ? familiesOf(d["stationsSourceFamilies"]) : []), ...(v !== null && first !== null ? familiesOf(v["sourceFamilies"]) : [])];
  const rowFamilies = [...(shown.length === 0 ? all : shown), ...(first === null ? [] : nearest)].map((x) => str(x["sourceFamily"])).filter((f): f is string => f !== null);
  const families = new Set([...rowFamilies, ...counted]);
  return (
    `<div class="pcard__sharing">` +
    `<p class="pcard__note"><strong>${esc(radius === null ? w.leadNear : fill(w.lead, { d: distanceText(lang, radius) }))}</strong></p>` +
    (items.length === 0 ? "" : pagedRows(lang, items, '<ul class="pcard__list">', PAGE_ROWS, "pcard-sharing-rest")) +
    notes.map((n) => `<p class="pcard__note">${esc(n)}</p>`).join("") +
    creditLinesFor(lang, r, families) +
    `</div>`
  );
}
