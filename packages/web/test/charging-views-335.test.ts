/** #335: what a charging page decides, apart from how it prints it. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { energyLead, familiesOf } from "../src/blocks/energy-lead.js";
import { type ChargingFacts, chargingHeading, fuelHeading, leftOut } from "../src/blocks/heads.js";
import type { Whereabouts } from "../src/blocks/whereabouts.js";
import { nearShown } from "../src/features/charging/near.js";
import { offerSentences } from "../src/features/charging/offer.js";
import { currentOf, maxPowerOf, plugsOf, type Site, siteOf, tallyOf } from "../src/features/charging/site.js";
import { chargingAvailabilityHtml } from "../src/features/charging/status.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { snapshotOf } from "./api-mock.js";

const answer = snapshotOf<{ data: Record<string, unknown>; meta: BlockRead["meta"] }>("getChargingSite")!;
const point = (state: string | null, kw: number | null, plug = "CCS2") => ({ maxPowerKw: kw, connectors: [{ type: plug }], availability: state === null ? null : { state, observedAt: "2026-12-01T10:00:00Z" } });
const site = (...chargePoints: ReturnType<typeof point>[]): Site => siteOf({ ...answer.data, chargePoints })!;
const now = new Date("2026-12-01T10:05:00Z");

describe("the points of a site", () => {
  it("the highest stated power, null for none; each plug once", () => {
    expect(maxPowerOf(site(point(null, 22), point(null, 150), point(null, 0)))).toBe(150);
    expect(maxPowerOf(site(point(null, null), point(null, 0)))).toBeNull();
    expect(plugsOf(site(point(null, 22, "Typ 2"), point(null, 50), point(null, 50)))).toEqual(["type2", "ccs2"]);
  });

  it("only a state a feed reports now is current: a stale or an unknown one is never free", () => {
    expect(currentOf(tallyOf(site(point("available", 50), point("reserved", 50), point("out_of_order", 50), point("stale", 50), point("neu", 50), point(null, 50)).points))).toBe(3);
    expect(chargingAvailabilityHtml("de", site(point("stale", 50)).points, now)).toContain("pcard__live--stale");
    expect(chargingAvailabilityHtml("de", site(point(null, 50)).points, now)).toContain("pcard__live--unknown");
    expect(chargingAvailabilityHtml("de", site(point("out_of_order", 50), point("occupied", 50)).points, now)).toContain("belegt");
  });
});

describe("the lead of a charging site's and of a fuel station's page", () => {
  const nowhere = { town: null, land: null, exit: null };
  const lead = (o: Partial<Parameters<typeof energyLead>[1]>, w: Whereabouts = nowhere): string => energyLead("de", { offer: [], wholeDay: false, address: [], ...o }, w);
  const say = (html: string): string => html.replace(/<[^>]*>/gu, "");

  it("says only what is known: nothing of a site nothing is known of", () => {
    expect(lead({})).toBe("");
    expect(say(lead({ wholeDay: true, address: ["Domplatz 1"] }))).toBe("Rund um die Uhr geöffnet. Adresse: Domplatz 1.");
  });

  it("counts the points of each power apart, the strongest first; of many powers only all points and the highest", () => {
    const offer = (...kws: (number | null)[]): string[] => offerSentences("de", site(...kws.map((kw) => point(null, kw))).points).map(say);
    expect(offer(22, 300, 300, 22)).toEqual(["2 Ladepunkte (bis 300 kW) und 2 Ladepunkte (bis 22 kW).", "Stecker: CCS2."]);
    expect(offer(null)).toEqual(["1 Ladepunkt.", "Stecker: CCS2."]);
    expect(offer(11, 22, 50, 150, 400)[0]).toBe("5 Ladepunkte (bis 400 kW).");
    expect(offerSentences("de", [])).toEqual([]);
  });

  it("a place links its page and names the source it is credited to; a town it does not lie in is the nearest; a Land of no known key is left out", () => {
    const w: Whereabouts = { town: { name: "Köln", slug: "koeln", family: "bkg_gvisys", inside: true }, land: { code: "05", family: "bkg_vg250" }, exit: null };
    expect(familiesOf(w)).toEqual(["bkg_gvisys", "bkg_vg250", null]);
    expect(lead({}, w)).toContain('Lage: <a href="/de/place/koeln" translate="no">Köln</a>, <a href="/de/state/nordrhein-westfalen" translate="no">Nordrhein-Westfalen</a>.');
    expect(say(lead({}, { ...w, town: { ...w.town!, inside: false } }))).toBe("Nächster Ort: Köln, Nordrhein-Westfalen.");
    expect(lead({}, { ...nowhere, land: { code: "99", family: "x" } })).toBe("");
  });
});

describe("the heading of a charging site's and of a fuel station's page", () => {
  const facts = (o: Partial<ChargingFacts> = {}): ChargingFacts => ({ kw: "300 kW", fast: true, plugs: [], points: true, ...o });
  const who = { who: "TankE GmbH", own: null, street: "Ludwigstr. 6", postcode: "50667", town: "Köln" };

  it("names the operator with the word people type for what the site is, then the town and the street", () => {
    expect(chargingHeading("de", who, facts())).toEqual({ object: "TankE GmbH Schnellladestation", name: "TankE GmbH", where: "Köln, Ludwigstr. 6" });
    expect(chargingHeading("de", who, facts({ large: true })).object).toBe("TankE GmbH Ladepark");
    expect(chargingHeading("de", who, facts({ fast: false, large: true })).object).toBe("TankE GmbH Ladestation");
    expect(fuelHeading("de", { ...who, who: "ARAL" })).toEqual({ object: "ARAL Tankstelle", name: "ARAL", where: "Köln, Ludwigstr. 6" });
    // an own name that says it is the object, never the noun twice
    expect(chargingHeading("de", { ...who, own: "Ladepark Rathaus" }, facts())).toEqual({ object: "Ladepark Rathaus", name: "Ladepark Rathaus", where: "TankE GmbH, Köln" });
    // a town the own name says already is not said again
    for (const own of ["Supercharger Köln-Süd", "SUPERCHARGER KÖLN-SÜD"]) expect(chargingHeading("de", { ...who, own }, facts()).where).toBe(own);
    // nor one the operator's name holds
    expect(chargingHeading("de", { ...who, who: "Stadtwerke Köln" }, facts()).where).toBe("Ludwigstr. 6");
  });

  it("holds as much as two lines of a phone do, and no character more", () => {
    // 26 characters large and 28 small are the most; with one more of either the street gives way
    const name = `Tankstelle ${"N".repeat(15)}`;
    const at = (more: number) => fuelHeading("de", { ...who, who: name, town: "Köln", street: "S".repeat(22 + more) }).where;
    expect([name.length, at(0), at(1)]).toEqual([26, `Köln, ${"S".repeat(22)}`, "Köln"]);
  });

  it("its parts without the blanks around them", () => {
    expect(chargingHeading("de", { ...who, town: " Köln ", street: "Ludwigstr. 6 " }, facts()).where).toBe("Köln, Ludwigstr. 6");
    expect(leftOut({ object: "TankE Ladestation", name: "TankE", where: null }, [" TankE ", "EnBW"])).toEqual(["EnBW"]);
  });

  it("a name it has no room for is said before the address", () => {
    const h = chargingHeading("de", { ...who, who: "EnBW mobility+ AG & Co. KG", own: "Schnellladepark Köln-Marsdorf" }, facts());
    expect(h).toEqual({ object: "Schnellladepark Köln-Marsdorf", name: "Schnellladepark Köln-Marsdorf", where: null });
    expect(leftOut(h, ["EnBW mobility+ AG & Co. KG", "Schnellladepark Köln-Marsdorf", null])).toEqual(["EnBW mobility+ AG & Co. KG"]);
    expect(energyLead("de", { offer: [], wholeDay: false, address: ["EnBW", null, "Weg 1, Köln"] }, { town: null, land: null, exit: null })).toContain(">EnBW, Weg 1, Köln<");
  });

  it("in every language: its own noun, no German one but where the language has the same word, and never more than two lines of a phone hold", () => {
    const long = { ...who, who: "Stadtwerke Musterstadt Energie- und Wasserversorgung GmbH", street: "Alte Heidelberger Landstraße 112a", town: "Frankfurt am Main" };
    for (const lang of LIVE_LANGS) {
      for (const f of [facts(), facts({ large: true }), facts({ fast: false })]) {
        const h = chargingHeading(lang, who, f);
        // beside the noun, or after it where both do not fit
        expect(h.name ?? h.where, lang).toMatch(/^TankE GmbH/u);
        expect(h.object.replace(h.name ?? "", "").trim(), lang).not.toBe("");
        if (!["de", "da"].includes(lang)) expect(h.object, lang).not.toMatch(/lade(?:station|park)/iu);
        const l = chargingHeading(lang, long, f);
        expect(l.object.length / 27 + (l.where ?? "").length / 38, `${lang}: ${l.object} ${l.where ?? ""}`).toBeLessThanOrEqual(1.8);
        expect(l.where, lang).toContain("Frankfurt am Main");
        expect([l.name ?? "", l.where, ...leftOut(l, [long.who])].join(" "), lang).toContain(long.who);
      }
    }
  });
});

it("a site nearby is listed only with its source's credit in the answer", () => {
  const near = (n: number, sourceFamily: string) => ({ id: `n${String(n)}`, slug: `n-${String(n)}`, name: `N${String(n)}`, distanceM: n, sourceFamily });
  const credited = answer.meta.attribution[0]!.family;
  const r = { data: [near(300, credited), near(100, "nobody_credited"), near(200, credited)], meta: answer.meta, heldMs: 0, stale: false } as unknown as BlockRead;
  expect(nearShown(r, site(point(null, 50))).map((n) => n.metres)).toEqual([200, 300]);
  expect(nearShown(null, site(point(null, 50)))).toEqual([]);
});
