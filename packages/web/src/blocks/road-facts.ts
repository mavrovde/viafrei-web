/**
 * What lies on a Bundes- or Landesstraße whatever is reported on it (`GET /v1/roads/{road}/facts`, viafrei-web#358): the
 * Länder and towns it passes, its junctions, the motorway junctions near it, the charging sites and car parks at it, and
 * what the messages stored on it sum up to. A road shows what it has: a part the answer holds nothing
 * of, or does not know, has neither a head nor a jump to it.
 *
 * The answer lists filling stations too. They are no part of what is read here: the cache cuts them off on arrival
 * (`api/road-facts-kept.ts`), and a person's script asks for them on their own (`road-fuel.ts`).
 */
import { esc, LAND_KEYS, raw, type JumpLink } from "@viafrei/design";
import { pagedRows } from "../lib/card-rows.js";
import { berlinDayOf, calendarDay } from "../lib/dates.js";
import { SETTINGS } from "../lib/settings.js";
import type { Attribution } from "../shared/answer-meta.js";
import { fillHtml, nameHtml } from "../shared/html.js";
import { arr, count, isObj, objs, str } from "../shared/json.js";
import { landName } from "../shared/lands.js";
import { MOTORWAY_NUMBER, motorwayExitPath, motorwayPath } from "../site/motorways.js";
import type { Lang } from "../site/pages.js";
import { isSlug } from "../site/slug.js";
import { statePath, STATES } from "../site/states.js";
import { berlinWhen, instant, staleNote, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { leadHtml, listSentence } from "./lead.js";
import { objectsHtml, objectsOf, type Objects } from "./road-objects.js";
import { roadPlaceLink, roadPlaceOf, type RoadPlace } from "./road-places.js";

type Junction = { readonly motorway: string; readonly number: string | null; readonly name: string; readonly page: string | null };
export type RoadFacts = {
  /** The answer the facts are read from: its credits and notes. */
  readonly read: BlockRead;
  /** Whether the road's page holds something lasting, by the rule the road catalogue lists it by; null while the API does not know. */
  readonly permanent: boolean | null;
  /** The Länder's two-digit keys in road order; none for a Land's road, which its Land already names. */
  readonly lands: readonly string[];
  readonly towns: readonly RoadPlace[];
  readonly junctions: { readonly total: number; readonly first: string | null; readonly last: string | null };
  readonly motorways: readonly Junction[];
  readonly charging: Objects;
  readonly parking: Objects;
  readonly messages: { readonly total: number; readonly first: Date | null; readonly last: Date | null; readonly kinds: readonly { readonly kind: string; readonly total: number }[] };
};

/** An exit page's address as the exit list writes it: `<motorway>/<junction>`; null for any other text, which no page answers. */
function exitOf(motorway: string, slug: unknown): string | null {
  const [road, junction = "", ...rest] = (str(slug) ?? "").split("/");
  return road === motorway.toLowerCase() && rest.length === 0 && isSlug(junction) ? junction : null;
}

function junctionOf(x: Readonly<Record<string, unknown>>): readonly Junction[] {
  const motorway = str(x["motorway"]) ?? "";
  const name = str(x["name"]);
  if (name === null || !MOTORWAY_NUMBER.test(motorway)) return [];
  return [{ motorway, name, number: str(x["number"]), page: exitOf(motorway, x["slug"]) }];
}

/** The Länder's keys an answer names, in its order. */
const landKeysOf = (v: unknown): readonly string[] => arr(v).filter((k): k is string => (LAND_KEYS as readonly unknown[]).includes(k));

/** One kind of stored message and how many of it; none for a kind without one. */
function kindOf(k: Readonly<Record<string, unknown>>): RoadFacts["messages"]["kinds"] {
  const total = count(k["total"]) ?? 0;
  return total === 0 ? [] : [{ kind: str(k["kind"]) ?? "", total }];
}

/** The facts of an answer; null for none, and when it is not one. */
export function roadFactsOf(read: BlockRead | null): RoadFacts | null {
  if (read === null) return null;
  const d = read.data;
  if (!isObj(d) || !Array.isArray(d["towns"])) return null;
  const m = isObj(d["messages"]) ? d["messages"] : {};
  return {
    read,
    permanent: typeof d["permanent"] === "boolean" ? d["permanent"] : null,
    lands: str(d["state"]) === null ? landKeysOf(d["states"]) : [],
    towns: d["towns"].flatMap((x) => roadPlaceOf(x) ?? []),
    junctions: { total: count(d["junctionCount"]) ?? 0, first: str(d["firstJunction"]), last: str(d["lastJunction"]) },
    motorways: objs(d["motorwayJunctions"]).flatMap(junctionOf),
    charging: objectsOf(read, "charging"),
    parking: objectsOf(read, "parking"),
    messages: { total: count(m["total"]) ?? 0, first: instant(m["firstSeen"]), last: instant(m["lastSeen"]), kinds: objs(m["kinds"]).flatMap(kindOf) },
  };
}

/** One part of the page: its head, its jump and what stands under it. `count`: how many it lists, null where that is not known; none, no jump. */
type Part = { readonly id: string; readonly title: string; readonly count?: number | null; readonly html: string };

const landLink = (lang: Lang, key: string): string => `<a href="${esc(statePath(lang, STATES[Number(key) - 1]?.slug ?? ""))}" translate="no">${esc(landName(lang, key))}</a>`;

/** How many named junctions it has, with the first and the last of them. The Länder it passes are the lead's. */
function courseHtml(lang: Lang, f: RoadFacts): string {
  const c = BLOCKS_COPY[lang].road.facts;
  const { total, first, last } = f.junctions;
  const ends = [...new Set([first, last])].flatMap((x) => (x === null ? [] : [nameHtml(x)]));
  return (
    total === 0 ? "" : `<p>${esc(c.junctions)}: ${String(total)}${ends.length === 0 ? "" : ` (${ends.join(" – ")})`}</p>`
  );
}

/** How many towns the lead names, in road order; the page's list of towns holds the rest. */
const TOWNS_NAMED = SETTINGS.leadTowns;
/** The lead of the road's page (viafrei-web#358): the Länder it passes, the first towns on its way, the motorways it meets. `land`: a Land's road's own. */
export function roadLeadHtml(lang: Lang, land: string | null, f: RoadFacts): string {
  const roads = [...new Set(f.motorways.map((j) => j.motorway))];
  return leadHtml([
    listSentence(lang, "lands", (land === null ? f.lands : [land]).map((k) => landLink(lang, k))),
    listSentence(lang, "towns", f.towns.slice(0, TOWNS_NAMED).map((p) => roadPlaceLink(lang, p))),
    listSentence(lang, "motorways", roads.map((x) => `<a href="${esc(motorwayPath(lang, x))}" translate="no">${esc(x)}</a>`)),
  ]);
}

function junctionHtml(lang: Lang, j: Junction): string {
  const label = [j.motorway, j.number, j.name].filter((x) => x !== null).join(" ");
  return `<li>${j.page === null ? nameHtml(label) : `<a href="${esc(motorwayExitPath(lang, j.motorway, j.page))}" translate="no">${esc(label)}</a>`}</li>`;
}

/** What the stored messages sum up to: how many, from when to when, and of which kinds. */
function messagesHtml(lang: Lang, m: RoadFacts["messages"]): string {
  if (m.total === 0) return "";
  const words = BLOCKS_COPY[lang].place.roads.kind as Readonly<Record<string, string>>;
  const days = [...new Set([m.first, m.last].flatMap((d) => (d === null ? [] : [calendarDay(berlinDayOf(d), lang)])))];
  const kinds = new Map<string, number>();
  for (const { kind, total } of m.kinds) {
    const word = words[kind] ?? BLOCKS_COPY[lang].place.roads.kind.other;
    kinds.set(word, (kinds.get(word) ?? 0) + total);
  }
  const all = [`${BLOCKS_COPY[lang].road.facts.stored}: ${String(m.total)}${days.length === 0 ? "" : ` (${days.join(" – ")})`}`, ...[...kinds].map(([word, n]) => `${word}: ${String(n)}`)];
  return `<p>${esc(all.join(" · "))}</p>`;
}

/** The facts' parts in the page's order, those with nothing left out. `towns`: the page's list of towns, written by the page. */
function partsOf(lang: Lang, road: string, f: RoadFacts): readonly Part[] {
  const { read } = f;
  const copy = BLOCKS_COPY[lang];
  const c = copy.road.facts;
  const at = (title: string): string => fillHtml(title, { road: nameHtml(road) });
  const parts: readonly Part[] = [
    { id: "road-course", title: at(c.course), html: courseHtml(lang, f) },
    { id: "road-motorways", title: esc(c.motorways), count: f.motorways.length, html: f.motorways.length === 0 ? "" : pagedRows(lang, f.motorways.map((j) => junctionHtml(lang, j)), '<ul class="roadpage__facts">') },
    { id: "road-charging", title: at(c.charging), count: f.charging.total, html: objectsHtml(lang, read, f.charging, copy.mw.map.charging, "charging") },
    { id: "road-parking", title: at(c.parking), count: f.parking.total, html: objectsHtml(lang, read, f.parking, copy.place.parking.kind.other, null) },
    { id: "road-messages", title: esc(c.messages), html: messagesHtml(lang, f.messages) },
  ];
  return parts.filter((p) => p.html !== "");
}

const partHtml = (p: Part): string => `<h2 class="roadpage__group" id="${p.id}">${p.title}</h2>${p.html}`;

/**
 * When the facts are from: the time of the answer they were kept from, whatever the age of a source's own data; past
 * its fresh time with the site's word for old data. The page's own time above is its reports'.
 */
export function roadFactsStandHtml(lang: Lang, f: RoadFacts, now: Date): string {
  const at = new Date(f.read.meta.generatedAt);
  if (f.read.stale) return staleNote(lang, at, now);
  return `<p class="roadpage__note"><time datetime="${esc(at.toISOString())}">${esc(fill(BLOCKS_COPY[lang].road.stand, { t: berlinWhen(lang, at, now) }))}</time></p>`;
}

/** The facts as the page carries them. */
type RoadFactsParts = {
  readonly html: string;
  /** The jumps to those that list something, with how many where that is known. */
  readonly jumps: readonly JumpLink[];
  /** The sources the page's list has to name: those of the answer that do not stand beside their own rows. */
  readonly owed: readonly Attribution[];
};
export function roadFactsParts(lang: Lang, road: string, f: RoadFacts): RoadFactsParts {
  const parts = partsOf(lang, road, f);
  const beside = new Set([...f.charging.credits, ...f.parking.credits].map((a) => a.family));
  return {
    html: parts.map(partHtml).join(""),
    jumps: parts.flatMap((p) => (p.count === undefined ? [] : [{ target: p.id, label: raw(p.title), count: p.count }])),
    owed: f.read.meta.attribution.filter((a) => !beside.has(a.family)),
  };
}
