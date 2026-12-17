/**
 * #54: a motorway's Toll Collect SID sites as viafrei-api answers them (`api-stand-in.ts`'s `sid`), for the consent
 * step's browser suite (`sid-54.e2e.ts`).
 *
 *  - the page's read (`/v1/motorways/{road}/parking-options` without `accept_terms`): the world's sites and two SID
 *    sites withheld (`termsRequired`, no occupancy), the terms' text in `meta.terms` (the recorded answer's, the API's
 *    own words), the SID's credit row;
 *  - the click's read (with `accept_terms`): the two sites alone, with their figures (`figures`), or with none
 *    (`none`: the API holds no reading for them); `fail` is answered with a 500 by the stand-in itself.
 */
import { SID_ACCEPT } from "../src/lib/sid.js";
import { snapshotOf } from "../test/api-mock.js";

export type SidMode = "figures" | "none" | "fail";

/** A motorway's parking read, the only read the SID world changes. */
export const SID_READ = /^\/v1\/motorways\/A\d+\/parking-options$/u;
export const SID_FAMILY = "toll_collect_sid";
/** The two SID sites, their names and the figures the click shows (`figures`). */
export const SID_SITES = [
  { id: "sid:4711", name: "Rastplatz Sidfeld", free: 17, total: 40 },
  { id: "sid:4712", name: "Rastplatz Nordheide", free: 3, total: 25 },
] as const;
const SID_CREDIT = {
  family: SID_FAMILY,
  domain: "parking",
  publisher: "Toll Collect GmbH",
  text: "Lkw-Stellplatzbelegung: Toll Collect GmbH, Stellplatz-Informationsdienst (SID) via Mobilithek",
  licence: "Nutzungsbedingungen",
  licenceUrl: "https://viafrei.de/terms#sid",
  shareAlike: false,
  termsUrl: "https://viafrei.de/terms#sid",
  sourceUrl: null,
};

type Envelope = { data?: unknown; meta?: Record<string, unknown> };

/** The recorded answer's terms (`listParkingOptions`): the API's own text, de binding and en. */
function recordedTerms(): unknown {
  const terms = snapshotOf("listParkingOptions")?.meta["terms"];
  if (!Array.isArray(terms) || terms.length === 0) throw new Error("the recorded listParkingOptions answer holds no meta.terms");
  return terms;
}

/** `body` (the world's or the mock's answer to a motorway's parking read) with the SID sites, as `mode` says. */
export function withSid(body: Envelope, q: URLSearchParams, mode: SidMode): Envelope {
  const accepted = q.get("accept_terms") === SID_ACCEPT;
  const rows = Array.isArray(body.data) ? (body.data as readonly Record<string, unknown>[]) : [];
  const base = rows.find((r) => r["kind"] === "truck_parking") ?? rows[0] ?? {};
  const now = new Date().toISOString();
  const sid = SID_SITES.map((s) => ({
    ...base,
    id: s.id,
    name: s.name,
    operator: null,
    kind: "truck_parking",
    sourceFamily: SID_FAMILY,
    termsRequired: !accepted,
    occupancy: accepted && mode === "figures" ? { free: s.free, total: s.total, state: "free", observedAt: now } : null,
    amenities: { present: [], absent: [] },
    nearbyAmenities: [],
    alsoSourceFamilies: [],
    capacityTruck: s.total,
  }));
  const attribution = [...(Array.isArray(body.meta?.["attribution"]) ? (body.meta["attribution"] as readonly unknown[]) : []), SID_CREDIT];
  const meta = { ...body.meta, attribution, ...(accepted ? {} : { terms: recordedTerms() }) };
  return { ...body, data: accepted ? sid : [...rows, ...sid], meta };
}
