/** The choices in the address of a station page and of the catalogue (#1041, #1042), cleaned as the pages read them. */
import { chargingFilterForward } from "../../lib/charging-filter.js";

/** #1092: the board's travel modes (the digest's `TRAVEL_MODES`; the shell reads no ingest package). */
const BOARD_TRAVEL_MODES = ["long", "regional", "sbahn", "subway", "tram", "bus", "sev"] as const;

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
