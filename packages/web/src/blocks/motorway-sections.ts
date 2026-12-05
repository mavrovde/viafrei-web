/**
 * The motorway page's sections beside its live cards, as today's page (the main app's road page) writes them, in its
 * order: the map (`mw-map-h`), the rules of every motorway (`mw-rules`), the road's questions (`mw-faq-h`) and the
 * assistant block (`motorway-ask-t`). Each is written from the answers the page already reads and nothing else:
 *
 *  - the map: the road's line of `/v1/map/layers/motorways` (the BASt LCL chains the live map draws), its junctions of
 *    `listMotorways` and the reports of `getMotorwayConditions` that carry a point, each mark linked to its row;
 *  - the rules: today's page's own curated lines (the speed, the rescue lane, the emergency numbers), their review
 *    date and their credit line from the site's register (`viafrei_rules`). Today's page also states the lorry ban's
 *    next day per Land; viafrei-api serves no such outlook, so that part is left out, never guessed;
 *  - the questions: the road-wide counts of the conditions, and the junctions the reports are placed on;
 *  - the assistant block: the connect button, the endpoint chip and up to three example questions answered from this
 *    page's rows (`ASK_EXAMPLES`), each with its source and the connect note.
 *
 * Pure; every value is escaped here.
 */
import { esc } from "@viafrei/design";
import catalogue from "../generated/catalogue.json" with { type: "json" };
import { VG2500, VG2500_CREDIT_DE } from "../generated/vg2500.js";
import type { Attribution } from "../home/germany-now.js";
import { creditLine } from "../home/tiles-render.js";
import { connectNoteLineHtml, endpointChipHtml } from "../lib/connect-note.js";
import { dateTimeFormat } from "../lib/intl-formats.js";
import { TAGS } from "../lib/dates.js";
import { motorwayExitPath } from "../site/motorways.js";
import { pathFor, type Lang } from "../site/pages.js";
import { exitSlug } from "../site/slug.js";
import { atOf, berlinWhen, contextOf, sourcesFoot, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill, plural } from "./copy.js";
import { whereHtml, type Situation } from "./entry.js";
import { frameOf } from "./state-map.js";
import { pathsOf } from "./live-map.js";

/** A junction of the road, as `listMotorways` states it. */
export type RoadJunction = { readonly id: string; readonly number: string | null; readonly name: string; readonly kind: string; readonly state: string | null; readonly lat: number; readonly lon: number };
/** A report of the conditions, with the card it is listed in (`closures`, `jams`, `roadworks`, `warnings`) and its row's anchor. */
export type PlacedReport = { readonly s: Situation & { readonly kind: string }; readonly card: "closures" | "jams" | "roadworks" | "warnings"; readonly anchor: string };
/** A planned full closure of the coming days (`roadStatus`, status planned). */
export type PlannedItem = { readonly title: string | null; readonly subtitle: string | null; readonly from: string | null };

const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;
const svgName = (n: string): string => `<tspan translate="no">${esc(n)}</tspan>`;
const r1 = (n: number): string => String(Math.round(n * 10) / 10);

/** A template with HTML slots: the template escaped, the slots put in as given. */
function fillHtml(template: string, slots: Readonly<Record<string, string>>, vars: Readonly<Record<string, string | number>> = {}): string {
  const keys = Object.keys(slots);
  let out: string = esc(fill(template, { ...vars, ...Object.fromEntries(keys.map((k, i) => [k, `\u0000${String(i)}\u0000`])) }));
  keys.forEach((k, i) => {
    out = out.replace(`\u0000${String(i)}\u0000`, () => slots[k] ?? "");
  });
  return out;
}

/** The junction's own name without the register's type word ("AS Pocking" → "Pocking"), the form a report is placed by. */
const bareName = (n: string): string => n.replace(/^(?:AS|AK|AD|AD\.|AK\.)\s+/u, "").trim();

/** The exit page of a junction, as the route's strip links it. */
const exitHref = (lang: Lang, road: string, j: RoadJunction): string => motorwayExitPath(lang, road, exitSlug({ no: j.number, name: bareName(j.name) }));

// ---------------------------------------------------------------------------
// The map
// ---------------------------------------------------------------------------

/** The frame's margin around the road's points, as a share of its larger side. */
const MAP_PAD = 0.06;
/** The smallest side of the frame, km: a short road still shows its surroundings. */
const MAP_MIN_KM = 40;

type MarkKind = "closure" | "roadworks" | "jam";
const MARK_OF: Readonly<Record<PlacedReport["card"], MarkKind | null>> = { closures: "closure", roadworks: "roadworks", jams: "jam", warnings: null };

/**
 * The road's map (today's page's `motorwayMapHtml`): Germany's outline and Länder, the road's line, its two ends and
 * its junctions, and a mark at each closure, roadworks and jam that carries a point, each linked to its row. "" when
 * the lines are not read or hold no line of the road: today's page draws no map for a road whose course it does not
 * hold, and its heading goes with it.
 */
export function roadMapHtml(lang: Lang, road: string, lines: BlockRead | null, junctions: readonly RoadJunction[] | null, reports: readonly PlacedReport[], cond: BlockRead, now: Date): string {
  if (lines === null) return "";
  const d = pathsOf(lines.data).get(road);
  if (d === undefined || d === "") return "";
  const c = BLOCKS_COPY[lang].mw.map;
  const js = junctions ?? [];
  const pts = [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/gu)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
  const jp = js.map((j) => frameOf(j.lat, j.lon));
  const all = [...pts, ...jp];
  const x0 = Math.min(...all.map((p) => p.x));
  const x1 = Math.max(...all.map((p) => p.x));
  const y0 = Math.min(...all.map((p) => p.y));
  const y1 = Math.max(...all.map((p) => p.y));
  const side = Math.max(x1 - x0, y1 - y0, MAP_MIN_KM);
  const pad = side * MAP_PAD;
  const w = Math.max(x1 - x0, MAP_MIN_KM) + 2 * pad;
  const h = Math.max(y1 - y0, MAP_MIN_KM) + 2 * pad;
  const vb = { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h };
  const u = Math.max(w, h) / 110;
  const marks = reports.flatMap((r) => {
    const k = MARK_OF[r.card];
    return k === null || r.s.location === null ? [] : [{ r, k, p: frameOf(r.s.location.lat, r.s.location.lon) }];
  });
  const of = (k: MarkKind): typeof marks => marks.filter((m) => m.k === k);
  const dot = (p: { readonly x: number; readonly y: number }): string => `M${r1(p.x)} ${r1(p.y)}h0`;
  const first = jp[0];
  const last = jp[jp.length - 1];
  const parts = [
    `<path class="mw-land" d="${VG2500.outline}"/>`,
    `<path class="mw-borders" d="${VG2500.borders}"/>`,
    `<path class="mw-line" d="${d}" stroke-width="${r1(u * 0.7)}"/>`,
    ...(first === undefined || last === undefined ? [] : [`<path class="mw-ends" d="${dot(first)}${dot(last)}" stroke-width="${r1(u * 1.3)}"/>`]),
    ...(jp.length === 0 ? [] : [`<path class="mw-junctions" d="${jp.map(dot).join("")}" stroke-width="${r1(u / 3)}"/>`]),
    ...(["roadworks", "jam", "closure"] as const).flatMap((k) => (of(k).length === 0 ? [] : [`<path class="mw-${k}" d="${of(k).map((m) => dot(m.p)).join("")}" stroke-width="${r1(u * 1.5)}"/>`])),
  ];
  const word: Readonly<Record<MarkKind, string>> = { closure: c.closure, roadworks: c.roadworks, jam: c.jam };
  const links = marks.map((m) => `<a class="map-link" href="#${esc(m.r.anchor)}"><title>${esc(word[m.k])} · ${svgName(m.r.s.headline)}</title><path class="map-hit" d="${dot(m.p)}"/></a>`);
  const stand = fill(c.stand, { t: berlinWhen(lang, atOf(cond), now) });
  const counted = (t: string, n: number): string => `${t} (${String(n)})`;
  const kinds = (["closure", "roadworks", "jam"] as const).filter((k) => of(k).length > 0);
  const countsDesc = kinds.map((k) => counted(word[k], of(k).length)).join(", ");
  const desc =
    first === undefined || last === undefined || js[0] === undefined || js[js.length - 1] === undefined
      ? ""
      : `${fillHtml(c.desc, { a: svgName(js[0].name), b: svgName(js[js.length - 1]!.name) }, { road })}${countsDesc === "" ? "" : ` ${esc(countsDesc)}.`} ${esc(stand)}.`;
  const svg =
    `<svg class="motorway__svg" viewBox="${r1(vb.x)} ${r1(vb.y)} ${r1(vb.w)} ${r1(vb.h)}" role="${links.length > 0 ? "group" : "img"}" aria-labelledby="mw-map-t${desc === "" ? "" : " mw-map-d"}" preserveAspectRatio="xMidYMid meet">` +
    `<title id="mw-map-t">${esc(fill(c.title, { road }))}</title>` +
    (desc === "" ? "" : `<desc id="mw-map-d">${desc}</desc>`) +
    `<g id="mw-map-g">${parts.join("")}</g>` +
    (links.length === 0 ? "" : `<g class="map-links">${links.join("")}</g>`) +
    `<text class="mw-stand" x="${r1(vb.x + u)}" y="${r1(vb.y + vb.h - u)}" font-size="${r1(u * 1.9)}">${esc(stand)}</text>` +
    `</svg>`;
  const keys = [`<li><span class="mw-key mw-key--line" aria-hidden="true"></span>${esc(c.junction)}</li>`, ...kinds.map((k) => `<li><span class="mw-key mw-key--${k}" aria-hidden="true"></span>${esc(counted(word[k], of(k).length))}</li>`)];
  const notDrawn = reports.filter((r) => MARK_OF[r.card] !== null && r.s.location === null).length;
  // the sources of what is drawn: the base map, the lines' own line (the BASt LCL), and the reports' publishers
  const drawnFamilies = new Set(marks.map((m) => m.r.s.sourceFamily));
  const credits = [...creditsOf(lang, lines, () => true), ...creditsOf(lang, cond, (a) => drawnFamilies.has(a.family))].filter((x, i, xs) => xs.indexOf(x) === i).join("");
  return (
    `<figure class="motorway__map" aria-labelledby="mw-map-h">` +
    `<h2 class="motorway__h2" id="mw-map-h">${esc(c.head)}</h2>` +
    svg +
    `<figcaption><ul class="motorway__legend" aria-label="${esc(c.legend)}">${keys.join("")}</ul><p class="motorway__note">${esc(stand)}</p><p class="motorway__note">${esc(c.schematic)}</p>` +
    (notDrawn === 0 ? "" : `<p class="motorway__note">${esc(fill(c.notDrawn, { n: notDrawn }))}</p>`) +
    `<div class="motorway__mapsrc"><p class="motorway__subhead">${esc(c.sources)}</p>${VG2500_CREDIT_DE}${credits}</div></figcaption>` +
    `</figure>`
  );
}

/** The credit lines of `r`'s attributions that `keep` admits, each family once, as the answer states them. */
function creditsOf(lang: Lang, r: BlockRead, keep: (a: Attribution) => boolean): string[] {
  const ctx = contextOf(lang, r);
  return r.meta.attribution.filter((a, i, all) => keep(a) && all.findIndex((b) => b.family === a.family) === i).map((a) => creditLine(ctx, a));
}

// ---------------------------------------------------------------------------
// The rules of every motorway
// ---------------------------------------------------------------------------

/** The day today's page's curated motorway rules were last read against their sources (its `RULES_LAST_REVIEWED`). */
export const RULES_REVIEWED = "2026-09-19";
/** The statutes the rule lines cite: proper names, printed as the law writes them in every language. */
const CITATIONS: readonly string[] = ["Autobahn-Richtgeschwindigkeits-V", "Notrufverordnung (NotrufV)", "§ 11 Abs. 2 StVO"];

/** A rule line, its citation marked as a name. */
export function citedHtml(text: string): string {
  let out: string = esc(text);
  for (const c of CITATIONS) out = out.split(esc(c)).join(nameHtml(c));
  return out;
}

/** The register's line for the curated rules, as every credit line is written. */
function rulesAttribution(): Attribution {
  const r = catalogue.credits.find((x) => x.id === "viafrei_rules");
  if (r === undefined) throw new Error("the register holds no viafrei_rules line");
  return { family: "viafrei_rules", domain: "rules", publisher: r.text, text: r.text, licence: "", licenceUrl: "", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: r.url };
}

const calendarDay = (lang: Lang, iso: string): string => dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${iso}T12:00:00Z`));

/** "On every motorway": the speed, the rescue lane and the emergency numbers, the review date and the credit line. */
export function rulesHtml(lang: Lang, cond: BlockRead): string {
  const c = BLOCKS_COPY[lang].mw.rules;
  const credit = sourcesFoot(lang, creditLine(contextOf(lang, cond), rulesAttribution()));
  return (
    `<section class="motorway__layer motorway__rules" id="mw-rules" aria-labelledby="mw-rules-t"><h2 class="motorway__h2" id="mw-rules-t">${esc(c.head)}</h2>` +
    `<ul class="motorway__list"><li>${citedHtml(c.speed)}</li><li>${citedHtml(c.rescue)}</li><li>${citedHtml(c.numbers)}</li></ul>` +
    `<p class="motorway__note">${citedHtml(fill(c.reviewed, { d: calendarDay(lang, RULES_REVIEWED) }))}</p>` +
    `<footer class="motorway__foot">${credit}</footer></section>`
  );
}

// ---------------------------------------------------------------------------
// The road's questions
// ---------------------------------------------------------------------------

/** At most this many junctions named per answer, in road order (today's page's `FAQ_JUNCTIONS_MAX`). */
export const FAQ_JUNCTIONS_MAX = 3;

export type RoadCounts = { readonly closures: number; readonly roadworks: number; readonly jams: number };

/** The junctions of `junctions` a report of `card` is placed on, in road order, each once. */
function junctionsOf(junctions: readonly RoadJunction[], reports: readonly PlacedReport[], card: PlacedReport["card"]): RoadJunction[] {
  const names = new Set(reports.filter((r) => r.card === card).flatMap((r) => [r.s.position?.junctionFrom ?? null, r.s.position?.junctionTo ?? null]).filter((n): n is string => n !== null).map(bareName));
  return junctions.filter((j) => names.has(bareName(j.name)));
}

/**
 * "Is the A7 closed?", "Where are roadworks on the A7?", "Is there a jam on the A7?" (today's page's `motorwayFaqHtml`),
 * each answered from this read with its Stand, the junctions it names each a link to that exit's page. Only over a
 * fresh read: an old answer has no questions, never a "no" that was not read. The bare road's page only.
 */
export function faqHtml(lang: Lang, road: string, counts: RoadCounts, junctions: readonly RoadJunction[] | null, reports: readonly PlacedReport[], cond: BlockRead, now: Date): string {
  if (cond.stale) return "";
  const c = BLOCKS_COPY[lang].mw.faq;
  const n = BLOCKS_COPY[lang].mw.page.n;
  const stand = fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, atOf(cond), now) });
  const qs = [
    { card: "closures", count: counts.closures, q: c.closedQ, yes: c.closedYes, no: c.closedNo, word: n.closures },
    { card: "roadworks", count: counts.roadworks, q: c.worksQ, yes: c.worksYes, no: c.worksNo, word: n.roadworks },
    { card: "jams", count: counts.jams, q: c.jamQ, yes: c.jamYes, no: c.jamNo, word: n.jams },
  ] as const;
  const items = qs.map((x) => {
    const dt = `<dt>${esc(fill(x.q, { road }))}</dt>`;
    if (x.count === 0) return `${dt}<dd>${fillHtml(x.no, { road: nameHtml(road) }, { stand })}</dd>`;
    const at = junctionsOf(junctions ?? [], reports, x.card)
      .slice(0, FAQ_JUNCTIONS_MAX)
      .map((j) => `<a href="${esc(exitHref(lang, road, j))}" translate="no">${esc(j.name)}</a>`);
    const where = at.length === 0 ? "" : ` ${fillHtml(c.at, { list: at.join(", ") })}`;
    return `${dt}<dd>${fillHtml(x.yes, { road: nameHtml(road) }, { stand, counts: plural(lang, x.word, x.count) })}${where}</dd>`;
  });
  return `<section class="motorway-faq" aria-labelledby="mw-faq-h"><h2 class="motorway__h2" id="mw-faq-h">${fillHtml(c.head, { road: nameHtml(road) })}</h2><dl>${items.join("")}</dl></section>`;
}

// ---------------------------------------------------------------------------
// The assistant block
// ---------------------------------------------------------------------------

/** How many example questions the block shows (today's page's `ASK_EXAMPLES`). */
export const ASK_EXAMPLES = 3;
/** The days the planned closures' question names (today's page's `PLANNED_DAYS`). */
export const PLANNED_DAYS = 7;

type QA = { readonly q: string; readonly a: string; readonly source: string | null };

/** The text of the answer's attribution of `family`, or null when the answer carries none. */
const sourceOf = (r: BlockRead | null, family: string): string | null => r?.meta.attribution.find((a) => a.family === family)?.text ?? null;

export type AskInput = {
  readonly road: string;
  readonly cond: BlockRead;
  readonly list: BlockRead | null;
  readonly counts: RoadCounts;
  readonly reports: readonly PlacedReport[];
  readonly planned: readonly PlannedItem[] | null;
  readonly junctions: readonly RoadJunction[] | null;
};

/**
 * The examples in today's page's order (`askExamplesOf`): the jams and the closures over a fresh read, the planned
 * closures, the route, the rescue lane, the first `ASK_EXAMPLES`. Today's page also offers a free lorry space, a fast
 * charger and the lorry ban's next day; this page reads none of them, so those examples are not offered.
 */
export function askExamples(lang: Lang, i: AskInput, now: Date): readonly QA[] {
  const c = BLOCKS_COPY[lang].mw.ask;
  const n = BLOCKS_COPY[lang].mw.page.n;
  const road = nameHtml(i.road);
  const t = berlinWhen(lang, atOf(i.cond), now);
  const autobahn = sourceOf(i.cond, "autobahn");
  const out: QA[] = [];
  const where = (s: Situation, kind: string): string => {
    const w = whereHtml(lang, s);
    return w === "" ? nameHtml(s.headline === "" ? kind : s.headline) : w;
  };
  if (!i.cond.stale) {
    const jam = i.reports.find((r) => r.card === "jams");
    if (i.counts.jams > 0 && jam !== undefined) {
      const delay = jam.s.delayMin !== null && jam.s.delayMin >= 1 ? ` ${esc(fill(c.delay, { m: jam.s.delayMin }))}` : "";
      out.push({ q: fillHtml(c.qJams, { road }), a: fillHtml(c.aJams, { where: where(jam.s, BLOCKS_COPY[lang].mw.kind.jam) + delay }, { jams: plural(lang, n.jams, i.counts.jams), t }), source: autobahn });
    }
    const closures = i.reports.filter((r) => r.card === "closures");
    const closure = closures.find((r) => r.s.kind === "closure") ?? closures[0];
    if (i.counts.closures > 0 && closure !== undefined) out.push({ q: fillHtml(c.qClosures, { road }), a: fillHtml(c.aClosures, { where: where(closure.s, BLOCKS_COPY[lang].mw.kind.closure) }, { closures: plural(lang, n.closures, i.counts.closures), t }), source: autobahn });
  }
  const p = i.planned?.[0];
  if (i.planned !== null && p !== undefined) {
    const lead = p.title === null || p.title.trim() === "" ? esc(BLOCKS_COPY[lang].mw.kind.closure) : nameHtml(p.title);
    const what = (p.subtitle ?? "") === "" ? lead : `${lead} · ${nameHtml(p.subtitle ?? "")}`;
    const s = p.from === null ? t : berlinWhen(lang, new Date(p.from), now);
    out.push({ q: fillHtml(c.qPlanned, { road }, { d: PLANNED_DAYS }), a: fillHtml(c.aPlanned, { where: what }, { planned: plural(lang, c.plannedN, i.planned.length), s, t }), source: autobahn });
  }
  const js = i.junctions ?? [];
  const a = js[0];
  const b = js[js.length - 1];
  if (a !== undefined && b !== undefined && js.length > 1) out.push({ q: fillHtml(c.qRoute, { road }), a: fillHtml(c.aRoute, { road, a: nameHtml(a.name), b: nameHtml(b.name) }, { n: plural(lang, n.junctions, js.length) }), source: sourceOf(i.list, "bast_lcl") });
  out.push({ q: fillHtml(c.qRescue, { road }), a: citedHtml(BLOCKS_COPY[lang].mw.rules.rescue), source: rulesAttribution().text });
  return out.slice(0, ASK_EXAMPLES);
}

/** The block, after the information: the invitation, the connect button, the endpoint chip and the examples. */
export function askHtml(lang: Lang, i: AskInput, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.ask;
  const qa = askExamples(lang, i, now);
  const note = connectNoteLineHtml(lang, "motorway");
  const examples =
    qa.length === 0
      ? ""
      : `<h3 class="motorway__h motorway__subhead">${esc(c.example)}</h3><ul class="motorway__examples">${qa
          .map((x) => `<li><q class="pcard__q">${x.q}</q><p class="motorway__answer">${x.a}</p>${x.source === null ? "" : `<p class="motorway__src">${fillHtml(c.source, { s: `<span lang="de">${esc(x.source)}</span>` })}</p>`}${note}</li>`)
          .join("")}</ul>`;
  return (
    `<aside class="motorway__ask" aria-labelledby="motorway-ask-t"><h2 class="motorway__h2" id="motorway-ask-t">${esc(c.head)}</h2>` +
    `<p>${esc(c.invite)}</p>` +
    `<p class="motorway__connect"><a class="btn btn--primary btn--sm" href="${esc(pathFor("connect", lang))}">${esc(c.how)}</a></p>` +
    `<p>${esc(c.address)}: ${endpointChipHtml(lang, "motorway")}</p>` +
    examples +
    `</aside>`
  );
}
