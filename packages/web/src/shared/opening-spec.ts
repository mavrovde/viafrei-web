/**
 * Opening hours on their way from a page's fragment into its structured data: a page's head attributes carry text, so the
 * hours travel as "0,1,2 06:00-20:00;5,7 08:00-18:00" (0 is Monday, 7 a public holiday).
 */
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "PublicHolidays"] as const;
const SPAN = /^([0-7](?:,[0-7]){0,7}) (\d{2}:\d{2})-(\d{2}:\d{2})$/u;

export type OpeningSpan = { readonly days: readonly number[]; readonly from: string; readonly to: string };

export const spansText = (spans: readonly OpeningSpan[]): string => spans.map((s) => `${s.days.join(",")} ${s.from}-${s.to}`).join(";");

/** schema.org's `openingHoursSpecification` of the text; null for one that is not whole. */
export function openingSpecs(text: string | null): readonly Readonly<Record<string, unknown>>[] | null {
  const spans = (text ?? "").split(";").map((s) => SPAN.exec(s));
  return spans.includes(null) ? null : spans.map((m) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: (m?.[1] ?? "").split(",").map((d) => `https://schema.org/${DAYS[Number(d)] ?? ""}`), opens: m?.[2], closes: m?.[3] }));
}
