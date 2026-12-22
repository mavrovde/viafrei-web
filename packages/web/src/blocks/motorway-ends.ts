/**
 * The two ends of a motorway, a fixed table for its search head (review of #297): the ends tell about a hundred
 * motorway heads apart without a live read. The table is derived, not remembered:
 *
 *   Source: the BASt TMC Location Code List (LCL 22.0), Bundesanstalt für Straßenwesen, licence CC BY 4.0, the points
 *   of a road as the platform reads them (2026-11-16), recorded in `test/fixtures/lcl/lcl-points.tsv`. An end is the
 *   point at one end of the road's single chain (no point before it, no point after it), ordered by junction number
 *   as the page's junction list is; its name is the point's name, or the town that name is for ("Grenztunnel Füssen"
 *   → "Füssen").
 *
 * A road is in the table only when its ends are certain from that data: one unbroken chain whose two end points name a
 * place. The A1 is left out (two chains, one end named "B207"), as is every road the recording does not cover; such a
 * road keeps the head without ends. `test/motorway-ends.test.ts` holds the table to the recording.
 *
 * The names are German in every language: none has an exonym in the site's rule (only the large cities have one).
 */
export const MOTORWAY_ENDS: Readonly<Record<string, readonly [string, string]>> = Object.freeze({
  A3: ["Elten", "Suben"],
  A7: ["Ellund", "Füssen"],
});
