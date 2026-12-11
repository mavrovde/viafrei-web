import { describe, expect, it } from "vitest";
import { boardCaption, movedWords, placeWords } from "../src/blocks/station-page.js";
import type { BoardChoices } from "../src/blocks/station-board-filter.js";
import { departureOf, departuresTable, type Departure } from "../src/blocks/departures.js";

const dep = (platform: string | null, travel: Departure["travel"]): Departure => ({ aimed: new Date("2026-10-03T08:10:00Z"), delayMin: null, cancelled: false, live: false, noForecast: false, line: "X", destination: "Y", platform, travel });
const choices = (places: BoardChoices["places"]): BoardChoices => ({ total: 3, travel: [], places, destinations: [], names: [], issues: 0, stepFree: null, dropped: null });

describe("#1092 item 3: the station board's place words, as prod 0.11.7's digest says them", () => {
  it("a track is a Gleis, a tram platform a Steig, a replacement bus's stand a Bussteig of the Ersatzverkehr", () => {
    const c = choices([
      { value: "8 D-G", kind: "track", key: "8", n: 1 },
      { value: "s11", kind: "stop", key: "11", n: 1 },
      { value: "b85", kind: "stand", key: "85", n: 1 },
    ]);
    expect(placeWords("de", c, dep("8 D-G", "long"))).toBe("Gleis 8 D-G");
    expect(placeWords("de", c, dep("11", "tram"))).toBe("Steig 11");
    expect(placeWords("de", c, dep("85", "sev"))).toBe("Bussteig 85 (Ersatzverkehr)");
    expect(placeWords("en", c, dep("85", "sev"))).toBe("Bus stand 85 (rail replacement)");
  });

  it("a plain value is said verbatim; without choices the mode decides; no platform, no words", () => {
    expect(placeWords("de", choices([{ value: "A", kind: "plain", key: "A", n: 1 }]), dep("A", "regional"))).toBe("A");
    expect(placeWords("de", null, dep("4", "regional"))).toBe("Gleis 4");
    expect(placeWords("de", null, dep("2", "subway"))).toBe("Steig 2");
    expect(placeWords("de", null, dep("7", "bus"))).toBe("Bussteig 7");
    expect(placeWords("de", null, dep(null, "bus"))).toBeNull();
  });

  it("the caption is the display's head line: the side word, the name untranslated, the Stand", () => {
    const at = new Date("2026-10-03T08:00:00Z");
    const html = boardCaption("de", "Abfahrt", at, "Köln Hbf", at);
    expect(html.replace(/<[^>]+>/gu, "")).toBe("Abfahrt Köln Hbf Stand: 10:00");
    expect(html).toContain('<span class="stlive__cap-name" translate="no">Köln Hbf</span>');
    expect(boardCaption("de", "Ankunft", at, null, at)).not.toContain("stlive__cap-name");
  });

  it("#1091: the rows past the shown ten go in a second body of the same table, under the caller's id", () => {
    const now = new Date("2026-10-03T08:00:00Z");
    const deps = Array.from({ length: 13 }, () => dep("4", "regional"));
    const html = departuresTable("de", deps, now, null, { fold: { shown: 10, id: "pcard-station-board-rest" } });
    expect(html.match(/<table/gu)).toHaveLength(1);
    expect(html.match(/<tbody/gu)).toHaveLength(2);
    expect(/<tbody class="pcard__rest" id="pcard-station-board-rest">(.*?)<\/tbody>/u.exec(html)?.[1]?.match(/<tr/gu)).toHaveLength(3);
    expect(departuresTable("de", deps.slice(0, 10), now, null, { fold: { shown: 10, id: "x" } })).not.toContain("pcard__rest");
  });
});

describe("the station display's platform change, as prod 0.11.7's board shows it", () => {
  const api = (o: Record<string, unknown>) => departureOf({ plannedAt: "2026-10-03T08:10:00Z", line: "RE 1", destination: "Aachen", routeType: 106, ...o });
  it("a change the answer states, both platforms known and different, is a move; anything else is none", () => {
    expect(api({ platform: "5", plannedPlatform: "4", platformChanged: true })?.movedFrom).toBe("4");
    expect(api({ platform: "5", plannedPlatform: "4", platformChanged: false })?.movedFrom).toBeNull();
    expect(api({ platform: "5", plannedPlatform: "5", platformChanged: true })?.movedFrom).toBeNull();
    expect(api({ platform: "5", plannedPlatform: null, platformChanged: true })?.movedFrom).toBeNull();
  });

  it("strikes the planned platform through, points to today's, and says the change in the note; a stand against a track is no move", () => {
    const d = api({ platform: "5", plannedPlatform: "4", platformChanged: true })!;
    const html = departuresTable("de", [d], new Date("2026-10-03T08:00:00Z"), null, { place: (x) => placeWords("de", null, x), moved: (x) => movedWords(null, x) });
    expect(html).toContain('<del translate="no">4</del> <span class="stlive__arrow" aria-hidden="true">→</span> <ins class="stlive__gleis" translate="no"><strong>Gleis 5</strong></ins>');
    expect(html).toContain('<span class="stlive__moved"><span class="stpage__sym" aria-hidden="true">⇄</span>Gleiswechsel: heute Gleis 5</span>');
    // the place card's boards pass no `moved`: no change shown there, as in 0.11.7
    expect(departuresTable("de", [d], new Date("2026-10-03T08:00:00Z"))).not.toContain("<del");
    const c = choices([
      { value: "b4", kind: "stand", key: "4", n: 1 },
      { value: "5", kind: "track", key: "5", n: 1 },
    ]);
    expect(movedWords(c, d)).toBeNull();
    expect(movedWords(null, d)).toBe("4");
  });
});
