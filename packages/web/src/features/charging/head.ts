/** The head of a charging page, carried on the fragment's root: its attributes, the static facts of its search head, and the heading of its around block. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import type { ChargingFacts, EnergyHeading } from "../../blocks/heads.js";
import { SETTINGS } from "../../lib/settings.js";
import type { Lang } from "../../site/pages.js";
import type { PlaceFacts } from "../facts/facts.js";
import { hoursText, websiteUrls } from "../facts/graph.js";
import { CONNECTOR_NAME, CONNECTORS } from "./plugs.js";
import { AC_MAX_KW, kwText } from "./power.js";
import type { Point, Site } from "./site.js";

/** From how many points a fast site is a charging park (`WEB_CHARGING_PARK_POINTS`). */
const PARK_POINTS = SETTINGS.chargingParkPoints;

/**
 * A site's static facts for its search head (owner 2026-12-22 09:35: power and plugs, never a status): the most any
 * point gives whatever its state, as the page prints it (whole kW; one that rounds to 0 is none), fast above
 * `AC_MAX_KW`, and the union of the plugs in the fixed order `CONNECTORS` — neither the points' order nor their states
 * change it.
 */
export function chargingFactsOf(lang: Lang, points: readonly Pick<Point, "maxKw" | "plugs">[]): ChargingFacts {
  const kws = points.map((p) => p.maxKw).filter((k): k is number => k !== null && Number.isFinite(k) && k > 0);
  const max = kws.length === 0 ? null : Math.max(...kws);
  const kw = max === null || Math.round(max) === 0 ? null : kwText(lang, max);
  const plugs = CONNECTORS.filter((c) => points.some((p) => p.plugs.includes(c))).map((c) => CONNECTOR_NAME[c] ?? BLOCKS_COPY[lang].energy.type2);
  const fast = kw !== null && max !== null && max > AC_MAX_KW;
  return { kw, fast, large: points.length >= PARK_POINTS, plugs, points: points.length > 0 };
}

/** One optional head attribute: ` data-<name>="…"`, or "" when the value is null. */
export const dataAttr = (name: string, v: string | null): string => (v === null ? "" : ` data-${name}="${esc(v)}"`);

/** The heading, as the page's head attributes. */
export const headingAttrs = (h: EnergyHeading): string => dataAttr("h1", h.object) + dataAttr("h1-name", h.name) + dataAttr("h1-where", h.where);

/** The page's head attributes (the shell reads and strips them). */
export function headAttrs(o: { heading: EnergyHeading; title: string; description: string; name: string; street: string | null; postcode: string | null; city: string | null; slug: string; facts: PlaceFacts }): string {
  return (
    ` data-kind="charging" data-slug="${esc(o.slug)}"` +
    headingAttrs(o.heading) +
    ` data-title="${esc(o.title)}" data-description="${esc(o.description)}" data-name="${esc(o.name)}"` +
    ` data-robots="index, follow"` +
    dataAttr("street", o.street) +
    dataAttr("postcode", o.postcode) +
    dataAttr("city", o.city) +
    dataAttr("phone", o.facts.phone?.split(";")[0]?.trim() ?? null) +
    dataAttr("website", websiteUrls(o.facts.website)[0] ?? null) +
    dataAttr("hours", hoursText(o.facts))
  );
}

/**
 * The heading of the page's around block, as the main app names a charging site's cards: the operator (else the site's
 * own name) and the street, then the town the cards are read in ("In der Nähe von TankE GmbH, Ludwigstr., Köln"); the
 * slug when the site names neither, the town left out when unknown or already the name.
 */
export function areaLabelOf(s: Pick<Site, "operator" | "name" | "street">, town: string | null, slug: string): string {
  const name = [s.operator ?? s.name ?? "", s.street ?? ""].map((x) => x.trim()).filter((x) => x !== "").join(", ") || slug;
  const t = (town ?? "").trim();
  return t === "" || t === name ? name : `${name}, ${t}`;
}
