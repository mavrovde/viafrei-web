/**
 * The Stand a block shows is the freshest delivering source's, never the API's `meta.asOf` (the oldest live source's
 * last check, which one slow feed holds back): the owner rule. The motorway panels show the Autobahn GmbH tick. Whether
 * the sign says "current" is judged by the source's own cadence (`meta.freshness[].stale`), not only by the site cache.
 */
import { describe, expect, it } from "vitest";
import { metaOf, MOTORWAY_STAND_FAMILY, standOf, type NowMeta } from "../src/shared/answer-meta.js";
import { berlinWhen, type BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { freshHtml } from "../src/blocks/motorway-card.js";
import { renderMotorwayTop } from "../src/blocks/motorway-top.js";
import { renderStationTop } from "../src/features/station/top.js";
import { weatherAsk } from "../src/lib/place-asks.js";
import { snapshotOf, withAddedFields } from "./api-mock.js";

const OLD = "2026-12-01T18:00:00.000Z";
const MID = "2026-12-01T18:30:00.000Z";
const FRESH = "2026-12-01T18:42:00.000Z";
const NEWER = "2026-12-01T18:43:00.000Z";
const entry = (family: string, dataAsOf: string | null, stale = false) => ({ family, dataAsOf, ageS: 60, staleAfterS: 900, stale, lastCheckedAt: dataAsOf });
const meta = (asOf: string | null, freshness?: readonly ReturnType<typeof entry>[]): Pick<NowMeta, "asOf" | "freshness"> => ({ asOf, ...(freshness === undefined ? {} : { freshness }) });

/** A block read of a snapshot's body with its stand replaced: `asOf` the oldest check, `freshness` the families'. */
function readOf(op: string, asOf: string, freshness: readonly ReturnType<typeof entry>[], stale = false): BlockRead {
  const b = withAddedFields(op, snapshotOf(op)) as { data: unknown; meta: BlockRead["meta"] };
  return { data: b.data, meta: { ...b.meta, asOf, freshness, notesByFamily: {} }, heldMs: 0, stale };
}
const at = (r: BlockRead): Date => new Date(r.meta.generatedAt);

describe("standOf: the freshest delivering source", () => {
  it("one old and one fresh family: the fresh one's instant, not asOf (the oldest)", () => {
    expect(standOf(meta(OLD, [entry("hourly_roadworks", OLD), entry("live_feed", FRESH)]))).toEqual({ at: FRESH, stale: false });
  });

  it("a newer family the API calls stale by its own cadence is passed over", () => {
    expect(standOf(meta(OLD, [entry("a", MID), entry("b", NEWER, true)]))).toEqual({ at: MID, stale: false });
  });

  it("every family stale: the newest of them, said stale", () => {
    expect(standOf(meta(OLD, [entry("a", MID, true), entry("b", FRESH, true)]))).toEqual({ at: FRESH, stale: true });
  });

  it("with a family named and carried: that family's tick, even when another is newer", () => {
    const m = meta(OLD, [entry("ald_14d", OLD), entry(MOTORWAY_STAND_FAMILY, FRESH), entry("bab_messages", NEWER)]);
    expect(standOf(m, MOTORWAY_STAND_FAMILY)).toEqual({ at: FRESH, stale: false });
    expect(standOf(meta(OLD, [entry(MOTORWAY_STAND_FAMILY, MID, true), entry("x", FRESH)]), MOTORWAY_STAND_FAMILY)).toEqual({ at: MID, stale: true });
    // a named family the answer does not carry: the freshest delivering source
    expect(standOf(meta(OLD, [entry("dwd_warnings", FRESH)]), MOTORWAY_STAND_FAMILY)).toEqual({ at: FRESH, stale: false });
  });

  it("the named family carried without a data instant: the newest live source", () => {
    const m = meta(OLD, [entry(MOTORWAY_STAND_FAMILY, null), entry("ald_14d", MID), entry("bab_messages", FRESH), entry("x", NEWER, true)]);
    expect(standOf(m, MOTORWAY_STAND_FAMILY)).toEqual({ at: FRESH, stale: false });
  });

  it("instants are compared as times, not as strings (a fraction or an offset never reorders them)", () => {
    // as strings "…:08Z" > "…:08.5Z" and "+01:00" sorts by its wall clock; as times the fraction and the UTC instant win
    expect(standOf(meta(OLD, [entry("a", "2026-12-01T18:43:08Z"), entry("b", "2026-12-01T18:43:08.5Z")]))).toEqual({ at: "2026-12-01T18:43:08.5Z", stale: false });
    expect(standOf(meta(OLD, [entry("a", "2026-12-01T19:40:00+01:00"), entry("b", "2026-12-01T18:41:00Z")]))).toEqual({ at: "2026-12-01T18:41:00Z", stale: false });
  });

  it("asOf only when the answer carries no data instant; null with neither", () => {
    expect(standOf(meta(OLD))).toEqual({ at: OLD, stale: false });
    expect(standOf(meta(OLD, [entry("a", null), entry("b", "not a date")]))).toEqual({ at: OLD, stale: false });
    expect(standOf(meta(null))).toBeNull();
    expect(standOf(meta("not a date", []))).toBeNull();
  });
});

describe("the blocks show the freshest Stand", () => {
  it("a card's freshness sign: the fresh family's time and live, never asOf", () => {
    const r = readOf("listRoadConditions", OLD, [entry("koeln_baustellen", OLD), entry("dwd_warnings", FRESH)]);
    const html = freshHtml("de", r, at(r));
    expect(html).toContain(`datetime="${new Date(FRESH).toISOString()}"`);
    expect(html).toContain(fill(BLOCKS_COPY.de.mw.page.stand, { t: berlinWhen("de", new Date(FRESH), at(r)) }));
    expect(html).not.toContain(new Date(OLD).toISOString());
    expect(html).toContain("fresh--live");
  });

  it("the motorway sign is the Autobahn GmbH tick, and stale when that source is past its cadence", () => {
    const fam = [entry("ald_14d", OLD), entry(MOTORWAY_STAND_FAMILY, FRESH), entry("bab_messages", NEWER)];
    const r = readOf("listMotorways", OLD, fam);
    const html = freshHtml("de", r, at(r), MOTORWAY_STAND_FAMILY);
    expect(html).toContain(`datetime="${new Date(FRESH).toISOString()}"`);
    expect(html).toContain("fresh--live");
    const late = readOf("listMotorways", OLD, [entry(MOTORWAY_STAND_FAMILY, MID, true), entry("bab_messages", NEWER)]);
    expect(freshHtml("de", late, at(late), MOTORWAY_STAND_FAMILY)).toContain("fresh--stale");
  });

  it("the home's motorway block: the Autobahn GmbH tick, not the hourly feed's check", () => {
    const r = readOf("listMotorways", OLD, [entry("ald_14d", OLD), entry(MOTORWAY_STAND_FAMILY, FRESH), entry("bab_messages", NEWER)], true);
    const html = renderMotorwayTop("en", r).html;
    expect(html).toContain(fill(BLOCKS_COPY.en.motorwayTop.stale, { t: berlinWhen("en", new Date(FRESH), at(r)) }));
    expect(html).not.toContain(berlinWhen("en", new Date(OLD), at(r)));
  });

  it("a place card's answer for the assistant: its asOf is the freshest source's, not the oldest check", () => {
    const b = snapshotOf<{ meta: BlockRead["meta"] }>("listStateWeatherWarnings");
    if (b === undefined) throw new Error("no snapshot");
    const r: BlockRead = { data: { warnings: [] }, meta: { ...b.meta, asOf: OLD, freshness: [entry("dwd_warnings", OLD), entry("dwd_warnings_en", FRESH)], notesByFamily: {} }, heldMs: 0, stale: false };
    const ask = weatherAsk(r);
    expect(ask?.projection.asOf).toBe(new Date(FRESH).toISOString());
  });

  it("the home's station block: the freshest real-time feed's time, not the slowest feed's check", () => {
    const r = readOf("listAffectedStations", OLD, [entry("siri_et_slow", OLD), entry("db_fasta", FRESH)]);
    const html = renderStationTop("en", r, null).html;
    expect(html).toContain(berlinWhen("en", new Date(FRESH), at(r)));
    expect(html).not.toContain(berlinWhen("en", new Date(OLD), at(r)));
  });
});

describe("metaOf: an answer whose credits are not complete is no answer", () => {
  const credit = { family: "autobahn", domain: "autobahn.de", publisher: "P", text: "Datenquelle: P", licence: "L", licenceUrl: "https://l.example/", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: null };
  const answer = (attribution: readonly unknown[]) => ({ generatedAt: FRESH, attribution, notes: { condition: [], purpose: [] } });

  it("a credit without its text, or without any field a credit line prints, makes the whole answer null", () => {
    expect(metaOf(answer([credit]))?.attribution).toEqual([credit]);
    for (const field of ["text", "family", "publisher", "licence", "licenceUrl", "shareAlike"]) {
      const without = Object.fromEntries(Object.entries(credit).filter(([k]) => k !== field));
      expect(metaOf(answer([without])), field).toBeNull();
      expect(metaOf(answer([credit, without])), `${field}, beside a complete one`).toBeNull();
    }
  });
});
