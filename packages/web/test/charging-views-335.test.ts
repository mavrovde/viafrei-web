/** #335: what a charging page decides, apart from how it prints it. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { chargingFacts } from "../src/features/charging/facts.js";
import { nearShown } from "../src/features/charging/near.js";
import { currentOf, maxPowerOf, plugsOf, type Site, siteOf, tallyOf } from "../src/features/charging/site.js";
import { chargingAvailabilityHtml } from "../src/features/charging/status.js";
import { snapshotOf } from "./api-mock.js";

const answer = snapshotOf<{ data: Record<string, unknown>; meta: BlockRead["meta"] }>("getChargingSite")!;
const point = (state: string | null, kw: number | null, plug = "CCS2") => ({ maxPowerKw: kw, connectors: [{ type: plug }], availability: state === null ? null : { state, observedAt: "2026-12-01T10:00:00Z" } });
const site = (...chargePoints: ReturnType<typeof point>[]): Site => siteOf({ ...answer.data, chargePoints })!;
const now = new Date("2026-12-01T10:05:00Z");

describe("the points of a site", () => {
  it("the highest stated power, null for none; each plug once", () => {
    expect(maxPowerOf(site(point(null, 22), point(null, 150), point(null, 0)))).toBe(150);
    expect(maxPowerOf(site(point(null, null), point(null, 0)))).toBeNull();
    expect(plugsOf(site(point(null, 22, "Typ 2"), point(null, 50), point(null, 50)))).toEqual(["type2", "ccs2"]);
  });

  it("only a state a feed reports now is current: a stale or an unknown one is never free", () => {
    expect(currentOf(tallyOf(site(point("available", 50), point("reserved", 50), point("out_of_order", 50), point("stale", 50), point("neu", 50), point(null, 50)).points))).toBe(3);
    expect(chargingAvailabilityHtml("de", site(point("stale", 50)).points, now)).toContain("pcard__live--stale");
    expect(chargingAvailabilityHtml("de", site(point(null, 50)).points, now)).toContain("pcard__live--unknown");
    expect(chargingAvailabilityHtml("de", site(point("out_of_order", 50), point("occupied", 50)).points, now)).toContain("belegt");
  });
});

describe("the facts", () => {
  const nowhere = { town: null, land: null, exit: null };

  it("the address always, a dash for none; the operator only when named", () => {
    const s = site(point(null, 50));
    expect(chargingFacts("de", { ...s, operator: null }, nowhere, null).map((f) => [f.name, f.href, f.family])).toEqual([[null, null, null]]);
    expect(chargingFacts("de", { ...s, operator: "Stadtwerke" }, nowhere, "Domplatz 1").map((f) => f.name)).toEqual(["Domplatz 1", "Stadtwerke"]);
  });

  it("a place links its page and names the source it is credited to; a Land of no known key is left out", () => {
    const town = { name: "Köln", slug: "koeln", family: "bkg_gvisys" };
    const w = { town, land: { code: "05", family: "bkg_vg250" }, exit: null } as unknown as Parameters<typeof chargingFacts>[2];
    expect(chargingFacts("de", site(point(null, 50)), w, null).filter((f) => f.family !== null).map((f) => [f.name, f.href, f.family])).toEqual([
      ["Köln", "/de/place/koeln", "bkg_gvisys"],
      ["Nordrhein-Westfalen", expect.stringContaining("/de/state/") as string, "bkg_vg250"],
    ]);
    const lost = { town: null, land: { code: "99", family: "x" }, exit: null } as unknown as Parameters<typeof chargingFacts>[2];
    expect(chargingFacts("de", site(point(null, 50)), lost, null).some((f) => f.family === "x")).toBe(false);
  });
});

it("a site nearby is listed only with its source's credit in the answer", () => {
  const near = (n: number, sourceFamily: string) => ({ id: `n${String(n)}`, slug: `n-${String(n)}`, name: `N${String(n)}`, distanceM: n, sourceFamily });
  const credited = answer.meta.attribution[0]!.family;
  const r = { data: [near(300, credited), near(100, "nobody_credited"), near(200, credited)], meta: answer.meta, heldMs: 0, stale: false } as unknown as BlockRead;
  expect(nearShown(r, site(point(null, 50))).map((n) => n.metres)).toEqual([200, 300]);
  expect(nearShown(null, site(point(null, 50)))).toEqual([]);
});
