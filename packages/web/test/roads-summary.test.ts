/**
 * Owner 2026-12-21: the roads card's summary names the counted kinds first (closures, jams and accidents, roadworks),
 * each in its plural form, then the ring; the kinds not counted follow in one "none" clause; nothing counted is one
 * sentence. No leading zeros, in every site language.
 */
import { describe, expect, it } from "vitest";
import { roadsSummary, type RoadCounts } from "../src/features/place/roads.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const D = "5,0 km";
const all = (c: number, j: number, w: number): RoadCounts => ({ closures: c, jams: j, roadworks: w });

describe("the roads card's summary", () => {
  it("ru: the owner's example, the plural forms, and every combination", () => {
    expect(roadsSummary("ru", all(0, 0, 2), D)).toBe("2 ремонта в радиусе 5,0 km; перекрытий, пробок и аварий нет");
    expect(roadsSummary("ru", all(0, 0, 0), D)).toBe("в радиусе 5,0 km нет перекрытий, пробок, аварий и ремонтов");
    expect(roadsSummary("ru", all(1, 5, 21), D)).toBe("1 перекрытие, 5 пробок и аварий, 21 ремонт в радиусе 5,0 km");
    expect(roadsSummary("ru", all(3, 0, 0), D)).toBe("3 перекрытия в радиусе 5,0 km; пробок, аварий и ремонтов нет");
    expect(roadsSummary("ru", all(0, 1, 0), D)).toBe("1 пробка или авария в радиусе 5,0 km; перекрытий и ремонтов нет");
    expect(roadsSummary("ru", all(2, 0, 11), D)).toBe("2 перекрытия, 11 ремонтов в радиусе 5,0 km; пробок и аварий нет");
  });

  it("de and en: every combination", () => {
    expect(roadsSummary("de", all(0, 0, 2), D)).toBe("2 Baustellen im Umkreis von 5,0 km; keine Sperrungen, Staus oder Unfälle");
    expect(roadsSummary("de", all(1, 1, 1), D)).toBe("1 Sperrung, 1 Stau oder Unfall, 1 Baustelle im Umkreis von 5,0 km");
    expect(roadsSummary("de", all(0, 0, 0), D)).toBe("im Umkreis von 5,0 km keine Sperrungen, Staus, Unfälle oder Baustellen");
    expect(roadsSummary("de", all(2, 3, 0), D)).toBe("2 Sperrungen, 3 Staus und Unfälle im Umkreis von 5,0 km; keine Baustellen");
    expect(roadsSummary("en", all(1, 0, 0), D)).toBe("1 closure within 5,0 km; no jams, accidents or roadworks");
    expect(roadsSummary("en", all(2, 4, 6), D)).toBe("2 closures, 4 jams and accidents, 6 roadworks within 5,0 km");
    expect(roadsSummary("en", all(0, 0, 0), D)).toBe("no closures, jams, accidents or roadworks within 5,0 km");
    expect(roadsSummary("en", all(0, 1, 3), D)).toBe("1 jam or accident, 3 roadworks within 5,0 km; no closures");
  });

  it("every site language: no zero count, no leading dash, the ring once, for all eight combinations", () => {
    for (const lang of LIVE_LANGS) {
      for (let m = 0; m < 8; m++) {
        const s = roadsSummary(lang, all(m & 1 ? 2 : 0, m & 2 ? 5 : 0, m & 4 ? 11 : 0), "4,5 km");
        expect(s, `${lang} ${m}`).not.toMatch(/(^|\D)0(\D|$)|^[–-]|\{/u);
        expect(s.split("4,5 km").length - 1, `${lang} ${m}`).toBe(1);
      }
    }
  });
});
