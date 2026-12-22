/**
 * #1076: the fuel station and charging site pages in the shell — the address rule, the resolver (page / 404, never a 301 /
 * 503), the head read off the fragment, the person-gated prices (a crawler never asks a refresh), no energy sitemap
 * (#49 A: the charging part files retired; listed again with the fuel ones, owner ruling 2026-12-21, supersedes #1167 S1) and the robots rule (the fuel
 * pages off the corpus crawlers, the charging pages not). Every digest answer is a stub: no network, no live provider.
 */
import { describe, expect, it } from "vitest";
import { ALL_SITEMAPS, indexFiles } from "../src/site/sitemaps.js";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ENERGY_KEY_LEN, energyPath, isEnergySlug } from "../src/site/energy.js";
import { energyHeadOf } from "../src/lib/energy-page.js";
import { FUEL_STATION_PATH, fuelStationScript } from "../src/lib/fuel-station.js";
import { CORPUS_CRAWLERS, CORPUS_DISALLOW, FRAGMENT_DISALLOW, robotsTxt } from "../src/site/discovery.js";
import { energyJsonLd } from "../src/site/structured-data.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { appReference } from "./app-reference.js";
const { canonicalPageSlugs, fuelPageKeyedSlug, chargingPageKeyedSlug, energyPagePath, pageKeyOf, ROUTE_WORDS: INGEST_WORDS } = await appReference(import.meta.url, "@viafrei/ingest");


const SLUG = "beispiel-beispielstadt-beispielweg-abcdefghij";


const PAGE = `<section class="energypage energypage--fuel" id="energypage" data-kind="fuel" data-slug="${SLUG}" data-title="Beispiel in Beispielstadt – ViaFrei" data-description="Beispiel, Beispielweg 125, 50000 Beispielstadt" data-name="Beispiel" data-robots="index, follow, noarchive" data-lastmod="2026-11-02" data-street="Beispielweg 125" data-postcode="50000" data-city="Beispielstadt"><p>x</p><div class="energypage__prices" data-station="${SLUG}"></div></section>`;

describe("#1076 the address rule", () => {
  it("#1200: a slug is the slug shape with no internal id — the bare description, a short key or a pre-#1200 ten-letter key; the path is the English route word in every language", () => {
    expect(isEnergySlug(SLUG)).toBe(true);
    expect(isEnergySlug("abcdefghij")).toBe(true);
    for (const good of ["ladenetz-alsdorf-hubertusstrasse-17", "aral-nuernberg", "ladenetz-alsdorf-hubertusstrasse-17-abcd"]) expect(isEnergySlug(good), good).toBe(true);
    for (const bad of ["aral-ABCDEFGHIJ", "aral-abcdefghij-", "a".repeat(71) + "-abcdefghij", "aral-52062-aachen", "", "aral--x"]) expect(isEnergySlug(bad), bad).toBe(false);
    expect(energyPath("fuel", "en", SLUG)).toBe(`/en/fuel/${SLUG}`);
    expect(energyPath("charging", "de", SLUG)).toBe(`/de/charging/${SLUG}`);
  });
  it("is the ingest's rule: the same paths, and every slug the ingest builds is one the shell accepts", () => {
    expect(INGEST_WORDS.fuel).toBe("fuel");
    expect(INGEST_WORDS.charging).toBe("charging");
    for (const l of LIVE_LANGS) expect(energyPath("fuel", l, SLUG)).toBe(energyPagePath("fuel", l, SLUG));
    const long = "Sehr Lange Straße Mit Vielen Wörtern Und Noch Mehr Wörtern Bis Zum Ende";
    const slugs = [
      fuelPageKeyedSlug({ id: "00000000-0000-4000-8000-000000000125", brand: "Beispiel", name: "Beispiel-Tankstelle 125", city: "Beispielstadt", street: "Beispielweg" }),
      fuelPageKeyedSlug({ id: "x", brand: null, name: null, city: null, street: null }),
      chargingPageKeyedSlug({ sourceFeed: "afir_x", siteId: "S1", operator: "EnBW", name: long, city: "Garmisch-Partenkirchen", street: long }),
    ];
    for (const s of slugs) {
      expect(isEnergySlug(s), s).toBe(true);
      expect(s.slice(-ENERGY_KEY_LEN)).toMatch(/^[a-z]{10}$/);
    }
    expect(slugs[1]!.endsWith(pageKeyOf("fuel:x"))).toBe(true);
  });
  it("#1200: every canonical slug the ingest assigns — bare or with a short key — is one the shell accepts", () => {
    const rows = [
      { identity: "charging:afir_eclearing_stat:A", description: "ladenetz-alsdorf-hubertusstrasse-17" },
      { identity: "charging:afir_eclearing_stat:B", description: "ladenetz-alsdorf-hubertusstrasse-17" },
      { identity: "fuel:x", description: "beispiel-beispielstadt-beispielweg" },
      { identity: "fuel:y", description: "" },
    ];
    const slugs = [...canonicalPageSlugs(rows).values()];
    expect(slugs).toHaveLength(4);
    expect(slugs).toContain("beispiel-beispielstadt-beispielweg");
    for (const s of slugs) expect(isEnergySlug(s), s).toBe(true);
  });
});

describe("#1076 the page: resolved before anything renders", () => {
  it("a fragment about another station gives no head (the layout's own words)", () => {
    const h = energyHeadOf(PAGE, "fuel", "other-abcdefghij");
    expect(h.title).toBeNull();
    expect(h.name).toBeNull();
    expect(h.html).not.toContain("data-title=");
  });
  // the charging site's graph has no point; a fuel station's page (owner 2026-12-21, superseding #1167 S2 there) is a
  // GasStation with name, address and point and no price (recorded in src/site/structured-data.ts; rendered: energy-page-render-1167)
  it("a charging site's graph is a Place with its name and address — no live figure, no point", () => {
    const ev = (JSON.parse(energyJsonLd("charging", "en", "EnBW", "t", "d", `/en/charging/${SLUG}`, { street: "Hauptstraße 3", postcode: null, city: "Fulda", lat: 50.5, lon: 9.7 })) as { "@graph": Record<string, unknown>[] })["@graph"];
    expect(ev.find((n) => n["@type"] === "Place" && n["name"] === "EnBW")).toMatchObject({ address: { streetAddress: "Hauptstraße 3", addressLocality: "Fulda", addressCountry: "DE" } });
    expect(ev.some((n) => n["@type"] === "GasStation")).toBe(false);
    expect(JSON.stringify(ev.slice(2))).not.toMatch(/price|offer|"geo"|latitude|longitude|€|EUR/i);
  });
  it("owner 2026-12-21: a fuel station's graph is a GasStation — name, address, point and the board in its trail; no price", () => {
    const g = (JSON.parse(energyJsonLd("fuel", "de", "Zapfwerk", "t", "d", "/de/fuel/zapfwerk-fulda-abcdefghij", { street: "Tankgasse 1", postcode: "36037", city: "Fulda", lat: 50.55123, lon: 9.67543 }, "Tankpreise")) as { "@graph": Record<string, unknown>[] })["@graph"];
    const st = g.find((n) => n["@type"] === "GasStation");
    expect(st).toEqual({
      "@type": "GasStation",
      "@id": "https://viafrei.de/de/fuel/zapfwerk-fulda-abcdefghij#site",
      name: "Zapfwerk",
      address: { "@type": "PostalAddress", addressCountry: "DE", streetAddress: "Tankgasse 1", postalCode: "36037", addressLocality: "Fulda" },
      geo: { "@type": "GeoCoordinates", latitude: 50.55123, longitude: 9.67543 },
    });
    const trail = g.find((n) => n["@type"] === "BreadcrumbList") as { itemListElement: { name: string }[] } | undefined;
    expect(trail?.itemListElement.map((x) => x.name)).toEqual([expect.any(String), "Tankpreise", "Zapfwerk"]);
    expect(JSON.stringify(g)).not.toMatch(/offer|"price|€|EUR/i);
    // without a point, no geo
    const bare = (JSON.parse(energyJsonLd("fuel", "de", "Zapfwerk", "t", "d", "/de/fuel/x", { street: null, postcode: null, city: null }, null)) as { "@graph": Record<string, unknown>[] })["@graph"];
    expect(bare.find((n) => n["@type"] === "GasStation")).not.toHaveProperty("geo");
  });
  it("the fuel head reads the station's point, and only a coordinate", () => {
    const frag = (lat: string, lon: string): string => `<section class="energypage energypage--fuel" id="energypage" data-kind="fuel" data-slug="s" data-name="N" data-lat="${lat}" data-lon="${lon}"><p>x</p></section>`;
    expect(energyHeadOf(frag("50.55123", "9.67543"), "fuel", "s")).toMatchObject({ lat: 50.55123, lon: 9.67543 });
    expect(energyHeadOf(frag("95", "9.6"), "fuel", "s")).toMatchObject({ lat: null, lon: 9.6 });
    expect(energyHeadOf(frag("x", "1e3"), "fuel", "s")).toMatchObject({ lat: null, lon: null });
    expect(energyHeadOf(frag("50.5", "9.6"), "fuel", "s").html).not.toContain("data-lat");
  });
});



describe("#1076 the prices of one station: a person's view only (PF2/PF3), and a crawler never asks a refresh", () => {
  it("the script asks the fragment path for the slot's own station, only when shown, and is the page's one fetch", () => {
    const js = fuelStationScript();
    expect(js).toContain(JSON.stringify(FUEL_STATION_PATH));
    expect(js).toContain('getAttribute("data-station")');
    expect(js).toContain("IntersectionObserver");
    expect(js).toContain("document.prerendering!==true");
    expect(js.match(/fetch\(/g)).toHaveLength(1);
  });
  it("the fragment path is under the robots line every group carries", () => {
    expect(FUEL_STATION_PATH.startsWith(FRAGMENT_DISALLOW)).toBe(true);
  });
});

describe("the energy sitemaps: charging listed again (owner 2026-12-21, superseding #49 A), fuel too (owner ruling 2026-12-21, supersedes #1167 S1)", () => {
  it("robots.txt names the charging and fuel indexes in de and en; one charging route, one fuel route", () => {
    const named = [...ALL_SITEMAPS, ...indexFiles("2026-11-01", "2026-11-01", "2026-11-01", "2026-11-01").map((f) => f.path)];
    expect(named.filter((p) => /fuel/.test(p))).toEqual(["/sitemap-fuel-de.xml", "/sitemap-fuel-en.xml"]);
    expect(named.filter((p) => /charging/.test(p))).toEqual(["/sitemap-charging-de.xml", "/sitemap-charging-en.xml"]);
    expect(robotsTxt().match(/^Sitemap: .*fuel.*$/gmu)).toEqual(["Sitemap: https://viafrei.de/sitemap-fuel-de.xml", "Sitemap: https://viafrei.de/sitemap-fuel-en.xml"]);
    const routes = readdirSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "pages"));
    expect(routes.filter((f) => /^sitemap-(charging|fuel)/.test(f)).sort()).toEqual(["sitemap-charging-[file].xml.ts", "sitemap-fuel-[file].xml.ts"]);
  });
  it("a charging site's page still has its address in every language", () => {
    for (const l of LIVE_LANGS) expect(energyPath("charging", l, SLUG)).toBe(`/${l}/charging/${SLUG}`);
  });
});

describe("#1076 robots: a fuel station's page is off the corpus crawlers, a charging site's is not", () => {
  it("the fuel rule's prefix covers every fuel station page and no charging page, in every language", () => {
    const txt = robotsTxt();
    for (const l of LIVE_LANGS) {
      expect(CORPUS_DISALLOW.some((d) => energyPath("fuel", l, SLUG).startsWith(d)), l).toBe(true);
      expect(CORPUS_DISALLOW.some((d) => energyPath("charging", l, SLUG).startsWith(d)), l).toBe(false);
    }
    for (const c of CORPUS_CRAWLERS) {
      const group = txt.split(`User-agent: ${c}\n`)[1]!.split("\n\n")[0]!.split("\n");
      for (const l of LIVE_LANGS) expect(group).toContain(`Disallow: /${l}/fuel`);
      expect(group.some((x) => x.includes("/charging"))).toBe(false);
    }
  });
});
