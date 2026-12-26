/** The items of the around block, nearest first, and their count. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { whatLine } from "../situation/headline.js";
import type { Situation } from "../situation/situation.js";
import { titleHtml } from "../situation/title.js";
import { whereHtml } from "../situation/where.js";
import { facilityName } from "../../blocks/facility-name.js";
import { mapLink } from "../../blocks/map-app.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { eventHtml } from "../../blocks/weather-words.js";
import { SETTINGS } from "../../lib/settings.js";
import { escQuoted } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { COPY, fillCopy, junctionHtml } from "./around-words.js";
import { type Around, type AroundItem, type AroundJam, REF_KIND } from "./around.js";

/** At most this many items listed; the count line counts every one (`WEB_AROUND_LIST_MAX`, the platform's 30 by default). */
export const AROUND_LIST_MAX = SETTINGS.aroundListMax;

/** The jam's reference speed for "Stauende in etwa …, rund … Min." (the platform's `REFERENCE_KMH`). */
const REFERENCE_KMH = 100;

const strong = (html: string): string => `<strong>${html}</strong>`;
/** The parts that say something, between dots. */
const dotted = (parts: readonly string[]): string => parts.filter((x) => x !== "").join(" · ");

/** A report's lead: what it is, where, its delay, its own point. */
function reportHead(lang: Lang, s: Situation): string {
  const delay = s.delayMin !== null && s.delayMin >= 1 ? esc(fill(BLOCKS_COPY[lang].motorwayTop.delay, { m: s.delayMin })) : "";
  return dotted([strong(esc(whatLine(lang, s))), whereHtml(lang, s), delay, s.location === null ? "" : mapLink(lang, s.location.lat, s.location.lon)]);
}
/** An item's lead: its kind's word, then its name as this page may say it, its point. */
function headHtml(lang: Lang, i: AroundItem): string {
  if (i.situation !== null && (i.kind === "closure" || i.kind === "roadworks" || i.kind === "jam" || i.kind === "warning")) return reportHead(lang, i.situation);
  const map = mapLink(lang, i.lat, i.lon);
  // the publisher's German title, in the page's words where it only names a road and its direction
  if (i.kind === "message") return dotted([strong(escQuoted(BLOCKS_COPY[lang].entries.kinds.other)), titleHtml(lang, i.name), map]);
  const kinds: Readonly<Record<string, string>> = COPY[lang].around.kinds;
  const own = (name: string | null): string => (name === null || name.trim() === "" ? "" : `<span translate="no">${escQuoted(name)}</span>`);
  if (i.kind === "dwd") return dotted([strong(escQuoted(kinds["dwd"] ?? "")), i.name === null || i.name.trim() === "" ? "" : eventHtml(lang, i.name.trim()), map]);
  const name = i.kind === "parking" || i.kind === "service" ? facilityName(lang, i.name) : i.name;
  return dotted([strong(escQuoted(kinds[i.kind] ?? COPY[lang].map.junction)), own(name), map]);
}

/** Where a jam lies from the position: with one ahead how far its end is, the last exit and the last rest area before it. */
function jamPlaceHtml(lang: Lang, a: Around, x: AroundJam): string {
  const c = COPY[lang].around;
  if (x.where === "in") return escQuoted(c.jamIn);
  if (x.where === "behind") return escQuoted(c.jamBehind);
  if (x.where === "other") return escQuoted(c.jamOther);
  const exit = x.lastExit === null ? undefined : a.junctions[x.lastExit];
  const rest = x.lastRest === null ? null : facilityName(lang, x.lastRest);
  return dotted([
    escQuoted(fillCopy(c.jamAhead, { km: distanceText(lang, x.toEndM ?? 0), min: x.toEndMin ?? 0, v: REFERENCE_KMH })),
    exit === undefined ? escQuoted(c.noExit) : escQuoted(fillCopy(c.lastExit, { junction: "\u0000" })).replace("\u0000", () => junctionHtml(lang, exit)),
    rest === null ? "" : escQuoted(fillCopy(c.lastRest, { name: rest })),
  ]);
}
/** A jam's further lines: its place, and unless it is behind or elsewhere the weather and the dark at it. */
function jamHtml(lang: Lang, a: Around, x: AroundJam | null): string {
  if (x === null) return "";
  const c = COPY[lang].around;
  const place = x.where === null ? "" : `<br><span class="mwa__jam">${jamPlaceHtml(lang, a, x)}</span>`;
  if (x.where === "behind" || x.where === "other") return place;
  const w = x.weather;
  const what = w === null ? "" : w.source === "road" ? c.hazards.slippery : c.hazards[w.hazard ?? "warning"];
  const weather = w === null ? "" : `<br><span class="mwa__weather"><strong>${escQuoted(fillCopy(c.weatherAt, { what }))}</strong>${w.hazard === "fog" ? ` ${escQuoted(COPY[lang].fog)}` : ""}</span>`;
  return place + weather + (x.dark ? `<br><span class="mwa__dark">${escQuoted(c.dark)}</span>` : "");
}

/** One item of the list: its own words, its distance and side along the road, its junction, its map link. */
export function itemHtml(lang: Lang, a: Around, i: AroundItem, n: number): string {
  const c = COPY[lang].around;
  const to = i.side === "pos" ? a.junctions.at(-1) : i.side === "neg" ? a.junctions[0] : undefined;
  const where = to === undefined ? c.here : fillCopy(c.towards, { km: distanceText(lang, i.metres), to: to.name });
  const j = i.j === null ? undefined : a.junctions[i.j];
  const kind = REF_KIND[i.kind];
  return `<li class="mwa__item${kind === null ? "" : ` mwa__item--${kind}`}" id="${aroundAnchor(n)}">${headHtml(lang, i)}<br><span class="mwa__pos">${escQuoted(where)}${j === undefined ? "" : ` · ${junctionHtml(lang, j)}`}</span>${jamHtml(lang, a, i.jam)}</li>`;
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
