/**
 * The fuel page's tile from viafrei-api (`GET /v1/fuel/board`) is today's tile: the pinned
 * digest's own renderer (`renderFuelBoard`, `presentation/tiles.ts` `fuelTile(…, "board")`) over the same answer, put
 * into the digest's report as its reads would have (`fuel-board-report.ts`), renders the same HTML, byte for byte but for the words of a price's time, in
 * every live language and in every state the tile has. The one difference allowed is how an apostrophe is written: the
 * digest's escaper writes `&#39;`, the site's the character, the same text in HTML.
 *
 * FIXTURE: `fixtures/fuel-board.json` (its `_about`): the recorded frame, every MTS-K row SYNTHETIC, the summary and
 * the credits in the final shape of the API's release 4 (`meta.credits`, `meta.notes.purpose`). Each state below is the fixture with one SYNTHETIC
 * change, named in its title.
 */
import { describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { FUEL_BOARD_PER_LAND } from "../src/features/fuel-board/rules.js";
import { renderFuelBoardTile } from "../src/features/fuel-board/tile.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { board, FIXTURE, reportOf } from "./fuel-board-report.js";
import { appReference } from "./app-reference.js";
const { FUEL_BOARD_PER_LAND: PLATFORM_PER_LAND, renderFuelBoard } = await appReference(import.meta.url, "@viafrei/digest");

type Envelope = { data: Record<string, unknown> & { lands: { heldCount: number; stations: { observedAt: string; current: boolean }[] }[]; summary: unknown }; meta: { credits: { family: string }[] } };
const variant = (change: (e: Envelope) => void): Envelope => {
  const e = structuredClone(FIXTURE) as unknown as Envelope;
  change(e);
  return e;
};

/** What a price's time is said in: the digest's words ("Preis von 11:55"), the site's own time since (`shared/refreshed.ts`). */
const SEEN = /(<span class="fuel(?:-board)?__seen">)[\s\S]*?<\/span>/gu;
/** Without the times and the marks a credit carries for its card's line of sources, which the app's has not. */
const untimed = (html: string | null | undefined): string | undefined => html?.replace(SEEN, "$1</span>").replace(/ data-(?:lang|lic)="[^"]*"/gu, "");

const same = (e: unknown, lang: Lang): void => {
  const b = board(e);
  const digest = renderFuelBoard(reportOf(b), lang);
  expect(digest, "the digest renders the tile").not.toBeNull();
  const tile = renderFuelBoardTile(lang, b);
  const older = BLOCKS_COPY[lang].refreshed.older;
  expect(untimed(tile?.replace(`<p class="tile__sub">${older}</p>`, ""))).toBe(untimed(digest?.replaceAll("&#39;", "'")));
  // the time itself: one element per time the digest told, and the sentence once where a listed station is older
  expect(tile?.match(/<time class="refreshed"/gu)?.length ?? 0).toBe(digest?.match(SEEN)?.length ?? 0);
  const listed = tile?.includes('class="fuel-board"') === true && b.lands.some((l) => l.stations.some((s) => !s.current));
  expect(tile?.split(older).length).toBe(listed ? 2 : 1);
};

const OLD = "2026-11-29T08:00:00Z";
const noBkg = (e: Envelope): void => {
  e.meta.credits = e.meta.credits.filter((a) => a.family !== "bkg_gvisys");
};
const noSummary = (e: Envelope): void => {
  e.data.summary = null;
};
const allOld = (e: Envelope): void => {
  for (const l of e.data.lands) for (const s of l.stations) Object.assign(s, { observedAt: OLD, current: false });
};
const noStation = (e: Envelope): void => {
  for (const l of e.data.lands) Object.assign(l, { heldCount: 0, stations: [] });
  e.data.unplacedCount = 0;
};
const summaryOld = (e: Envelope): void => {
  const s = e.data.summary as { grades: { cheapest: { observedAt: string } | null }[] };
  for (const g of s.grades) if (g.cheapest !== null) g.cheapest.observedAt = OLD;
};
const noFigure = (e: Envelope): void => {
  const s = e.data.summary as { grades: { cheapest: unknown; median: unknown }[] };
  for (const g of s.grades) Object.assign(g, { cheapest: null, median: null });
};

const STATES: readonly (readonly [string, (e: Envelope) => void])[] = [
  ["as recorded: the summary current, the board", () => undefined],
  ["no summary: the board decides, current", noSummary],
  ["no summary and every price older: stale", (e) => (noSummary(e), allOld(e))],
  ["no figure in the summary, no station on the board, nothing unplaced: empty", (e) => (noFigure(e), noStation(e))],
  ["no figure in the summary, nothing listed but stations unplaced", (e) => (noFigure(e), noStation(e), (e.data.unplacedCount = 3))],
  ["every cheapest price older than the stale time: the summary stale", summaryOld],
  ["a current station older than the stale time: dated as older", (e) => Object.assign(e.data.lands[0]!.stations[0]!, { observedAt: OLD, current: true })],
  ["no BKG line: the summary alone, no board", noBkg],
  ["no BKG line and no figure: the empty tile saying when prices appear", (e) => (noBkg(e), noFigure(e))],
  ["a grade with a median and no cheapest price", (e) => Object.assign((e.data.summary as { grades: object[] }).grades[2]!, { cheapest: null })],
  ["no median at all: no sample line", (e) => (e.data.summary as { grades: { median: unknown }[] }).grades.forEach((g) => (g.median = null))],
  ["nothing unplaced", (e) => (e.data.unplacedCount = 0)],
  ["no summary, every price older but still current: stale", (e) => (noSummary(e), allOld(e), e.data.lands.forEach((l) => l.stations.forEach((s) => (s.current = true))))],
  ["no summary, every price fresh but none current: stale, each dated as older", (e) => (noSummary(e), e.data.lands.forEach((l) => l.stations.forEach((s) => (s.current = false))))],
  ["every cheapest price older, one grade with a median alone: still stale", (e) => (summaryOld(e), Object.assign((e.data.summary as { grades: object[] }).grades[2]!, { cheapest: null }))],
];

describe("the fuel board from the API renders today's tile", () => {
  it("the bound the note states is the digest's", () => {
    expect(FUEL_BOARD_PER_LAND).toBe(PLATFORM_PER_LAND);
  });

  for (const lang of LIVE_LANGS) {
    it(`byte for byte in ${lang}`, () => same(FIXTURE, lang));
  }

  for (const [title, change] of STATES) {
    it(`${title} (de, en)`, () => {
      for (const lang of ["de", "en"] as const) same(variant(change), lang);
    });
  }
});
