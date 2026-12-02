/**
 * The GET operations of viafrei-api the site already renders from, which no released contract holds yet
 * (viafrei-web#13). `src/generated/api-operations.ts` is generated from the newest released contract (the copy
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
  /** The home's tiles no released operation answers, and the fuel page's board (the shape starts from viafrei-api#100's draft). */
  "/v1/germany/now": { operationId: "getGermanyNow", path: [], query: ["needs", "lang"] },
  /** The reference records of a kind with their count and last change: the station block's total, the sitemaps' lists. */
  "/v1/catalogue/{kind}": { operationId: "listCatalogue", path: ["kind"], query: ["limit", "cursor", "min_population", "lang"] },
  /** The motorway page's hour-by-hour strip of today's jams and closures. */
  "/v1/motorways/{road}/timeline": { operationId: "getMotorwayTimeline", path: ["road"], query: ["lang"] },
  /** Where a motorway meets others: its interchanges with the roads there and their lamps. */
  "/v1/motorways/{road}/crossings": { operationId: "listMotorwayCrossings", path: ["road"], query: ["lang"] },
  /** The DWD warnings on a motorway, each with the stretch it covers. */
  "/v1/motorways/{road}/weather": { operationId: "listMotorwayWeatherWarnings", path: ["road"], query: ["lang"] },
  /** The DWD road-weather forecast stations along a motorway. */
  "/v1/motorways/{road}/road-weather": { operationId: "listMotorwayRoadWeather", path: ["road"], query: ["lang"] },
  /** The towns a motorway passes near, each with its exit. */
  "/v1/motorways/{road}/places": { operationId: "listMotorwayPlaces", path: ["road"], query: ["min_population", "limit", "cursor", "lang"] },
  /** The towns around a place, each with its motorways' lamps: the place cards' neighbouring towns. */
  "/v1/places/{placeId}/neighbours": { operationId: "listNeighbouringPlaces", path: ["placeId"], query: ["min_population", "radius_m", "limit", "lang"] },
  /** One Land's facts (area, capitals, neighbours) and its largest towns with their lamps: the Land page's facts and towns. */
  "/v1/states/{state}/facts": { operationId: "getStateFacts", path: ["state"], query: ["lang"] },
} as const;

/**
 * Released operations with a query parameter the site proposes (`api-proposed.json`, `x-proposed-parameters`): each
 * entry is the released operation's own entry (`src/generated/api-operations.ts`) with the proposed names added, so the
 * client may send them. Today's API refuses an undeclared parameter with 400, which a page reads as its error state.
 * `test/api-mock.test.ts` holds each added name to the proposals and fails once the released document declares it.
 */
export const PENDING_GET_PARAMETERS = {
  /** Every road's junctions in one answer: the site search's junction index. */
  "/v1/motorways": { operationId: "listMotorways", path: [], query: ["state", "road", "limit", "lang", "with_exits"] },
  /** Charging sites along a motorway instead of around a point. */
  "/v1/charging-options": { operationId: "listChargingOptions", path: [], query: ["at", "radius_m", "limit", "min_kw", "max_kw", "connector", "operator", "conditions", "only_available", "access", "group", "lang", "road"] },
  /** The planned speed-camera sites on a motorway. */
  "/v1/speed-cameras": { operationId: "listSpeedCameras", path: [], query: ["at", "radius_m", "limit", "lang", "road"] },
  /**
   * The arrivals at a station instead of its departures (`direction=arrivals`), each row with its trip's origin; the
   * board's filters (`travel`, `platform`, `to`, `line`, `issues`, `step_free`) with what each choice keeps.
   */
  "/v1/stations/{stationId}/departures": { operationId: "listStationDepartures", path: ["stationId"], query: ["from", "duration_min", "modes", "categories", "limit", "lang", "direction", "travel", "platform", "to", "line", "issues", "step_free"] },
  /**
   * The situations with a stated end at least so many hours away from their start (`min_duration_h`: the News page's
   * long closures), or in force at least so many hours (`min_age_h`: the Land page's long closures).
   */
  "/v1/states/{state}/road-conditions": { operationId: "listStateRoadConditions", path: ["state"], query: ["kinds", "min_severity", "horizon_days", "from", "to", "road_class", "limit", "cursor", "lang", "min_duration_h", "min_age_h"] },
} as const;
/** The proposed names of `PENDING_GET_PARAMETERS`, by operation id. */
export const PROPOSED_QUERY: Readonly<Record<string, readonly string[]>> = { listMotorways: ["with_exits"], listChargingOptions: ["road"], listSpeedCameras: ["road"], listStateRoadConditions: ["min_duration_h", "min_age_h"], listStationDepartures: ["direction", "travel", "platform", "to", "line", "issues", "step_free"] };

/**
 * Released operations whose path parameter the site proposes should also take a record's stable key
 * (`api-proposed.json`, `x-proposed-parameters`: `getPlaceOverview.placeId` takes `koeln`, `getStationPage.stationId`
 * `koeln-hbf`, `getChargingSite.chargingId` the site's key). Until the API releases one, its 404 for a key says "this
 * API does not take keys yet", not "no such record": a page reads it as unavailable (503), never as the 404 page that
 * would tell an index the page is gone. `test/api-mock.test.ts` holds this list equal to those proposals; once the
 * released document takes the key, the proposal and its entry here are deleted and the 404 is the 404 page again.
 */
export const PENDING_KEY_PARAMETERS: Readonly<Record<string, string>> = {
  getPlaceOverview: "placeId",
  getStationPage: "stationId",
  getChargingSite: "chargingId",
  listStationDepartures: "stationId",
  listStationFacilities: "stationId",
};

/** What the API's 404 for a stable key means for a page: the 404 page once the operation takes keys, else unavailable. */
export function keyNotFound(operationId: string): "missing" | "unavailable" {
  return Object.hasOwn(PENDING_KEY_PARAMETERS, operationId) ? "unavailable" : "missing";
}
