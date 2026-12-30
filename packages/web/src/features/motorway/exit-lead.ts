/**
 * What an exit page says first of its own exit (viafrei-web#358): the nearest thing reported at it, in its status line, and
 * the lead: what the junction is, which junctions are next to it and how far, which motorways meet there, its town.
 */
import { esc, PAGE_HEAD_COPY, raw } from "@viafrei/design";
import { berlinWhen, type BlockRead, instant } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { junctionLinkHtml, typedJunction, wholeJunction } from "../../blocks/junction-name.js";
import { leadHtml, listSentence } from "../../blocks/lead.js";
import { whenOfRow } from "../../blocks/motorway-first.js";
import { pointOf } from "../../blocks/osm-near.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { reportCard } from "../../blocks/quiet.js";
import { named, whereSentence } from "../../blocks/where-lead.js";
import { whereaboutsOf } from "../../blocks/whereabouts.js";
import { wayOf } from "../../home/report-text.js";
import { metresBetween } from "../../shared/geo.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { objOf, objs, str } from "../../shared/json.js";
import { motorwayExitPath, motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { rowNow } from "../situation/phase.js";
import { aheadText, exitWaysOf } from "./exit-ways.js";
import type { Heard } from "./heard.js";
import type { PlacedReport } from "./junctions.js";
import { type Junction, junctionSlug, junctionsBeside } from "./route.js";

const WHAT = { closures: "closure", jams: "jam", warnings: "disruption", roadworks: "roadworks" } as const;

/** One report near the exit, whoever lists it: its card, how far off it is, and where that is in words. */
type Near = { readonly card: keyof typeof WHAT; readonly metres: number; readonly where: string; readonly to: string | null; readonly when: ReturnType<typeof whenOfRow>; readonly credits: readonly string[] };
type NearReport = { readonly html: string; /** The credit lines of its source, where the first block has none of it yet. */ readonly credits: readonly string[] };

type NearInput = { readonly ways: BlockRead | null; readonly exit: Junction; readonly placed: readonly PlacedReport[]; readonly heard: Heard; readonly now: Date };

/** The operator's reports on the exit's two directions, each with the time of the conditions' row of the same report. */
const onItsWays = (lang: Lang, x: NearInput): readonly (Near & { readonly ids: readonly string[] })[] =>
  (exitWaysOf(x.ways?.data)?.ways ?? []).flatMap((way) =>
    way.events.map((e) => {
      const row = x.placed.find((r) => e.ids.includes(r.s.id));
      return { ids: e.ids, card: row?.card ?? reportCard(e.kind), metres: e.distanceM, where: aheadText(lang, e), to: way.towards, when: row === undefined ? null : whenOfRow(lang, row.card, row.s, x.now), credits: [] };
    }),
  );

/** The reports the page lists besides, of whichever publisher: those whose nearest junction it is, and the messages near it. One that says no place is none of them. */
function besides(lang: Lang, x: NearInput, told: ReadonlySet<string>): readonly Near[] {
  const at = (s: { readonly location: unknown }): { readonly metres: number; readonly where: string } | null => {
    const p = pointOf(s.location);
    const metres = p === null ? null : metresBetween(x.exit, p);
    return metres === null ? null : { metres, where: distanceText(lang, metres) };
  };
  const rows = x.placed.flatMap(({ s, card }): Near[] => {
    const place = told.has(s.id) || rowNow(s, x.now) === "over" ? null : at({ location: s.location });
    return place === null ? [] : [{ ...place, card, to: wayOf(s.directionText)?.to ?? null, when: whenOfRow(lang, card, s, x.now), credits: [] }];
  });
  const messages = x.heard.messages.flatMap((m): Near[] => {
    const place = at({ location: m["location"] });
    const since = instant(m["since"]);
    return place === null ? [] : [{ ...place, card: reportCard(m["kind"]), to: null, when: since === null ? null : raw(esc(fill(PAGE_HEAD_COPY[lang].since, { t: berlinWhen(lang, since, x.now) }))), credits: x.heard.credits }];
  });
  return [...rows, ...messages];
}

/**
 * The report nearest to the exit in one sentence, of all the page lists: what, how far before or after the junction, in
 * which direction, since and until when. Null when it lists none with a place, and when a source is missing, for its
 * reports may be nearer.
 */
export function nearestReport(lang: Lang, x: NearInput): NearReport | null {
  if (x.heard.gap) return null;
  const c = BLOCKS_COPY[lang].lead;
  const own = onItsWays(lang, x);
  const near = [...own, ...besides(lang, x, new Set(own.flatMap((e) => e.ids)))].sort((a, b) => a.metres - b.metres)[0];
  if (near === undefined) return null;
  const { when } = near;
  const facts = [esc(PAGE_HEAD_COPY[lang].what[WHAT[near.card]]), esc(near.where), ...(when === null ? [] : typeof when === "string" ? [when] : when)].join(", ");
  return { html: near.to === null ? fillHtml(c.nearest, { facts }) : fillHtml(c.nearestTo, { facts, to: nameHtml(near.to) }), credits: near.credits };
}

/** That nothing is reported around the exit, as far as its answer reaches; null where it states no reach. Only for a quiet page (`blocks/quiet.ts`). */
export function quietAround(lang: Lang, road: string, r: BlockRead | null): string | null {
  const ways = exitWaysOf(r?.data);
  return ways === null || !ways.read ? null : fillHtml(BLOCKS_COPY[lang].lead.quiet, { road: nameHtml(road) }, { d: distanceText(lang, ways.aroundM) });
}

/** The junctions beside it on the road, each linked, with its distance where the register states both kilometres. */
function besideHtml(lang: Lang, road: string, junctions: readonly Junction[], exit: Junction): readonly string[] {
  const { prev, next } = junctionsBeside(junctions, exit);
  return [prev, next].flatMap((j) => {
    if (j === null) return [];
    const far = j.metres === null ? "" : ` (${esc(distanceText(lang, j.metres))})`;
    return [`${junctionLinkHtml(lang, wholeJunction(j.junction), motorwayExitPath(lang, road, junctionSlug(j.junction)))}${far}`];
  });
}

/** The other motorways of the interchange it is. */
const joinedRoads = (r: BlockRead | null): readonly string[] => [...new Set(objs(objOf(objOf(r?.data)?.["interchange"])?.["roads"]).flatMap((x) => str(x["road"]) ?? []))];

/** The lead: what lastingly names this exit, from the road's register and the exit's own answer. */
export function exitLeadHtml(lang: Lang, road: string, exit: Junction, junctions: readonly Junction[], r: BlockRead | null): string {
  const c = BLOCKS_COPY[lang].lead;
  const kinds: Readonly<Record<string, string>> = c.kinds;
  const kind = kinds[exit.kind];
  const w = whereaboutsOf(objOf(r?.data)?.["whereabouts"]);
  const joined = joinedRoads(r);
  return leadHtml([
    kind === undefined ? "" : fillHtml(kind, { name: nameHtml(typedJunction(exit.name)?.name ?? exit.name), road: named(motorwayPath(lang, road), road) }),
    joined.length < 2 ? "" : listSentence(lang, "joins", joined.map((x) => named(motorwayPath(lang, x), x))),
    listSentence(lang, "exits", besideHtml(lang, road, junctions, exit)),
    whereSentence(lang, w, exit.state ?? w.land?.code ?? null),
  ]);
}
