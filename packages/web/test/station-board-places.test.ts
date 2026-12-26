import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { boardCaption } from "../src/features/station/board.js";
import { placeWords } from "../src/features/station/board-words.js";
import type { BoardChoices } from "../src/features/station/board-choices.js";
import type { Departure } from "../src/features/station/departures.js";
import { departuresTable } from "../src/features/station/departures-table.js";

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
    expect(all(html, 'span.stlive__cap-name[translate="no"]').map(text)).toEqual(["Köln Hbf"]);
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
