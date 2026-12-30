/** What the live map's routes check before they send: the script writes these answers into the page. */
import { isObj } from "../../shared/json.js";
import { SA_LICENCE } from "./delays.js";
import { LAYER_KEYS, MAP_STATES } from "./layers.js";

/** The tags a part may hold, each with its attributes and what their values may be. */
type Allowed = Readonly<Record<string, Readonly<Record<string, RegExp>>>>;

const ANY = /^/;
/** A page of this site, never another host's (`//host`), nor anything a browser reads as one. */
const OWN_PAGE = /^\/[a-z][^\s\\]*$/;
/** A map's line of sources (`lib/sources-line.ts`): its disclosure, paragraphs, links to a source, its licence or its entry on this site, and names marked by language. */
const CREDIT_TAGS: Allowed = {
  footer: { class: ANY },
  details: { class: ANY },
  summary: {},
  div: { class: ANY },
  p: { class: ANY, lang: ANY },
  span: { class: ANY, lang: ANY, translate: ANY },
  a: { class: ANY, lang: ANY, rel: ANY, href: /^(?:https:\/\/.+|\/[a-z][^\s\\]*)$/ },
};
const GEO_TAGS: Allowed = {
  g: { class: ANY, "aria-hidden": ANY },
  path: { class: ANY, id: ANY, d: ANY },
  circle: { id: ANY, cx: ANY, cy: ANY, r: ANY },
  a: { href: OWN_PAGE, "aria-label": ANY },
};

/** One tag: a name, attributes in double quotes after one space each. In either case, so that `<SCRIPT ONLOAD=…>` is read and refused by name. */
const TAG = /^<(\/?)([a-z]+)((?: [a-z-]+="[^"<>]*")*)\s*(\/?)>/i;

/** Whether every `<` of a markup opens an allowed tag: a text's own is written `&lt;`. */
function holdsOnly(html: string, allowed: Allowed): boolean {
  return [...html.matchAll(/<[^<]*/g)].every(([piece]) => {
    const [, closing, name = "", attributes = ""] = TAG.exec(piece) ?? [];
    const own = Object.hasOwn(allowed, name) ? allowed[name] : undefined;
    if (closing === undefined || own === undefined || (closing === "/" && attributes !== "")) return false;
    return [...attributes.matchAll(/ ([a-z-]+)="([^"]*)"/gi)].every(([, key = "", value = ""]) => Object.hasOwn(own, key) && own[key]?.test(value) === true);
  });
}
export const isCreditBlock = (v: unknown): v is string => typeof v === "string" && holdsOnly(v, CREDIT_TAGS);

/** Markup that may never stand in the home's figure, whose own tags are many. */
const UNSAFE = /<(?:script|style|foreignObject|iframe|object|embed|img|image)|javascript:|[\s\/"']on[a-z]+\s*=|xlink:href|=\s*'|\shref\s*=(?!"(?:\/[a-z]|#|https:\/\/))/i;

function objectOf(body: string): Readonly<Record<string, unknown>> | null {
  try {
    const p: unknown = JSON.parse(body);
    return isObj(p) ? p : null;
  } catch {
    return null;
  }
}

const isText = (v: unknown): v is string => typeof v === "string";
const isOneOf = (all: readonly unknown[], v: unknown): boolean => all.includes(v);
const isRow = (v: unknown, length: number): v is readonly unknown[] => Array.isArray(v) && v.length === length;
const isRoadRow = (v: unknown): boolean => isRow(v, 4) && isText(v[0]) && isOneOf(["", ...MAP_STATES], v[1]) && isOneOf([0, 1], v[2]) && isText(v[3]);
const isKreisRow = (v: unknown): boolean => isRow(v, 3) && isText(v[0]) && /^\d{5}$/.test(v[0]) && isOneOf([1, 2, 3, 4], v[1]) && isText(v[2]);
const isDelayRow = (v: unknown): boolean => isRow(v, 3) && isText(v[0]) && /^[a-z0-9-]+$/.test(v[0]) && isOneOf(["late", "bad"], v[1]) && isText(v[2]);

/** An overlay the script may apply: every combination's credits, the rows in their shape, nothing carrying markup that runs. */
export function isOverlay(body: string): boolean {
  const o = objectOf(body);
  if (o === null) return false;
  const { roads, hours, at, credits, kreise, warnAt } = o;
  if (!Array.isArray(roads) || !roads.every(isRoadRow) || !Array.isArray(hours) || (at !== null && !isText(at))) return false;
  if (!isObj(credits) || !LAYER_KEYS.every((k) => isCreditBlock(credits[k]))) return false;
  if (warnAt !== undefined && warnAt !== null && !(isText(warnAt) && /^\d{2}:\d{2}$/.test(warnAt))) return false;
  return kreise === null || (Array.isArray(kreise) && kreise.every(isKreisRow));
}

/** A geometry layer the script may put into the map: one `<g>` of the layer's class, paths, circles and same-site links only. */
export function isGeoLayer(kind: "rail" | "kreise", body: string): boolean {
  return body.startsWith(`<g class="lmap__${kind}"`) && body.endsWith("</g>") && holdsOnly(body, GEO_TAGS);
}

/** The CC BY-SA layer's payload: its licence, its stations, its credit block. */
export function isSaLayer(body: string): boolean {
  const o = objectOf(body);
  if (o === null || o["license"] !== SA_LICENCE || !isCreditBlock(o["credits"])) return false;
  return Array.isArray(o["stations"]) && o["stations"].every(isDelayRow);
}

/** The credit blocks of a figure, apart from the rest of it. */
const CREDIT_PART = /<div class="motorway__mapsrc">([\s\S]*?<\/footer>)<\/div>/g;

/**
 * The home's figure: one live map, under the home's id, nothing that runs. Its credits are checked as in every other
 * answer, and only so: a note's words ("online = …") or a source's address are no markup.
 */
export function isHomeFigure(body: string): boolean {
  if (!body.startsWith('<figure class="motorway__map motorway-overview lmap" id="lmap-home"') || !body.endsWith("</figure>")) return false;
  const credits = [...body.matchAll(CREDIT_PART)].map((m) => m[1]);
  return credits.length > 0 && credits.every(isCreditBlock) && !UNSAFE.test(body.replace(CREDIT_PART, ""));
}
