/**
 * #1070, Release B: a border position's line names its nearest German town (`borderGemeinde`) and lists the motorway
 * border crossings near it (`include=border_crossings` → `borderCrossings`), each linking its motorway page, as prod
 * 0.11.7's `outsideHtml` did.
 */
import { describe, expect, it } from "vitest";
import { all, parse, text } from "@viafrei/design/testing";
import { outsideHtml } from "../src/blocks/place-cards.js";
import { borderTownOf } from "../src/lib/place-api.js";
import { t } from "../src/i18n/index.js";
import { LIVE_LANGS } from "../src/site/pages.js";

describe("#1070: the border line and its crossings", () => {
  it("names the town Release B's borderGemeinde names, before the older municipality", () => {
    const at = { lat: 48.5728, lon: 7.8156 };
    const data = { gemeinde: null, mayLieOutsideGermany: true, municipality: { name: "Elsewhere", distanceM: 9_000, location: at }, borderGemeinde: { name: "Kehl", code: "08317057", slug: "kehl", distanceM: 4_700, location: at, sourceFamily: "bkg_gvisys" } };
    expect(borderTownOf(data)).toEqual({ name: "Kehl", metres: 4_700, at: "48.57280,7.81560" });
    // Release B says none is near: no town, never the older field's farther one
    expect(borderTownOf({ ...data, borderGemeinde: null })).toBeNull();
    // an answer before Release B names it as the municipality
    const { borderGemeinde, ...old } = data;
    expect(borderGemeinde.name).toBe("Kehl");
    expect(borderTownOf(old)?.name).toBe("Elsewhere");
  });

  it("lists each crossing linking its motorway page, with its point's name and distance, under the register's credit", () => {
    const html = outsideHtml("de", { place: "Kehl", metres: 4_700, crossings: [{ road: "A5", name: "Neuenburg", metres: 12_400 }, { road: "A35", name: "", metres: 20_000 }], credit: '<p class="credit">LCL</p>' });
    expect(html).toContain(t("de", "place.outsideCrossings"));
    expect(all(html, 'a[translate="no"]').map((e) => [e.attrs["href"], text(e)])).toEqual([["/de/autobahn/a5", "A5"], ["/de/autobahn/a35", "A35"]]);
    expect(all(html, 'span[translate="no"]').map(text)).toContain("Neuenburg");
    expect(text(parse(html).root)).toContain("A5 · Neuenburg");
    expect(text(parse(html).root)).toContain("A35 · ");
    expect(all(html, "footer.place__outside-src p.credit").map(text)).toEqual(["LCL"]);
  });

  it("without crossings the line is the town alone", () => {
    const html = outsideHtml("en", { place: "Kehl", metres: 4_700 });
    expect(html).not.toContain("place__outside-cross");
    expect(html).toContain(">Kehl</span>");
  });

  it("the crossings' head is written in every live language", () => {
    for (const lang of LIVE_LANGS) expect(t(lang, "place.outsideCrossings")).not.toBe("place.outsideCrossings");
  });
});
