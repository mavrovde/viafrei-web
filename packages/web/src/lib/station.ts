/**
 * The station page's address choices (#1041, #1042): the live part's board choice and the catalogue's search, cleaned
 * as the page reads them, and the station facts' shape (#1044) the page's title and structured data are built from.
 */
import { chargingFilterForward } from "./charging-filter.js";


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

/** #1092: the board's travel modes (the digest's `TRAVEL_MODES`; the shell reads no ingest package). */
export const BOARD_TRAVEL_MODES = ["long", "regional", "sbahn", "subway", "tram", "bus", "sev"] as const;

/**
 * #1042, #1092: the person's choices the live part takes from the address, each by its own shape, in the digest's
 * fixed order (`boardFilterQuery`) — `side=arr` (the arrivals), `mode` (one of the seven travel modes), `platform` (a
 * track number with a letter, a Steig `s12` or a Bussteig `b85`), `to` (a name, at most 40 characters), `line` (2.4.6:
 * a line of "Linien hier", at most 16 characters), `time=30|60`
 * or `at=HH:MM` (the start), `issues=1`, `stepfree=1`, then `access=1` (the step-free view) — anything else is dropped.
 * Empty: the bare page.
 */
export function stationLiveChoice(params: URLSearchParams): string {
  const out: string[] = [];
  if (params.get("side") === "arr") out.push("side=arr");
  const mode = params.get("mode") ?? "";
  if ((BOARD_TRAVEL_MODES as readonly string[]).includes(mode)) out.push(`mode=${mode}`);
  const g = (params.get("platform") ?? "").trim().toLowerCase();
  if (/^[sb]?\d{1,3}[a-z]?$/.test(g)) out.push(`platform=${g}`);
  const to = (params.get("to") ?? "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N} .()/-]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 40);
  if (to !== "") out.push(`to=${encodeURIComponent(to)}`);
  // 2.4.6: a line of "Linien hier" (the digest's `boardLineOf` shape)
  const line = (params.get("line") ?? "").normalize("NFC").replace(/\s+/gu, " ").trim();
  if (/^[\p{L}\p{N}][\p{L}\p{N} ./+-]{0,15}$/u.test(line)) out.push(`line=${encodeURIComponent(line)}`);
  const at = params.get("at") ?? "";
  const time = params.get("time") ?? "";
  // a clock time comes as `at` (the address) or as the time select's own value (`time=HH:MM`, the form)
  const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (clock.test(at)) out.push(`at=${encodeURIComponent(at)}`);
  else if (clock.test(time)) out.push(`at=${encodeURIComponent(time)}`);
  else if (time === "30" || time === "60") out.push(`time=${time}`);
  if (params.get("issues") === "1") out.push("issues=1");
  if (params.get("stepfree") === "1") out.push("stepfree=1");
  if (params.get("access") === "1") out.push("access=1");
  // #1081: the charging filter of "Parken und Laden" — a choice like the others (no-store, noindex)
  const ev = chargingFilterForward(params);
  if (ev !== "") out.push(ev);
  return out.join("&");
}

/** The longest search the catalogue takes (the digest's `maxlength`). */
export const STATION_SEARCH_MAX = 60;

/**
 * The catalogue's choice (`q`: a search, `land`: one Land's two-digit key) — only these, each by its own shape. Empty:
 * the bare catalogue, the only one kept.
 */
export function stationIndexChoice(params: URLSearchParams): string {
  const out: string[] = [];
  const q = (params.get("q") ?? "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N} .\-()/]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, STATION_SEARCH_MAX);
  if (q !== "") out.push(`q=${encodeURIComponent(q)}`);
  const land = params.get("land");
  if (land !== null && /^(0[1-9]|1[0-6])$/.test(land)) out.push(`land=${land}`);
  return out.join("&");
}

