/**
 * One charging site's page from viafrei-api (viafrei-web#13): `getChargingSite` by the
 * page's slug (the proposed `getChargingSite.chargingId`), `describeLocation` at its point, `listChargingOptions`
 * around it, the place cards of its point. The answers are the RECORDED ones (TankE's Ludwigstr. 6 in Köln, its two
 * 22 kW points stale; the location read at the Dom, 400 m away; the twenty sites around it), with the proposed
 * fields a test adds said SYNTHETIC where they are set: the slugs, the address, the plugs, the Gemeinde's slug and
 * the junction's register number. Every outcome: the page, the 404 (once the API takes slugs; a 503 while proposed), the move for an answer under another slug, the 503, a site with a live state, one
 * whose operator publishes none, the parts around it failing; the words in all 22 languages; no fuel anywhere.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text, type El } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { fitHeading, placeHeading, streetLine } from "../src/features/charging/address.js";
import { renderChargingPage } from "../src/features/charging/page.js";
import { connectorsOf } from "../src/features/charging/plugs.js";
import { readChargingPage } from "../src/features/charging/read.js";
import { ENERGY_ALTERNATIVES_SHOWN, ENERGY_POINTS_SHOWN } from "../src/features/charging/rules.js";
import { siteOf } from "../src/features/charging/site.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { resolveChargingPageFromApi } from "../src/features/charging/resolve.js";
import { energyHeadOf } from "../src/lib/energy-page.js";
import { type Lang, LIVE_LANGS as LANGS } from "../src/site/pages.js";
import { API_BASE, createApiMock, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Env = { data: Record<string, unknown> & { chargePoints?: Record<string, unknown>[] }; meta: Record<string, unknown> & { generatedAt: string; attribution: { family: string }[] } };
const snap = <T = Env>(id: string): T => {
  const s = snapshotOf<T>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const SLUG = "tanke-koeln-ludwigstr-6-qwertzuiop";
const NOW = new Date(snap("getChargingSite").meta.generatedAt); // 2026-12-01T18:45:23Z
/** Every Tankerkönig marker a page could carry: the name, the domain, the credit, and the price card's own classes. */
const FUEL = /tankerk(?:ö|oe)nig|MTS-K|creativecommons\.tankerkoenig|fuel-price|fuelst__brand|place-fuel--|\be10\b|diesel|super e5/iu;

/** The recorded site with the proposed fields (SYNTHETIC: its slug, the operator's address, the plugs of its points). */
const siteAnswer = (o: { slug?: string | null; states?: (string | null)[] } = {}): Env => {
  const s = snap("getChargingSite");
  s.data["slug"] = o.slug === undefined ? SLUG : o.slug;
  s.data["address"] = { street: "Ludwigstr.", number: "6", postcode: "50667", city: "Köln" };
  s.data.chargePoints = (s.data.chargePoints ?? []).map((p, i) => {
    const st = o.states?.[i];
    return { ...p, connectors: [{ type: "Typ 2", powerKw: 22, count: 1 }], ...(st === undefined ? {} : { availability: st === null ? null : { state: st, observedAt: "2026-12-01T18:40:00Z" } }) };
  });
  return s;
};
/** The recorded location (read at the Dom) with the proposed Gemeinde slug and the junction as the register names it (SYNTHETIC). */
const locationAnswer = (): Env => {
  const s = snap("describeLocation");
  s.data["gemeinde"] = { ...(s.data["gemeinde"] as object), slug: "koeln" };
  s.data["junction"] = { ...(s.data["junction"] as object), name: "Köln-Ehrenfeld", number: "30", sourceFamily: "bast_lcl" };
  return s;
};
/** The recorded sites around, two with a page (SYNTHETIC slugs and streets), the site itself among them. */
const nearAnswer = (): Env => {
  const s = snap("listChargingOptions");
  const rows = s.data as unknown as Record<string, unknown>[];
  rows[0] = { ...rows[0], slug: SLUG };
  // a site key's answer sets the slug where the site has a page; a row without one answers null
  rows[1] = { ...rows[1], slug: null };
  rows[2] = { ...rows[2], slug: "rheinenergie-koeln-komoedienstr-asdfghjkla", address: { street: "Komödienstr.", number: "1", postcode: "50667", city: "Köln" } };
  rows[3] = { ...rows[3], slug: "tanke-koeln-gereonstr-yxcvbnmlkj" };
  return s;
};
const ok = (body: unknown): MockReply => ({ status: 200, body });

type Respond = Partial<Record<"getChargingSite" | "describeLocation" | "listChargingOptions", (url: URL) => MockReply>>;
let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const apiOf = (r: Respond = {}) => {
  const m = createApiMock({ respond: { getChargingSite: () => ok(siteAnswer()), describeLocation: () => ok(locationAnswer()), listChargingOptions: () => ok(nearAnswer()), ...r } });
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
};
const page = async (lang: Lang, r: Respond = {}) => {
  const { m, cache } = apiOf(r);
  const a = await readChargingPage(cache, lang, SLUG, { now: () => NOW });
  return { m, a, html: a.kind === "page" ? a.html : "" };
};
const tx = (n: string | El, sel: string): string | null => {
  const e = first(n, sel);
  return e === null ? null : text(e);
};

describe("a charging site's page from the API", () => {
  it("asks the site by its slug, then its whereabouts and the sites around its point (the charging card's read)", async () => {
    const { m, a } = await page("de");
    expect(a.kind).toBe("page");
    expect(m.calls.map((c) => `${c.url.pathname}?${c.url.searchParams.toString()}`)).toEqual([
      `/v1/charging-options/${SLUG}?lang=de`,
      "/v1/location?at=50.93836%2C6.95513&lang=de",
      "/v1/charging-options?at=50.93836%2C6.95513&radius_m=5000&limit=5&lang=de",
    ]);
  });

  it("says when the site's data was published, once, and nothing else of the page changes, its head neither", async () => {
    const dated = siteAnswer();
    dated.data["sourceVersion"] = "2026-12-22T13:00:43+00:00";
    const undated = siteAnswer();
    undated.data["sourceVersion"] = null;
    const [a, b] = [await page("de", { getChargingSite: () => ok(dated) }), await page("de", { getChargingSite: () => ok(undated) })];
    const line = '<div class="evst__data">Standortdaten veröffentlicht am 22. Dezember 2026 um 14:00</div>';
    expect(a.html.split(line)).toHaveLength(2);
    expect(a.html.replace(line, "")).toBe(b.html);
    const [x, y] = [energyHeadOf(a.html, "charging", SLUG), energyHeadOf(b.html, "charging", SLUG)];
    expect([x.h1, x.title, x.description]).toEqual([y.h1, y.title, y.description]);
  });

  it("writes the main app's fragment: the head, the first block, every point, the facts, the sites around, the sources", async () => {
    const { html } = await page("de");
    const head = energyHeadOf(html, "charging", SLUG);
    // SEO audit 2026-12-22: the site's own name tells it from the operator's other sites in the town
    expect(head).toMatchObject({ h1: "Köln, Ludwigstr.", title: "TankE GmbH Ladestation Köln, [LIS-K] Ludwigstr. 6 – ViaFrei", name: "TankE GmbH", street: "Ludwigstr. 6", postcode: "50667", city: "Köln" });
    // seo-heads-spec 2026-12-22: the operator, the own name, the address, then the static facts (the most any point gives, the plugs)
    expect(head.description).toBe("TankE GmbH Ladestation, [LIS-K] Ludwigstr. 6, 50667 Köln: Laden mit bis zu 22 kW, Stecker Typ 2. Mit Adresse, Betreiber und den Daten der Ladepunkte.");
    // both points stale: the lamp does not know, the line says no status, never free
    expect(first(html, "#energy-status")).not.toBeNull();
    expect(tx(html, ".energypage__who")).toBe("TankE GmbH");
    expect(html).toContain("keine Statusdaten · 22 kW · Typ 2");
    const rows = all(html, "table.evpts tbody tr").map((r) => all(r, "td").map((d) => text(d)));
    expect(rows).toEqual([
      ["Typ 2", "22 kW", "Status von 16:44 — möglicherweise veraltet"],
      ["Typ 2", "22 kW", "Status von 18:08 — möglicherweise veraltet"],
    ]);
    expect(first(html, ".energypage__nolive")).toBeNull();
    const facts = all(html, ".energypage__facts li").map((l) => text(l));
    expect(facts).toEqual(["Adresse: Ludwigstr. 6, 50667 Köln", "Betreiber: TankE GmbH", "Ort: Köln", "Bundesland: Nordrhein-Westfalen", "Nächste Anschlussstelle: A57 30 Köln-Ehrenfeld 3,2 km"]);
    expect(all(html, ".energypage__facts a").map((x) => x.attrs["href"])).toEqual(["/de/place/koeln", "/de/state/nordrhein-westfalen", "/de/autobahn/a57/exit-30-koeln-ehrenfeld"]);
    // the sites around: the site itself left out, only those with a page, the nearest first
    const near = all(html, ".energypage__near li a").map((x) => x.attrs["href"]);
    expect(near).toEqual(["/de/charging/rheinenergie-koeln-komoedienstr-asdfghjkla", "/de/charging/tanke-koeln-gereonstr-yxcvbnmlkj"]);
    expect(near.length).toBeLessThanOrEqual(ENERGY_ALTERNATIVES_SHOWN);
    // the sources: the site's two feeds, the sites around's, the Gemeinde's and the junction's register
    // the sources: the site's two feeds, the register of the sites around, the Gemeinde's and the junction's register; each line once
    const src = all(html, ".energypage__src p.credit").map((p) => text(p));
    expect(src.map((l) => l.split(":")[0])).toEqual(["Ladepunkte", "Ladepunkte und Verfügbarkeit", "Ladesäulenregister", "Verwaltungseinheiten", "TMC Location Code List (LCL 22.0)"]);
    expect(new Set(src).size).toBe(src.length);
  });

  it("a site with a live state: the counted line, the green lamp, the dots", async () => {
    const { html } = await page("de", { getChargingSite: () => ok(siteAnswer({ states: ["available", "occupied"] })) });
    expect(html).toContain("1/2 frei · 22 kW · Typ 2");
    expect(all(html, "td.evpt").map((d) => text(d))).toEqual(["frei", "belegt"]);
    expect(all(html, ".evst__dot--free")).toHaveLength(1);
    expect(all(html, ".evst__dot--taken")).toHaveLength(1);
  });

  it("the lamp: green with a free point, amber with none free, a reserved point taken", async () => {
    const green = await page("de", { getChargingSite: () => ok(siteAnswer({ states: ["available", "occupied"] })) });
    expect(first(green.html, "#energy-status")?.attrs["class"]).toBe("statusline statusline--green");
    const amber = await page("de", { getChargingSite: () => ok(siteAnswer({ states: ["reserved", "out_of_order"] })) });
    expect(first(amber.html, "#energy-status")?.attrs["class"]).toBe("statusline statusline--amber");
    expect(all(amber.html, "td.evpt").map((d) => text(d))).toEqual(["belegt", "außer Betrieb"]);
    expect(amber.html).toContain("0/2 frei");
  });

  it("withheld: a site around whose feed's line the answer does not carry is not named", async () => {
    const near = nearAnswer();
    near.meta.attribution = near.meta.attribution.filter((a) => a.family !== "afir_eclearing_stat" && a.family !== (near.data as unknown as { sourceFamily: string }[])[2]?.sourceFamily);
    const { html } = await page("de", { listChargingOptions: () => ok(near) });
    expect(all(html, ".energypage__near li a").map((x) => x.attrs["href"])).toEqual(["/de/charging/tanke-koeln-gereonstr-yxcvbnmlkj"]);
  });

  it("an operator that publishes no state: every point unknown and the sentence that says so", async () => {
    const { html } = await page("en", { getChargingSite: () => ok(siteAnswer({ states: [null, null] })) });
    expect(all(html, "td.evpt").map((d) => text(d))).toEqual(["no status data", "no status data"]);
    expect(tx(html, ".energypage__nolive")).toBe(BLOCKS_COPY.en.energy.noLive);
  });

  it("the parts around failing: the page stands without the facts and sites they gave", async () => {
    const { html } = await page("de", { describeLocation: () => problem(503, "unavailable"), listChargingOptions: () => problem(500, "error") });
    expect(all(html, ".energypage__facts li").map((l) => text(l))).toEqual(["Adresse: Ludwigstr. 6, 50667 Köln", "Betreiber: TankE GmbH"]);
    expect(first(html, ".energypage__near")).toBeNull();
  });

  it("the 404, the gone page for the API's 410, the move of an answer under another slug and the 503", async () => {
    // getChargingSite.chargingId takes the slug (the contract since group 1): the API's 404 is the 404 page
    expect((await page("de", { getChargingSite: () => problem(404, "not-found") })).a).toEqual({ kind: "missing", said: true });
    // its 410: the site a former address named is closed
    expect((await page("de", { getChargingSite: () => problem(410, "gone") })).a).toEqual({ kind: "gone", said: true });
    expect((await page("de", { getChargingSite: () => ok(siteAnswer({ slug: "tanke-koeln-ludwigstrasse-6-qwertzuiop" })) })).a).toEqual({ kind: "moved", slug: "tanke-koeln-ludwigstrasse-6-qwertzuiop" });
    // a slug no page can have is never an address to send anyone to
    expect((await page("de", { getChargingSite: () => ok(siteAnswer({ slug: "//evil.example/x" })) })).a).toEqual({ kind: "failed" });
    expect((await page("de", { getChargingSite: () => problem(503, "unavailable") })).a).toEqual({ kind: "failed" });
    expect((await page("de", { getChargingSite: () => ok({ data: {}, meta: snap("getChargingSite").meta }) })).a).toEqual({ kind: "failed" });
  });

  it("the route's answers: nothing asked for a slug that cannot be a page; 404, 410, a move for an answer under another slug, 503 and the page with its around block", async () => {
    const run = async (raw: string, r: Respond = {}) => {
      const { m, cache } = apiOf(r);
      return { m, a: await resolveChargingPageFromApi("de", raw, { cache, now: () => NOW }) };
    };
    const bad = await run("no slug");
    expect(bad.a).toEqual({ kind: "missing" });
    expect(bad.m.calls).toHaveLength(0);
    expect((await run(SLUG, { getChargingSite: () => problem(404, "not-found") })).a).toEqual({ kind: "missing", gonePath: `/de/charging/${SLUG}` });
    expect((await run(SLUG, { getChargingSite: () => problem(410, "gone") })).a).toEqual({ kind: "gone", gonePath: `/de/charging/${SLUG}` });
    expect((await run(SLUG, { getChargingSite: () => problem(503, "unavailable") })).a).toEqual({ kind: "unavailable" });
    const moved = await run(SLUG, { getChargingSite: () => ok(siteAnswer({ slug: "tanke-koeln-ludwigstrasse-6-qwertzuiop" })) });
    expect(moved.a).toEqual({ kind: "redirect", to: "/de/charging/tanke-koeln-ludwigstrasse-6-qwertzuiop", gonePath: `/de/charging/${SLUG}` });
    // a move reads nothing past the site: no whereabouts, no cards
    expect(moved.m.calls.map((c) => c.operationId)).toEqual(["getChargingSite"]);
    const p = await run(SLUG);
    expect(p.a.kind).toBe("page");
    if (p.a.kind !== "page") return;
    expect(p.a.head.name).toBe("TankE GmbH");
    expect(p.a.area.kind).not.toBe("none");
  });

  it("the around cards link the page of the site's Gemeinde (the fuel card's prices are read by that link), from the page's one description of the point", async () => {
    const loc = snap("describeLocation");
    const gemeinde = { name: "Köln", code: "05315000", inside: true, kreis: "Köln", bezirk: "Köln", sourceFamily: "bkg_gvisys", slug: "koeln" };
    const { m, cache } = apiOf({ describeLocation: () => ok({ ...loc, data: { ...loc.data, gemeinde } }) });
    const a = await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW });
    if (a.kind !== "page" || a.area.kind !== "ok") throw new Error(`no area: ${a.kind}`);
    expect(all(a.area.html, "a.place__page").map((x) => x.attrs["href"])).toEqual(["/de/place/koeln"]);
    expect(m.calls.filter((c) => c.operationId === "describeLocation")).toHaveLength(1);
  });

  it("the main app's small rules: plugs only by the API's labels, the street once, the heading in two lines", () => {
    // the API's labels in either language, without case or spaces; a feed value or a label it does not name is no plug
    expect(connectorsOf(["CCS2", "Typ 2", "Schuko"])).toEqual(["ccs2", "type2"]);
    expect(connectorsOf(["Type 2", "CHAdeMO", "MCS"])).toEqual(["type2", "chademo", "mcs"]);
    // the main app counted a "Combo" plug as CCS2
    expect(connectorsOf(["Combo", "Typ 2"])).toEqual(["ccs2", "type2"]);
    expect(connectorsOf(["iec62196T2COMBO", "iec62196T2", "Typ 2 (Kabel)"])).toEqual([]);
    expect(streetLine("Stefan-Heym-Platz 3", "3")).toBe("Stefan-Heym-Platz 3");
    expect(streetLine("Luisenstraße *", "0")).toBe("Luisenstraße");
    expect(placeHeading("Köln", "Ludwigstr.")).toBe("Köln, Ludwigstr.");
    expect(placeHeading(" ", "Ludwigstr. ")).toBe("Ludwigstr.");
    expect(placeHeading(null, " ")).toBeNull();
    expect(fitHeading("Frankfurt am Main", "Mainzer Landstraße mit Überlänge")).toBe("Frankfurt am Main");
  });
});

describe("the switch, the words, the fuel rule", () => {

  it.each([...LANGS])("%s holds every German key of the energy section, with its placeholders, none empty", (lang: Lang) => {
    const de = BLOCKS_COPY.de.energy;
    const c = BLOCKS_COPY[lang].energy as Readonly<Record<string, string>>;
    expect(Object.keys(c).sort()).toEqual(Object.keys(de).sort());
    const holes = (x: string): string[] => [...x.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] ?? "").sort();
    for (const [k, v] of Object.entries(de)) {
      expect((c[k] ?? "").trim(), `${lang} energy.${k}`).not.toBe("");
      expect(holes(c[k] ?? ""), `${lang} energy.${k}`).toEqual(holes(v));
    }
  });

  it.each([...LANGS])("%s: the page names no fuel station and asks no fuel operation", async (lang) => {
    const { cache, m } = apiOf();
    const a = await resolveChargingPageFromApi(lang, SLUG, { cache, now: () => NOW });
    expect(a.kind).toBe("page");
    if (a.kind !== "page") return;
    expect(a.head.html).not.toMatch(FUEL);
    expect(m.calls.some((c) => /fuel/u.test(c.url.pathname))).toBe(false);
  });

  it("matches the golden of the German and English fragment from the recorded answers and the proposed fields", async () => {
    const lines: string[] = [];
    for (const lang of ["de", "en"] as const) lines.push(`${lang}\t${(await page(lang)).html}`);
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("./__golden__/charging-page-13.tsv");
  });
});

describe("the facts without a page to link (SYNTHETIC whereabouts)", () => {
  it("a town without a place page is named, not linked; an exit without a number is named by its road and name", async () => {
    const loc = locationAnswer();
    loc.data["gemeinde"] = { ...(loc.data["gemeinde"] as object), slug: null };
    loc.data["junction"] = { ...(loc.data["junction"] as object), number: null };
    const { html } = await page("de", { describeLocation: () => ok(loc) });
    const facts = all(html, ".energypage__facts li").map((l) => text(l));
    expect(facts).toContain("Ort: Köln");
    expect(facts.find((f) => f.startsWith("Nächste Anschlussstelle: "))?.replace(/ [\d,]+ km$/u, "")).toBe("Nächste Anschlussstelle: A57 Köln-Ehrenfeld");
    const hrefs = all(html, ".energypage__facts a").map((x) => x.attrs["href"]);
    expect(hrefs).not.toContain("/de/place/koeln");
    expect(hrefs).toEqual(["/de/state/nordrhein-westfalen", "/de/autobahn/a57/exit-koeln-ehrenfeld"]);
  });
});

describe("a site answer that does not hold, and a status from yesterday", () => {
  it("an answer that is not a site, or names no id, family or point list, is no site: the read fails, never a page", async () => {
    for (const data of [[], { ...siteAnswer().data, id: "" }, { ...siteAnswer().data, chargePoints: null }]) expect(siteOf(data)).toBeNull();
    const { a } = await page("de", { getChargingSite: () => ok({ ...siteAnswer(), data: [] }) });
    expect(a).toEqual({ kind: "failed" });
    const site = { data: [], meta: { ...siteAnswer().meta, notesByFamily: {} }, heldMs: 0, stale: false } as unknown as Parameters<typeof renderChargingPage>[1]["site"];
    expect(renderChargingPage("de", { site, slug: SLUG, location: null, near: null }, NOW)).toBeNull();
  });

  it("a bare site: no operator, name, address or point is named by its id, without a town; its points past the cap are counted, a point without plugs or power says so", async () => {
    const s = siteAnswer();
    const id = String(s.data["id"]);
    Object.assign(s.data, { operator: null, name: null, address: null, location: null, place: null });
    s.data.chargePoints = Array.from({ length: ENERGY_POINTS_SHOWN + 3 }, (_, i) => ({ id: `beispiel-${String(i)}`, maxPowerKw: null, connectors: [] }));
    const { m, html } = await page("en", { getChargingSite: () => ok(s) });
    // no point, so neither the whereabouts nor the sites around are asked
    expect(m.calls.map((c) => c.operationId)).toEqual(["getChargingSite"]);
    const bare = energyHeadOf(html, "charging", SLUG);
    // a row naming no one: the noun with the brand, never its id (review of #297)
    expect(bare?.title).toBe(`${BLOCKS_COPY.en.heads.charging.noun} – ViaFrei`);
    expect(`${bare?.title ?? ""} ${bare?.description ?? ""}`).not.toContain(id);
    expect(id.length).toBeGreaterThan(40);
    // no plug and no power held: the description promises neither
    expect(bare?.description).toContain(BLOCKS_COPY.en.heads.charging.none);
    expect(first(html, ".energypage__who")).toBeNull();
    const rows = all(html, ".evpts tbody tr");
    expect(rows).toHaveLength(ENERGY_POINTS_SHOWN);
    expect(all(rows[0]!, "td").slice(0, 2).map((e) => text(e))).toEqual(["–", "–"]);
    expect(all(html, "p").map((e) => text(e))).toContain("+3");
    expect(tx(html, ".energypage__nolive")).toBe(BLOCKS_COPY.en.energy.noLive);
    expect(all(html, "li").map((e) => text(e))).toContain(`${BLOCKS_COPY.en.energy.address}: –`);
  });

  it("a point last seen yesterday is said with yesterday's word and its time", async () => {
    const s = siteAnswer();
    s.data.chargePoints = (s.data.chargePoints ?? []).map((p) => ({ ...p, availability: { state: "stale", observedAt: "2026-11-30T10:00:00Z" } }));
    const { html } = await page("en", { getChargingSite: () => ok(s) });
    expect(html).toContain(BLOCKS_COPY.en.energy.staleOnly.replace("{t}", "yesterday, 11:00"));
  });
});
