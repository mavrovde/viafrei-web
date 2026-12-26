/**
 * The around block written here from the API's figures is the platform's, byte for byte, on the same fixture: the
 * platform's own analysis (`aroundOf`) and renderer (`renderMotorwayAround`) run on its synthetic motorway, the same
 * figures are turned into a `getMotorwayAround` answer (the mock's shape, geometry included), and the web's port
 * writes the block from that answer. Compared: the whole block but the Ampel (the web's own, from the API's lamp and
 * reasons, as the road's) and the credit lines (the answer's attributions, as every block of the site credits).
 */
import { describe, expect, it } from "vitest";
import { AROUND_JUNCTIONS, LINE, NOW, at, jamItem, page, parking } from "./digest-support/motorway-around.test.support.js";
import { renderMotorwayAround } from "../src/features/motorway/around-block.js";
import { aroundMapSvg } from "../src/features/motorway/around-map.js";
import type { AroundView } from "../src/features/motorway/around-words.js";
import { aroundJunctionsOf, aroundOf } from "../src/features/motorway/around.js";
import type { BlockRead } from "../src/blocks/common.js";
import type { Lang } from "../src/site/pages.js";
import { appReference } from "./app-reference.js";
const { aroundOf: platformAround } = await appReference(import.meta.url, "digest:src/analysis/motorway-around.js");
const { junctionOf } = await appReference(import.meta.url, "digest:src/analysis/motorway-layers.js");
const { nextEntry } = await appReference(import.meta.url, "digest:src/analysis/motorway-around.js");
const { VG250_BASE, vg250Runs } = await appReference(import.meta.url, "digest:src/presentation/map-context.js");
const { aroundBox, aroundMapSvg: platformMap, renderMotorwayAround: platformRender } = await appReference(import.meta.url, "digest:src/presentation/motorway-around-html.js");

type LL = { lat: number; lon: number };
const id = (j: number): string => `58:1:${String(AROUND_JUNCTIONS[j]!.lcd)}`;
const KIND = { AS: "junction", AK: "interchange", AD: "triangle" } as const;
/** `listMotorways road=A7`, as the API lists the fixture's junctions. */
const LIST = [{ road: "A7", exits: AROUND_JUNCTIONS.map((j, i) => ({ id: id(i), kind: KIND[j.type as keyof typeof KIND], number: j.no, name: j.name, state: "06", lat: j.lat, lon: j.lon, km: i * 5.6, order: i })) }];
const READ: BlockRead = { data: null, meta: { requestId: "t", generatedAt: NOW.toISOString(), language: "de", asOf: NOW.toISOString(), attribution: [], notes: { condition: [], purpose: [] }, warnings: [], notesByFamily: {} }, heldMs: 0, stale: false } as unknown as BlockRead;

type Case = { readonly name: string; readonly pos: LL; readonly r: number; readonly how: "browser" | "ip" | "manual"; readonly items?: Parameters<typeof page>[0]; readonly context?: { towns: { name: string; x: number; y: number; pop: number }[]; network: Map<string, { x: number; y: number }[][]> } | null };

/** The item's own name as the API states it (the raw row's; the web lists it as the platform does). */
function nameOf(ref: { kind: string; item: unknown }): string | null {
  const x = ref.item as Record<string, unknown>;
  const s = (k: string): string | null => (typeof x[k] === "string" ? (x[k] as string) : null);
  if (ref.kind === "charging") return s("operator") ?? s("name");
  if (ref.kind === "camera") return s("label");
  if (ref.kind === "dwd") return s("event") ?? s("headline");
  return ref.kind === "parking" || ref.kind === "service" || ref.kind === "weather" ? s("name") : null;
}

/** A jam item's criteria (the platform's `jamAhead`, set on the item; its declaration file does not type it), as the API states them. */
type PlatformJam = { where: unknown; lastExit: number | null; lastRest: unknown; toEndM: unknown; toEndMin: unknown; weather: unknown; dark: unknown };
function jamOf(i: object): Record<string, unknown> | null {
  const j = (i as { jam?: PlatformJam }).jam;
  return j === undefined ? null : { where: j.where, lastExit: j.lastExit === null ? null : id(j.lastExit), lastRest: j.lastRest, toEndM: j.toEndM, toEndMin: j.toEndMin, weather: j.weather, dark: j.dark };
}

/** The platform's figures as the API's answer: the mock's fields, exit ids for junction indexes, the map's geometry. */
function answerOf(c: Case, p: ReturnType<typeof page>, a: NonNullable<ReturnType<typeof platformAround>>): Record<string, unknown> {
  const near = junctionOf(p.junctions, c.pos);
  const next = a.onRoad ? nextEntry(p.junctions, c.pos, null, near) : null;
  const frame = aroundBox(a, c.pos);
  const span = (s: { lo: number; hi: number } | null): unknown => (s === null ? null : { fromExit: id(s.lo), toExit: id(s.hi) });
  return {
    place: { name: "Ort", picked: false, outside: false },
    at: c.pos,
    anchor: { lat: a.anchor.lat, lon: a.anchor.lon },
    radiusM: c.r * 1000,
    onRoad: a.onRoad,
    nearest: { lat: a.nearest.lat, lon: a.nearest.lon, offM: a.nearest.offM },
    entry: a.entry === null ? null : { exitId: id(a.entry.j), metres: a.entry.metres },
    near: near === null ? null : { exitId: id(near) },
    next: next === null ? null : { exitId: id(next.j), metres: next.metres },
    piece: span(a.piece),
    stretch: span(a.stretch),
    other: null,
    trip: null,
    lamp: { lamp: "green", reasons: [] },
    items: a.items.map((i) => ({
      kind: i.ref.kind,
      id: null,
      name: nameOf(i.ref),
      along: i.along,
      distanceM: i.metres,
      side: i.side,
      exitId: i.j === null ? null : id(i.j),
      location: { lat: i.lat, lon: i.lon },
      situation: null,
      jam: jamOf(i),
    })),
    counts: {},
    crossings: [],
    related: [],
    map: {
      frame,
      line: (p.line ?? []).map((ch) => ch.map((q) => ({ lat: q.lat, lon: q.lon, junction: q.junction !== null }))),
      context: c.context === undefined || c.context === null ? null : { towns: c.context.towns, network: [...c.context.network].map(([road, chains]) => ({ road, chains })), streets: null },
      vg250: c.r < 25 ? vg250Runs(VG250_BASE, { x0: frame.x, y0: frame.y, x1: frame.x + frame.w, y1: frame.y + frame.h }) : [],
    },
  };
}

/** Where two strings first part, with a little of each around it; null when they are equal (a readable failure). */
function firstDiff(got: string, want: string): { readonly at: number; readonly got: string; readonly want: string } | null {
  if (got === want) return null;
  let i = 0;
  while (i < got.length && i < want.length && got[i] === want[i]) i += 1;
  return { at: i, got: got.slice(Math.max(0, i - 120), i + 160), want: want.slice(Math.max(0, i - 120), i + 160) };
}

/** The block without its Ampel and its credit lines: the two the site writes its own way. */
const comparable = (html: string): string => html.replace(/<section class="pcard[^]*?<\/section>/u, "").replace(/<div class="motorway__mapsrc">[^]*?<\/div><\/figcaption>/u, "</figcaption>");

const CONTEXT = {
  towns: [
    { name: "Großstadt", x: 0, y: 0, pop: 500_000 },
    { name: "Kleinstadt", x: 0, y: 0, pop: 20_000 },
  ],
  network: new Map<string, { x: number; y: number }[][]>(),
};

function cases(): Case[] {
  return [
    { name: "on the road, the parking around", pos: at(8), r: 25, how: "browser", items: { parking: [parking(6), parking(9), parking(12)] } },
    { name: "off the road: the way to the entry", pos: at(9, 0.3), r: 25, how: "manual", items: { parking: [parking(9)] } },
    { name: "an IP area, nothing listed", pos: at(3), r: 5, how: "ip" },
    { name: "a jam ahead with its end", pos: at(4), r: 50, how: "browser", items: { jams: [jamItem(8, 7)] } },
    { name: "the map's context: towns and another motorway", pos: at(10), r: 25, how: "browser", items: { parking: [parking(11)] }, context: CONTEXT },
  ];
}

describe("the around block is the platform's on the same figures", () => {
  for (const lang of ["de", "en", "tr"] as const satisfies readonly Lang[]) {
    for (const c of cases()) {
      it(`${lang}: ${c.name}`, () => {
        const p = page(c.items);
        const a = platformAround({ page: p, at: c.pos, radiusKm: c.r, charging: [] });
        expect(a).not.toBeNull();
        if (a === null) return;
        // the context's towns at the frame's own points (the frame is the platform's box)
        const box = aroundBox(a, c.pos);
        const ctx =
          c.context === undefined || c.context === null
            ? null
            : {
                towns: c.context.towns.map((t, k) => ({ ...t, x: box.x + box.w * (0.3 + 0.4 * k), y: box.y + box.h * 0.25 })),
                network: new Map([["A44", [[{ x: box.x - 5, y: box.y + box.h / 2 }, { x: box.x + box.w + 5, y: box.y + box.h / 2 + 3 }]]]]),
              };
        const cc: Case = { ...c, context: ctx };
        const view = { how: c.how, at: c.pos, radius: { km: c.r, fallback: false }, other: null, context: ctx, crossings: [], related: [] } as const;
        const want = platformRender(lang, p, a, view as never);
        const data = answerOf(cc, p, a);
        const mine = aroundOf("A7", data, aroundJunctionsOf(LIST, "A7"));
        expect(mine).not.toBeNull();
        const v: AroundView = { how: c.how, radius: { km: c.r, fallback: false } };
        const got = renderMotorwayAround(lang, mine!, v, READ, NOW);
        expect(firstDiff(comparable(got), comparable(want))).toBeNull();
        // the map alone, sources included: the same SVG, the same legend, the same register ids drawn
        const pm = platformMap(lang, p, a, view as never);
        const wm = aroundMapSvg(lang, mine!, v);
        expect(firstDiff(wm.svg, pm.svg)).toBeNull();
        expect(firstDiff(wm.legend, pm.legend)).toBeNull();
        expect([...wm.sources].sort()).toEqual([...pm.sources].sort());
      });
    }
  }

  it("the fixture's line holds junctions and service areas, and a context case draws the other motorway and a town", () => {
    expect(LINE.some((q) => q.junction === null)).toBe(true);
    const c = cases().at(-1)!;
    const p = page(c.items);
    const a = platformAround({ page: p, at: c.pos, radiusKm: c.r, charging: [] })!;
    const box = aroundBox(a, c.pos);
    const ctx = { towns: [{ name: "Großstadt", x: box.x + box.w * 0.3, y: box.y + box.h * 0.25, pop: 500_000 }], network: new Map([["A44", [[{ x: box.x - 5, y: box.y + box.h / 2 }, { x: box.x + box.w + 5, y: box.y + box.h / 2 + 3 }]]]]) };
    const mine = aroundOf("A7", answerOf({ ...c, context: ctx }, p, a), aroundJunctionsOf(LIST, "A7"))!;
    const svg = aroundMapSvg("de", mine, { how: "browser" }).svg;
    expect(svg).toContain('class="mwc-roads"');
    expect(svg).toContain("Großstadt");
  });
});
