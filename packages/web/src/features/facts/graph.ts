/** The facts of a place its page's structured data states: only what the page shows. */
import { type OpeningSpan, spansText } from "../../shared/opening-spec.js";
import { type PlaceFacts, WEEK } from "./facts.js";

function webUrl(address: string): string | null {
  const url = URL.canParse(address) ? new URL(address) : null;
  return url !== null && /^https?:$/u.test(url.protocol) && /^[a-z\d.-]+$/u.test(url.hostname) ? url.href : null;
}
/** The web pages of a statement, one or several, as links have them; what is no address of the web is left out. A semicolon belongs to an address where it stands in its path. */
export const websiteUrls = (stated: string | null | undefined): readonly string[] =>
  (stated ?? "").split(/;\s*(?=https?:)/iu).flatMap((t) => webUrl(t.trim()) ?? webUrl((t.split(";")[0] ?? "").trim()) ?? []);
/** The hours as `openingSpecs` reads them; null where they are not known whole. */
export function hoursText(f: PlaceFacts): string | null {
  const h = f.hours ?? null;
  if (h === null || h.always === null) return null;
  const all = WEEK.map((_, i) => i);
  const spans = h.always
    ? [{ days: all, from: "00:00", to: "23:59" }]
    : h.times.flatMap((t): OpeningSpan[] => {
        const days = [...all.filter((i) => t.days.includes(WEEK[i] ?? "")), ...(t.holidays ? [WEEK.length] : [])];
        // the end of the day has no time of its own in schema.org
        return days.length === 0 ? [] : [{ days, from: t.from, to: t.to === "24:00" ? "23:59" : t.to }];
      });
  // a day that opens and closes at midnight is a closed one
  const shut: readonly OpeningSpan[] = h.holidays === "closed" ? [{ days: [WEEK.length], from: "00:00", to: "00:00" }] : [];
  return spans.length === 0 ? null : spansText([...spans, ...shut]);
}
