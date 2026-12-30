/**
 * The Land page's "Full closures for more than a day" from viafrei-api (viafrei-web#13), mock first: the
 * `listStateRoadConditions.min_age_h` answer, judged again by the site's clock (the main app's `stateLongClosuresOf`).
 */
import { describe, expect, it } from "vitest";
import { first, text, type El } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { STATE_LIMITS } from "../src/features/state/rules.js";
import { longClosures } from "../src/features/state/situations.js";
import { longBlock } from "../src/features/state/traffic.js";
import { snapshotOf } from "./api-mock.js";

type Env = { data: unknown; meta: Record<string, unknown> & { generatedAt: string } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const one = (html: string | El, sel: string): El => {
  const e = first(html, sel);
  if (e === null) throw new Error(`no ${sel}`);
  return e;
};

describe("the Land's long closures", () => {
  const roads = snap("listStateRoadConditions");
  const read = (situations: unknown[]): BlockRead => ({ data: { ...(roads.data as object), situations }, meta: { ...(roads.meta as unknown as BlockRead["meta"]), notesByFamily: {} }, heldMs: 0, stale: false });
  const at = new Date(roads.meta.generatedAt);
  const sit = (id: string, road: string, from: string | null, kind = "closure") => ({ id, kind, road, sourceFamily: "autobahn", headline: `${road} Beispielmeldung ${id}`, validity: { from, until: null }, location: { lat: 50.9, lon: 6.9 } });

  it("keeps the closures in force for more than a day, the oldest first, then by road and id, five shown", () => {
    const rows = [
      sit("a", "A3", "2026-11-20T08:00:00Z"),
      sit("b", "A1", "2026-11-20T08:00:00Z"),
      sit("c", "A1", "2026-11-25T08:00:00Z"),
      sit("d", "A4", "2026-11-30T18:46:00Z"), // a minute short of a day before the read: not yet
      sit("e", "A57", null), // no start: never long
      sit("f", "A40", "2026-11-10T08:00:00Z", "roadworks"),
      sit("g", "A45", "2026-11-01T08:00:00Z"),
      sit("h", "A46", "2026-11-28T08:00:00Z"),
      sit("i", "A59", "2026-11-29T08:00:00Z"),
      sit("j", "A1", "2026-11-20T08:00:00Z"),
    ];
    expect(longClosures(read(rows), at).map((s) => s.id)).toEqual(["g", "b", "j", "a", "c"]);
    expect(STATE_LIMITS.long).toBe(5);
  });

  it("writes them as the main app's block, the publisher's words on the German page only; nothing when there are none", () => {
    const de = longBlock("de", read([sit("a", "A3", "2026-11-20T08:00:00Z")]), at);
    expect(text(one(de, "h3"))).toBe(BLOCKS_COPY.de.state.longHead);
    const li = one(de, ".statepage__long li");
    expect(one(li, "a").attrs["href"]).toBe("/de/autobahn/a3");
    expect(text(li)).toContain("A3 Beispielmeldung a");
    expect(text(li)).toContain("seit 20. Nov., 09:00");
    const en = longBlock("en", read([sit("a", "A3", "2026-11-20T08:00:00Z")]), at);
    expect(text(one(en, "h3"))).toBe(BLOCKS_COPY.en.state.longHead);
    expect(en).not.toMatch(/Beispielmeldung/u);
    expect(longBlock("de", read([]), at)).toBe("");
    expect(longBlock("de", undefined, at)).toBe("");
    expect(longBlock("de", null, at)).toContain(BLOCKS_COPY.de.state.sectionFailed);
  });
});
