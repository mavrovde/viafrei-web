/**
 * The place Ampel's map (prod 0.11.7's `placeMapHtml`, #1085 AC 2, steward ruling M35), drawn from the road read
 * that the Ampel and the roads card already hold. No new read is made. The frame is the Ampel's radius around the
 * place. Each road row whose point lies in the frame is a mark: a round dot in its lamp's colour, linked to its row
 * in the roads card (`markLinkSvg`'s rule: our own anchor only, a 24 px tap target, named by its `<title>`). The
 * place's own point and the radius ring are drawn as well. The text twin counts the marks by kind, and the caption
 * credits the publishers of the marks shown.
 *
 * Release B: the towns around the place (`getMapTowns`, M32) are not read, so the context draws no town. The marks
 * of the parking, charging and stop rows wait for the cards' rows to carry their points to this map.
 */
import { esc } from "@viafrei/design";
import { VG2500_CREDIT_DE } from "../generated/vg2500.js";
import type { Lang } from "../site/pages.js";
import { berlinWhen, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { whatText, type Situation } from "./entry.js";
import { contextSources, frameNum, renderContext } from "./map-context.js";
import { creditsFor } from "./motorway-layers.js";
import { distanceText } from "./place-fuel.js";
import { frameOf } from "./state-map.js";

/** The most marks a place map draws (prod's `PLACE_MAP_MARKS_MAX`): the rest are counted in the twin, and the card lists every one. */
export const PLACE_MAP_MARKS_MAX = 40;
/** A jam this long or longer is red (the Ampel's `AMPEL_JAM_RED_S`, 30 minutes). */
const JAM_RED_MIN = 30;
/** An anchor a mark may link to: our own ids only, never a scheme, a path or a coordinate. */
const OWN_ANCHOR = /^[a-z][a-z0-9-]{0,40}$/u;

/** One road row on the map: its point, its lamp, its row's anchor and its words. */
export type PlaceMapRow = { readonly s: Situation; readonly anchor: string };

/** A row's lamp, as the Ampel reads it: a closure, or a jam of 30 minutes or more, is red; every other row is yellow. */
function rowLamp(s: Situation): "red" | "yellow" {
  if (s.kind === "closure" || s.blocked) return "red";
  if ((s.kind === "jam" || s.kind === "accident") && (s.delayMin ?? 0) >= JAM_RED_MIN) return "red";
  return "yellow";
}

/** A row's words, as an SVG `<title>` holds them: its kind, and its road kept untranslated. */
function rowTitle(lang: Lang, s: Situation): string {
  const road = (s.road ?? "").trim();
  return `${esc(whatText(lang, s))}${road === "" ? "" : ` <tspan translate="no">${esc(road)}</tspan>`}`;
}

/**
 * The map as a `<figure class="pam">`, or "" when the place's point is unknown. `rows` are the roads card's rows with
 * the anchors that card gave them. `radiusM` is the Ampel's radius. `roads` is the read the rows came from, for the credit.
 */
export function placeMapHtml(lang: Lang, centre: { readonly lat: number; readonly lon: number } | null, radiusM: number, rows: readonly PlaceMapRow[], roads: BlockRead | null, now: Date): string {
  if (centre === null) return "";
  const c = BLOCKS_COPY[lang].place.ampel.map;
  const mc = BLOCKS_COPY[lang].mw.ampel;
  const ctr = frameOf(centre.lat, centre.lon);
  const half = (radiusM / 1000) * 1.15;
  const vb = { x: ctr.x - half, y: ctr.y - half, w: 2 * half, h: 2 * half };
  const u = vb.w / 110;
  const n2 = frameNum(u);
  const inFrame = (q: { readonly x: number; readonly y: number }): boolean => q.x >= vb.x && q.x <= vb.x + vb.w && q.y >= vb.y && q.y <= vb.y + vb.h;
  const all = rows
    .filter((r) => r.s.location !== null)
    .map((r, i) => ({ ...r, q: frameOf(r.s.location!.lat, r.s.location!.lon), lamp: rowLamp(r.s), i }))
    .filter((m) => inFrame(m.q))
    .sort((a, b) => (a.lamp === b.lamp ? a.i - b.i : a.lamp === "red" ? -1 : 1));
  const marks = all.slice(0, PLACE_MAP_MARKS_MAX);
  const avoid = marks.map((m) => ({ x0: m.q.x - 2 * u, y0: m.q.y - 2 * u, x1: m.q.x + 2 * u, y1: m.q.y + 2 * u }));
  const ctx = renderContext({ vb, u, mode: "zoomed", radiusKm: radiusM / 1000, road: "", context: null, avoid });
  const dots = marks
    .map((m) => {
      const x = n2(m.q.x);
      const y = n2(m.q.y);
      const dot = `<circle class="pam-mark pam-mark--road pam-mark--${m.lamp}" cx="${x}" cy="${y}" r="${n2(1.6 * u)}"/>`;
      if (!OWN_ANCHOR.test(m.anchor)) return dot;
      return `<a class="map-link pam-mark--in-roads" href="#${m.anchor}"><title>${rowTitle(lang, m.s)}</title>${dot}<path class="map-hit" d="M${x} ${y}h0"/></a>`;
    })
    .join("");
  const cx = n2(ctr.x);
  const cy = n2(ctr.y);
  const body = ctx.under + `<circle class="pam-radius" cx="${cx}" cy="${cy}" r="${n2(radiusM / 1000)}"/>` + ctx.over + `<g class="pam-marks">${dots}<circle class="pam-centre" cx="${cx}" cy="${cy}" r="${n2(1.2 * u)}"/></g>`;
  const byKind = new Map<string, number>();
  for (const m of marks) byKind.set(whatText(lang, m.s), (byKind.get(whatText(lang, m.s)) ?? 0) + 1);
  const at = roads === null ? null : new Date(roads.meta.asOf ?? roads.meta.generatedAt);
  // the map's own Stand words (prod's `MAP_MARKS_COPY.stand`), a sentence of the twin in every language
  const stand = at === null ? null : fill(c.stand, { t: berlinWhen(lang, at, now) });
  const twin = [
    esc(fill(c.desc, { n: marks.length })),
    byKind.size === 0 ? "" : esc(`${[...byKind].map(([k, n]) => `${fill(mc.grouped, { n })} ${k}`).join(", ")}.`),
    all.length > marks.length ? esc(fill(mc.more, { n: all.length - marks.length })) : "",
    // a sentence of its own: its first letter capitalised ("as of 19:10" → "As of 19:10.")
    stand === null ? "" : `${esc(stand.charAt(0).toLocaleUpperCase(lang) + stand.slice(1))}.`,
  ]
    .filter((x) => x !== "")
    .join(" ");
  const svg =
    `<svg class="pam__svg" viewBox="${n2(vb.x)} ${n2(vb.y)} ${n2(vb.w)} ${n2(vb.h)}" role="${dots.includes('<a class="map-link') ? "group" : "img"}" aria-labelledby="pampel-h pampel-mt pampel-md" preserveAspectRatio="xMidYMid meet">` +
    `<title id="pampel-mt">${esc(fill(c.title, { km: distanceText(lang, radiusM) }))}</title><desc id="pampel-md">${twin}</desc>` +
    body +
    `</svg>`;
  const families = new Set(marks.map((m) => m.s.sourceFamily));
  const credits = (contextSources(ctx.drawn).includes("bkg_vg2500") ? VG2500_CREDIT_DE : "") + (roads === null || families.size === 0 ? "" : creditsFor(lang, roads, families));
  return `<figure class="pam">${svg}<figcaption class="pam__cap"><span class="motorway__note">${esc(c.caption)}</span>${stand === null ? "" : `<span class="motorway__note">${esc(stand)}</span>`}${credits}</figcaption></figure>`;
}
