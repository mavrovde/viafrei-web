/**
 * What the API states of a source beside its data since viafrei-api 2.24.0, put into the world's answers, whose recordings
 * predate it: a family's `role` in `meta.freshness`, how far a road situation's source reaches and whose it is, the family
 * an occupancy was read from, the sources a road's status was read without (none here), whose a detour recommendation is,
 * the live source a charging site credits, that no further fee and no price of a charge point is known (2.29.0), that a station unit's description may be shown, and the legal details of each
 * row of the source list. A value an answer already states stays.
 *
 * What a source is comes from `test/fixtures/api-source-facts.json`, taken from viafrei-api's own test seed
 * (`internal/testkit/answerseed`): the families that state something; every other has the contract's defaults (`USAGE`).
 */
import FACTS from "../test/fixtures/api-source-facts.json" with { type: "json" };
import { germanNote } from "./api-world-german.js";

type Obj = Record<string, unknown>;
type Facts = { readonly usage: Readonly<Obj>; readonly publisherName?: string; readonly databaseName?: string };

/** What the API answers for a source that states nothing of itself; a family without a fixed interval is a `reference`. */
const USAGE = {
  scope: "city", precedence: 1000, role: "source", motorwayOperator: false, plannedOnly: false, programme: false, strategy: false, permit: false,
  endIsNextRead: false, timeIsPublication: false, liveCaveat: false, basis: "list", mapUse: true, modes: [] as readonly string[],
} as const;
const factsOf = (family: unknown): Facts => (typeof family === "string" && Object.hasOwn(FACTS, family) ? (FACTS as Readonly<Record<string, Facts>>)[family]! : { usage: {} });
const usageOf = (family: unknown, noInterval: boolean): Obj => ({ ...USAGE, ...(noInterval ? { role: "reference" } : {}), ...factsOf(family).usage });
/** The threshold the API gives a family with no fixed interval in `meta.freshness` (its largest whole number). */
const NO_INTERVAL_S = Number.MAX_SAFE_INTEGER;
/** The official charging register. */
const CHARGING_REGISTER = "bnetza_lsr";
/** What a road situation holds in every answer, recorded or not (no other row of the contract holds them all). */
const SITUATION = ["severity", "blocked", "closureScope", "validity", "sourceFamily"] as const;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const word = (v: unknown): string => (typeof v === "string" ? v : "");
/** Every object of the list `v` that holds `key`, with `facts` under its own values. */
const each = (v: unknown, key: string, facts: Obj): unknown => (Array.isArray(v) ? v.map((x: unknown) => (isObj(x) && key in x ? { ...facts, ...x } : x)) : v);

/** The operator a charging feed is of: `afir_x_stat`, `afir_x_dyn` and `ocpdb_x_dyn` are all `x`'s. */
const operatorOf = (family: string): string => family.replace(/^(?:afir|ocpdb)_/u, "").replace(/_(?:stat|dyn)$/u, "");
/** The source of a charging site's live state among the `credited` families: its own feed's, else its operator's other one. */
export function liveFamily(family: string, credited: readonly string[]): string | undefined {
  const live = credited.filter((f) => f.endsWith("_dyn") && operatorOf(f) === operatorOf(family));
  return live.find((f) => f === family.replace(/_stat$/u, "_dyn")) ?? live[0];
}
/** Whether a charging site states a live state: one of its points, or a sensor bay beside it. */
const isLive = (o: Obj): boolean => isObj(o["bay"]) || list(o["chargePoints"]).some((p) => isObj(p) && isObj(p["availability"]));

/** `body` with what the contract requires of its sources; the rows of the source list are `withLegalDetails`'s. */
export function withSourceFacts<T>(body: T): T {
  const walk = (v: unknown, credited: readonly string[]): unknown => {
    if (Array.isArray(v)) return v.map((x) => walk(x, credited));
    if (!isObj(v)) return v;
    const credits = isObj(v["meta"]) ? list(v["meta"]["attribution"]).flatMap((a) => (isObj(a) ? [word(a["family"])] : [])) : credited;
    const out: Obj = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, credits)]));
    const family = out["sourceFamily"];
    // an entry of `meta.freshness`; a row of the source list has no `ageS`
    if (typeof out["family"] === "string" && "ageS" in out && "staleAfterS" in out) return { role: usageOf(out["family"], out["staleAfterS"] === NO_INTERVAL_S)["role"], ...out };
    if (typeof family === "string" && isObj(out["occupancy"])) out["occupancy"] = { sourceFamily: family, ...out["occupancy"] };
    if (isObj(out["roadStatus"])) out["roadStatus"] = { missingSources: [], ...out["roadStatus"], guidance: each(out["roadStatus"]["guidance"], "sourceFamily", { publisher: null, locatedBy: [] }) };
    if ("facilities" in out) out["facilities"] = each(out["facilities"], "position", { label: null, descriptionShown: true });
    if (isObj(out["punctuality"]) && "sourceFamily" in out["punctuality"]) out["punctuality"] = { modes: [], ...out["punctuality"] };
    if (Array.isArray(out["chargePoints"]) && typeof family === "string") {
      const live = isLive(out) ? liveFamily(family, credits) : undefined;
      return { alsoFamilies: live === undefined ? [] : [live], fromRegister: family === CHARGING_REGISTER, ...out, chargePoints: each(out["chargePoints"], "availability", { furtherFee: false, prices: null }) };
    }
    if (!SITUATION.every((k) => k in out)) return out;
    const { scope, precedence, motorwayOperator, plannedOnly } = usageOf(family, false);
    return { scope, precedence, motorwayOperator, plannedOnly, ...out };
  };
  return walk(body, []) as T;
}

/** What a licence's link leads to, by its host (`SourceRow.licenceUrlKind`); a licence's own page is its text. */
function linkKind(url: string): string | null {
  const host = URL.canParse(url) ? new URL(url).hostname : "";
  if (/(?:^|\.)(?:creativecommons\.org|opendatacommons\.org|govdata\.de|dcat-ap\.de)$/u.test(host)) return "licence_text";
  if (/(?:^|\.)(?:gesetze-im-internet\.de|eur-lex\.europa\.eu)$/u.test(host)) return "statute";
  if (host === "mobilithek.info") return "rights_class";
  return host === "" ? null : "provider_page";
}
const condition = (kind: string, text: string | null, textLanguage: string | null, url: string | null): Obj => ({ kind, text, textLanguage, url });

/**
 * The source list (`/v1/sources`) with the legal details of each row, over the recorded rows and their recorded English
 * notes: the notes are the API's own words, in both its languages as a condition is stated; a licence's link and the
 * changes are read off the recorded licence and credit line. The names and the day are synthetic: the names are cut from
 * the recorded title and credit line, so that a page over them weighs what production's does. No row is held back.
 */
export function withLegalDetails<T>(body: T): T {
  if (!isObj(body) || !Array.isArray(body["data"])) return body;
  const meta = isObj(body["meta"]) ? body["meta"] : {};
  const notes = isObj(meta["notesByFamily"]) ? meta["notesByFamily"] : {};
  const offers = new Map(list(meta["attribution"]).flatMap((a) => (isObj(a) ? [[a["family"], a["shareAlikeOffer"] ?? null] as const] : [])));
  const row = (r: unknown): unknown => {
    if (!isObj(r)) return r;
    const [line, licence, url, own] = [word(r["attribution"]), word(r["licence"]), word(r["licenceUrl"]), notes[word(r["family"])]];
    const facts = factsOf(r["family"]);
    const kind = linkKind(url);
    const said = isObj(own) ? [...list(own["condition"]), ...list(own["purpose"])].map(word) : [];
    const alike = r["shareAlike"] === true;
    return {
      shown: true,
      sourceName: word(r["publisher"]).split(" — ")[0] ?? null,
      publisherName: facts.publisherName ?? (/^[^:]+: (?:Datenquelle: )?(?:© )?([^,(]+?)(?: via | 20\d\d | — |[,(]|$)/u.exec(line)?.[1]?.trim() || null),
      databaseName: facts.databaseName ?? null,
      licenceTextUrl: kind === "licence_text" ? url : null,
      licenceUrlKind: kind,
      changesNote: /Daten (?:verändert|geändert)|bearbeitet/u.exec(line)?.[0] ?? null,
      conditions: [
        ...(licence.startsWith("LICENSE_RESTRICTED_USE") ? [condition("no_redistribution", null, null, null)] : []),
        ...said.flatMap((n) => [condition("verbatim_note", germanNote(n), "de", null), condition("verbatim_note", n, "en", null)]),
        ...(alike
          ? [condition("share_alike", `Unsere daraus abgeleitete Fassung steht unter derselben Lizenz: ${licence}.`, "de", url), condition("share_alike", `Our version derived from it is available under the same licence: ${licence}.`, "en", url)]
          : []),
      ],
      exportUrl: alike ? (offers.get(r["family"]) ?? null) : null,
      termsCheckedAt: "2026-10-26",
      creditParts: [],
      usage: usageOf(r["family"], !("staleAfterS" in r)),
      summaryText: line === "Quelle: Deutscher Wetterdienst" ? "Datenbasis: Deutscher Wetterdienst, zusammengefasst" : null,
      ...r,
    };
  };
  return { ...body, data: body["data"].map(row) };
}
