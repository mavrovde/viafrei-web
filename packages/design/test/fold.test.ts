import { describe, expect, it } from "vitest";
import { foldTile, foldWhole } from "../src/fold.js";
import { shortSource } from "../src/sources-names.js";

const BODY = '<ul class="x"><li>1</li></ul>';
const FOLD = (body: string, cls: string): string => `<details class="fold ${cls}"><summary class="fold__summary"><span class="fold__label">Zeigen</span></summary>${body}</details>`;

describe("a tile's fold (#1177)", () => {
  it("holds the section's whole body, and the tile keeps its own box", () => {
    expect(foldTile(`<section class="tile" id="t"><h3>T</h3>${BODY}<p class="x">after</p></section>`, "Zeigen", "now__fold")).toBe(`<section class="tile" id="t">${FOLD(`<h3>T</h3>${BODY}<p class="x">after</p>`, "now__fold")}</section>`);
  });
  it("not one balanced section: null, and the caller folds it whole", () => {
    expect(foldTile("<div>1</div>", "Zeigen", "c")).toBeNull();
    expect(foldTile("<section><div></section>", "Zeigen", "c")).toBeNull();
    expect(foldTile("<section>1</section><section>2</section>", "Zeigen", "c")).toBeNull();
    expect(foldTile('<section>1<br><svg><path d="M0"/></svg></section>', "Zeigen", "c")).toBe(`<section>${FOLD('1<br><svg><path d="M0"/></svg>', "c")}</section>`);
    expect(foldWhole("<div>1</div>", "Zeigen", "c")).toBe(FOLD("<div>1</div>", "c"));
  });
});

describe("a publisher's short name", () => {
  it.each([
    ["Ladepunkte: Ladesäulenregister der Bundesnetzagentur, CC BY 4.0", "Ladesäulenregister der Bundesnetzagentur"],
    ["Verkehrslage: Landesbetrieb Straßenbau und Verkehr Schleswig-Holstein, DL-DE BY 2.0", "Landesbetrieb Straßenbau und Verkehr Schleswig-Holstein"],
    ["Bahnhofsdaten: Deutsche Bahn AG, DB API Marketplace, CC BY 4.0, bearbeitet", "Deutsche Bahn AG"],
    ["Fahrplandaten: DELFI e.V., CC BY 4.0, bearbeitet", "DELFI e.V."],
    ["Ladepunkte und Verfügbarkeit: Chargepool Enerando Technologies GmbH via Mobilithek, lizenzfrei", "Chargepool Enerando Technologies GmbH"],
  ])("%s", (line, name) => expect(shortSource(line)).toBe(name));
});
