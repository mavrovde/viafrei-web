/**
 * The GET operations of viafrei-api the site already renders from, which the contract does not hold yet
 * (viafrei-web#13). `src/generated/api-operations.ts` is generated from the contract (the copy
 * `test/fixtures/api-openapi.json`), so an
 * operation that is still on a viafrei-api branch is written here, by hand, in the generator's own shape, and the
 * client merges it in (`client.ts`). Only a page that a switch keeps off production reads one of these.
 *
 * Each entry is an operation the site PROPOSES (`test/fixtures/api-proposed.json`, `x-proposed`): `test/api-mock.test.ts`
 * holds this list equal to that file's paths and their parameters, and fails once the API's own document
 * (`test/fixtures/api-openapi.json`) carries one: the entry is then deleted here and the generated file answers for it.
 * Today's API answers a proposed path 404, which a page reads as its error state.
 */
export const PENDING_GET_OPERATIONS = {
  "/v1/fuel/national": { operationId: "getFuelNational", path: [], query: [] },
  "/v1/pois/{poiId}": { operationId: "getPoi", path: ["poiId"], query: ["lang"] },
  /** One federal or Land road's closures and roadworks: now, announced, ended in the last 7 days (the road page). */
  "/v1/roads/{road}/situations": { operationId: "listRoadSituations", path: ["road"], query: ["state", "limit", "lang"] },
  /** The filling stations along a motorway, with their prices (site key only; a person's view only). */
  "/v1/motorways/{road}/fuel-options": { operationId: "listMotorwayFuelOptions", path: ["road"], query: ["from_exit", "to_exit", "direction", "lang"] },
  /** The live map's CC BY-SA delay layer, kept apart from every other layer. */
  "/v1/map/layers/rail-delays": { operationId: "getMapRailDelays", path: [], query: ["lang"] },
  /** Where a position is against a motorway and what lies around it: the motorway page's "around you" block (a person's view only). */
  "/v1/motorways/{road}/around": { operationId: "getMotorwayAround", path: ["road"], query: ["at", "radius_m", "from_exit", "to_exit", "direction", "how", "lang"] },
  /** The Gemeinde of an official key (AGS): a remembered `ags:` place named (the motorway index's near block). */
  "/v1/places/by-ags/{ags}": { operationId: "getPlaceByAgs", path: ["ags"], query: ["lang"] },
} as const;

/**
 * Released operations with a query parameter the site proposes (`api-proposed.json`, `x-proposed-parameters`): each
 * entry is the released operation's own entry (`src/generated/api-operations.ts`) with the proposed names added, so the
 * client may send them. Today's API refuses an undeclared parameter with 400, which a page reads as its error state.
 * `test/api-mock.test.ts` holds each added name to the proposals and fails once the released document declares it.
 */
export const PENDING_GET_PARAMETERS = {
  /** The motorway index's search: a number, a junction or a town (`q`), each row with the junctions it matched. */
  "/v1/motorways": { operationId: "listMotorways", path: [], query: ["state", "road", "limit", "with_exits", "at", "radius_m", "lang", "q"] },
  /** The motorway page's charging filter (`ev_op`, `ev_kw`, `ev_plug`, `ev_free`, `ev_term`). */
  "/v1/motorways/{road}/charging": { operationId: "listMotorwayCharging", path: ["road"], query: ["limit", "cursor", "lang", "operator", "power_bands", "connector", "only_available", "conditions"] },
} as const;
/** The proposed names of `PENDING_GET_PARAMETERS`, by operation id. */
export const PROPOSED_QUERY: Readonly<Record<string, readonly string[]>> = {
  listMotorways: ["q"],
  listMotorwayCharging: ["operator", "power_bands", "connector", "only_available", "conditions"],
};

/**
 * Released operations whose path parameter the site proposes should also take a record's stable key
 * (`api-proposed.json`, `x-proposed-parameters`). None is pending: since the contract at ecee25e5 `getPlaceOverview.placeId`
 * takes `koeln`, `getStationPage`, `listStationDepartures` and `listStationFacilities` take `koeln-hbf`, and
 * `getChargingSite.chargingId` the site's slug, so each one's 404 is the 404 page. Until the API releases one, its 404 for a key says "this
 * API does not take keys yet", not "no such record": a page reads it as unavailable (503), never as the 404 page that
 * would tell an index the page is gone. `test/api-mock.test.ts` holds this list equal to those proposals; once the
 * released document takes the key, the proposal and its entry here are deleted and the 404 is the 404 page again.
 */
export const PENDING_KEY_PARAMETERS: Readonly<Record<string, string>> = {
  /** The fuel station page's slug (`/de/fuel/<slug>`), as `getChargingSite` takes the charging page's. */
  getFuelStation: "fuelId",
};

/** What the API's 404 for a stable key means for a page: the 404 page once the operation takes keys, else unavailable. */
export function keyNotFound(operationId: string): "missing" | "unavailable" {
  return Object.hasOwn(PENDING_KEY_PARAMETERS, operationId) ? "unavailable" : "missing";
}
