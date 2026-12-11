/**
 * The place Ampel's map (prod 0.11.7's `placeMapHtml`, #1085 AC 2, steward ruling M35), drawn from the reads the
 * Ampel and the place's cards already hold. No new read is made. The frame is the Ampel's radius around the place.
 * Each row of the place's own cards whose point lies in the frame is a mark, linked to its row in its card
 * (`markLinkSvg`'s rule: our own anchor only, a 24 px tap target, named by its `<title>`) and named for that card
 * (`pam-mark--in-<card>`), so the topic filter hides a hidden card's marks with it, by the stylesheet alone:
 * - a road row of the roads card, or an Autobahn GmbH row of the motorways card: a round dot in its lamp's colour;
 * - a parking or lorry site: a square; a charger: a diamond; a stop: a ring. These are drawn in their presence only
 *   (neutral): a row's figure stays in its row (R6).
 * Only a row the ruling lets the map draw: never OpenStreetMap's, never a share-alike database's, never a reading the
 * terms withhold (R1, R2, R5). The place's own point and the radius ring are drawn as well. The text twin counts the
 * marks by kind, and the caption credits the publishers of the marks shown, each by the read it came from (R3).
 *
 * Release B: the towns around the place (`getMapTowns`, M32) are not read, so the context draws no town. The station
 * page's lift marks (`liftMarks`) wait for a lift card among the place cards to link them.
 */
import { creditLine as creditFrame, esc, raw } from "@viafrei/design";
import { VG2500_CREDIT_DE } from "../generated/vg2500.js";
import type { Lang } from "../site/pages.js";
import { berlinWhen, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { whatText, type Situation } from "./entry.js";
import { contextSources, frameNum, renderContext } from "./map-context.js";
import AROUND_COPY from "./copy/motorway-around.json" with { type: "json" };
import { alteredLineOf } from "./live-map.js";
import { creditLinesFor } from "./motorway-layers.js";
import { distanceText } from "./place-fuel.js";
import { frameOf } from "./state-map.js";

/** The most marks a place map draws (prod's `PLACE_MAP_MARKS_MAX`): the rest are counted in the twin, and the card lists every one. */
export const PLACE_MAP_MARKS_MAX = 40;
/** A jam this long or longer is red (the Ampel's `AMPEL_JAM_RED_S`, 30 minutes). */
export const JAM_RED_MIN = 30;
/** An anchor a mark may link to: our own ids only, never a scheme, a path or a coordinate. */
const OWN_ANCHOR = /^[a-z][a-z0-9-]{0,40}$/u;

/**
 * One mark of the place map (prod 0.11.7's `PlaceMapMark`): a row of the page's own cards at the point it states, in
 * the state it states (`neutral` where the ruling lets no state colour it), linked to its row, credited by its family
 * in the read it came from.
 */
export type PlaceMapMark = {
  readonly kind: "road" | "parking" | "charging" | "station";
  /** The card the row is listed in: its mark follows that card's topic box (`pam-mark--in-<card>`). */
  readonly card: string;
  readonly state: "red" | "yellow" | "neutral";
  readonly at: { readonly lat: number; readonly lon: number };
  readonly anchor: string;
  /** The link's name as SVG text: the row's kind and its own words, a name kept untranslated (#449). */
  readonly titleHtml: string;
  /** The text twin's word for the kind ("Baustelle", "Parken"). */
  readonly word: string;
  /** The family the mark's position came from, and the read whose lines credit it. */
  readonly family: string;
  readonly read: BlockRead;
};

/** A row's lamp, as the Ampel reads it: a closure, or a jam of 30 minutes or more, is red; every other row is yellow. */
function rowLamp(s: Situation): "red" | "yellow" {
  if (s.kind === "closure" || s.blocked) return "red";
  if ((s.kind === "jam" || s.kind === "accident") && (s.delayMin ?? 0) >= JAM_RED_MIN) return "red";
  return "yellow";
}

/** A name as an SVG `<title>` holds it: kept untranslated (#449). */
export const svgNameHtml = (name: string): string => `<tspan translate="no">${esc(name)}</tspan>`;

/** A road row's mark: its kind, and its road kept untranslated; listed in `card` (the roads card, or the motorways card's Autobahn GmbH rows). */
export function roadMark(lang: Lang, s: Situation, anchor: string, card: "roads" | "motorways", read: BlockRead): PlaceMapMark | null {
  if (s.location === null) return null;
  const road = (s.road ?? "").trim();
  const word = whatText(lang, s);
  return { kind: "road", card, state: rowLamp(s), at: s.location, anchor, titleHtml: `${esc(word)}${road === "" ? "" : ` ${svgNameHtml(road)}`}`, word, family: s.sourceFamily, read };
}

/** The order a mark is drawn and capped in (R8): a red road row, a yellow one, then every other mark. */
const severity = (m: PlaceMapMark): number => (m.kind !== "road" ? 2 : m.state === "red" ? 0 : 1);

type Num = (v: number) => string;
const MARK_SHAPE: Readonly<Record<PlaceMapMark["kind"], (q: { readonly x: number; readonly y: number }, r: number, n: Num, cls: string) => string>> = {
  // a road row a round dot (M34), a site a square, a charger a diamond, a stop a ring: the kind is never the colour alone
  road: (q, r, n, cls) => `<circle class="pam-mark ${cls}" cx="${n(q.x)}" cy="${n(q.y)}" r="${n(r)}"/>`,
  parking: (q, r, n, cls) => `<rect class="pam-mark ${cls}" x="${n(q.x - r)}" y="${n(q.y - r)}" width="${n(2 * r)}" height="${n(2 * r)}"/>`,
  charging: (q, r, n, cls) => `<path class="pam-mark ${cls}" d="M${n(q.x)} ${n(q.y - r)}L${n(q.x + r)} ${n(q.y)}L${n(q.x)} ${n(q.y + r)}L${n(q.x - r)} ${n(q.y)}Z"/>`,
  station: (q, r, n, cls) => `<circle class="pam-mark ${cls} pam-mark--ring" cx="${n(q.x)}" cy="${n(q.y)}" r="${n(r)}"/>`,
};

/**
 * The map as a `<figure class="pam">`, or "" when the place's point is unknown. `marks` are the cards' rows with the
 * anchors those cards gave them. `radiusM` is the Ampel's radius. `asOf` is the road read's Stand, which the map says.
 */
/** The DWD warning in force at the place's own point, as its Ampel reads it: the highest level, its lamp and its EVENT. */
export type PlaceMapWarning = { readonly lamp: "red" | "yellow"; readonly level: number; readonly event: string | null };

/** A DWD Warnstufe as M25 says it (prod's `levelHtml`): the German name exact; elsewhere with our gloss, marked as ours. */
export function warnLevelHtml(lang: Lang, level: number): string {
  const i = String(Math.min(4, Math.max(0, level))) as keyof typeof BLOCKS_COPY.de.place.warnings.level;
  const de = BLOCKS_COPY.de.place.warnings.level[i];
  if (lang === "de") return `<strong>${esc(de)}</strong>`;
  const g = BLOCKS_COPY[lang].place.warnings.level[i];
  return `<strong lang="de">${esc(de)}</strong> <span class="motorway__gloss">(${esc(fill(BLOCKS_COPY[lang].mw.weather.gloss, { g }))})</span>`;
}

/** HTML as SVG text (prod's `svgNameHtml` of `map-mark-links`): each element a `<tspan>` keeping only its translate and lang. */
const svgTextOf = (html: string): string =>
  html
    .replace(/<([a-z]+)\b([^>]*)>/gu, (_m, _tag: string, attrs: string) => `<tspan${[...attrs.matchAll(/\s(translate|lang)="([^"]*)"/gu)].map((x) => ` ${x[1] ?? ""}="${x[2] ?? ""}"`).join("")}>`)
    .replace(/<\/[a-z]+>/gu, "</tspan>");

/** The register's line for our summary of the DWD warnings ("Datenbasis: …, zusammengefasst"): the warned centre's credit. */
const DWD_SUMMARY = alteredLineOf("dwd_warnings");

export function placeMapHtml(lang: Lang, centre: { readonly lat: number; readonly lon: number } | null, radiusM: number, marks0: readonly PlaceMapMark[], asOf: Date | null, now: Date, warn: PlaceMapWarning | null = null): string {
  if (centre === null) return "";
  const c = BLOCKS_COPY[lang].place.ampel.map;
  const mc = BLOCKS_COPY[lang].mw.ampel;
  const ctr = frameOf(centre.lat, centre.lon);
  const half = (radiusM / 1000) * 1.15;
  const vb = { x: ctr.x - half, y: ctr.y - half, w: 2 * half, h: 2 * half };
  const u = vb.w / 110;
  const n2 = frameNum(u);
  const inFrame = (q: { readonly x: number; readonly y: number }): boolean => q.x >= vb.x && q.x <= vb.x + vb.w && q.y >= vb.y && q.y <= vb.y + vb.h;
  // the stated order (R8): by severity, then nearest the place's centre first, then the cards' own order
  const all = marks0
    .map((m, i) => ({ m, q: frameOf(m.at.lat, m.at.lon), i }))
    .filter((x) => inFrame(x.q))
    .map((x) => ({ ...x, d: Math.hypot(x.q.x - ctr.x, x.q.y - ctr.y) }))
    .sort((a, b) => severity(a.m) - severity(b.m) || a.d - b.d || a.i - b.i);
  const marks = all.slice(0, PLACE_MAP_MARKS_MAX);
  const avoid = marks.map((m) => ({ x0: m.q.x - 2 * u, y0: m.q.y - 2 * u, x1: m.q.x + 2 * u, y1: m.q.y + 2 * u }));
  const ctx = renderContext({ vb, u, mode: "zoomed", radiusKm: radiusM / 1000, road: "", context: null, avoid });
  const dots = marks
    .map(({ m, q }) => {
      const x = n2(q.x);
      const y = n2(q.y);
      const shape = MARK_SHAPE[m.kind](q, 1.6 * u, n2, `pam-mark--${m.kind} pam-mark--${m.state}`);
      if (!OWN_ANCHOR.test(m.anchor)) return shape;
      return `<a class="map-link pam-mark--in-${m.card}" href="#${m.anchor}"><title>${m.titleHtml}</title>${shape}<path class="map-hit" d="M${x} ${y}h0"/></a>`;
    })
    .join("");
  const cx = n2(ctr.x);
  const cy = n2(ctr.y);
  // M35 DWD (prod 0.11.7's `placeMapHtml`): the place's own point takes the warning in force — the Warnstufe's name
  // (German, exact, marked lang="de", with our gloss) and the EVENT as given, on the German page only (M25, #449) — and
  // links the warnings card; no polygon is drawn
  const centreDot = `<circle class="pam-centre" cx="${cx}" cy="${cy}" r="${n2(1.2 * u)}"/>`;
  const warnName = warn === null ? "" : `${warnLevelHtml(lang, warn.level)}${lang !== "de" || warn.event === null || warn.event.trim() === "" ? "" : ` · <span lang="de">${esc(warn.event)}</span>`}`;
  const centreMark =
    warn === null
      ? centreDot
      : `<a class="map-link pam-mark--in-warnings" href="#pcard-warnings"><title>${svgTextOf(warnName)}</title><circle class="pam-warn pam-warn--${warn.lamp}" cx="${cx}" cy="${cy}" r="${n2(2.6 * u)}"/><path class="map-hit" d="M${cx} ${cy}h0"/></a>${centreDot}`;
  const body = ctx.under + `<circle class="pam-radius" cx="${cx}" cy="${cy}" r="${n2(radiusM / 1000)}"/>` + ctx.over + `<g class="pam-marks">${dots}${centreMark}</g>`;
  const byKind = new Map<string, number>();
  for (const { m } of marks) byKind.set(m.word, (byKind.get(m.word) ?? 0) + 1);
  // the map's own Stand words (prod's `MAP_MARKS_COPY.stand`), a sentence of the twin in every language
  const stand = asOf === null ? null : fill(c.stand, { t: berlinWhen(lang, asOf, now) });
  const twin = [
    esc(fill(c.desc, { n: marks.length })),
    byKind.size === 0 ? "" : esc(`${[...byKind].map(([k, n]) => `${fill(mc.grouped, { n })} ${k}`).join(", ")}.`),
    warn === null ? "" : `${svgTextOf(warnName)}.`,
    all.length > marks.length ? esc(fill(mc.more, { n: all.length - marks.length })) : "",
    // a sentence of its own: its first letter capitalised ("as of 19:10" → "As of 19:10.")
    stand === null ? "" : `${esc(stand.charAt(0).toLocaleUpperCase(lang) + stand.slice(1))}.`,
  ]
    .filter((x) => x !== "")
    .join(" ");
  const svg =
    `<svg class="pam__svg" viewBox="${n2(vb.x)} ${n2(vb.y)} ${n2(vb.w)} ${n2(vb.h)}" role="${(dots + centreMark).includes('<a class="map-link') ? "group" : "img"}" aria-labelledby="pampel-h pampel-mt pampel-md" preserveAspectRatio="xMidYMid meet">` +
    `<title id="pampel-mt">${esc(fill(c.title, { km: distanceText(lang, radiusM) }))}</title><desc id="pampel-md">${twin}</desc>` +
    body +
    `</svg>`;
  // each read credits the families of its marks shown, by its own lines (R3), each read once, in the order first drawn;
  // plain lines in the caption, as prod 0.11.7's place map (`mapCredit`): the map already sits in its own fold, so a
  // sources disclosure inside it would be a second fold a person must find
  const byRead = new Map<BlockRead, Set<string>>();
  for (const { m } of marks) byRead.set(m.read, (byRead.get(m.read) ?? new Set<string>()).add(m.family));
  const credits = (contextSources(ctx.drawn).includes("bkg_vg2500") ? VG2500_CREDIT_DE : "") + [...byRead].map(([r, f]) => creditLinesFor(lang, r, f)).join("");
  // the DWD's summary line beside the warned centre (never the Quellenvermerk: the card keeps "Quelle: Deutscher Wetterdienst")
  const dwd = warn === null || DWD_SUMMARY === null ? "" : creditFrame({ body: raw(`<span lang="${lang}">${esc(BLOCKS_COPY[lang].mw.map.marksCredit)}</span> ${esc(DWD_SUMMARY)}`) });
  // prod 0.11.7's keys (`placeMapHtml`, #1099 and 2.4.8): the streets' key exactly when the map draws them; each kind's
  // key exactly when a mark of it is drawn, a road row's mark excepted (its word is in its own link)
  const streetsWord = (AROUND_COPY.langs as Readonly<Record<Lang, { readonly map: { readonly streets: string } }>>)[lang].map.streets;
  const key = ctx.drawn.includes("mwc-streets") ? `<span class="pam__key"><span class="mw-key mw-key--streets" aria-hidden="true"></span>${esc(streetsWord)}</span>` : "";
  const kinds = [...new Map(marks.filter(({ m }) => m.kind !== "road").map(({ m }) => [m.kind, m.word]))].map(([k, w]) => `<span class="pam__key"><span class="pam-key pam-key--${k}" aria-hidden="true"></span>${esc(w)}</span>`).join("");
  return `<figure class="pam">${svg}<figcaption class="pam__cap"><span class="motorway__note">${esc(c.caption)}</span>${stand === null ? "" : `<span class="motorway__note">${esc(stand)}</span>`}${key}${kinds}${credits}${dwd}</figcaption></figure>`;
}
