/**
 * The position on a motorway page rendered for a radius (the around block's main block, prod 0.11.7's digest
 * `motorway-you.ts`, `motorway-map.ts` and `motorway-cards-html.ts` `aroundList`), rebuilt from the around answer the
 * page already read — no read of its own:
 *
 * - the cards whose rows the around answer names (parking, charging) keep exactly the rows it lists, by their ids, so
 *   a card counts what the around block counts (#901); a row it cannot name (an OpenStreetMap car park: the answer
 *   carries no such kind) is held by the answer's own rule instead: along the road from the answer's anchor at most
 *   the radius, and as the crow flies from the position at most the radius;
 * - each kept row carries a badge with its distance along the road (the answer's own signed `along`), and the list a
 *   divider where the person is: on the road "Sie sind hier – zwischen A und B", off it the nearest entry, said
 *   hypothetically, with that junction's map links, every badge then counting "ab der Auffahrt" (#982);
 * - the road's map draws the position on top, its legend line, and off the road the entry mark with a dashed way to it.
 */
import { esc } from "@viafrei/design";
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY, fill, pluralWith } from "./copy.js";
import { mapPart } from "./map-app.js";
import { youMarkSvg, IP_AREA_KM } from "../features/motorway/around-map.js";
import { fillHtml, junctionHtml, junctionNumberedHtml, youLegendHtml, type AroundHow } from "../features/motorway/around-words.js";
import type { Around, AroundJunction } from "../features/motorway/around.js";
import { distanceText } from "./place-fuel.js";
import { typedJunction } from "./junction-name.js";
import { metresBetween } from "../shared/geo.js";
import { moreFold } from "../shared/folds.js";

type LL = { readonly lat: number; readonly lon: number };

/** Within this many metres of the position along the road a row is "here" (the platform's `HERE_M`). */
export const HERE_M = 300;

/** The position as the page's cards and map read it. */
export type PageYou = {
  readonly at: LL;
  readonly how: AroundHow;
  /** The position is a place the visitor picked (an `ags:` key), never their own. */
  readonly picked: boolean;
  /** A picked place's name, for "… km von Köln" on the off-road divider. */
  readonly place: string | null;
  readonly radiusM: number;
  /** Where the badges count from: the position's spot on the road, or (off it) the entry. */
  readonly anchor: LL;
  readonly onRoad: boolean;
  /** Off the road: the nearest entry and its straight-line distance from the position; null on the road. */
  readonly entry: { readonly j: AroundJunction; readonly metres: number } | null;
  /** On the road: the junctions the position lies between in road order (either may be missing at an end). */
  readonly between: { readonly a: AroundJunction | null; readonly b: AroundJunction | null };
  /** The road's first and last junction, for "… Richtung {to}". */
  readonly first: AroundJunction | null;
  readonly last: AroundJunction | null;
  /** The answer's rows by kind and id: their signed metres along the road from the anchor. */
  readonly along: ReadonlyMap<"parking" | "charging", ReadonlyMap<string, number>>;
  /** The reports the answer names (closures, jams, roadworks, warnings), by their situation's id: their signed metres along. */
  readonly events: ReadonlyMap<string, number>;
  /** The direction the page was asked for (D13): ahead and behind; null, the road's own order ("Richtung …"). */
  readonly dir: "pos" | "neg" | null;
  /** The answer's line, for the rule on a row it does not name. */
  readonly line: readonly (readonly LL[])[];
};

/** A run's points with their metres from its start. */
type Chain = readonly { readonly lat: number; readonly lon: number; readonly s: number }[];
const chainsOf = (line: readonly (readonly LL[])[]): readonly Chain[] =>
  line.map((run) => {
    let s = 0;
    return run.map((p, i) => {
      if (i > 0) s += metresBetween(run[i - 1]!, p);
      return { lat: p.lat, lon: p.lon, s };
    });
  });

/** A point's spot on the line: its chain and its metres along it (projected onto the nearest segment, flat earth). */
function spotOn(chains: readonly Chain[], p: LL): { readonly chain: number; readonly along: number } | null {
  const k = Math.cos((p.lat * Math.PI) / 180);
  let best: { chain: number; along: number; d: number } | null = null;
  chains.forEach((c, ci) => {
    for (let i = 0; i < c.length; i++) {
      const a = c[i]!;
      const b = c[i + 1] ?? a;
      const ax = a.lon * k;
      const bx = b.lon * k;
      const px = p.lon * k;
      const dx = bx - ax;
      const dy = b.lat - a.lat;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (p.lat - a.lat) * dy) / len2));
      const qx = ax + t * dx;
      const qy = a.lat + t * dy;
      const d = (px - qx) ** 2 + (p.lat - qy) ** 2;
      if (best === null || d < best.d) best = { chain: ci, along: a.s + t * (b.s - a.s), d };
    }
  });
  const found = best as { chain: number; along: number; d: number } | null;
  return found === null ? null : { chain: found.chain, along: found.along };
}

/**
 * A row's signed metres along the road from the anchor by the answer's rule (|along| ≤ r and the crow ≤ r), or null
 * when the rule leaves it out; across a gap in the line the straight line from the position, signed by the road order.
 */
export function alongByRule(you: PageYou, p: LL): number | null {
  if (metresBetween(you.at, p) > you.radiusM) return null;
  const chains = chainsOf(you.line);
  const me = spotOn(chains, you.anchor);
  const q = spotOn(chains, p);
  if (me === null || q === null) return null;
  const d = q.chain === me.chain ? q.along - me.along : Math.sign(q.chain - me.chain) * metresBetween(you.anchor, p);
  return Math.abs(d) <= you.radiusM ? d : null;
}

/** The answer's position on the road, the junctions it lies between found on the answer's own line. */
export function betweenOf(line: readonly (readonly LL[])[], junctions: readonly AroundJunction[], anchor: LL): { readonly a: AroundJunction | null; readonly b: AroundJunction | null } {
  const chains = chainsOf(line);
  const me = spotOn(chains, anchor);
  if (me === null) return { a: null, b: null };
  const on = junctions.flatMap((j) => {
    const q = spotOn(chains, j);
    return q === null || q.chain !== me.chain ? [] : [{ j, s: q.along }];
  });
  const prev = on.filter((x) => x.s <= me.along).sort((x, y) => y.s - x.s)[0];
  const next = on.filter((x) => x.s > me.along).sort((x, y) => x.s - y.s)[0];
  return { a: prev?.j ?? null, b: next?.j ?? null };
}

/** One row of a card as the position list reads it: its `<li>`, and its metres along (null: no point, no badge). */
type YouRow = { readonly li: string; readonly d: number | null };

const off = (you: PageYou): boolean => you.entry !== null;

/** The metres ahead in the travel order: towards the last junction (`pos`, and with no direction the road's own order) or the first. */
const aheadM = (you: PageYou, d: number): number => (you.dir === "neg" ? -d : d);
/** Where a row lies in that order: here (0), ahead (1) or behind (-1). */
const whereabouts = (you: PageYou, d: number): number => (Math.abs(d) <= HERE_M ? 0 : Math.sign(aheadM(you, d)));

/**
 * A row's badge: "here"; with a direction (D13) the distance ahead or behind; without one the distance towards the
 * road's end it lies to (off the road each from the entry).
 */
function badgeHtml(lang: Lang, you: PageYou, d: number): string {
  const c = BLOCKS_COPY[lang].mw.you;
  const o = off(you);
  if (whereabouts(you, d) === 0) return `<span class="mwk__rel mwk__rel--here">${esc(o ? c.hereEntry : c.here)}</span> `;
  const km = distanceText(lang, Math.abs(d));
  const after = whereabouts(you, d) === 1;
  const arrow = `<span aria-hidden="true">${after ? "↓" : "↑"}</span>`;
  if (you.dir !== null) {
    const text = fill(after ? (o ? c.aheadEntry : c.ahead) : o ? c.behindEntry : c.behind, { km });
    return `<span class="mwk__rel mwk__rel--${after ? "ahead" : "behind"}">${arrow} ${esc(text)}</span> `;
  }
  // the road's end by its place name ("Richtung Köln-Lövenich"), the type word left out as today's badge does
  const to = after ? you.last : you.first;
  return `<span class="mwk__rel mwk__rel--towards">${arrow} ${esc(fill(o ? c.towardsEntry : c.towards, { km, to: to === null ? "" : (typedJunction(to.name)?.name ?? to.name) }))}</span> `;
}

/** The divider: where the person is on the road, or (off it) the entry they would join at, with its map links. */
function dividerHtml(lang: Lang, you: PageYou, hereList: string): string {
  const c = BLOCKS_COPY[lang].mw.you;
  if (off(you)) {
    const e = you.entry!;
    const named = you.picked && you.place !== null && you.place !== "";
    const text = fillHtml(named ? c.youEntryPlace : c.youEntry, { km: distanceText(lang, e.metres), place: you.place ?? "" }, { junction: junctionNumberedHtml(lang, e.j) });
    return `<li class="mwk__you mwk__you--entry"><span class="mw-key mw-key--entry" aria-hidden="true"></span> <strong>${text}</strong>${mapPart(lang, e.j.lat, e.j.lon)}${hereList}</li>`;
  }
  // with a direction the two junctions are named in the travel order
  const { a, b } = you.dir === "neg" ? { a: you.between.b, b: you.between.a } : you.between;
  const where = a !== null && b !== null ? fillHtml(c.youBetween, {}, { a: junctionNumberedHtml(lang, a), b: junctionNumberedHtml(lang, b) }) : a !== null || b !== null ? fillHtml(c.youAt, {}, { a: junctionNumberedHtml(lang, (a ?? b)!) }) : "";
  return `<li class="mwk__you"><span class="mw-key mw-key--you" aria-hidden="true"></span> <strong>${esc(c.youLabel)}</strong>${where === "" ? "" : ` – ${where}`}${hereList}</li>`;
}

const withBadge = (li: string, badge: string, cls = ""): string =>
  li.replace(/^<li([^>]*)>/u, (m, attrs: string) => (cls === "" ? m : /\bclass="/u.test(attrs) ? m.replace(/\bclass="/u, `class="${cls} `) : `<li${attrs} class="${cls}">`) + badge);

/**
 * A card's rows in the travel order around the person (the road's own order with no direction), the divider between,
 * a badge on each; rows with no point after the rest, with no badge (nothing is guessed about them). With a direction
 * (D13) the rows behind are muted and folded above the list under their count. The list's class is the card list's own.
 */
export function youListHtml(lang: Lang, you: PageYou, rows: readonly YouRow[], cls = "pcard__list motorway__list"): string {
  const placed = rows.filter((r): r is YouRow & { d: number } => r.d !== null).sort((x, y) => aheadM(you, x.d) - aheadM(you, y.d));
  const loose = rows.filter((r) => r.d === null).map((r) => r.li);
  const behind = you.dir === null ? "" : "mwk__behind";
  const before = placed.filter((x) => whereabouts(you, x.d) === -1).map((x) => withBadge(x.li, badgeHtml(lang, you, x.d), behind));
  const here = placed.filter((x) => whereabouts(you, x.d) === 0).map((x) => withBadge(x.li, badgeHtml(lang, you, x.d)));
  const after = placed.filter((x) => whereabouts(you, x.d) === 1).map((x) => withBadge(x.li, badgeHtml(lang, you, x.d)));
  const hereList = here.length === 0 ? "" : `<ul class="mwk__herelist">${here.join("")}</ul>`;
  const c = BLOCKS_COPY[lang].mw.you;
  const head =
    you.dir !== null && before.length > 0
      ? moreFold(esc(pluralWith(lang, c.behindMore, before.length, { n: before.length })), `<ul class="${cls}">${before.join("")}</ul>`, "mwk__behindbox")
      : "";
  const top = you.dir === null ? before : [];
  return `${head}<ul class="${cls} mwk__road">${[...top, dividerHtml(lang, you, hereList), ...after, ...loose].join("")}</ul>`;
}

/** A report's signed metres along: the answer's own when it names the report, else by the answer's rule; null: no badge. */
export function eventAlong(you: PageYou, id: string, at: LL | null): number | null {
  return you.events.get(id) ?? (at === null ? null : alongByRule(you, at));
}

type FrameXY = { readonly x: number; readonly y: number };

/**
 * D13 (today's `aheadBehind`): the road's line cut where the person stands (off the road, at the entry), the runs after
 * the cut in the line's own order and those before it, as ahead and behind by the direction; null with no direction.
 */
export function aheadBehind(chains: readonly (readonly FrameXY[])[], at: FrameXY, dir: "pos" | "neg" | null): { readonly ahead: readonly (readonly FrameXY[])[]; readonly behind: readonly (readonly FrameXY[])[] } | null {
  if (dir === null) return null;
  let c = -1;
  let i = -1;
  let best = Infinity;
  chains.forEach((ch, cc) =>
    ch.forEach((p, ii) => {
      const d = (p.x - at.x) ** 2 + (p.y - at.y) ** 2;
      if (d < best) {
        best = d;
        c = cc;
        i = ii;
      }
    }),
  );
  if (c < 0) return null;
  // the cut point belongs to both sides, so they meet
  const after = [chains[c]!.slice(i), ...chains.slice(c + 1)].filter((x) => x.length > 1);
  const before = [...chains.slice(0, c), chains[c]!.slice(0, i + 1)].filter((x) => x.length > 1);
  return dir === "pos" ? { ahead: after, behind: before } : { ahead: before, behind: after };
}

/**
 * The rows of one kind the answer names, by id, each with its metres along; a row the answer cannot name (`byRule`)
 * is held by the answer's rule. Returns the kept rows' indexes with their metres, in the read's order.
 */
export function keptOf(you: PageYou, kind: "parking" | "charging" | null, rows: readonly { readonly id: string | null; readonly at: LL | null }[]): readonly { readonly i: number; readonly d: number | null }[] {
  const named = kind === null ? null : (you.along.get(kind) ?? new Map<string, number>());
  return rows.flatMap((r, i) => {
    if (named !== null) {
      const d = r.id === null ? undefined : named.get(r.id);
      return d === undefined ? [] : [{ i, d }];
    }
    if (r.at === null) return [];
    const d = alongByRule(you, r.at);
    return d === null ? [] : [{ i, d }];
  });
}

/** The map's marks for the position, drawn last so nothing covers them: the dashed way and the entry (off the road), the pin. */
export function youMapSvg(you: PageYou, u: number, frameOf: (lat: number, lon: number) => { readonly x: number; readonly y: number }, r1: (v: number) => string): string {
  const p = frameOf(you.at.lat, you.at.lon);
  const top: string[] = [];
  if (off(you)) {
    const e = frameOf(you.entry!.j.lat, you.entry!.j.lon);
    top.push(`<path class="mwa-way" d="M${r1(p.x)} ${r1(p.y)}L${r1(e.x)} ${r1(e.y)}" stroke-width="${r1(u * 0.5)}" stroke-dasharray="${r1(u * 1.2)} ${r1(u * 0.8)}"/>`);
    top.push(`<path class="mwa-entry" d="M${r1(e.x)} ${r1(e.y)}h0" stroke-width="${r1(u * 1.8)}"/>`);
  }
  top.push(youMarkSvg(p, u, you.how, IP_AREA_KM));
  return top.join("");
}

/** The map's legend lines for the position: the mark's, and off the road the entry's. */
export function youMapLegendHtml(lang: Lang, you: PageYou): string {
  const c = BLOCKS_COPY[lang].mw.you;
  const entry = off(you)
    ? `<p class="mwa__legend mwa__legend--entry"><span class="mw-key mw-key--entry" aria-hidden="true"></span>${fillHtml(you.picked ? c.mapEntryChosen : you.how === "ip" ? c.mapEntryIp : c.mapEntry, {}, { junction: junctionHtml(lang, you.entry!.j) })}</p>`
    : "";
  return youLegendHtml(lang, you.how, you.picked) + entry;
}

/** The position of an around answer as the page's cards and map read it; `place`: the answer's place name (a pick's). */
export function pageYouOf(a: Around, how: AroundHow, place: string | null, dir: "pos" | "neg" | null = null): PageYou {
  const along = (kind: "parking" | "charging"): ReadonlyMap<string, number> => new Map(a.items.flatMap((x) => (x.kind !== kind || x.id === null || x.along === null ? [] : [[x.id, x.along] as const])));
  const entry = a.onRoad ? null : a.entry;
  const entryJ = entry === null ? undefined : a.junctions[entry.j];
  return {
    at: a.at,
    how,
    picked: a.picked,
    place,
    radiusM: a.radiusKm * 1000,
    anchor: a.anchor,
    onRoad: a.onRoad,
    entry: entryJ === undefined || entry === null ? null : { j: entryJ, metres: entry.metres },
    between: betweenOf(a.line, a.junctions, a.anchor),
    first: a.junctions[0] ?? null,
    last: a.junctions.at(-1) ?? null,
    along: new Map([
      ["parking", along("parking")],
      ["charging", along("charging")],
    ]),
    line: a.line,
    events: new Map(
      a.items.flatMap((x) => {
        if (!EVENT_KINDS.has(x.kind) || x.along === null) return [];
        const ids = [x.id, x.situation?.id ?? null].filter((v): v is string => v !== null);
        return ids.map((id) => [id, x.along!] as const);
      }),
    ),
    dir,
  };
}

/** The around answer's kinds that are reports a live card lists. */
const EVENT_KINDS: ReadonlySet<string> = new Set(["closure", "jam", "roadworks", "warning"]);
