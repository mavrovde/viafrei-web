/**
 * The motorway page's "around you" block, written from `getMotorwayAround`: the traffic light, the head line, the position, the
 * way to the road, the radius map, the count, the line of which view the lists below follow, and the list.
 */
import { atOf, type BlockRead, contextOf, readAt, staleSourcesHtml } from "../../blocks/common.js";
import { familiesOfSituation } from "../../blocks/entry.js";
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
import { aroundAmpelHtml } from "./around-ampel.js";
import { AROUND_LIST_MAX, aroundCountHtml, itemHtml } from "./around-list.js";
import { aroundMapSvg } from "./around-map.js";
import { type AroundView, COPY, fillCopy, fillHtml, junctionHtml, youLegendHtml } from "./around-words.js";
import { type Around, type AroundJunction, REF_KIND } from "./around.js";

/** The credit lines of the map's drawn sources and the listed items' families, from the answer's attributions. */
function creditsHtml(lang: Lang, read: BlockRead, ids: ReadonlySet<string>): string {
  const shown = read.meta.attribution.filter((x) => ids.has(x.family));
  const lines = creditLines(contextOf(lang, read), oncePerFamily(shown));
  return staleSourcesHtml(lang, read, shown) + (ids.has("bkg_vg2500") ? withEntryLink(lang, VG2500_CREDIT_DE) : "") + lines.join("");
}

/** The block with no course to show: its head line and the plain note. */
export function aroundNoCourseHtml(lang: Lang, road: string, v: Pick<AroundView, "radius">): string {
  const c = COPY[lang].around;
  const fallback = v.radius.fallback ? `<p class="motorway__note mwa__fallback">${escQuoted(fillCopy(c.fallback, { r: v.radius.km }))}</p>` : "";
  return `<section class="mwa" id="motorway-around" aria-labelledby="mwa-h"><h2 class="motorway__h2" id="mwa-h">${escQuoted(fillCopy(c.head, { road }))}</h2>${fallback}<p class="motorway__note">${escQuoted(COPY[lang].noCourse)}</p></section>`;
}

/** The block. */
export function renderMotorwayAround(lang: Lang, a: Around, v: AroundView, read: BlockRead, now: Date): string {
  const c = COPY[lang].around;
  const road = a.road;
  const js = a.junctions;
  const fallback = v.radius.fallback ? `<p class="motorway__note mwa__fallback">${escQuoted(fillCopy(c.fallback, { r: v.radius.km }))}</p>` : "";
  const entryJ = a.entry === null ? null : (js[a.entry.j] ?? null);
  const nearJ = a.near === null ? null : (js[a.near] ?? null);
  const head = a.onRoad || entryJ === null ? fillHtml(c.head, { road }, {}) : fillHtml(c.headFrom, { road }, { junction: junctionHtml(lang, entryJ) });
  const who = a.picked ? c.chosenLabel : c.youLabel;
  const whereText = a.onRoad ? (nearJ === null ? null : fillHtml(c.onRoad, { road }, { junction: junctionHtml(lang, nearJ) })) : escQuoted(fillCopy(c.offRoad, { road, km: distanceText(lang, a.nearest.offM) }));
  const where = whereText === null ? "" : `<p class="mwa__where mwa__you"><span class="mw-key mw-key--you${v.how === "ip" ? " mw-key--youarea" : ""}" aria-hidden="true"></span><strong>${escQuoted(who)}:</strong> ${whereText}</p>`;
  const link = (lat: number, lon: number): string => {
    const m = mapLink(lang, lat, lon);
    return m === "" ? "" : ` · ${m}`;
  };
  const entryName = (j: AroundJunction): string => `<span translate="no">${escQuoted(j.name)}</span>${j.no === null || j.no === "" ? "" : ` (<span translate="no">${escQuoted(j.no)}</span>)`}`;
  const way =
    a.onRoad || entryJ === null || a.entry === null
      ? ""
      : `<ul class="mwa__way"><li>${escQuoted(fillCopy(c.nearestPoint, { road, km: distanceText(lang, a.nearest.offM) }))}${link(a.nearest.lat, a.nearest.lon)}</li>` +
        `<li>${fillHtml(c.entry, { km: distanceText(lang, a.entry.metres) }, { junction: entryName(entryJ) })}${link(entryJ.lat, entryJ.lon)}</li></ul>`;
  const nextJ = !a.onRoad || a.next === null ? null : (js[a.next.j] ?? null);
  const nextLine = nextJ === null || a.next === null ? "" : `<p class="mwa__next">${fillHtml(c.nextEntry, { km: distanceText(lang, a.next.metres) }, { junction: `<span translate="no">${escQuoted(nextJ.name)}</span>${nextJ.no === null || nextJ.no === "" ? "" : ` (${escQuoted(nextJ.no)})`}` })}${link(nextJ.lat, nextJ.lon)}</p>`;
  const jl = (j: number): string => {
    const x = js[j];
    return x === undefined ? "" : junctionHtml(lang, x);
  };
  const piece = a.piece === null ? "" : `<p class="mwa__piece">${fillHtml(c.piece, { road }, { a: jl(a.piece.lo), b: jl(a.piece.hi) })}</p>`;
  const abroadJ = a.outside ? (entryJ ?? nearJ) : null;
  const abroad = abroadJ === null ? "" : `<p class="mwa__outside">${fillHtml(c.outside, {}, { junction: junctionHtml(lang, abroadJ) })}${link(abroadJ.lat, abroadJ.lon)}</p>`;
  const other = a.other === null ? "" : `<p class="mwa__other">${escQuoted(fillCopy(c.other, { road: a.other.road, km: distanceText(lang, a.other.metres) }))} <a href="${escQuoted(motorwayPath(lang, a.other.road))}">${escQuoted(a.other.road)}</a></p>`;
  const twinJ = entryJ ?? nearJ;
  const twin = twinJ === null ? "" : `<p class="mwa__twin">${fillHtml(c.twin, { km: distanceText(lang, metresBetween(twinJ, a.at)), dir: c.compass[compassEighth({ lat: twinJ.lat, lon: twinJ.lon }, a.at)] ?? "" }, { junction: junctionHtml(lang, twinJ) })}</p>`;
  const drawnMap = aroundMapSvg(lang, a, v);
  const credits = new Set<string>(drawnMap.sources);
  // the block names a warning by its kind, counts it in its lamp and says which jam lies in one: our summary in every language
  const warned = read.meta.attribution.map((x) => x.family).filter(isWarningsFamily);
  const jamWarned = a.items.some((i) => i.jam?.weather?.source === "dwd");
  for (const i of a.items) for (const f of i.kind === "dwd" ? warned : i.situation === null ? [i.kind === "service" ? "bast_lcl" : "autobahn"] : familiesOfSituation(i.situation)) credits.add(f);
  if (jamWarned) for (const f of warned) credits.add(f);
  const map = `<figure class="mwa__map">${drawnMap.svg}<figcaption>${drawnMap.legend}${youLegendHtml(lang, v.how, a.picked)}${twin}<div class="motorway__mapsrc">${creditsHtml(lang, read, credits)}</div></figcaption></figure>`;
  const listed = a.items.slice(0, AROUND_LIST_MAX);
  const order = a.items.some((i) => i.jam !== null) ? `<p class="motorway__note mwa__order">${escQuoted(a.trip === null ? c.order : c.orderDir)}</p>` : "";
  const trip = (() => {
    const t = a.trip;
    const toJ = t === null ? undefined : js[t.dir === "pos" ? js.length - 1 : 0];
    const e = t === null ? undefined : js[t.end];
    if (t === null || toJ === undefined || e === undefined) return "";
    return `<p class="mwa__trip">${fillHtml(t.jams === 0 ? c.tripNone : c.trip, { to: toJ.name, n: t.jams, m: Math.round(t.delayS / 60) }, { end: junctionHtml(lang, e) })}</p>`;
  })();
  // the main block following the radius: its kinds' counts, the API's (every item within the radius); else the list's own
  const whole = v.wholeShown === true && a.stretch === null;
  const count = (v.mainFollows === true || whole) && a.stretch === null ? "" : aroundCountHtml(lang, v.mainFollows === true && a.counts.size > 0 ? a.counts : a.items.map((i) => REF_KIND[i.kind]), a.radiusKm);
  const list = a.items.length === 0 ? `<p class="motorway__none">${escQuoted(fillCopy(c.none, { r: a.radiusKm }))}</p>` : `<ol class="mwa__list">${listed.map((i, n) => itemHtml(lang, a, i, n)).join("")}</ol>`;
  const more = a.items.length > listed.length ? `<p class="motorway__note mwa__more">${escQuoted(fillCopy(c.more, { n: a.items.length - listed.length }))}</p>` : "";
  const chosen = v.chosen ?? null;
  const named = chosen !== null && js[chosen.lo] !== undefined && js[chosen.hi] !== undefined;
  const reset = v.reset === true ? `<p class="motorway__note mwa__reset" role="status">${escQuoted(fillCopy(COPY[lang].outsideRadius, { r: a.radiusKm }))}</p>` : "";
  const inForce =
    reset +
    (named && v.mainFollows === true && v.chosenInside === true
      ? `<p class="motorway__note mwa__inforce">${fillHtml(c.inForceStretchRadius, { r: a.radiusKm }, { a: jl(chosen.lo), b: jl(chosen.hi) })}</p>`
      : whole
        ? `<p class="motorway__note mwa__inforce">${escQuoted(fillCopy(c.inForceRadiusNone, { road, r: a.radiusKm }))}</p>`
      : named && v.mainFollows !== true
        ? `<p class="motorway__note mwa__inforce">${fillHtml(c.inForceStretch, {}, { a: jl(chosen.lo), b: jl(chosen.hi) })}</p>`
        : v.mainFollows !== true
          ? `<p class="motorway__note mwa__inforce">${escQuoted(fillCopy(c.inForceWhole, { road }))}</p>`
          : a.stretch === null
            ? `<p class="motorway__note mwa__inforce">${escQuoted(fillCopy(c.inForceRadiusNone, { road, r: a.radiusKm }))}</p>`
            : a.stretch.lo === a.stretch.hi
              ? `<p class="motorway__note mwa__inforce">${fillHtml(c.inForceRadiusOne, { r: a.radiusKm }, { a: jl(a.stretch.lo) })}</p>`
              : `<p class="motorway__note mwa__inforce">${fillHtml(c.inForceRadius, { r: a.radiusKm }, { a: jl(a.stretch.lo), b: jl(a.stretch.hi) })}</p>`);
  const live = v.liveUnavailable === true ? `<p class="motorway__note">${escQuoted(c.liveUnavailable)}</p>` : "";
  const ampel = aroundAmpelHtml(lang, a, v.dir ?? null, now, atOf(read), readAt(read));
  return `<section class="mwa" id="motorway-around" aria-labelledby="mwa-h"${whole ? " data-mw-whole" : ""}>${ampel}<h2 class="motorway__h2" id="mwa-h">${head}</h2>${fallback}${abroad}${where}${nextLine}${piece}${way}${other}${trip}${map}${count}${inForce}${live}${order}${list}${more}</section>`;
}
