/**
 * A charging site's page from viafrei-api renders what today's page renders: its sections in their order, its facts,
 * points and sites nearby, and its around block — headed by the site's operator, street and town, with the site itself
 * left out of its own charging card — in every live language. Today's page is RECORDED from the main app's own
 * renderers (`fixtures/todays-charging-outline.json`, never typed by hand:
 * `bash packages/web/scripts/record-todays-charging-outline.sh <checkout of the main app>`; its `_about` names the
 * commit), over a site that mirrors the one this test feeds the API path.
 *
 * FIXTURES: the RECORDED answers of getChargingSite, describeLocation and listChargingOptions, with the fields the
 * charging page test sets said SYNTHETIC where they are set (the slugs, the address, the plugs, the Gemeinde's slug
 * and the junction's register number). Each check carries a mutant that turns it red.
 */
import { readFileSync } from "node:fs";
import { all, first, text } from "@viafrei/design/testing";
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { RELEASED_GET_OPERATIONS } from "../src/api/client.js";
import { areaLabelOf, CHARGING_NEAR_PATH, CHARGING_SITE_PATH, LOCATION_PATH, readChargingPage, renderChargingPage, siteOf } from "../src/blocks/charging-page.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import type { BlockRead } from "../src/blocks/common.js";
import { metaOf } from "../src/home/germany-now.js";
import { isOwnSite } from "../src/blocks/place-cards.js";
import { resolveChargingPageFromApi } from "../src/lib/energy-page.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type FragmentOutline = {
  readonly h2: readonly string[];
  readonly sections: readonly string[];
  readonly li: number;
  /** The links of the page's body, in order; the sources' own links are their feeds' and are not compared. */
  readonly links: readonly string[];
  /** The source lines and the Stand under them. */
  readonly sources: number;
  readonly facts: readonly string[];
  readonly factLinks: readonly string[];
  readonly near: readonly string[];
  readonly points: readonly (readonly string[])[];
};
type Recorded = {
  readonly area: { readonly slug: string; readonly operator: string; readonly name: string; readonly street: string; readonly town: string };
  readonly fragment: Readonly<Record<string, FragmentOutline>>;
  readonly around: Readonly<Record<string, { readonly h2: readonly string[]; readonly ownInCharging: boolean; readonly otherInCharging: boolean }>>;
};
const TODAY = JSON.parse(readFileSync(new URL("./fixtures/todays-charging-outline.json", import.meta.url), "utf8")) as Recorded;

type Env = { data: Record<string, unknown> & { chargePoints?: Record<string, unknown>[] }; meta: Record<string, unknown> & { generatedAt: string; attribution: { family: string }[] } };
const snap = <T = Env>(id: string): T => {
  const s = snapshotOf<T>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const SLUG = "tanke-koeln-ludwigstr-6-qwertzuiop";
const NOW = new Date(snap("getChargingSite").meta.generatedAt);
const siteAnswer = (): Env => {
  const s = snap("getChargingSite");
  s.data["slug"] = SLUG;
  s.data["address"] = { street: "Ludwigstr.", number: "6", postcode: "50667", city: "Köln" };
  s.data.chargePoints = (s.data.chargePoints ?? []).map((p) => ({ ...p, connectors: [{ type: "Typ 2", powerKw: 22, count: 1 }] }));
  return s;
};
const locationAnswer = (): Env => {
  const s = snap("describeLocation");
  s.data["gemeinde"] = { ...(s.data["gemeinde"] as object), slug: "koeln" };
  s.data["junction"] = { ...(s.data["junction"] as object), name: "Köln-Ehrenfeld", number: "30", sourceFamily: "bast_lcl" };
  return s;
};
/** The sites around: the page's own site first (its slug), a row without a page, two others with one (SYNTHETIC slugs). */
const nearAnswer = (): Env => {
  const s = snap("listChargingOptions");
  const rows = s.data as unknown as Record<string, unknown>[];
  rows[0] = { ...rows[0], slug: SLUG };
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
const cacheOf = (r: Respond = {}) => {
  const m = createApiMock({ respond: { getChargingSite: () => ok(siteAnswer()), describeLocation: () => ok(locationAnswer()), listChargingOptions: () => ok(nearAnswer()), ...r } });
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
};
const fragmentOf = async (lang: Lang, r: Respond = {}): Promise<string> => {
  const a = await readChargingPage(cacheOf(r).cache, lang, SLUG, { now: () => NOW });
  if (a.kind !== "page") throw new Error(`no page: ${a.kind}`);
  return a.html;
};
const pageOf = async (lang: Lang, r: Respond = {}) => {
  const a = await resolveChargingPageFromApi(lang, SLUG, { cache: cacheOf(r).cache, now: () => NOW });
  if (a.kind !== "page") throw new Error(`no page: ${a.kind}`);
  return a;
};

/** The recorder's own reading of a fragment (`record-todays-charging-outline.sh`), applied to the API path's. */
const SECTIONS = /<h2>|class="(pagefirst|fuelst__wrap|energypage__nolive|energypage__site|energypage__near|energypage__lead|energypage__facts|energypage__src)"/g;
function outlineOf(html: string): FragmentOutline {
  return {
    h2: all(html, "h2").map((h) => text(h)),
    sections: [...html.matchAll(SECTIONS)].map((m) => m[1] ?? "h2"),
    li: all(html, "li").length,
    links: all(html.replace(/<footer class="energypage__src">[\s\S]*<\/footer>/u, ""), "a").map((a) => a.attrs["href"] ?? ""),
    sources: all(html, ".energypage__src p").length,
    facts: all(html, ".energypage__facts li").map((l) => text(l)),
    factLinks: all(html, ".energypage__facts a").map((a) => a.attrs["href"] ?? ""),
    near: all(html, ".energypage__near li a").map((a) => a.attrs["href"] ?? ""),
    points: all(html, "table.evpts tbody tr").map((r) => all(r, "td").map((d) => text(d))),
  };
}
const chargingCardOf = (html: string): string => /<article[^>]*id="pcard-charging"[\s\S]*?<\/article>/u.exec(html)?.[0] ?? "";
const headingNear = (lang: Lang, label: string): string => fill(BLOCKS_COPY[lang].place.headingNear, { place: label });

describe("the recording", () => {
  it("holds every live language, each with the page's sections", () => {
    for (const lang of LIVE_LANGS) {
      expect(TODAY.fragment[lang], lang).toBeDefined();
      expect(TODAY.around[lang], lang).toBeDefined();
    }
    expect(TODAY.fragment["de"]?.sections).toEqual(["pagefirst", "h2", "fuelst__wrap", "energypage__site", "h2", "energypage__near", "energypage__lead", "energypage__facts", "energypage__src", "h2"]);
  });

  it("reads only operations of the released contract", () => {
    for (const path of [CHARGING_SITE_PATH, LOCATION_PATH, CHARGING_NEAR_PATH]) expect(Object.keys(RELEASED_GET_OPERATIONS)).toContain(path);
  });
});

describe("the page's fragment against today's", () => {
  it.each([...LIVE_LANGS])("%s: the h2 outline, the order of the sections, the facts, the points, the sites nearby, the li count, the body links and the source lines", async (lang) => {
    expect(outlineOf(await fragmentOf(lang))).toEqual(TODAY.fragment[lang]);
  });

  it("mutants: the sites nearby or the whereabouts not read, or the table dropped, are caught", async () => {
    const today = TODAY.fragment["de"];
    const reads = async (o: { near?: boolean; location?: boolean }) => {
      const { cache } = cacheOf();
      const site = await cache.get(CHARGING_SITE_PATH, { chargingId: SLUG }, { siteLang: "de", apiLang: "de" });
      const loc = await cache.get(LOCATION_PATH, { at: "50.93836,6.95513" }, { siteLang: "de", apiLang: "de" });
      const near = await cache.get(CHARGING_NEAR_PATH, { at: "50.93836,6.95513", radius_m: 1500, limit: 4 }, { siteLang: "de", apiLang: "de" });
      const block = (a: typeof site): BlockRead => {
        const e = a.state === "fresh" ? (a.envelope as { data: unknown; meta: unknown }) : null;
        const meta = e === null ? null : metaOf(e.meta);
        if (e === null || meta === null) throw new Error("no answer");
        return { data: e.data, meta, heldMs: 0, stale: false };
      };
      return renderChargingPage("de", { site: block(site), slug: SLUG, location: o.location === false ? null : block(loc), near: o.near === false ? null : block(near) }, NOW) ?? "";
    };
    expect(outlineOf(await reads({}))).toEqual(today);
    expect(outlineOf(await reads({ near: false }))).not.toEqual(today);
    expect(outlineOf(await reads({ location: false }))).not.toEqual(today);
    const noTable = (await reads({})).replace(/<h2>[^<]*<\/h2><div class="fuelst__wrap">[\s\S]*?<\/table><\/div>/u, "");
    expect(outlineOf(noTable)).not.toEqual(today);
  });
});

describe("the around block against today's", () => {
  it("today's heading is the operator, the street and the town, which is the label the API path writes", () => {
    const a = TODAY.area;
    for (const lang of LIVE_LANGS) expect(TODAY.around[lang]?.h2, lang).toEqual([headingNear(lang, areaLabelOf({ operator: a.operator, name: a.name, street: a.street }, a.town, a.slug))]);
    // the mutant: the operator alone, as the API path headed it before
    expect(TODAY.around["de"]?.h2).not.toEqual([headingNear("de", a.operator)]);
  });

  it("the label's rules: the site's own name without an operator, the slug without either, the town once and only when known", () => {
    expect(areaLabelOf({ operator: null, name: "Ladepark", street: "Markt 2" }, "Kitzingen", "s")).toBe("Ladepark, Markt 2, Kitzingen");
    expect(areaLabelOf({ operator: " ", name: null, street: null }, null, "beispiel-slug")).toBe("beispiel-slug");
    expect(areaLabelOf({ operator: "Kitzingen", name: null, street: null }, "Kitzingen", "s")).toBe("Kitzingen");
    expect(areaLabelOf({ operator: "EnBW", name: null, street: null }, " ", "s")).toBe("EnBW");
  });

  it.each([...LIVE_LANGS])("%s: headed by the site's operator, street and town, the site itself no row of its charging card", async (lang) => {
    const a = await pageOf(lang);
    if (a.area.kind !== "ok") throw new Error(`no area: ${a.area.kind}`);
    expect(all(a.area.html, "h2").map((h) => text(h))).toEqual([headingNear(lang, "TankE GmbH, Ludwigstr., Köln")]);
    const card = chargingCardOf(a.area.html);
    // today's page: its own site out, the others in
    expect(TODAY.around[lang]).toMatchObject({ ownInCharging: false, otherInCharging: true });
    expect(card).not.toContain(`/${lang}/charging/${SLUG}"`);
    expect(card).toContain(`/${lang}/charging/rheinenergie-koeln-komoedienstr-asdfghjkla"`);
  });

  it("the site left out is not credited either: its feed's line, on no other row, is not among the card's sources", async () => {
    // the sites around: the page's own (its feed on no other row) and one other with a page
    const near = nearAnswer();
    const rows = near.data as unknown as Record<string, unknown>[];
    near.data = [rows[0], rows[3]] as unknown as Env["data"];
    const own = String(rows[0]?.["sourceFamily"]);
    expect(String(rows[3]?.["sourceFamily"])).not.toBe(own);
    const line = (family: string): string => String((near.meta.attribution as { family: string; text: string }[]).find((x) => x.family === family)?.text);
    const a = await pageOf("de", { listChargingOptions: () => ok(near) });
    if (a.area.kind !== "ok") throw new Error(`no area: ${a.area.kind}`);
    const foot = /<footer[\s\S]*?<\/footer>/u.exec(chargingCardOf(a.area.html))?.[0] ?? "";
    expect(foot).toContain(line(String(rows[3]?.["sourceFamily"])));
    expect(foot).not.toContain(line(own));
  });

  it("the page's own site the only row around: the card credits no source at all", async () => {
    const near = nearAnswer();
    near.data = [(near.data as unknown as Record<string, unknown>[])[0]] as unknown as Env["data"];
    const texts = (near.meta.attribution as { family: string; text: string }[]).map((x) => x.text);
    const a = await pageOf("de", { listChargingOptions: () => ok(near) });
    if (a.area.kind !== "ok") throw new Error(`no area: ${a.area.kind}`);
    const card = chargingCardOf(a.area.html);
    expect(card).not.toBe("");
    const foot = /<footer[\s\S]*?<\/footer>/u.exec(card)?.[0] ?? "";
    for (const t of texts) expect(foot).not.toContain(t);
  });

  it("the mutant that keeps the site in its card is caught by the same predicate", () => {
    const own = { slug: SLUG };
    const rows = (nearAnswer().data as unknown as unknown[]).flatMap((x) => {
      const s = siteOf(x);
      return s === null ? [] : [s];
    });
    expect(rows.filter((s) => !isOwnSite(s, own)).some((s) => s.slug === SLUG)).toBe(false);
    // the mutant: no own site, every row kept
    expect(rows.filter((s) => !isOwnSite(s, null)).some((s) => s.slug === SLUG)).toBe(true);
    // by the slug alone, as the main app: a row without the page's slug is another row
    expect(isOwnSite({ slug: null }, own)).toBe(false);
  });
});

describe("missing and stale data: the page says what it knows, never invents", () => {
  it("the whereabouts not answered: no town in the heading or the facts, the around block headed by the site alone", async () => {
    const a = await pageOf("de", { describeLocation: () => problem(503, "unavailable") });
    expect(all(a.head.html, ".energypage__facts li").map((l) => text(l))).toEqual(["Adresse: Ludwigstr. 6, 50667 Köln", "Betreiber: TankE GmbH"]);
    if (a.area.kind !== "ok") throw new Error(`no area: ${a.area.kind}`);
    expect(text(first(a.area.html, "h2")!)).toBe(headingNear("de", "TankE GmbH, Ludwigstr."));
  });

  it("the sites around not answered: no list of them, and the charging card says it could not be read, never that none is near", async () => {
    const a = await pageOf("de", { listChargingOptions: () => problem(503, "unavailable") });
    expect(first(a.head.html, ".energypage__near")).toBeNull();
    expect(outlineOf(a.head.html).h2).toEqual([BLOCKS_COPY.de.energy.points, BLOCKS_COPY.de.energy.sources]);
    if (a.area.kind !== "ok") throw new Error(`no area: ${a.area.kind}`);
    const card = chargingCardOf(a.area.html);
    expect(card).toContain(BLOCKS_COPY.de.place.error);
  });

  it("points last seen hours ago are said with their time and 'may be out of date', never free", async () => {
    const o = outlineOf(await fragmentOf("en"));
    expect(o.points.map((p) => p[2])).toEqual(TODAY.fragment["en"]?.points.map((p) => p[2]));
    expect(o.points.flat()).not.toContain(BLOCKS_COPY.en.energy.free);
  });
});
