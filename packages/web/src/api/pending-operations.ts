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
export const PENDING_GET_OPERATIONS = {} as const;

/**
 * Released operations with a query parameter the site proposes (`api-proposed.json`, `x-proposed-parameters`): each
 * entry is the released operation's own entry (`src/generated/api-operations.ts`) with the proposed names added, so the
 * client may send them. Today's API refuses an undeclared parameter with 400, which a page reads as its error state.
 * `test/api-mock.test.ts` holds each added name to the proposals and fails once the released document declares it.
 *
 * `stop_key` of the stop boards (viafrei-web#358): the page of a stop asks for the one stop that holds its key. A
 * release of the site with it waits for the API's: before that every stop page is the error state above.
 */
export const PENDING_GET_PARAMETERS = {
  "/v1/stop-boards": { operationId: "listStopBoards", path: [], query: ["at", "radius_m", "limit", "per_stop", "from", "duration_min", "modes", "include", "lang", "stop_key"] },
} as const;
/** The proposed names of `PENDING_GET_PARAMETERS`, by operation id. */
export const PROPOSED_QUERY: Readonly<Record<string, readonly string[]>> = { listStopBoards: ["stop_key"] };
