/** The facts of a place its page's structured data states: only what the page shows. */
import { type OpeningSpan, spansText } from "../../shared/opening-spec.js";
import { type PlaceFacts, WEEK } from "./facts.js";

/** A web page's address as a link has it; null for none, and for one that is no address of the web. */
export function websiteUrl(address: string | null | undefined): string | null {
  const url = address != null && URL.canParse(address) ? new URL(address) : null;
  return url !== null && /^https?:$/u.test(url.protocol) ? url.href : null;
}
/** The hours as `openingSpecs` reads them; null where they are not known whole. */
export function hoursText(f: PlaceFacts): string | null {
  const h = f.hours ?? null;
  if (h === null || h.always === null) return null;
  const all = WEEK.map((_, i) => i);
  const spans = h.always
    ? [{ days: all, from: "00:00", to: "23:59" }]
    : h.times.flatMap((t): OpeningSpan[] => {
        const days = [...all.filter((i) => t.days.includes(WEEK[i] ?? "")), ...(t.holidays ? [WEEK.length] : [])];
        return days.length === 0 ? [] : [{ days, from: t.from, to: t.to }];
      });
  return spans.length === 0 ? null : spansText(spans);
}
