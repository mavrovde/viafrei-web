/**
 * What an exit page says first of its own exit (viafrei-web#358): the nearest thing reported at it, in its status line, and
 * the lead: what the junction is, which junctions are next to it and how far, which motorways meet there, its town.
 */
import { esc, PAGE_HEAD_COPY } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { junctionLinkHtml, typedJunction, wholeJunction } from "../../blocks/junction-name.js";
import { leadHtml, listSentence } from "../../blocks/lead.js";
import { whenOfRow } from "../../blocks/motorway-first.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { whereaboutsOf } from "../../blocks/whereabouts.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { objOf, objs, str } from "../../shared/json.js";
import { landName, landPath } from "../../shared/lands.js";
import { motorwayExitPath, motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { placePath } from "../../site/places.js";
import { aheadText, exitWaysOf } from "./exit-ways.js";
import type { PlacedReport } from "./junctions.js";
import { type Junction, junctionSlug, junctionsBeside } from "./route.js";

/** A link whose words are a name. */
const named = (href: string, name: string): string => `<a href="${esc(href)}" translate="no">${esc(name)}</a>`;

const WHAT = { closures: "closure", jams: "jam", warnings: "disruption", roadworks: "roadworks" } as const;
/** What a kind of report without a card of its own is called in the first block. */
const KIND: Readonly<Record<string, keyof (typeof PAGE_HEAD_COPY)[Lang]["what"]>> = { closure: "closure", jam: "jam", roadworks: "roadworks" };

/**
 * The report nearest to the exit in one sentence: what, how far before or after the junction, in which direction, since and
 * until when; that nothing is reported within the answer's reach; null when nobody can say (the operator's lists or the
 * exit's own answer were not read). Its since and until are those of the conditions' row of the same report.
 */
export function exitNowHtml(lang: Lang, road: string, r: BlockRead | null, placed: readonly PlacedReport[], now: Date): string | null {
  const ways = exitWaysOf(r?.data);
  if (r === null || r.stale || ways === null || !ways.read) return null;
  const c = BLOCKS_COPY[lang].lead;
  const near = ways.ways.flatMap((way) => way.events.map((event) => ({ way, event }))).sort((a, b) => a.event.distanceM - b.event.distanceM)[0];
  if (near === undefined) return fillHtml(c.quiet, { road: nameHtml(road) }, { d: distanceText(lang, ways.aroundM) });
  const { way, event } = near;
  const row = placed.find((x) => event.ids.includes(x.s.id));
  const when = row === undefined ? null : whenOfRow(lang, row.card, row.s, now);
  const what = PAGE_HEAD_COPY[lang].what[row === undefined ? (KIND[event.kind] ?? "disruption") : WHAT[row.card]];
  const facts = [esc(what), esc(aheadText(lang, event)), ...(when === null ? [] : typeof when === "string" ? [when] : when)].join(", ");
  return way.towards === null ? fillHtml(c.nearest, { facts }) : fillHtml(c.nearestTo, { facts, to: nameHtml(way.towards) });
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
  const inside = objOf(objOf(objOf(r?.data)?.["whereabouts"])?.["gemeinde"])?.["inside"] === true;
  const land = exit.state ?? w.land?.code ?? null;
  const page = land === null ? null : landPath(lang, land);
  const town = w.town === null ? [] : [w.town.slug === null ? nameHtml(w.town.name) : named(placePath(lang, w.town.slug), w.town.name)];
  const where = [...town, ...(land === null || page === null ? [] : [named(page, landName(lang, land))])];
  const joined = joinedRoads(r);
  return leadHtml([
    kind === undefined ? "" : fillHtml(kind, { name: nameHtml(typedJunction(exit.name)?.name ?? exit.name), road: named(motorwayPath(lang, road), road) }),
    joined.length < 2 ? "" : listSentence(lang, "joins", joined.map((x) => named(motorwayPath(lang, x), x))),
    listSentence(lang, "exits", besideHtml(lang, road, junctions, exit)),
    where.length === 0 ? "" : fillHtml(w.town === null || inside ? c.town : c.nearTown, { list: where.join(", ") }),
  ]);
}
