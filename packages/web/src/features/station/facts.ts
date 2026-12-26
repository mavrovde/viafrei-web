/** The facts of a station its page's title and structured data are built from (#1044). */

/**
 * #1044: StaDa's facts of a station, from the digest's `Station-Facts` header (base64url JSON) — what the page's title
 * and structured data say beyond the name. Read strictly: a value of another shape is no facts, never a guess.
 */
export type StationFacts = {
  readonly street: string | null;
  readonly zip: string | null;
  readonly city: string | null;
  readonly lat: number | null;
  readonly lon: number | null;
  readonly stepless: "yes" | "partial" | "no" | null;
  readonly amenities: readonly string[];
  /** #1087: whose record the facts are — DB StaDa's, or the zHV's for a railway station StaDa does not list. */
  readonly source: "db_stada" | "delfi_zhv";
  /** #1095: the Land in the page's language and its two-digit key (the breadcrumb's middle and the lead), or null. */
  readonly land?: string | null;
  readonly landKey?: string | null;
  /** #1095: the town page the station belongs to (its Gemeinde's place page), or null. */
  readonly place?: { readonly slug: string; readonly name: string } | null;
  /** #1095: the record's own Stand (the graph's dateModified), or null. */
  readonly stand?: Date | null;
};

const text = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() !== "" && v.length <= max && !/[<>]/.test(v) ? v.trim() : null);
const coord = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

export function stationFactsOf(header: string | null): StationFacts | null {
  if (header === null || header.length > 4096 || !/^[A-Za-z0-9_-]+$/.test(header)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const amenities = Array.isArray(r["amenities"]) ? r["amenities"].flatMap((a) => (text(a, 80) === null ? [] : [text(a, 80)!])).slice(0, 20) : [];
  const stepless = r["stepless"] === "yes" || r["stepless"] === "partial" || r["stepless"] === "no" ? r["stepless"] : null;
  // a point outside Germany's box is not this station's
  const pl = typeof r["place"] === "object" && r["place"] !== null ? (r["place"] as Record<string, unknown>) : null;
  const placeName = pl === null ? null : text(pl["name"], 80);
  const place = pl !== null && typeof pl["slug"] === "string" && /^[a-z0-9-]{1,80}$/.test(pl["slug"]) && placeName !== null ? { slug: pl["slug"], name: placeName } : null;
  const standMs = typeof r["stand"] === "string" && /^\d{4}-\d{2}-\d{2}T/.test(r["stand"]) ? Date.parse(r["stand"]) : Number.NaN;
  return {
    street: text(r["street"], 120), zip: typeof r["zip"] === "string" && /^\d{5}$/.test(r["zip"]) ? r["zip"] : null, city: text(r["city"], 80), lat: coord(r["lat"], 47, 55.1), lon: coord(r["lon"], 5.8, 15.1), stepless, amenities, source: r["source"] === "delfi_zhv" ? "delfi_zhv" : "db_stada",
    land: text(r["land"], 60), landKey: typeof r["landKey"] === "string" && /^(0[1-9]|1[0-6])$/.test(r["landKey"]) ? r["landKey"] : null, place, stand: Number.isFinite(standMs) ? new Date(standMs) : null,
  };
}
