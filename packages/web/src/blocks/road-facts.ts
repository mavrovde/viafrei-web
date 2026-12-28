/**
 * What lies on a Bundes- or Landesstraße whatever is reported on it (`GET /v1/roads/{road}/facts`, viafrei-web#358): the
 * Länder and towns it passes, its junctions, the motorway junctions near it, the charging sites, car parks and filling
 * stations at it, and what the messages stored on it sum up to. A road shows what it has: a part the answer holds nothing
 * of, or does not know, has neither a head nor a jump to it.
 *
 * The filling stations stand without a price, and the block that names them is marked as never held (`notHeld`): the
 * answer is read for each view and no copy of a page the site keeps may carry them. No search result quotes it either.
 */
import { esc, LAND_KEYS, raw, type JumpLink } from "@viafrei/design";
import { pagedRows } from "../lib/card-rows.js";
import { berlinDayOf, calendarDay } from "../lib/dates.js";
import type { Attribution } from "../shared/answer-meta.js";
import { creditsOf } from "../shared/credit-lines.js";
import { fillHtml, nameHtml } from "../shared/html.js";
import { arr, count, isObj, num, objs, str } from "../shared/json.js";
import { landName } from "../shared/lands.js";
import { notHeld } from "../shared/not-held.js";
import { energyPath, isEnergySlug } from "../site/energy.js";
import { MOTORWAY_NUMBER, motorwayExitPath } from "../site/motorways.js";
import type { Lang } from "../site/pages.js";
import { isSlug } from "../site/slug.js";
import { statePath, STATES } from "../site/states.js";
import { contextOf, instant, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { mapPart } from "./map-app.js";
import { roadPlaceOf, type RoadPlace } from "./road-places.js";

type Junction = { readonly motorway: string; readonly number: string | null; readonly name: string; readonly page: string | null };
type RoadObject = { readonly name: string | null; readonly operator: string | null; readonly town: string | null; readonly slug: string | null; readonly lat: number | null; readonly lon: number | null; readonly family: string };
/** The objects of one kind: how many the API knows at the road, and the nearest of them. */
type Objects = { readonly total: number; readonly nearest: readonly RoadObject[] };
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
  readonly fuel: Objects;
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

/** The objects of one kind; null (not known for this key) reads as none. A row of a source the answer does not credit is not shown. */
function objectsOf(v: unknown, known: ReadonlySet<string>): Objects {
  const d = isObj(v) ? v : {};
  const nearest = objs(d["nearest"]).flatMap((x): readonly RoadObject[] => {
    const family = str(x["sourceFamily"]) ?? "";
    if (!known.has(family)) return [];
    const slug = str(x["slug"]);
    return [{ name: str(x["name"]), operator: str(x["operator"]), town: str(x["town"]), slug: slug !== null && isEnergySlug(slug) ? slug : null, lat: num(x["lat"]), lon: num(x["lon"]), family }];
  });
  return { total: count(d["total"]) ?? 0, nearest };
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
  const known = new Set(read.meta.attribution.map((a) => a.family));
  const m = isObj(d["messages"]) ? d["messages"] : {};
  return {
    read,
    permanent: typeof d["permanent"] === "boolean" ? d["permanent"] : null,
    lands: str(d["state"]) === null ? landKeysOf(d["states"]) : [],
    towns: d["towns"].flatMap((x) => roadPlaceOf(x) ?? []),
    junctions: { total: count(d["junctionCount"]) ?? 0, first: str(d["firstJunction"]), last: str(d["lastJunction"]) },
    motorways: objs(d["motorwayJunctions"]).flatMap(junctionOf),
    charging: objectsOf(d["charging"], known),
    parking: objectsOf(d["parking"], known),
    fuel: objectsOf(d["fuel"], known),
    messages: { total: count(m["total"]) ?? 0, first: instant(m["firstSeen"]), last: instant(m["lastSeen"]), kinds: objs(m["kinds"]).flatMap(kindOf) },
  };
}

/** One part of the page: its head, its jump and what stands under it. */
type Part = { readonly id: string; readonly title: string; readonly count: number | null; readonly html: string };

const landLink = (lang: Lang, key: string): string => `<a href="${esc(statePath(lang, STATES[Number(key) - 1]?.slug ?? ""))}" translate="no">${esc(landName(lang, key))}</a>`;

/** The Länder it passes, and how many named junctions it has with the first and the last of them. */
function courseHtml(lang: Lang, f: RoadFacts): string {
  const c = BLOCKS_COPY[lang].road.facts;
  const { total, first, last } = f.junctions;
  const ends = [...new Set([first, last])].flatMap((x) => (x === null ? [] : [nameHtml(x)]));
  return (
    (f.lands.length === 0 ? "" : `<p>${esc(c.through)}: ${f.lands.map((k) => landLink(lang, k)).join(", ")}</p>`) +
    (total === 0 ? "" : `<p>${esc(c.junctions)}: ${String(total)}${ends.length === 0 ? "" : ` (${ends.join(" – ")})`}</p>`)
  );
}

function junctionHtml(lang: Lang, j: Junction): string {
  const label = [j.motorway, j.number, j.name].filter((x) => x !== null).join(" ");
  return `<li>${j.page === null ? nameHtml(label) : `<a href="${esc(motorwayExitPath(lang, j.motorway, j.page))}" translate="no">${esc(label)}</a>`}</li>`;
}

/** One object's row: its name (its operator's, else what it is), linking its page, then its operator, its town and the map. */
function objectHtml(lang: Lang, o: RoadObject, word: string, page: "fuel" | "charging" | null): string {
  const named = o.name ?? o.operator;
  const plain = named === null ? esc(word) : nameHtml(named);
  const head = page === null || o.slug === null ? plain : `<a href="${esc(energyPath(page, lang, o.slug))}">${plain}</a>`;
  const more = [o.operator === named ? null : o.operator, o.town].flatMap((x) => (x === null ? [] : [nameHtml(x)]));
  return `<li>${[head, ...more].join(" · ")}${mapPart(lang, o.lat, o.lon)}</li>`;
}

/** The objects of one kind with their sources' lines; "" where none is shown. */
function objectsHtml(lang: Lang, read: BlockRead, o: Objects, word: string, page: "fuel" | "charging" | null): string {
  if (o.nearest.length === 0) return "";
  const families = new Set(o.nearest.map((x) => x.family));
  const credits = creditsOf(contextOf(lang, read), read.meta.attribution.filter((a) => families.has(a.family)));
  const least = o.total > o.nearest.length ? `<p class="roadpage__note">${esc(fill(BLOCKS_COPY[lang].road.facts.atLeast, { n: o.total }))}</p>` : "";
  return `${pagedRows(lang, o.nearest.map((x) => objectHtml(lang, x, word, page)), '<ul class="roadpage__facts">')}${least}<footer class="roadpage__src">${credits}</footer>`;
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
    { id: "road-course", title: at(c.course), count: null, html: courseHtml(lang, f) },
    { id: "road-motorways", title: esc(c.motorways), count: f.motorways.length, html: f.motorways.length === 0 ? "" : pagedRows(lang, f.motorways.map((j) => junctionHtml(lang, j)), '<ul class="roadpage__facts">') },
    { id: "road-charging", title: at(c.charging), count: f.charging.total, html: objectsHtml(lang, read, f.charging, copy.mw.map.charging, "charging") },
    { id: "road-parking", title: at(c.parking), count: f.parking.total, html: objectsHtml(lang, read, f.parking, copy.place.parking.kind.other, null) },
    { id: "road-fuel", title: at(c.fuel), count: null, html: objectsHtml(lang, read, f.fuel, copy.mw.amenity.words.fuel, "fuel") },
    { id: "road-messages", title: esc(c.messages), count: null, html: messagesHtml(lang, f.messages) },
  ];
  return parts.filter((p) => p.html !== "");
}

const partHtml = (p: Part): string => `<h2 class="roadpage__group" id="${p.id}">${p.title}</h2>${p.html}`;

/** The facts as the page carries them. */
type RoadFactsParts = {
  readonly html: string;
  /** The jumps to those that hold a number of rows. The filling stations have none: the first block is held, their block is not. */
  readonly jumps: readonly JumpLink[];
  /** The sources the page's list has to name: those of the answer that do not stand beside their own rows. */
  readonly owed: readonly Attribution[];
};
export function roadFactsParts(lang: Lang, road: string, f: RoadFacts): RoadFactsParts {
  const parts = partsOf(lang, road, f);
  const beside = new Set([...f.charging.nearest, ...f.parking.nearest, ...f.fuel.nearest].map((x) => x.family));
  return {
    html: parts.map((p) => (p.id === "road-fuel" ? notHeld(`<div data-nosnippet>${partHtml(p)}</div>`) : partHtml(p))).join(""),
    jumps: parts.flatMap((p) => (p.count === null ? [] : [{ target: p.id, label: raw(p.title), count: p.count }])),
    owed: f.read.meta.attribution.filter((a) => !beside.has(a.family)),
  };
}
