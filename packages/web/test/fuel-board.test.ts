/**
 * The fuel board from viafrei-api (`features/fuel-board/`): the answer's shape is checked before anything of it is
 * shown, no price stands without the Tankerkönig line and the MTS-K note, the BKG line keeps its prescribed links, a town
 * is linked only by the page the answer names, and the board is held only as the API's answer says (under no-store,
 * read on every view and never kept by the site).
 * FIXTURE: `fixtures/fuel-board.json` (its `_about`), each case with its one SYNTHETIC change named.
 */
import { all, first, text, type El } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { cacheClassOf, createApiCache, NEVER_CACHED } from "../src/api/cache.js";
import { fuelBoardOf } from "../src/features/fuel-board/answer.js";
import { fuelBoardFromApi } from "../src/features/fuel-board/read.js";
import { FUEL_BOARD_PATH, FUEL_STALE_AFTER_S } from "../src/features/fuel-board/rules.js";
import { renderFuelBoardTile } from "../src/features/fuel-board/tile.js";
import { priceText } from "../src/features/fuel-board/words.js";
import { MTSK_NOTE, TANKERKOENIG_CREDIT } from "../src/blocks/place-fuel.js";
import { SETTINGS } from "../src/lib/settings.js";
import { API_BASE, createApiMock, type MockReply } from "./api-mock.js";
import { board, FIXTURE } from "./fuel-board-report.js";

/** The element at `sel`, or a failure naming it. */
const one = (h: string | El, sel: string): El => {
  const e = first(h, sel);
  if (e === null) throw new Error(`no ${sel}`);
  return e;
};
/** The link whose text is `t`: its href and rel. */
const linkOf = (h: string, t: string): { href: string | undefined; rel: string | undefined } => {
  const a = all(h, "a").find((x) => text(x) === t);
  if (a === undefined) throw new Error(`no link "${t}"`);
  return { href: a.attrs["href"], rel: a.attrs["rel"] };
};
/** An element's children that are elements, and whether text stands before the first of them. */
const kids = (e: El): El[] => e.children.filter((c): c is El => "tag" in c);
const leadsWithElement = (e: El): boolean => "tag" in (e.children[0] ?? { text: "" });

/** A price seen a minute before the answer was made. */
const FIXTURE_AT = new Date(Date.parse(board().meta.generatedAt) - 60_000).toISOString();

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- a fixture changed in place
const changed = (change: (e: Json) => void): Json => {
  const e = structuredClone(FIXTURE) as Json;
  change(e);
  return e;
};
/** The tile's credit paragraphs, as written (none nests a paragraph). */
const creditsOf = (html: string): string[] => html.match(/<p class="credit[^"]*" lang="de"[^>]*>.*?<\/p>/gu) ?? [];
/** The opening tag of each listed station. */
const stationTags = (html: string): string[] => html.match(/<li class="fuel-board__station[^"]*">/gu) ?? [];
/** The text of the first element the selector finds, "" when none. */
const textAt = (html: string, selector: string): string => {
  const e = first(html, selector);
  return e === null ? "" : text(e);
};
const tile = (e: Json = FIXTURE, lang: "de" | "en" | "fr" = "de"): string => {
  const b = fuelBoardOf(e);
  if (b === null) throw new Error("the board does not hold");
  return renderFuelBoardTile(lang, b) ?? "";
};

describe("the answer's shape", () => {
  it("the fixture holds: sixteen Länder, the summary, both credits", () => {
    const b = board();
    expect(b.lands).toHaveLength(16);
    expect(b.summary?.grades.map((g) => g.grade)).toEqual(["e5", "e10", "diesel"]);
    expect(b.meta.attribution.map((a) => a.family)).toEqual(["tankerkoenig", "bkg_gvisys"]);
  });

  const BROKEN: readonly (readonly [string, (e: Json) => void])[] = [
    ["not an object", (e) => Object.assign(e, { data: [] })],
    ["no meta", (e) => delete e["meta"]],
    ["no structured credits (the board before them)", (e) => delete e["meta"].credits],
    ["credits as plain lines", (e) => (e["meta"].credits = [TANKERKOENIG_CREDIT, "BKG"])],
    ["a credit without its family", (e) => delete e["meta"].credits[0].family],
    ["structured lines in meta.attribution", (e) => (e["meta"].attribution = e["meta"].credits)],
    ["meta.attribution missing", (e) => delete e["meta"].attribution],
    ["the note as a list", (e) => (e["meta"].notes.purpose = [MTSK_NOTE])],
    ["no notes", (e) => delete e["meta"].notes],
    ["no instant the answer was made", (e) => delete e["meta"].generatedAt],
    ["a grade without its label", (e) => delete e["data"].summary.grades[0].label],
    ["a grade without its unit", (e) => delete e["data"].summary.grades[0].unit],
    ["a newest price that is no instant", (e) => (e["data"].summary.grades[0].newestPriceAt = "gestern")],
    ["a cheapest station's street as a number", (e) => (e["data"].summary.grades[0].cheapest.street = 7)],
    ["no sample count", (e) => (e["data"].summary.sampleStations = null)],
    ["a sample's start without its end", (e) => (e["data"].summary.sampleTo = null)],
    ["no lands", (e) => delete e["data"].lands],
    ["a negative unplaced count", (e) => (e["data"].unplacedCount = -1)],
    ["a fractional window", (e) => (e["data"].windowSeconds = 1.5)],
    ["no held window", (e) => delete e["data"].heldSeconds],
    ["a Land without its English name", (e) => delete e["data"].lands[0].nameEn],
    ["a Land with a fractional count", (e) => (e["data"].lands[0].heldCount = 0.5)],
    ["a Land with four stations", (e) => e["data"].lands[0].stations.push(e["data"].lands[0].stations[0])],
    ["a station that is not an object", (e) => (e["data"].lands[0].stations[0] = "x")],
    ["a station with a numeric name", (e) => (e["data"].lands[0].stations[0].name = 7)],
    ["a station without its house number", (e) => delete e["data"].lands[0].stations[0].houseNo],
    ["a price as a number", (e) => (e["data"].lands[0].stations[0].prices.e10 = 1.739)],
    ["a price with four decimals", (e) => (e["data"].lands[0].stations[0].prices.e10 = "1.7391")],
    ["a grade missing from the prices", (e) => delete e["data"].lands[0].stations[0].prices.diesel],
    ["no prices", (e) => delete e["data"].lands[0].stations[0].prices],
    ["an observation that is no instant", (e) => (e["data"].lands[0].stations[0].observedAt = "gestern")],
    ["current as a word", (e) => (e["data"].lands[0].stations[0].current = "true")],
    ["a town without its key", (e) => delete e["data"].lands[0].stations[0].town.ags],
    ["a town without its name", (e) => delete e["data"].lands[0].stations[0].town.name],
    ["a summary without its qualifier", (e) => delete e["data"].summary.qualifier],
    ["a summary with a negative sample", (e) => (e["data"].summary.sampleStations = -1)],
    ["a summary without its window", (e) => delete e["data"].summary.windowSeconds],
    ["a summary whose grades are no list", (e) => (e["data"].summary.grades = {})],
    ["a summary grade the board does not know", (e) => (e["data"].summary.grades[0].grade = "lpg")],
    ["a summary grade that is no object", (e) => (e["data"].summary.grades[0] = "e5")],
    ["a median as a number", (e) => (e["data"].summary.grades[1].median = 1.749)],
    ["a cheapest price as a number", (e) => (e["data"].summary.grades[1].cheapest.price = 1.729)],
    ["a cheapest price with words", (e) => (e["data"].summary.grades[1].cheapest.price = "1,729")],
    ["a cheapest price without its station's name", (e) => delete e["data"].summary.grades[1].cheapest.stationName],
    ["a cheapest price without its Land", (e) => delete e["data"].summary.grades[1].cheapest.land],
    ["a cheapest price without its time", (e) => (e["data"].summary.grades[1].cheapest.observedAt = null)],
    ["a cheapest price whose town has no name", (e) => (e["data"].summary.grades[1].cheapest.town = { ags: "05000004" })],
    ["a cheapest price that is no object", (e) => (e["data"].summary.grades[1].cheapest = "1.729")],
  ];
  for (const [what, change] of BROKEN) {
    it(`${what}: nothing of it is shown`, () => {
      expect(fuelBoardOf(changed(change))).toBeNull();
    });
  }

  it("no summary (an answer before it, or null) is the board alone; a town slug that is no place slug is no link", () => {
    expect(fuelBoardOf(changed((e) => delete e["data"].summary))?.summary).toBeNull();
    expect(fuelBoardOf(changed((e) => (e["data"].summary = null)))?.summary).toBeNull();
    const odd = fuelBoardOf(changed((e) => (e["data"].lands[0].stations[0].town.slug = "05000001")));
    expect(odd?.lands[0]?.stations[0]?.town?.slug).toBeNull();
    const none = fuelBoardOf(changed((e) => (e["data"].lands[0].stations[0].town = null)));
    expect(none?.lands[0]?.stations[0]?.town).toBeNull();
    const absent = fuelBoardOf(changed((e) => delete e["data"].lands[0].stations[0].town.slug));
    expect(absent?.lands[0]?.stations[0]?.town?.slug).toBeNull();
  });
});

describe("no price without its line and note", () => {
  it("the prices' line, linked, with the MTS-K note in the same element; then the BKG line with its prescribed links", () => {
    const credits = creditsOf(tile());
    expect(credits).toHaveLength(2);
    const [prices, bkg] = credits as [string, string];
    expect(prices).toMatch(/^<p class="credit credit--fuel" lang="de" data-lang="de" data-lic="[^"]*MTS-K[^"]*">/u);
    expect(linkOf(prices, TANKERKOENIG_CREDIT)).toEqual({ href: "https://creativecommons.tankerkoenig.de", rel: "license noopener noreferrer" });
    // the note in the same element as the line
    expect(text(one(prices, ".credit__note"))).toBe(MTSK_NOTE);
    expect(prices).toContain('href="https://creativecommons.org/licenses/by/4.0/"');
    expect(linkOf(bkg, "BKG")).toEqual({ href: "https://www.bkg.bund.de", rel: "license noopener noreferrer" });
    expect(linkOf(bkg, "dl-de/by-2-0")).toEqual({ href: "https://www.govdata.de/dl-de/by-2-0", rel: "license noopener noreferrer" });
    expect(bkg).not.toContain("credit__licence");
  });

  it("an answer that splits its notes has each in its own source's line, one of no source in the prices'", () => {
    const b = board();
    const bkg = { condition: ["SYNTHETIC: a note of the BKG"], purpose: [] };
    const meta = { ...b.meta, notes: { condition: [...bkg.condition, "SYNTHETIC: a caveat"], purpose: [MTSK_NOTE] }, notesByFamily: { tankerkoenig: { condition: [], purpose: [MTSK_NOTE] }, bkg_gvisys: bkg } };
    expect(creditsOf(renderFuelBoardTile("de", { ...b, meta }) ?? "").map((c) => all(c, ".credit__note").map(text))).toEqual([[MTSK_NOTE, "SYNTHETIC: a caveat"], bkg.condition]);
  });

  const WITHOUT: readonly (readonly [string, (e: Json) => void])[] = [
    ["no Tankerkönig line", (e) => (e["meta"].credits = e["meta"].credits.filter((a: Json) => a["family"] !== "tankerkoenig"))],
    ["another Tankerkönig text", (e) => (e["meta"].credits[0].text = "Tankerkönig")],
    ["another Tankerkönig link", (e) => (e["meta"].credits[0].sourceUrl = "https://example.org")],
    ["no MTS-K note", (e) => (e["meta"].notes.purpose = "")],
    ["another note", (e) => (e["meta"].notes.purpose = "Nur zur Information.")],
  ];
  for (const [what, change] of WITHOUT) {
    it(`${what}: no tile`, () => {
      const b = fuelBoardOf(changed(change));
      expect(b).not.toBeNull();
      expect(renderFuelBoardTile("de", b!)).toBeNull();
    });
  }

  it("the credits come from meta.credits, the plain lines are not printed twice; a split of notes the board does not send is not read", () => {
    const html = tile(changed((e) => (e["meta"].notesByFamily = { tankerkoenig: { condition: [], purpose: [] } })));
    expect(text(one(creditsOf(html)[0] ?? "", ".credit__note"))).toBe(MTSK_NOTE);
    expect(html.split(TANKERKOENIG_CREDIT)).toHaveLength(2);
  });

  it("a BKG line whose text is not the register's is linked as any line, with its licence text", () => {
    const html = tile(changed((e) => (e["meta"].credits[1].text = "Verwaltungseinheiten: © BKG, dl-de/by-2-0")));
    const bkg = creditsOf(html)[1] ?? "";
    expect(linkOf(bkg, "Verwaltungseinheiten: © BKG, dl-de/by-2-0")).toEqual({ href: "https://gdz.bkg.bund.de/index.php/default/open-data/geographische-namen-1-250-000-gn250.html", rel: "license noopener noreferrer" });
    expect(one(bkg, ".credit__licence").attrs["href"]).toBe("https://www.govdata.de/dl-de/by-2-0");
  });

  it("a line without an https link is text; a licence without one has no licence link", () => {
    const html = tile(changed((e) => Object.assign(e["meta"].credits[1], { text: "BKG", sourceUrl: "http://x", licenceUrl: "" })));
    expect(creditsOf(html)[1]).toBe('<p class="credit" lang="de" data-lang="de" data-lic="dl-de/by-2-0">BKG</p>');
  });

  it("no BKG line: no board and no BKG credit, the summary stays", () => {
    const html = tile(changed((e) => (e["meta"].credits = e["meta"].credits.filter((a: Json) => a["family"] !== "bkg_gvisys"))));
    expect(first(html, ".fuel-board")).toBeNull();
    expect(creditsOf(html)).toHaveLength(1);
    expect(all(html, ".fuel__row").length).toBeGreaterThan(0);
  });
});

describe("the tile", () => {
  it("the clarity marker, the state from the summary, its rows in the board's grade order", () => {
    const html = tile();
    expect(html).toMatch(/^<section class="tile is-ok vf-noclarity" id="tile-fuel"/u);
    expect(all(html, ".fuel__grade").map(text)).toEqual(["Diesel", "Super E10", "Super E5"]);
    expect(textAt(html, ".fuel__price")).toBe("1,649 €/l");
    expect(all(html, ".fuel__median").map(text)).toEqual(["Median 1,669 €/l", "Median 1,749 €/l"]);
  });

  it("a station's name links its town's page at the fuel card, the town its page; without the page both are text", () => {
    const html = tile();
    const name = one(html, ".fuel-board__where-name");
    expect(kids(name).map((a) => [a.tag, a.attrs["href"], text(a)])).toEqual([["a", "/de/place/beispielstadt-1#pcard-fuel", "Beispiel-Tankstelle 1"]]);
    expect(html).toContain('50000 <a href="/de/place/beispielstadt-1">Beispielstadt 1</a>');
    const plain = tile(changed((e) => (e["data"].lands[0].stations[0].town.slug = null)));
    const bare = one(plain, ".fuel-board__where-name");
    expect([kids(bare), text(bare)]).toEqual([[], "Beispiel-Tankstelle 1"]);
    expect(plain).toContain("Beispielweg 1 1, 50000 Beispielstadt 1</span>");
  });

  it("the address's city links the station's town page, as the digest's; no city is no link; one with neither name nor address is left out", () => {
    const html = tile(changed((e) => Object.assign(e["data"].lands[0].stations[0], { city: "Anderswo" })));
    expect(html).toContain('Beispielweg 1 1, 50000 <a href="/de/place/beispielstadt-1">Anderswo</a></span>');
    const noCity = tile(changed((e) => Object.assign(e["data"].lands[0].stations[0], { city: null })));
    const address = one(noCity, ".fuel-board__where-address");
    expect([kids(address), text(address)]).toEqual([[], "Beispielweg 1 1, 50000"]);
    const empty = tile(changed((e) => Object.assign(e["data"].lands[0].stations[0], { brand: null, name: null, street: null, houseNo: null, postcode: null, city: null })));
    // the station's first element is its prices: no name or address before them
    expect(kids(one(empty, "li.fuel-board__station")).map((x) => x.attrs["class"])[0]).toBe("fuel-board__prices");
  });

  it("a brand the name does not start with stands before it", () => {
    const html = tile(changed((e) => Object.assign(e["data"].lands[0].stations[0], { brand: "ARAL", name: "Musterstation" })));
    expect(html).toContain('#pcard-fuel">ARAL Musterstation</a></span>');
  });

  it("a station with an address and no name: the address alone, no separator before it", () => {
    const html = tile(changed((e) => Object.assign(e["data"].lands[0].stations[0], { brand: null, name: null })));
    const where = one(html, ".fuel-board__where");
    expect(where.attrs["translate"]).toBe("no");
    expect(leadsWithElement(where)).toBe(true);
    expect(kids(where).map((x) => x.attrs["class"])).toEqual(["fuel-board__where-address"]);
    expect(text(where)).toMatch(/^Beispielweg 1 1/u);
  });

  it("a cheapest price without its station's words: the time alone, no separator before it", () => {
    const html = tile(changed((e) => Object.assign(e["data"].summary.grades[1].cheapest, { stationName: null, brand: null, street: null, houseNo: null, postcode: null, city: null, town: null })));
    const where = all(html, "p.fuel__where")[1];
    expect(where !== undefined && leadsWithElement(where) && kids(where)[0]?.attrs["class"] === "fuel__seen").toBe(true);
  });

  it("the cheapest price's station with its address, as the tile names it: name · street, postcode town", () => {
    const where = all(tile(), "p.fuel__where").map(text);
    expect(where[0]).toMatch(/^Beispiel-Tankstelle 4 · \S.*, \d{5} \S/u);
    const moved = tile(changed((e) => Object.assign(e["data"].summary.grades[1].cheapest, { street: "Anderweg", houseNo: "9" })));
    expect(all(moved, "p.fuel__where").map(text)[1]).toContain("Anderweg 9");
    const town = tile(changed((e) => (e["data"].summary.grades[1].cheapest.city = "Anderstadt")));
    expect(all(town, "p.fuel__where").map(text)[1]).toContain("Anderstadt");
  });

  it("each grade by the register's label on the German page and its unit, the page's own words elsewhere", () => {
    const de = tile(changed((e) => (e["data"].summary.grades[1].label = "Super E10 (Testname)")));
    expect(all(de, ".fuel__grade").map(text)).toContain("Super E10 (Testname)");
    const kg = tile(changed((e) => (e["data"].summary.grades[1].unit = "EUR/kg")));
    expect(all(kg, ".fuel__price").map(text)[1]).toMatch(/€\/kg$/u);
    // the median of the grade in its unit too
    expect(kg.match(/€\/kg/gu)).toHaveLength(2);
    expect(all(tile(changed((e) => (e["data"].summary.grades[1].label = "Super E10 (Testname)")), "en"), ".fuel__grade").map(text)).not.toContain("Super E10 (Testname)");
  });

  it("a grade with no cheapest price is stale by its newest price held; none held is stale", () => {
    const only = (newestPriceAt: string | null) =>
      tile(changed((e) => {
        e["data"].summary.grades = [{ ...e["data"].summary.grades[1], cheapest: null, newestPriceAt }];
      }));
    expect(only(FIXTURE_AT)).toMatch(/class="tile is-ok/u);
    expect(only("2026-11-30T10:00:00Z")).toMatch(/class="tile is-stale/u);
    expect(only(null)).toMatch(/class="tile is-stale/u);
  });

  it("a sample without its instants: its count alone, no window; both instants or neither, else the answer does not hold", () => {
    const none = tile(changed((e) => Object.assign(e["data"].summary, { sampleFrom: null, sampleTo: null })));
    expect(all(none, "p.tile__sub").map(text)[0]).toBe("44 Tankstellen");
    for (const k of ["sampleFrom", "sampleTo"]) expect(fuelBoardOf(changed((e) => (e["data"].summary[k] = null)))).toBeNull();
    expect(fuelBoardOf(changed((e) => (e["data"].summary.sampleFrom = "gestern")))).toBeNull();
  });

  it("the brand is left out when the name starts with it; a brand alone names the station", () => {
    const named = tile(changed((e) => Object.assign(e["data"].lands[0].stations[0], { name: "beispiel Nord" })));
    expect(named).toContain(">beispiel Nord</a>");
    const brand = tile(changed((e) => Object.assign(e["data"].lands[0].stations[0], { name: "  " })));
    expect(brand).toContain('#pcard-fuel">Beispiel</a>');
  });

  it("older rows are dated as older: not current, or current and past the stale time", () => {
    const html = tile();
    expect(stationTags(html).map((li) => li.includes("fuel-board__station--older"))).toEqual([false, false, true, false, true, true]);
    const late = new Date(Date.parse(board().meta.generatedAt) - (FUEL_STALE_AFTER_S + 1) * 1000).toISOString();
    const edge = new Date(Date.parse(board().meta.generatedAt) - FUEL_STALE_AFTER_S * 1000).toISOString();
    expect(stationTags(tile(changed((e) => (e["data"].lands[0].stations[0].observedAt = late))))[0]).toContain("--older");
    expect(stationTags(tile(changed((e) => (e["data"].lands[0].stations[0].observedAt = edge))))[0]).not.toContain("--older");
  });

  it("the pill names the newest observation; under 45 s it is just now", () => {
    expect(textAt(tile(), ".age__time")).toBe("· vor 25 min");
    const now = board().meta.generatedAt;
    const fresh = tile(changed((e) => (e["data"].summary.grades[1].cheapest.observedAt = new Date(Date.parse(now) - 44_000).toISOString())));
    expect(textAt(fresh, ".age__time")).toBe("· gerade eben");
    const at45 = tile(changed((e) => (e["data"].summary.grades[1].cheapest.observedAt = new Date(Date.parse(now) - 45_000).toISOString())));
    expect(textAt(at45, ".age__time")).toBe("· vor 45 s");
  });

  it("the sample with its window: from the sample's first instant to the newest price the summary shows", () => {
    const sub = all(tile(), "p.tile__sub").map(text);
    expect(sub[0]).toBe("44 Tankstellen · Stand 19:20 · beobachtet seit 19:14");
    // a sample ending before the newest price shown: the Stand is that price's
    const early = tile(changed((e) => (e["data"].summary.sampleTo = "2026-12-01T18:00:00Z")));
    expect(all(early, "p.tile__sub").map(text)[0]).toBe("44 Tankstellen · Stand 19:20 · beobachtet seit 19:14");
    const days = tile(changed((e) => (e["data"].summary.sampleFrom = "2026-11-29T18:44:00Z")));
    expect(all(days, "p.tile__sub").map(text)[0]).toMatch(/^44 Tankstellen · Stand 1\. Dez\., 19:20 · beobachtet seit 29\. Nov\., 19:44$/u);
  });

  it("the board's counts, its Länder, its unplaced line and its note", () => {
    const html = tile(undefined, "en");
    expect(textAt(html, ".fuel-board__summary")).toContain("44");
    expect(all(html, ".fuel-board__land-name").map(text)).toContain("North Rhine-Westphalia");
    expect(all(tile(undefined, "fr"), ".fuel-board__land-name").map(text)).toContain("Rhénanie-du-Nord-Westphalie");
    expect(html).toContain("fuel-board__unplaced");
    expect(textAt(html, ".fuel-board__note")).toContain(" 3 ");
    expect(all(html, "li.fuel-board__land--none")).toHaveLength(13);
  });

  it("a price is the published digits with the page's decimal mark", () => {
    expect(priceText("de", "1.739")).toBe("1,739");
    expect(priceText("en", "1.739")).toBe("1.739");
    expect(priceText("fr", "1.7")).toBe("1,7");
  });
});

describe("held only as its answer says; under no-store read on every view, never kept", () => {
  it("the board is held only as its answer says (owner 2026-12-11, FB8 amended): no longer a never-kept path", () => {
    expect(NEVER_CACHED.has(FUEL_BOARD_PATH)).toBe(false);
    expect(cacheClassOf(FUEL_BOARD_PATH)).toBe("answer");
  });

  it("the stale time is the setting, today's 3600 s", () => {
    expect(FUEL_STALE_AFTER_S).toBe(SETTINGS.fuelStaleAfterS);
    expect(FUEL_STALE_AFTER_S).toBe(3600);
  });

  const reading = (reply: () => MockReply) => {
    const m = createApiMock({ respond: { getFuelBoard: reply } });
    return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
  };

  it("no-store: two views, two reads; the board takes no parameter, the language is the site's own words", async () => {
    const { m, cache } = reading(() => ({ status: 200, body: FIXTURE, headers: { "cache-control": "private, no-store" } }));
    const one = await fuelBoardFromApi(cache, "de", { timeoutMs: 1000 });
    const two = await fuelBoardFromApi(cache, "fr", { timeoutMs: 1000 });
    expect(one).toContain('id="tile-fuel"');
    expect(two).toContain("Rhénanie-du-Nord-Westphalie");
    expect(m.calls.map((c) => [c.operationId, c.url.searchParams.get("lang")])).toEqual([
      ["getFuelBoard", null],
      ["getFuelBoard", null],
    ]);
    m.assertClean();
  });

  it("an API that does not answer, or answers a broken board: nothing", async () => {
    expect(await fuelBoardFromApi(reading(() => ({ status: 503, body: { type: "about:blank", title: "Service Unavailable", status: 503 } })).cache, "de")).toBeNull();
    expect(await fuelBoardFromApi(reading(() => ({ status: 200, body: { data: {}, meta: {} } })).cache, "de")).toBeNull();
  });
});
