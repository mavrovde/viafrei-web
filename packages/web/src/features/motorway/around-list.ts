/** The items of the around block, nearest first, and their count. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { titleHtml, whatLine, whereHtml } from "../../blocks/entry.js";
import { facilityName } from "../../blocks/facility-name.js";
import { mapLink } from "../../blocks/map-app.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { eventHtml } from "../../blocks/weather-words.js";
import { SETTINGS } from "../../lib/settings.js";
import { escQuoted } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { COPY, fillCopy, junctionHtml } from "./around-words.js";
import { type Around, type AroundItem, REF_KIND } from "./around.js";

/** At most this many items listed; the count line counts every one (`WEB_AROUND_LIST_MAX`, the platform's 30 by default). */
export const AROUND_LIST_MAX = SETTINGS.aroundListMax;

/** The jam's reference speed for "Stauende in etwa …, rund … Min." (the platform's `REFERENCE_KMH`). */
const REFERENCE_KMH = 100;

/** One item of the list: its own words, its distance and side along the road, its junction, its map link. */
export function itemHtml(lang: Lang, a: Around, i: AroundItem, n: number): string {
  const c = COPY[lang].around;
  const first = a.junctions[0];
  const last = a.junctions.at(-1);
  const to = i.side === "pos" ? last : i.side === "neg" ? first : undefined;
  const where = to === undefined ? escQuoted(c.here) : escQuoted(fillCopy(c.towards, { km: distanceText(lang, i.metres), to: to.name }));
  const j = i.j === null ? undefined : a.junctions[i.j];
  const at = j === undefined ? "" : ` · ${junctionHtml(lang, j)}`;
  const own = (name: string | null): string => (name === null || name.trim() === "" ? "" : ` · <span translate="no">${escQuoted(name)}</span>`);
  const map = (): string => {
    const m = mapLink(lang, i.lat, i.lon);
    return m === "" ? "" : ` · ${m}`;
  };
  let head: string;
  const s = i.situation;
  if ((i.kind === "closure" || i.kind === "roadworks" || i.kind === "jam" || i.kind === "warning") && s !== null) {
    const w = whereHtml(lang, s);
    const delay = s.delayMin !== null && s.delayMin >= 1 ? ` · ${esc(fill(BLOCKS_COPY[lang].motorwayTop.delay, { m: s.delayMin }))}` : "";
    const m = s.location === null ? "" : mapLink(lang, s.location.lat, s.location.lon);
    head = `<strong>${esc(whatLine(lang, s))}</strong>${w === "" ? "" : ` · ${w}`}${delay}${m === "" ? "" : ` · ${m}`}`;
  } else if (i.kind === "dwd") head = `<strong>${escQuoted(c.kinds.dwd)}</strong>${i.name === null || i.name.trim() === "" ? "" : ` · ${eventHtml(lang, i.name.trim())}`}${map()}`;
  else if (i.kind in c.kinds) head = `<strong>${escQuoted((c.kinds as Readonly<Record<string, string>>)[i.kind] ?? "")}</strong>${own(i.kind === "parking" || i.kind === "service" ? facilityName(lang, i.name) : i.name)}${map()}`;
  else if (i.kind === "message") {
    // the publisher's German title, in the page's words where it only names a road and its direction
    const title = titleHtml(lang, i.name);
    const kind = `<strong>${escQuoted(BLOCKS_COPY[lang].entries.kinds.other)}</strong>`;
    head = [kind, title].filter((x) => x !== "").join(" · ") + map();
  } else head = `<strong>${escQuoted(COPY[lang].map.junction)}</strong>${own(i.name)}${map()}`;
  let jam = "";
  const x = i.jam;
  if (x !== null && x.where !== null) {
    if (x.where === "in") jam = escQuoted(c.jamIn);
    else if (x.where === "behind") jam = escQuoted(c.jamBehind);
    else if (x.where === "other") jam = escQuoted(c.jamOther);
    else {
      const lj = x.lastExit === null ? undefined : a.junctions[x.lastExit];
      const exit = lj === undefined ? escQuoted(c.noExit) : escQuoted(fillCopy(c.lastExit, { junction: "\u0000" })).replace("\u0000", () => junctionHtml(lang, lj));
      const rest = x.lastRest === null ? null : facilityName(lang, x.lastRest);
      jam = `${escQuoted(fillCopy(c.jamAhead, { km: distanceText(lang, x.toEndM ?? 0), min: x.toEndMin ?? 0, v: REFERENCE_KMH }))} · ${exit}${rest === null ? "" : ` · ${escQuoted(fillCopy(c.lastRest, { name: rest }))}`}`;
    }
    jam = `<br><span class="mwa__jam">${jam}</span>`;
  }
  if (x !== null && x.where !== "behind" && x.where !== "other") {
    const w = x.weather;
    if (w !== null) {
      const what = w.source === "road" ? c.hazards.slippery : c.hazards[w.hazard ?? "warning"];
      jam += `<br><span class="mwa__weather"><strong>${escQuoted(fillCopy(c.weatherAt, { what }))}</strong>${w.hazard === "fog" ? ` ${escQuoted(COPY[lang].fog)}` : ""}</span>`;
    }
    if (x.dark) jam += `<br><span class="mwa__dark">${escQuoted(c.dark)}</span>`;
  }
  const kind = REF_KIND[i.kind];
  return `<li class="mwa__item${kind === null ? "" : ` mwa__item--${kind}`}" id="${aroundAnchor(n)}">${head}<br><span class="mwa__pos">${where}${at}</span>${jam}</li>`;
}

/** An around item's anchor: its index in the list. */
export const aroundAnchor = (n: number): string => `mwa-i${String(n)}`;

/** The count line, which follows the shell's type filter: the figure a span of its own, every kind's count in a `<data>` value. */
export function aroundCountHtml(lang: Lang, kinds: readonly (string | null)[] | ReadonlyMap<string, number>, radiusKm: number): string {
  const c = COPY[lang].around;
  const by = new Map<string, number>();
  if (Array.isArray(kinds)) for (const k of kinds as readonly (string | null)[]) by.set(k ?? "_", (by.get(k ?? "_") ?? 0) + 1);
  else for (const [k, n] of kinds as ReadonlyMap<string, number>) if (n > 0) by.set(k, n);
  const total = [...by.values()].reduce((x, n) => x + n, 0);
  const value = [...by].map(([k, n]) => `${k}:${String(n)}`).join(" ");
  const [before = "", after = ""] = fillCopy(c.count.replace("{n}", "\u0000"), { r: radiusKm }).split("\u0000");
  return `<p class="mwa__count" aria-live="polite">${escQuoted(before)}<span class="mwa__n">${String(total)}</span>${escQuoted(after)}<data class="mwa__by" value="${value}"></data></p>`;
}
