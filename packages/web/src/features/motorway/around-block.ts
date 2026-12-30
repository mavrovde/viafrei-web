/**
 * The motorway page's "around you" block, written from `getMotorwayAround`: the traffic light, the head line, the position, the
 * way to the road, the radius map, the count, the line of which view the lists below follow, and the list.
 */
import { atOf, type BlockRead, contextOf, readAt, staleSourcesHtml } from "../../blocks/common.js";
import { gapIn, isQuiet, saidOr } from "../../blocks/quiet.js";
import { mapLink } from "../../blocks/map-app.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { VG2500_CREDIT_DE } from "../../generated/vg2500.js";
import { creditLines, oncePerFamily } from "../../shared/credit-lines.js";
import { compassEighth, metresBetween } from "../../shared/geo.js";
import { escQuoted } from "../../shared/html.js";
import { motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { withEntryLink } from "../../site/source-entry.js";
import { isWarningsFamily } from "../../site/summary-credit.js";
import { familiesOfSituation } from "../situation/sources.js";
import { aroundAmpelHtml } from "./around-ampel.js";
import { AROUND_LIST_MAX, aroundCountHtml, itemHtml } from "./around-list.js";
import { aroundMapSvg } from "./around-map.js";
import { type AroundView, COPY, fillCopy, fillHtml, junctionHtml, nameHtml, youLegendHtml } from "./around-words.js";
import { type Around, type AroundItem, type AroundJunction, REF_KIND } from "./around.js";

type Junctions = Around["junctions"];
/** The junction at a place of the road's order; null for none. */
const junctionAt = (js: Junctions, at: number | null | undefined): AroundJunction | null => (at == null ? null : (js[at] ?? null));
/** The junction the block's sentences name: the entry of a position off the road, else the nearest. */
const entryOf = (a: Around): AroundJunction | null => junctionAt(a.junctions, a.entry?.j);
const pointLink = (lang: Lang, at: { readonly lat: number; readonly lon: number }): string => {
  const link = mapLink(lang, at.lat, at.lon);
  return link === "" ? "" : ` · ${link}`;
};
const fallbackHtml = (lang: Lang, v: Pick<AroundView, "radius">): string => (v.radius.fallback ? `<p class="motorway__note mwa__fallback">${escQuoted(fillCopy(COPY[lang].around.fallback, { r: v.radius.km }))}</p>` : "");

/** The block with no course to show: its head line and the plain note. */
export function aroundNoCourseHtml(lang: Lang, road: string, v: Pick<AroundView, "radius">): string {
  return `<section class="mwa" id="motorway-around" aria-labelledby="mwa-h"><h2 class="motorway__h2" id="mwa-h">${escQuoted(fillCopy(COPY[lang].around.head, { road }))}</h2>${fallbackHtml(lang, v)}<p class="motorway__note">${escQuoted(COPY[lang].noCourse)}</p></section>`;
}

/** Where the position is: outside the country the first entry inside it, then on or off the road, the next entry, the piece of a road in pieces. */
function placeHtml(lang: Lang, a: Around, v: AroundView): string {
  const c = COPY[lang].around;
  const { road, junctions: js } = a;
  const near = junctionAt(js, a.near);
  const first = a.outside ? (entryOf(a) ?? near) : null;
  const next = a.onRoad ? junctionAt(js, a.next?.j) : null;
  const said = !a.onRoad ? escQuoted(fillCopy(c.offRoad, { road, km: distanceText(lang, a.nearest.offM) })) : near === null ? "" : fillHtml(c.onRoad, { road }, { junction: junctionHtml(lang, near) });
  const end = (at: number): string => {
    const j = junctionAt(js, at);
    return j === null ? "" : junctionHtml(lang, j);
  };
  return [
    first === null ? "" : `<p class="mwa__outside">${fillHtml(c.outside, {}, { junction: junctionHtml(lang, first) })}${pointLink(lang, first)}</p>`,
    said === "" ? "" : `<p class="mwa__where mwa__you"><span class="mw-key mw-key--you${v.how === "ip" ? " mw-key--youarea" : ""}" aria-hidden="true"></span><strong>${escQuoted(a.picked ? c.chosenLabel : c.youLabel)}:</strong> ${said}</p>`,
    next === null || a.next === null ? "" : `<p class="mwa__next">${fillHtml(c.nextEntry, { km: distanceText(lang, a.next.metres) }, { junction: `${nameHtml(next.name)}${next.no === null || next.no === "" ? "" : ` (${escQuoted(next.no)})`}` })}${pointLink(lang, next)}</p>`,
    a.piece === null ? "" : `<p class="mwa__piece">${fillHtml(c.piece, { road }, { a: end(a.piece.lo), b: end(a.piece.hi) })}</p>`,
  ].join("");
}

/** The way to the road for a position off it: its nearest point and its nearest entry; then another road that lies nearer. */
function wayHtml(lang: Lang, a: Around): string {
  const c = COPY[lang].around;
  const { road, other } = a;
  const entry = entryOf(a);
  const way =
    a.onRoad || entry === null || a.entry === null
      ? ""
      : `<ul class="mwa__way"><li>${escQuoted(fillCopy(c.nearestPoint, { road, km: distanceText(lang, a.nearest.offM) }))}${pointLink(lang, a.nearest)}</li>` +
        `<li>${fillHtml(c.entry, { km: distanceText(lang, a.entry.metres) }, { junction: `${nameHtml(entry.name)}${entry.no === null || entry.no === "" ? "" : ` (${nameHtml(entry.no)})`}` })}${pointLink(lang, entry)}</li></ul>`;
  if (other === null) return way;
  return `${way}<p class="mwa__other">${escQuoted(fillCopy(c.other, { road: other.road, km: distanceText(lang, other.metres) }))} <a href="${escQuoted(motorwayPath(lang, other.road))}">${escQuoted(other.road)}</a></p>`;
}

/** The trip in the direction asked for: its end, its jams and their delay. */
function tripHtml(lang: Lang, a: Around, gap: boolean): string {
  const t = a.trip;
  const to = t === null ? null : t.dir === "pos" ? a.junctions.at(-1) : a.junctions[0];
  const end = junctionAt(a.junctions, t?.end);
  if (t === null || to == null || end === null) return "";
  const c = COPY[lang].around;
  const quiet = isQuiet(lang, { gap });
  // no jam on the way, and a source missing: the lamp above says that one is
  if (t.jams === 0 && !quiet) return "";
  return `<p class="mwa__trip">${fillHtml(t.jams === 0 ? c.tripNone : c.trip, { to: to.name, n: t.jams, m: Math.round(t.delayS / 60) }, { end: junctionHtml(lang, end) })}</p>`;
}

/** The families the block owes a credit: those of what the map draws (`drawn`) and of every item. `warnings`: the answer's families of weather warnings. */
export function aroundFamiliesOf(items: readonly AroundItem[], drawn: ReadonlySet<string>, warnings: readonly string[]): ReadonlySet<string> {
  // the block names a warning by its kind, counts it in its lamp and says which jam lies in one: our summary in every language
  const jamWarned = items.some((i) => i.jam?.weather?.source === "dwd");
  const familiesOf = (i: AroundItem): readonly string[] => (i.kind === "dwd" ? warnings : i.situation === null ? [i.kind === "service" ? "bast_lcl" : "autobahn"] : familiesOfSituation(i.situation));
  return new Set([...drawn, ...items.flatMap(familiesOf), ...(jamWarned ? warnings : [])]);
}
/** The radius map with its legend, where the position lies from the junction, and the credits of what is drawn and listed. */
function mapFigureHtml(lang: Lang, a: Around, v: AroundView, read: BlockRead): string {
  const c = COPY[lang].around;
  const map = aroundMapSvg(lang, a, v);
  const from = entryOf(a) ?? junctionAt(a.junctions, a.near);
  const twin = from === null ? "" : `<p class="mwa__twin">${fillHtml(c.twin, { km: distanceText(lang, metresBetween(from, a.at)), dir: c.compass[compassEighth({ lat: from.lat, lon: from.lon }, a.at)] ?? "" }, { junction: junctionHtml(lang, from) })}</p>`;
  const families = aroundFamiliesOf(a.items, map.sources, read.meta.attribution.map((x) => x.family).filter(isWarningsFamily));
  const shown = read.meta.attribution.filter((x) => families.has(x.family));
  const credits = staleSourcesHtml(lang, read, shown) + (families.has("bkg_vg2500") ? withEntryLink(lang, VG2500_CREDIT_DE) : "") + creditLines(contextOf(lang, read), oncePerFamily(shown)).join("");
  return `<figure class="mwa__map">${map.svg}<figcaption>${map.legend}${youLegendHtml(lang, v.how, a.picked)}${twin}<div class="motorway__mapsrc">${credits}</div></figcaption></figure>`;
}

/** What the page's lists below the block show: the copy's sentence for it, and the junctions it lies between. */
type ListsFollow = { readonly says: "inForceStretchRadius" | "inForceStretch" | "inForceWhole" | "inForceRadiusNone" | "inForceRadiusOne" | "inForceRadius"; readonly lo?: number; readonly hi?: number };
/** Whether the lists are the whole road's because the radius holds no junction. */
const showsWhole = (a: Around, v: AroundView): boolean => v.wholeShown === true && a.stretch === null;
export function listsFollowOf(a: Around, v: Pick<AroundView, "chosen" | "mainFollows" | "chosenInside" | "wholeShown" | "how" | "radius">): ListsFollow {
  const follows = v.mainFollows === true;
  const chosen = v.chosen != null && a.junctions[v.chosen.lo] !== undefined && a.junctions[v.chosen.hi] !== undefined ? v.chosen : null;
  if (chosen !== null && follows && v.chosenInside === true) return { says: "inForceStretchRadius", ...chosen };
  if (showsWhole(a, v)) return { says: "inForceRadiusNone" };
  if (!follows) return chosen === null ? { says: "inForceWhole" } : { says: "inForceStretch", ...chosen };
  if (a.stretch === null) return { says: "inForceRadiusNone" };
  return a.stretch.lo === a.stretch.hi ? { says: "inForceRadiusOne", lo: a.stretch.lo } : { says: "inForceRadius", ...a.stretch };
}
function followHtml(lang: Lang, a: Around, v: AroundView): string {
  const f = listsFollowOf(a, v);
  const junction = (at: number | undefined): string => {
    const j = junctionAt(a.junctions, at);
    return j === null ? "" : junctionHtml(lang, j);
  };
  const reset = v.reset === true ? `<p class="motorway__note mwa__reset" role="status">${escQuoted(fillCopy(COPY[lang].outsideRadius, { r: a.radiusKm }))}</p>` : "";
  return reset + `<p class="motorway__note mwa__inforce">${fillHtml(COPY[lang].around[f.says], { road: a.road, r: a.radiusKm }, { a: junction(f.lo), b: junction(f.hi) })}</p>`;
}

/** The count over the list. With the page's lists following the radius it is the API's, of every item in it; else the list's own. None where a whole road's lists stand below. */
function countHtml(lang: Lang, a: Around, v: AroundView): string {
  const follows = v.mainFollows === true;
  if (a.stretch === null && (follows || v.wholeShown === true)) return "";
  return aroundCountHtml(lang, follows && a.counts.size > 0 ? a.counts : a.items.map((i) => REF_KIND[i.kind]), a.radiusKm);
}

/** The items, nearest first, with the order they stand in where a jam is among them, and how many are left out. */
function itemsHtml(lang: Lang, a: Around, gap: boolean): string {
  const c = COPY[lang].around;
  if (a.items.length === 0) return `<p class="motorway__none">${escQuoted(saidOr(lang, { gap }, fillCopy(c.none, { r: a.radiusKm })))}</p>`;
  const listed = a.items.slice(0, AROUND_LIST_MAX);
  const left = a.items.length - listed.length;
  return (
    (a.items.some((i) => i.jam !== null) ? `<p class="motorway__note mwa__order">${escQuoted(a.trip === null ? c.order : c.orderDir)}</p>` : "") +
    `<ol class="mwa__list">${listed.map((i, n) => itemHtml(lang, a, i, n)).join("")}</ol>` +
    (left === 0 ? "" : `<p class="motorway__note mwa__more">${escQuoted(fillCopy(c.more, { n: left }))}</p>`)
  );
}

/** The block. */
export function renderMotorwayAround(lang: Lang, a: Around, v: AroundView, read: BlockRead, now: Date): string {
  const c = COPY[lang].around;
  const entry = a.onRoad ? null : entryOf(a);
  const head = entry === null ? fillHtml(c.head, { road: a.road }, {}) : fillHtml(c.headFrom, { road: a.road }, { junction: junctionHtml(lang, entry) });
  const body = [
    aroundAmpelHtml(lang, a, v.dir ?? null, now, atOf(read), readAt(read), gapIn(read)),
    `<h2 class="motorway__h2" id="mwa-h">${head}</h2>`,
    fallbackHtml(lang, v),
    placeHtml(lang, a, v),
    wayHtml(lang, a),
    tripHtml(lang, a, gapIn(read)),
    mapFigureHtml(lang, a, v, read),
    countHtml(lang, a, v),
    followHtml(lang, a, v),
    v.liveUnavailable === true ? `<p class="motorway__note">${escQuoted(c.liveUnavailable)}</p>` : "",
    itemsHtml(lang, a, gapIn(read)),
  ];
  return `<section class="mwa" id="motorway-around" aria-labelledby="mwa-h"${showsWhole(a, v) ? " data-mw-whole" : ""}>${body.join("")}</section>`;
}
