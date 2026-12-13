/**
 * #1147b, #487: the Köln Stadtbahn's lifts and escalators (the KVB's fault files, families `kvb_…`) are shown by their
 * Kennung, never by KVB's own description: its marks condition names the publisher by its credit line alone.
 */

/** Whether a unit is the KVB's (its source family). */
export const isKvbUnit = (sourceFamily: string | null): boolean => (sourceFamily ?? "").startsWith("kvb_");

/**
 * The number a KVB unit is shown by (0.11.7's `kvbUnitLabel`): its Kennung from the unit's id ("equipment:kvb:081-51"
 * → "081-51"; KVB numbers its escalators 51, 52, … again in every stop area), else the number its description starts
 * with ("Fahrtreppe 51 - …" → "51"); null when neither names one.
 */
export function kvbUnitLabel(id: string, description: string | null): string | null {
  return /^(?:equipment:)?kvb:(\d{1,4}-\d{1,4})$/u.exec(id)?.[1] ?? (description === null ? null : (/^(?:Aufzug|Fahrtreppe|Fahrstuhl|Rolltreppe)\s+(\d{1,4})\b/u.exec(description.trim())?.[1] ?? null));
}
