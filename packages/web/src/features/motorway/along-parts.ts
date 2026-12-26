/** The parts of the along answer (`listMotorwayAlong`) as its cards read them: a part and its outcome, a row's junction, its place and its map link. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { type Situation, whereHtml } from "../../blocks/entry.js";
import { junctionNameHtml } from "../../blocks/junction-name.js";
import { mapPart } from "../../blocks/map-app.js";
import { junctionAnchor } from "../../blocks/motorway-first.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, nonBlank, num } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";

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

const pointOf = (v: unknown): { readonly lat: number; readonly lon: number } | null => {
  if (!isObj(v)) return null;
  const lat = num(v["lat"]);
  const lon = num(v["lon"]);
  return lat === null || lon === null ? null : { lat, lon };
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
export function partOf(r: BlockRead | null, key: string): Record<string, unknown> | null {
  if (r === null || !isObj(r.data)) return null;
  const p = r.data[key];
  return isObj(p) ? p : null;
}

export const failed = (p: Record<string, unknown>): boolean => p["outcome"] === "unavailable" || p["outcome"] === "timeout";

export const withheld = (p: Record<string, unknown>): boolean => p["outcome"] === "withheld";

export const familiesOf = (rows: readonly Record<string, unknown>[], keys: readonly string[] = ["sourceFamily"]): Set<string> =>
  new Set(rows.flatMap((x) => keys.flatMap((k) => (Array.isArray(x[k]) ? (x[k] as unknown[]) : [x[k]]))).filter((f): f is string => typeof f === "string"));
