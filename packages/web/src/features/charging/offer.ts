/** What a charging site offers, as sentences of its page's lead: how many points at what power, and the plugs. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY, fill, plural } from "../../blocks/copy.js";
import { listHtml, listSentence } from "../../blocks/lead.js";
import { TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { SETTINGS } from "../../lib/settings.js";
import type { Lang } from "../../site/pages.js";
import { CONNECTORS, plugHtml } from "./plugs.js";
import { maxPowerOf, type Point, plugsOf } from "./site.js";

/** Of how many different powers the points are counted apart; a site with more says its points and the highest. */
const POWERS_NAMED = SETTINGS.leadNeighbours;

export function offerSentences(lang: Lang, points: readonly Point[]): readonly string[] {
  if (points.length === 0) return [];
  const w = BLOCKS_COPY[lang].place.charging;
  const kwOf = (p: Pick<Point, "maxKw">): number => (p.maxKw !== null && p.maxKw > 0 ? Math.round(p.maxKw) : 0);
  const count = (n: number, kw: number): string => {
    const upTo = kw === 0 ? "" : ` (${fill(w.upTo, { kw: numberFormat(TAGS[lang], { maximumFractionDigits: 0 }).format(kw) })})`;
    return esc(`${plural(lang, w.points, n)}${upTo}`);
  };
  const powers = [...new Set(points.map(kwOf))].sort((a, b) => b - a);
  const counted = powers.length > POWERS_NAMED ? [count(points.length, Math.round(maxPowerOf({ points }) ?? 0))] : powers.map((kw) => count(points.filter((p) => kwOf(p) === kw).length, kw));
  const held = plugsOf({ points });
  return [`${listHtml(lang, counted)}.`, listSentence(lang, "plugs", CONNECTORS.filter((c) => held.includes(c)).map((c) => plugHtml(lang, c)))];
}
