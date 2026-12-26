/**
 * #1042 / #1044 through the shell: the station page's live part asked beside the static page under the same deadline
 * (never a wait past it, never a missing page), put after the head with its platforms card standing in for the static
 * one; the person's choices (`platform`, `to`, `access`) by their shapes only, noindex; the live cards refreshed in
 * place through `/fragment/card?station=`; StaDa's facts in the
 * TrainStation graph with its credit; and every title naming the station and its town, unique across a station set.
 * Every fetch here is a stub.
 */
import { describe, expect, it } from "vitest";
import type { StationFacts } from "../src/features/station/facts.js";
import { stationLiveLoading } from "../src/features/station/live-part.js";
import { cardEtagOf, cardRefreshAsk, cardRefreshRoute, STATION_CARD_PUBLIC, validatorOf } from "../src/lib/card-refresh.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE, createApiMock } from "./api-mock.js";
import { stationLabel, stationMeta } from "../src/site/meta.js";
import { stationJsonLd } from "../src/site/structured-data.js";
import { STADA_CREDIT } from "../src/site/stada-credit.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { t } from "../src/i18n/index.js";

const FACTS: StationFacts = { street: "Trankgasse 11", zip: "50667", city: "Köln", lat: 50.94303, lon: 6.958729, stepless: "yes", amenities: ["Parkplatz", "WC", "WLAN"], source: "db_stada" };

describe("#1042 the live part on the station page", () => {
  it("says in the page's language, in every language, that it did not come", () => {
    for (const l of LIVE_LANGS) expect(stationLiveLoading(l)).toContain(t(l, "tile.errorNote").slice(0, 10));
  });
});

describe("#1042 the live cards refresh in place, from viafrei-api (row #26)", () => {
  const api = () => ({ cache: createApiCache({ baseUrl: API_BASE, fetchImpl: createApiMock({ fields: "all" }).fetch, env: {} }), timeoutMs: 2_000 });
  const ask = (q: string, inm?: string): Promise<Response> => cardRefreshRoute(new Request(`https://viafrei.de/fragment/card?${q}`, inm === undefined ? {} : { headers: { "if-none-match": inm } }), api());

  it("a station card's ask carries the page's choices", () => {
    expect(cardRefreshAsk(new URLSearchParams("station=koeln-hbf&card=board&lang=de&platform=4&to=Aachen"))?.origin).toEqual({ station: "koeln-hbf", choice: "platform=4&to=Aachen" });
    expect(cardRefreshAsk(new URLSearchParams("station=koeln-hbf&card=lifts&lang=en"))?.origin).toEqual({ station: "koeln-hbf" });
  });
  it.each(["station=koeln-hbf&card=fuel&lang=de", "station=Koeln&card=board&lang=de", "station=koeln-hbf&card=board&lang=xx", "station=koeln-hbf&card=board&lang=de&place=koeln", "station=koeln-hbf&card=board&lang=de&pages=2", "station=index&card=board&lang=de"])("refuses %s", (q) => {
    expect(cardRefreshAsk(new URLSearchParams(q))).toBeNull();
  });
  it("the route answers the card's article with its validator, never indexed", async () => {
    const ok = await ask("station=koeln-hbf&card=platforms&lang=de");
    expect(ok.status).toBe(200);
    const body = await ok.text();
    expect(body).toMatch(/^<article [^>]*id="pcard-station-platforms"/u);
    expect(ok.headers.get("etag")).toBe(cardEtagOf(body));
    expect(ok.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });
});

describe("#1042 caching: a bare station live card is a minute's public data", () => {
  const api = () => ({ cache: createApiCache({ baseUrl: API_BASE, fetchImpl: createApiMock({ fields: "all" }).fetch, env: {} }), timeoutMs: 2_000 });
  const ask = (q: string, inm?: string): Promise<Response> => cardRefreshRoute(new Request(`https://viafrei.de/fragment/card?${q}`, inm === undefined ? {} : { headers: { "if-none-match": inm } }), api());

  it("a card with no choice: max-age=60, stale-while-revalidate=600", async () => {
    expect((await ask("station=koeln-hbf&card=board&lang=de")).headers.get("cache-control")).toBe(STATION_CARD_PUBLIC);
    expect(STATION_CARD_PUBLIC).toBe("public, max-age=60, stale-while-revalidate=600, stale-if-error=600");
  });

  it("a person's choice, a place card or a station's place card stay private", async () => {
    for (const q of ["station=koeln-hbf&card=board&lang=de&platform=4", "station=koeln-hbf&card=board&lang=de&to=M%C3%BCnchen", "station=koeln-hbf&card=platforms&lang=de&access=1", "station=koeln-hbf&card=board&lang=de&side=arr", "place=koeln&card=roads&lang=de", "station=koeln-hbf&area=1&card=roads&lang=de"]) {
      expect((await ask(q)).headers.get("cache-control"), q).toBe("private, no-cache");
    }
  });

  it("a validator an edge weakened (W/) still matches, so an unchanged card is a 304 and not a full answer (prod 2026-10-28)", async () => {
    const etag = (await ask("station=koeln-hbf&card=board&lang=de")).headers.get("etag") ?? "";
    expect((await ask("station=koeln-hbf&card=board&lang=de", `W/${etag}`)).status).toBe(304);
    expect((await ask("station=koeln-hbf&card=board&lang=de", 'W/"x"')).status).toBe(200);
    expect(validatorOf(null)).toBeNull();
  });
});

describe("#1044 the station's facts, its graph and its title", () => {
  it("#1087: a railway station StaDa does not list credits the zHV in its graph, never StaDa", () => {
    const g = (JSON.parse(stationJsonLd("de", "Alsdorf, Annapark Bf", "/de/station/alsdorf-annapark-bf", { ...FACTS, lat: 50.87, lon: 6.16, source: "delfi_zhv" })) as { "@graph": Record<string, unknown>[] })["@graph"];
    const based = g.find((n) => n["@type"] === "TrainStation")!["isBasedOn"] as Record<string, unknown>;
    expect(based["name"]).toBe("DELFI zHV");
    expect(based["creditText"]).toBe("Haltestellendaten: DELFI e.V. (zentrales Haltestellenverzeichnis), CC BY 4.0, bearbeitet");
  });

  const ldOf = (facts: StationFacts | null) => {
    const g = (JSON.parse(stationJsonLd("de", "Köln Hbf", "/de/station/koeln-hbf", facts)) as { "@graph": Record<string, unknown>[] })["@graph"];
    return g.find((n) => n["@type"] === "TrainStation")!;
  };
  /** The schema rule the page must meet (#1044): a TrainStation with a name, a full address, a point, free entry and its credit. */
  const valid = (n: Record<string, unknown>): boolean => {
    const a = n["address"] as Record<string, unknown> | undefined;
    const geo = n["geo"] as Record<string, unknown> | undefined;
    const based = n["isBasedOn"] as Record<string, unknown> | undefined;
    return (
      n["@type"] === "TrainStation" &&
      typeof n["name"] === "string" &&
      a?.["@type"] === "PostalAddress" && typeof a["streetAddress"] === "string" && typeof a["postalCode"] === "string" && typeof a["addressLocality"] === "string" && a["addressCountry"] === "DE" &&
      geo?.["@type"] === "GeoCoordinates" && typeof geo["latitude"] === "number" && typeof geo["longitude"] === "number" &&
      n["isAccessibleForFree"] === true &&
      Array.isArray(n["amenityFeature"]) &&
      based?.["creditText"] === STADA_CREDIT.text && based["license"] === "https://creativecommons.org/licenses/by/4.0/"
    );
  };

  it("the TrainStation: address, point, facilities, free entry and StaDa's credit — and a mutant without address or geo is caught", () => {
    const n = ldOf(FACTS);
    expect(valid(n)).toBe(true);
    const without = (k: string): Record<string, unknown> => Object.fromEntries(Object.entries(n).filter(([x]) => x !== k));
    const noAddress = without("address");
    const noGeo = without("geo");
    expect(valid(noAddress)).toBe(false);
    expect(valid(noGeo)).toBe(false);
    expect(JSON.stringify(n)).not.toMatch(/Abfahrt|Verspätung|außer Betrieb/);
  });

  it("without facts: the name and the country only, and no credit for data it does not carry", () => {
    const n = ldOf(null);
    expect(n["address"]).toEqual({ "@type": "PostalAddress", addressCountry: "DE" });
    expect(n["isBasedOn"]).toBeUndefined();
  });

  it("the StaDa credit is the register's, its publisher the first part of the line", () => {
    expect(STADA_CREDIT.text).toBe("Bahnhofsdaten: Deutsche Bahn AG, DB API Marketplace, CC BY 4.0, bearbeitet");
    expect(STADA_CREDIT.creator.name).toBe("Deutsche Bahn AG");
  });

  it("a title names the station and its town, and the set of titles is unique", () => {
    expect(stationLabel("Köln Hbf", "Köln")).toBe("Köln Hbf");
    expect(stationLabel("Frankfurt (Main) Hbf", "Frankfurt am Main")).toBe("Frankfurt (Main) Hbf");
    expect(stationLabel("Kleinhalt", "Görlitz")).toBe("Kleinhalt (Görlitz)");
    expect(stationLabel("Kleinhalt", null)).toBe("Kleinhalt");
    expect(stationLabel("Mühlhausen", "Mühlhausen/Thüringen")).toBe("Mühlhausen (Mühlhausen/Thüringen)");
    // StaDa has "Neustadt (Holst)" and "Neustadt (Dosse)"; and two halts of one name in two towns
    const set = [
      ["Neustadt (Holst)", "Neustadt in Holstein"],
      ["Neustadt (Dosse)", "Neustadt (Dosse)"],
      ["Mühlhausen", "Mühlhausen/Thüringen"],
      ["Mühlhausen", "Mühlhausen (Kraichgau)"],
      ["Bahnhof Nord", "Erfurt"],
      ["Bahnhof Nord", "Halle (Saale)"],
    ] as const;
    for (const l of LIVE_LANGS) {
      const titles = set.map(([n, c]) => stationMeta(n, l, { street: null, zip: null, city: c }).title);
      expect(new Set(titles).size, l).toBe(titles.length);
      for (const [n] of set) expect(titles.some((x) => x.includes(n)), `${l} ${n}`).toBe(true);
    }
    expect(stationMeta("Bahnhof Nord", "de", { street: null, zip: null, city: "Erfurt" }).title).toContain("Bahnhof Nord (Erfurt)");
  });
});
