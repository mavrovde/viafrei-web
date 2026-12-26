/** What the road's map draws, before it is drawn: its frame, the road's runs, the reports and the sites with a place in it, the stretch ahead and behind, the labels. */
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { pathsOf } from "../../blocks/live-map.js";
import { pointBox, type Rect } from "../../blocks/map-context.js";
import { aheadBehind, type PageYou } from "../../blocks/motorway-you.js";
import { frameOf } from "../../blocks/state-map.js";
import type { Lang } from "../../site/pages.js";
import type { PlacedReport } from "./junctions.js";
import { chainsOfPath, type FramePoint, placeDelayLabels, radiusFrame, roadFrame, warnedPath } from "./map-geometry.js";
import { type PointMark, pointMarks, type RoadMapInput } from "./map-layers.js";

export type MarkKind = "closure" | "roadworks" | "jam";
const MARK_OF: Readonly<Record<PlacedReport["card"], MarkKind | null>> = { closures: "closure", roadworks: "roadworks", jams: "jam", warnings: null };
type ReportMark = { readonly kind: MarkKind; readonly p: FramePoint; readonly report: PlacedReport };
type Runs = readonly (readonly FramePoint[])[];

export type RoadMap = {
  /** The road's line, as the lines' answer draws it, and its runs. */
  readonly line: string;
  readonly chains: Runs;
  readonly junctions: readonly FramePoint[];
  readonly frame: ReturnType<typeof roadFrame>;
  /** The unit every mark's size is counted in: a 110th of the frame. */
  readonly u: number;
  readonly reports: readonly ReportMark[];
  /** The reports a mark would show, but for their place, which none states. */
  readonly unplaced: number;
  readonly sites: { readonly parking: readonly PointMark[]; readonly charging: readonly PointMark[]; readonly weather: readonly PointMark[] };
  /** The line under a warning in force; "" for none. */
  readonly warned: string;
  /** With a direction, the stretch ahead of the person and the one behind. */
  readonly ahead: Runs;
  readonly behind: Runs;
  readonly delays: ReturnType<typeof placeDelayLabels>;
  /** What the names of the map's context keep clear of. */
  readonly avoid: readonly Rect[];
};

/** Where the road is cut for a person (D13): at the entry when they are off it, else where they are. */
const cutAt = (you: PageYou): { readonly lat: number; readonly lon: number } => (you.entry !== null && !you.onRoad ? you.entry.j : you.anchor);

/** The map of `road`; null where the lines' answer draws none of it. */
export function roadMapOf(lang: Lang, road: string, i: RoadMapInput & { readonly lines: BlockRead }): RoadMap | null {
  const line = pathsOf(i.lines.data).get(road);
  if (line === undefined || line === "") return null;
  const you = i.you ?? null;
  const chains = chainsOfPath(line);
  const points = chains.flat();
  const junctions = (i.junctions ?? []).map((j) => frameOf(j.lat, j.lon));
  // with a position the map is drawn in the radius's frame (0.11.7's `aroundBox`), else the road's own box; in the
  // radius's a point is drawn (and keyed in the legend) only where the frame shows it
  const zoom = you === null ? null : radiusFrame(you);
  const shown = (p: FramePoint): boolean => zoom === null || (p.x >= zoom.x && p.x <= zoom.x + zoom.w && p.y >= zoom.y && p.y <= zoom.y + zoom.h);
  const frame = zoom ?? roadFrame(points.length === 0 ? junctions : points);
  const u = Math.max(frame.w, frame.h) / 110;
  const marked = i.reports.flatMap((report) => {
    const kind = MARK_OF[report.card];
    return kind === null ? [] : [{ kind, report, at: report.s.location }];
  });
  const reports = marked.flatMap(({ kind, report, at }) => {
    const p = at === null ? null : frameOf(at.lat, at.lon);
    return p === null || !shown(p) ? [] : [{ kind, report, p }];
  });
  const all = pointMarks(lang, i);
  const cut = you === null ? null : cutAt(you);
  const sides = you === null || cut === null ? null : aheadBehind(chains, frameOf(cut.lat, cut.lon), you.dir);
  const jams = reports.filter((m) => m.kind === "jam").map((m) => ({ ...m.p, delayMin: m.report.s.delayMin ?? 0 }));
  const delays = placeDelayLabels(jams.filter((m) => m.delayMin > 0), (m) => fill(BLOCKS_COPY[lang].mw.messages.delay, { m }), u);
  return {
    line,
    chains,
    junctions,
    frame,
    u,
    reports,
    unplaced: marked.filter((m) => m.at === null).length,
    sites: { parking: all.parking.filter((m) => shown(m.p)), charging: all.charging.filter((m) => shown(m.p)), weather: all.weather.filter((m) => shown(m.p)) },
    warned: warnedPath(chains, i.warnings, shown),
    ahead: sides?.ahead ?? [],
    behind: sides?.behind ?? [],
    delays,
    avoid: [...points.map((p) => pointBox(p, u * 0.6)), ...reports.map((m) => pointBox(m.p, u * 1.2)), ...delays.map((l) => l.box)],
  };
}
