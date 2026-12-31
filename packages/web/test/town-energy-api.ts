/**
 * The town lists of viafrei-api 2.39.0 as answers of the mock API (`api-mock.ts`), from the browser suites' world
 * (`e2e/api-world-town.ts`): for a test whose mock answers no `ags`. The rest of an answer is the recorded one's.
 */
import { TOWN_COUNTS, townCharging, townFuel } from "../e2e/api-world-town.js";
import { attributionOf } from "../e2e/api-world-station.js";
import { exampleOf, snapshotOf, type MockReply } from "./api-mock.js";

type Envelope = { readonly data: unknown; readonly meta: Readonly<Record<string, unknown>> };
export type Respond = Readonly<Record<string, (url: URL) => MockReply>>;
export const recordedAs = (op: string): Envelope => {
  const e = snapshotOf<Envelope>(op) ?? exampleOf<Envelope>(op);
  if (e === undefined) throw new Error(`no recorded answer of ${op}`);
  return e;
};
const own = (op: string): MockReply => ({ status: 200, body: recordedAs(op) });

/** One answer of the town's charging; `change`: the test's own word on its rows and figures. */
export type TownAnswer = { readonly rows: readonly Record<string, unknown>[]; readonly area: Record<string, unknown> };
export function chargingAnswer(url: URL, change: (a: TownAnswer) => TownAnswer = (a) => a): MockReply {
  const t = townCharging(url.searchParams);
  if (t === undefined) return own("listChargingOptions");
  const { rows, area } = change({ rows: t.rows, area: t.area });
  const { meta } = recordedAs("listChargingOptions");
  return { status: 200, body: { data: rows, meta: { ...meta, notesByFamily: {}, attribution: attributionOf([rows, { sources: area["sourceFamilies"] }]), area, page: { limit: t.limit, hasMore: false, nextCursor: null, total: rows.length } } } };
}
export function fuelAnswerOf(url: URL): MockReply {
  if (!url.searchParams.has("ags")) return own("listFuelOptions");
  const { data, meta } = townFuel(url.searchParams);
  return { status: 200, body: { data, meta: { ...recordedAs("listFuelOptions").meta, ...meta } } };
}
export const TOWN_LISTS: Respond = { listChargingOptions: (url) => chargingAnswer(url), listFuelOptions: fuelAnswerOf };

/** The place catalogue with the counts of the world; `counted` false: an API that has not counted them. */
export function countedCatalogue(rows: readonly (readonly [slug: string, name: string, ags: string | null])[], counted = true): (url: URL) => MockReply {
  return () => {
    const items = rows.map(([slug, name, municipalityCode]) => ({ slug, lastModified: null, name, municipalityCode, sourceFamily: null, ...(counted && municipalityCode !== null ? TOWN_COUNTS(municipalityCode) : {}) }));
    // one page: the recorded cursor would ask for a second
    const meta = { ...recordedAs("listCatalogue").meta, page: { limit: items.length, hasMore: false, nextCursor: null, total: items.length } };
    return { status: 200, body: { data: { kind: "places", total: items.length, items, odblOffer: null }, meta } };
  };
}
