/** `MotorwayChargingSite.status.stale` is one word for the whole site: an outdated count is never shown as a current one. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { siteOf } from "../src/features/charging/site.js";
import { chargingAvailabilityHtml } from "../src/features/charging/status.js";
import { chargingCard } from "../src/features/motorway/charging.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const NOW = new Date("2026-12-10T12:00:00Z");
const SEEN = "2026-12-10T08:15:00Z";
type Status = { readonly free: number; readonly occupied: number; readonly outOfOrder: number; readonly total: number; readonly stale: boolean };
const site = (status: Status): Record<string, unknown> => ({ siteId: "s1", sourceFamily: "a", name: "Ladepark", operator: "Op", points: status.total, maxPowerKw: 150, plugs: ["ccs2"], status: { ...status, observedAt: SEEN }, address: {}, location: { lat: 50, lon: 8 } });
const read = (status: Status): BlockRead => ({ data: { road: "A3", sites: [site(status)] }, meta: { attribution: [], notesByFamily: {}, generatedAt: NOW.toISOString() }, heldMs: 0, stale: false }) as unknown as BlockRead;

/** The same site as the place card reads it: one state a point, "stale" on each counted one. */
function placeCardSays(lang: (typeof LIVE_LANGS)[number], s: Status): string {
  const counted = s.stale ? Array<string>(s.free + s.occupied + s.outOfOrder).fill("stale") : [...Array<string>(s.free).fill("available"), ...Array<string>(s.occupied).fill("occupied"), ...Array<string>(s.outOfOrder).fill("out_of_order")];
  const chargePoints = Array.from({ length: s.total }, (_, i) => ({ availability: counted[i] === undefined ? null : { state: counted[i], observedAt: SEEN } }));
  return chargingAvailabilityHtml(lang, siteOf({ id: "s1", sourceFamily: "a", chargePoints })?.points ?? [], NOW);
}

describe("a motorway's charger with an outdated count", () => {
  const old: Status = { free: 3, occupied: 1, outOfOrder: 1, total: 6, stale: true };
  it.each(LIVE_LANGS)("says what the place card says of it, and no point is free (%s)", (lang) => {
    const html = chargingCard(lang, read(old), NOW);
    expect(html).toContain(placeCardSays(lang, old));
    expect(html).toContain("pcard__live--stale");
  });

  it("keeps a current count as it is", () => {
    const now: Status = { ...old, stale: false };
    const html = chargingCard("de", read(now), NOW);
    expect(html).toContain(placeCardSays("de", now));
    expect(html).not.toContain("pcard__live--stale");
  });
});
