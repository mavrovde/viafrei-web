/**
 * The plain scans that replaced regular expressions able to backtrack super-linearly (SonarCloud S8786) and the sorts
 * that now name their order (S2871): each pins what it matches, and each reads a long adversarial text, about 50 000
 * characters, in under 500 ms. The values are invented.
 */
import { describe, expect, it } from "vitest";
import { streetLine } from "../src/features/charging/address.js";
import { withoutYearMark } from "../src/features/charging/status.js";
import { destinationShown } from "../src/features/station/departures-table.js";
import { whatOf } from "../src/blocks/news-traffic.js";
import { autobahnHeading, junctionOf, normPhrase, noteOf, splitAtSpacedDashes } from "../src/home/report-text.js";
import { normalizeName, roadPrefixOf, roadRefKey } from "../src/features/search/query.js";
import { codeUnitOrder, hasLineTerminator, isLineTerminator, trimEndWhere, isSpace } from "../src/lib/text-scan.js";

const LONG = 50_000;
const spaces = " ".repeat(LONG);
/** The call's result, after checking it took under 500 ms (the old backtracking regexes took about 1.6 s at this length). */
function fast<T>(f: () => T): T {
  const t0 = performance.now();
  const r = f();
  expect(performance.now() - t0).toBeLessThan(500);
  return r;
}

describe("codeUnitOrder: the order sort() used without a compare function", () => {
  it("orders by UTF-16 code units, not the locale", () => {
    const xs = ["b", "B", "ä", "a", "Z", "a.b", "a_b", "😀", "ﬀ", ""];
    expect([...xs].sort(codeUnitOrder)).toEqual([...xs].sort());
    expect(["b", "a", "B"].sort(codeUnitOrder)).toEqual(["B", "a", "b"]);
    expect(codeUnitOrder("x", "x")).toBe(0);
  });
});

describe("text-scan helpers", () => {
  it("line terminators and trailing runs", () => {
    expect(["\n", "\r", "\u2028", "\u2029"].every(isLineTerminator)).toBe(true);
    expect(isLineTerminator(" ")).toBe(false);
    expect(hasLineTerminator("a\u2029b")).toBe(true);
    expect(hasLineTerminator("a b")).toBe(false);
    expect(trimEndWhere("ab \t", isSpace)).toBe("ab");
    expect(isSpace(undefined)).toBe(false);
  });
});

describe("streetLine: a run of asterisks with its white space is one space", () => {
  it("pins", () => {
    expect(streetLine("Musterweg ** 12", null)).toBe("Musterweg 12");
    expect(streetLine("*Beispielstraße*", null)).toBe("Beispielstraße");
    expect(streetLine("Weg*Gasse", null)).toBe("Weg Gasse");
    expect(streetLine("Weg * * Gasse", null)).toBe("Weg  Gasse");
    expect(streetLine("  *  ", null)).toBeNull();
  });
  it("a long text", () => {
    expect(fast(() => streetLine(`Musterweg${spaces}5`, null))).toBe(`Musterweg${spaces}5`);
    expect(fast(() => streetLine(`Musterweg${" *".repeat(LONG / 2)}`, null))).toBe("Musterweg");
  });
});

describe("withoutYearMark: the Russian year mark", () => {
  it("pins", () => {
    expect(withoutYearMark("13.10.2026 г.")).toBe("13.10.2026");
    expect(withoutYearMark("13.10.2026г.")).toBe("13.10.2026");
    expect(withoutYearMark("13.10.2026")).toBe("13.10.2026");
    expect(withoutYearMark("г. 2026")).toBe("г. 2026");
  });
  it("a long text", () => {
    expect(fast(() => withoutYearMark(`1${spaces}x`))).toBe(`1${spaces}x`);
    expect(fast(() => withoutYearMark(`1${spaces}г.`))).toBe("1");
  });
});

describe("destinationShown: Hauptbahnhof written Hbf", () => {
  it("pins", () => {
    expect(destinationShown("Musterhausen, Hauptbahnhof")).toBe("Musterhausen Hbf");
    expect(destinationShown("Musterhausen ,  Hauptbahnhof (tief)")).toBe("Musterhausen Hbf (tief)");
    expect(destinationShown("Hauptbahnhof")).toBe("Hbf");
    expect(destinationShown(" , Hauptbahnhof")).toBe("Hbf");
    expect(destinationShown("Musterhausen Hauptbahnhofstraße")).toBe("Musterhausen Hauptbahnhofstraße");
    expect(destinationShown("XHauptbahnhof")).toBe("XHauptbahnhof");
    expect(destinationShown("Hauptbahnhof, Hauptbahnhof")).toBe("Hbf Hbf");
  });
  it("a long text", () => {
    expect(fast(() => destinationShown(`Musterhausen${spaces}x`))).toBe("Musterhausen x");
    expect(fast(() => destinationShown(`${" ,".repeat(LONG / 2)}x`)).startsWith(",")).toBe(true);
    expect(fast(() => destinationShown(`a${" Hauptbahnhofx".repeat(LONG / 14)}`)).endsWith("Hauptbahnhofx")).toBe(true);
  });
});

describe("whatOf: a trailing reference and trailing separators are dropped", () => {
  it("pins", () => {
    expect(whatOf("A1", "A1 Baustelle - AB 1234")).toBe("Baustelle");
    expect(whatOf("A1", "Baustelle – 12-34")).toBe("Baustelle");
    expect(whatOf("A1", "Baustelle—Mstr 123456  ")).toBe("Baustelle");
    expect(whatOf("A1", "Baustelle - ab 1234")).toBe("Baustelle - ab 1234");
    expect(whatOf("A1", "Baustelle - ABCDE 1234")).toBe("Baustelle - ABCDE 1234");
    expect(whatOf("A1", "Baustelle - AB 1")).toBe("Baustelle - AB 1");
    expect(whatOf("A1", "Baustelle - 12345-1")).toBe("Baustelle - 12345-1");
    expect(whatOf("A1", "Baustelle x12-34")).toBe("Baustelle x12-34");
    expect(whatOf(null, "Sperrung ..., ")).toBe("Sperrung");
    expect(whatOf(null, "- 12-34")).toBeNull();
  });
  it("a long text", () => {
    expect(fast(() => whatOf(null, `Baustelle${spaces}x`))).toBe("Baustelle x");
    expect(fast(() => whatOf(null, `Baustelle${".:".repeat(LONG / 2)}x`))?.endsWith(".:x")).toBe(true);
    expect(fast(() => whatOf(null, `Baustelle${"-\t".repeat(LONG / 2)}x`))).toBe("Baustelle – x");
  });
});

describe("roadPrefixOf and roadRefKey", () => {
  it("pins", () => {
    expect(roadPrefixOf("A 7")).toBe("7");
    expect(roadPrefixOf("bab-07")).toBe("7");
    expect(roadPrefixOf(" Autobahn . 007 ")).toBe("7");
    expect(roadPrefixOf("a  -  99")).toBe("99");
    expect(roadPrefixOf("A - - 7")).toBeNull();
    expect(roadPrefixOf("a7x")).toBeNull();
    expect(roadPrefixOf("A 1000")).toBeNull();
    expect(roadPrefixOf("A 0")).toBeNull();
    expect(roadRefKey("A 007")).toBe("A7");
    expect(roadRefKey("b-0")).toBe("B0");
    expect(roadRefKey("A00X")).toBe("A0X");
    expect(roadRefKey("A0102")).toBe("A102");
    expect(roadRefKey("L12a")).toBe("L12A");
    expect(roadRefKey("007")).toBe("007");
    expect(roadRefKey("XYZ")).toBe("XYZ");
    expect(roadRefKey(" ")).toBeNull();
    expect(normalizeName("Großstraße")).toBe("grossstrasse");
  });
  it("a long text", () => {
    expect(fast(() => roadPrefixOf(`A${spaces}x`))).toBeNull();
    expect(fast(() => roadPrefixOf(`autobahn${spaces}-${spaces}0`))).toBeNull();
    expect(fast(() => roadRefKey("A".repeat(LONG)))).toBe("A".repeat(LONG));
    expect(fast(() => roadRefKey(`A${"0".repeat(LONG)}x`))).toBe("A0X");
  });
});

describe("junctionOf: a junction's code, name and road note", () => {
  it("pins", () => {
    expect(junctionOf("AS Musterhausen (A 9)")).toEqual({ kind: "exit", name: "Musterhausen" });
    expect(junctionOf(" AK Beispielkreuz  (A9) ")).toEqual({ kind: "interchange", name: "Beispielkreuz" });
    expect(junctionOf("AD Musterdreieck")).toEqual({ kind: "interchange", name: "Musterdreieck" });
    expect(junctionOf("AS Musterhausen(A1)")).toEqual({ kind: "exit", name: "Musterhausen(A1)" });
    expect(junctionOf("AS (A 9)")).toEqual({ kind: "exit", name: "(A 9)" });
    expect(junctionOf("Musterhausen (A 9)")).toEqual({ kind: null, name: "Musterhausen" });
    expect(junctionOf("Musterhausen (A  9)")).toEqual({ kind: null, name: "Musterhausen (A  9)" });
    expect(junctionOf("AS Muster\nhausen")).toEqual({ kind: null, name: "AS Muster\nhausen" });
    expect(junctionOf("AS Musterhausen \n(A 9)")).toEqual({ kind: "exit", name: "Musterhausen" });
    expect(junctionOf("ASx")).toEqual({ kind: null, name: "ASx" });
    expect(junctionOf("Musterhausen (A)")).toEqual({ kind: null, name: "Musterhausen (A)" });
    expect(junctionOf("Musterhausen (B 9)")).toEqual({ kind: null, name: "Musterhausen (B 9)" });
  });
  it("a long text", () => {
    expect(fast(() => junctionOf(`AS Musterhausen${spaces}(A`)).kind).toBe("exit");
    expect(fast(() => junctionOf(`AS x${" (A 9)".repeat(LONG / 6)}`)).name.startsWith("x (A 9)")).toBe(true);
    expect(fast(() => junctionOf(`Muster${spaces}(A ${"9".repeat(LONG)})`)).name).toBe("Muster");
  });
});

describe("noteOf: a junction with where the traffic comes from or goes to", () => {
  it("pins", () => {
    expect(noteOf("AS Musterhausen (aus Richtung Beispielstadt)")).toEqual({ junction: { kind: "exit", name: "Musterhausen" }, from: "Beispielstadt", to: null });
    expect(noteOf("AK Musterkreuz (in Richtung Beispielstadt) nach A 9")).toEqual({ junction: { kind: "interchange", name: "Musterkreuz" }, from: null, to: "Beispielstadt" });
    expect(noteOf("Musterhausen(in Richtung Beispielstadt) nach  A9")).toEqual({ junction: { kind: null, name: "Musterhausen" }, from: null, to: "Beispielstadt" });
    expect(noteOf("AS (in Richtung Beispielstadt)")).toEqual({ junction: { kind: null, name: "AS" }, from: null, to: "Beispielstadt" });
    expect(noteOf("AS  (in Richtung Beispielstadt)")).toBeNull();
    expect(noteOf("Musterhausen (in Richtung  )")).toBeNull();
    expect(noteOf("Musterhausen (in Richtung Beispielstadt) bei A 9")).toBeNull();
    expect(noteOf("Musterhausen (in Richtung Beispielstadt) nach A")).toBeNull();
    expect(noteOf("Musterhausen (in Richtung Beispielstadt) nachA 9")).toBeNull();
    expect(noteOf("Musterhausen (in Richtung Beispielstadt) nach B 9")).toBeNull();
    expect(noteOf("Musterhausen (in Richtung Beispielstadt) nach A 9x")).toBeNull();
    expect(noteOf("Musterhausen (zur Richtung Beispielstadt)")).toBeNull();
    expect(noteOf("Muster) (in Richtung Beispielstadt)")).toBeNull();
    expect(noteOf("Musterhausen (in Richtung (Beispielstadt)")).toBeNull();
    expect(noteOf("(in Richtung Beispielstadt)")).toBeNull();
  });
  it("a long text", () => {
    expect(fast(() => noteOf(`AS Musterhausen${spaces}(aus Richtung x`))).toBeNull();
    expect(fast(() => noteOf(`AS x (in Richtung ${"y".repeat(LONG)}`))).toBeNull();
    expect(fast(() => noteOf(`AS x (in Richtung y)${spaces}nach${spaces}A`))).toBeNull();
  });
});

describe("splitAtSpacedDashes: a section's ends", () => {
  it("pins", () => {
    expect(splitAtSpacedDashes("AS Muster - AS Beispiel")).toEqual(["AS Muster", "AS Beispiel"]);
    expect(splitAtSpacedDashes("Muster-Nord")).toEqual(["Muster-Nord"]);
    expect(splitAtSpacedDashes("A – B  —\tC")).toEqual(["A", "B", "C"]);
    expect(splitAtSpacedDashes("A - ")).toEqual(["A", ""]);
    expect(splitAtSpacedDashes("A -- B")).toEqual(["A -- B"]);
    expect(splitAtSpacedDashes("")).toEqual([""]);
  });
  it("a long text", () => {
    expect(fast(() => splitAtSpacedDashes(`x${spaces}y`))).toHaveLength(1);
    expect(fast(() => splitAtSpacedDashes(`x${" -".repeat(LONG / 2)}y`))).toHaveLength(LONG / 4 + 1);
    expect(fast(() => splitAtSpacedDashes(`x ${"-".repeat(LONG)}y`))).toHaveLength(1);
  });
});

describe("normPhrase: a roadworks phrase as the glossary keys it", () => {
  it("pins", () => {
    expect(normPhrase(" - Fahrbahnverengung.  ")).toBe("fahrbahnverengung");
    expect(normPhrase("Sperrung  der  Ausfahrt;—")).toBe("sperrung der ausfahrt");
  });
  it("a long text", () => {
    expect(fast(() => normPhrase(`x${" .".repeat(LONG / 2)}y`)).endsWith(" .y")).toBe(true);
  });
});

describe("autobahnHeading: what follows -> in a warning's subtitle", () => {
  it("pins", () => {
    expect(autobahnHeading("A1 -> Beispielstadt")).toBe("Beispielstadt");
    expect(autobahnHeading("A1 ->Beispielstadt  ")).toBe("Beispielstadt");
    expect(autobahnHeading("kein Pfeil")).toBeNull();
    expect(autobahnHeading(null)).toBeNull();
    expect(autobahnHeading("->   ")).toBe(" ");
    expect(autobahnHeading("-> \t\n")).toBe("\t");
    expect(autobahnHeading("->\n")).toBeNull();
    expect(autobahnHeading("->")).toBeNull();
    expect(autobahnHeading("-> a\n-> b")).toBe("b");
    expect(autobahnHeading("-> a\nb")).toBeNull();
  });
  it("a long text", () => {
    expect(fast(() => autobahnHeading(`->${spaces}x\ny`))).toBeNull();
    expect(fast(() => autobahnHeading(`${"-> ".repeat(LONG / 3)}\nz`))).toBe("z");
    expect(fast(() => autobahnHeading(`->${spaces}`))).toBe(" ");
  });
});
