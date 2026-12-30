/** The parts of the along answer (`listMotorwayAlong`) as its cards read them: a part and its outcome, a row's junction, its place and its map link. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { junctionNameHtml } from "../../blocks/junction-name.js";
import { mapPart } from "../../blocks/map-app.js";
import { unreadCard } from "../../blocks/motorway-card.js";
import { junctionAnchor } from "../../blocks/motorway-first.js";
import { pointOf } from "../../blocks/osm-near.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, nonBlank, num } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import type { Situation } from "../situation/situation.js";
import { whereHtml } from "../situation/where.js";

/** A row or a part of the answer, whose fields nobody vouches for. */
export type Row = Readonly<Record<string, unknown>>;

/** A row's text or number, or the word the card says where the answer leaves it out. */
export const strOr = (v: unknown, fallback: string): string => nonBlank(v) ?? fallback;

export const numOr = (v: unknown, fallback: number): number => num(v) ?? fallback;

/** A junction as the along answer places a row at it. */
export type AlongJunction = { readonly id: string; readonly name: string; readonly number: string | null; readonly state: string | null };

export const junctionOf = (v: unknown): AlongJunction | null => {
  if (!isObj(v)) return null;
  const id = nonBlank(v["id"]);
  const name = nonBlank(v["name"]);
  return id === null || name === null ? null : { id, name, number: nonBlank(v["number"]), state: nonBlank(v["state"]) };
};

export const mapOf = (lang: Lang, v: unknown): string => {
  const p = pointOf(v);
  return p === null ? "" : mapPart(lang, p.lat, p.lon);
};

/** A junction named as today's rows name it, linked to its row in the route ("Sausneskamp (1)"). */
export function junctionLinkHtml(lang: Lang, j: AlongJunction): string {
  const no = j.number === null ? "" : ` (${nameHtml(j.number)})`;
  return `<a class="mw-in" href="#${esc(junctionAnchor(j))}">${junctionNameHtml(lang, j.name)}${no}</a>`;
}

/** The where line of a row placed between two junctions (or at one), with its Land, as the page's entries write it. */
export function placedWhere(lang: Lang, a: AlongJunction, b: AlongJunction | null): string {
  const s: Situation = {
    id: "",
    kind: "other",
    direction: "unknown",
    directionText: null,
    location: null,
    validity: { from: "", until: null },
    lanes: null,
    delayMin: null,
    headline: "",
    description: null,
    textLanguage: "de",
    blocked: false,
    closureScope: null,
    position: { junctionFrom: a.name, junctionTo: b?.name ?? null, junctionFromNumber: a.number, junctionToNumber: b?.number ?? null },
    sourceFamily: "",
    state: a.state,
  };
  // the names asked are the two junctions' own: the start's, else the end's (asked only when the row names one)
  return whereHtml(lang, s, (n) => `#${junctionAnchor(n === a.name ? a : b!)}`);
}

/** The part of the answer, or null when the answer has none (not asked, or no answer at all). */
export function partOf(r: BlockRead | null, key: string): Row | null {
  if (r === null || !isObj(r.data)) return null;
  const p = r.data[key];
  return isObj(p) ? p : null;
}

export const failed = (p: Row): boolean => p["outcome"] === "unavailable" || p["outcome"] === "timeout";

export const withheld = (p: Row): boolean => p["outcome"] === "withheld";

/** An answer as the page has it: null where it was asked and did not come, undefined where it was not asked. */
export type Asked = BlockRead | null | undefined;

/** Whether a part was asked and did not come: its whole answer, or the part of it. */
export function unread(r: Asked, key: string): boolean {
  const p = partOf(r ?? null, key);
  return r === null || (p !== null && failed(p));
}

/**
 * THE one rule for the card of a part: asked and not come, it says so, in the kind's own words (`line`) or in those of all;
 * not asked, not in the answer or withheld from the key, there is no card; else the card the part gives.
 */
export function partCard(lang: Lang, kind: Parameters<typeof unreadCard>[1], r: Asked, key: string, card: (r: BlockRead, p: Row) => string, line?: string): string {
  if (unread(r, key)) return unreadCard(lang, kind, line);
  const p = partOf(r ?? null, key);
  return r === null || r === undefined || p === null || withheld(p) ? "" : card(r, p);
}

export const familiesOf = (rows: readonly Row[], keys: readonly string[] = ["sourceFamily"]): Set<string> =>
  new Set(rows.flatMap((x) => keys.flatMap((k) => (Array.isArray(x[k]) ? (x[k] as unknown[]) : [x[k]]))).filter((f): f is string => typeof f === "string"));
