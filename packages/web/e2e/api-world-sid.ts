/**
 * #54: a motorway's Toll Collect SID sites as viafrei-api answers them (`api-stand-in.ts`'s `sid`), for the consent
 * step's browser suite (`sid-54.e2e.ts`).
 *
 *  - the page's read (`/v1/motorways/{road}/parking-options` without `accept_terms`): the world's sites and two SID
 *    sites withheld (`termsRequired`, no occupancy), the terms' text in `meta.terms` (the recorded answer's, the API's
 *    own words), the SID's credit row;
 *  - the click's read (with `accept_terms`): the two sites alone, with their figures (`figures`), or with none
 *    (`none`: the API holds no reading for them); `fail` is answered with a 500 by the stand-in itself;
 *  - with the stand-in's `place`, the lorry parks around a place carry the same sites (`withSidAtPlace`).
 */
import { SID_ACCEPT } from "../src/lib/sid.js";
import { snapshotOf } from "../test/api-mock.js";

/** `figures`: the report as viafrei-api states it since #111 A1 (percentage, status, no free count); `old`: as it stated it before (a free count, no `percent`). */
export type SidMode = "figures" | "old" | "none" | "fail";

/** A motorway's parking read, the only read the SID world changes. */
export const SID_READ = /^\/v1\/motorways\/A\d+\/parking-options$/u;
/** The SID's dynamic family, as viafrei-api names it (`contract_sources.source_ref`; its register row is `toll_collect_sid`). */
export const SID_FAMILY = "truckpark_sid_dyn";
/** The two SID sites, their names and the figures the click shows (`figures`). */
export const SID_SITES = [
  { id: "sid:4711", name: "Rastplatz Sidfeld", free: 17, total: 40, percent: 85, state: "filling", capacity: 40 },
  { id: "sid:4712", name: "Rastplatz Nordheide", free: 3, total: 25, percent: 12.5, state: "free", capacity: 25 },
] as const;
/**
 * viafrei-api's attribution row for the family, as its `api_sources` read builds it from the database (read-only on the
 * production database, 2026-12-17): `contract_sources` (publisher, text, licence, terms page = the Mobilithek offer), the
 * licence's link from `licence_texts`, the source page from `source_register.source_url` (`toll_collect_sid`).
 */
export const SID_CREDIT = {
  family: SID_FAMILY,
  domain: "parking",
  publisher: "Stellplatz-Informationsdienst (SID) — dynamische Daten (Toll Collect)",
  text: "Lkw-Stellplätze: Toll Collect GmbH, Stellplatz-Informationsdienst (SID) via Mobilithek, Nutzungsbedingungen Version 1.0 (Stand 10.04.2026)",
  licence: "Nutzungsbedingungen Toll Collect SID 1.0",
  licenceUrl: "https://company.toll-collect.de/static/media/dokumente/sid/agb-sid.pdf",
  shareAlike: false,
  shareAlikeOffer: null,
  termsUrl: "https://mobilithek.info/offers/961256297668182016",
  sourceUrl: "https://company.toll-collect.de/static/media/dokumente/sid/agb-sid.pdf",
} as const;

/** A purpose note as the API states it for the family beside a figure (a test text, not the provider's wording). */
export const SID_PURPOSE = "Test note: an aid for recognising occupied space only, no prediction of free spaces.";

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
    occupancy: !accepted || mode === "none" || mode === "fail" ? null : mode === "old" ? { free: s.free, total: s.total, state: "free", observedAt: now } : { free: null, total: null, percent: s.percent, state: s.state, observedAt: now },
    amenities: { present: [], absent: [] },
    nearbyAmenities: [],
    alsoSourceFamilies: [],
    capacityTruck: s.capacity,
  }));
  const attribution = [...(Array.isArray(body.meta?.["attribution"]) ? (body.meta["attribution"] as readonly unknown[]) : []), SID_CREDIT];
  // the family's notes ride the accepted answer only (viafrei-api #111 K5 B5): a figure is given beside them
  const notesByFamily = { ...(body.meta?.["notesByFamily"] as Record<string, unknown> | undefined), ...(accepted && mode === "figures" ? { [SID_FAMILY]: { condition: [], purpose: [SID_PURPOSE] } } : {}) };
  const meta = { ...body.meta, attribution, notesByFamily, ...(accepted ? {} : { terms: recordedTerms() }) };
  return { ...body, data: accepted ? sid : [...rows, ...sid], meta };
}

/**
 * The same two sites around a place (owner 2026-12-22, the remembered acceptance on a second page type): the lorry
 * parks' read at a point (`/v1/parking-options`, `kind=truck`: the cell's or the point's read, and the click's with
 * `accept_terms`) and the lorry parks' card of the place's bundle (`/v1/place-cards`, never accepted: withheld).
 */
export function withSidAtPlace(body: Envelope, path: string, q: URLSearchParams, mode: SidMode): Envelope {
  if (path === "/v1/parking-options" && q.get("kind") === "truck") return withSid(body, q, mode);
  if (path !== "/v1/place-cards" || typeof body.data !== "object" || body.data === null) return body;
  const cards = body.data as Record<string, unknown>;
  const card = cards["lorryParks"] as { readonly status?: number; readonly answer?: Envelope } | undefined;
  if (card?.status !== 200 || card.answer === undefined) return body;
  return { ...body, data: { ...cards, lorryParks: { status: 200, answer: withSid(card.answer, new URLSearchParams(), mode) } } };
}
