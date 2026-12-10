/**
 * The map links of the API's pages (viafrei-web#13, the main app's): the OSM link at the row's own point and a
 * slot the middleware turns into the visitor's platform link; the slot's form is the main app's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { all } from "@viafrei/design/testing";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { mapAppSlot, mapLink, mapPart, resolveMapApps } from "../src/blocks/map-app.js";
import { clearHeldPages } from "../src/lib/page-held.js";

vi.mock("astro:middleware", () => ({ defineMiddleware: <T>(f: T): T => f }));

describe("the map link and its platform slot", () => {
  it("writes the OSM link at five decimals and the main app's slot; nothing for no point or a point abroad", () => {
    const h = mapLink("de", 50.942999, 6.958731);
    expect(all(h, "a").map((x) => x.attrs["href"])).toEqual(["https://www.openstreetmap.org/?mlat=50.94300&mlon=6.95873#map=15/50.94300/6.95873"]);
    expect(h.endsWith("<!--vf-map:de:p:50.94300,6.95873-->")).toBe(true);
    expect(mapLink("de", null, 6.9)).toBe("");
    expect(mapLink("de", 48.85, 2.35)).toBe("");
    expect(mapPart("en", 50.94, 6.95).startsWith(" · <a ")).toBe(true);
    expect(mapPart("en", undefined, undefined)).toBe("");
  });

  it("resolves every slot into the platform's link in the slot's language, and drops one that does not parse", () => {
    const h = `<p>${mapLink("de", 50.943, 6.95873)}</p><p>${mapLink("fr", 50.943, 6.95873)}</p>`;
    const ios = resolveMapApps(h, "ios");
    expect(ios).not.toContain("<!--");
    expect(all(ios, "a").map((x) => x.attrs["href"])).toEqual([
      "https://www.openstreetmap.org/?mlat=50.94300&mlon=6.95873#map=15/50.94300/6.95873",
      "https://maps.apple.com/place?coordinate=50.94300,6.95873",
      "https://www.openstreetmap.org/?mlat=50.94300&mlon=6.95873#map=15/50.94300/6.95873",
      "https://maps.apple.com/place?coordinate=50.94300,6.95873",
    ]);
    expect(ios).toContain(`>${BLOCKS_COPY.de.entries.mapApp.apple}</a>`);
    expect(ios).toContain(`>${BLOCKS_COPY.fr.entries.mapApp.apple}</a>`);
    expect(all(resolveMapApps(h, "android"), "a")[1]?.attrs["href"]).toBe("geo:50.94300,6.95873?q=50.94300,6.95873");
    expect(all(resolveMapApps(h, "other"), "a")[1]?.attrs["href"]).toBe("https://www.google.com/maps/search/?api=1&query=50.94300%2C6.95873");
    expect(resolveMapApps("a<!--vf-map:xx:p:50.94300,6.95873-->b<!--vf-map:de:p:5,6-->c", "other")).toBe("abc");
    expect(resolveMapApps("<p>none</p>", "ios")).toBe("<p>none</p>");
    // a search slot that does not decode, or decodes to nothing, is dropped too
    expect(resolveMapApps("a<!--vf-map:de:q:%E0%A4%A-->b<!--vf-map:de:q:%20%20-->c", "other")).toBe("abc");
  });

  it("encodes an address search so the comment holds no dash, and resolves it back", () => {
    const slot = mapAppSlot({ kind: "search", query: "Musterweg 1-3, Köln" }, "de");
    expect(slot.slice("<!--vf-map:de:q:".length, -"-->".length)).not.toContain("-");
    expect(all(resolveMapApps(slot, "other"), "a")[0]?.attrs["href"]).toContain("Musterweg");
  });
});

describe("the middleware answers the slots with the visitor's platform", () => {
  type Mw = (context: unknown, next: () => Promise<Response>) => Promise<Response>;
  beforeEach(() => {
    clearHeldPages();
    // the pressure probe answers "not saturated"; every other read is a small answer, so nothing leaves the test
    vi.stubGlobal("fetch", (url: string) => Promise.resolve(url.endsWith("/v1/pressure") ? new Response(JSON.stringify({ data: { state: "ok" } }), { status: 200, headers: { "content-type": "application/json" } }) : new Response("[]", { status: 200, headers: { "content-type": "application/json" } })));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearHeldPages();
  });
  // the browser-identity strings of an iPhone and a desktop (the middleware reduces them to ios | other)
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
  const DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
  const served = async (ua: string): Promise<string> => {
    const { onRequest } = (await import("../src/middleware.js")) as unknown as { onRequest: Mw };
    const url = new URL("http://127.0.0.1/de/bahnhof/koeln-hbf");
    const body = `<!doctype html><html><head></head><body><p>${mapLink("de", 50.943, 6.95873)}</p></body></html>`;
    const r = await onRequest({ request: new Request(url, { headers: { "user-agent": ua } }), url, locals: {}, routePattern: "/[lang]/bahnhof/[slug]" }, () => Promise.resolve(new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } })));
    return r.text();
  };

  it("an iPhone gets Apple's link, a desktop Google's, and no slot leaves", async () => {
    const ios = await served(IPHONE);
    expect(ios).not.toContain("<!--vf-map");
    expect(all(ios, "a").map((x) => x.attrs["href"])[1]).toBe("https://maps.apple.com/place?coordinate=50.94300,6.95873");
    const other = await served(DESKTOP);
    expect(other).not.toContain("<!--vf-map");
    expect(all(other, "a").map((x) => x.attrs["href"])[1]).toBe("https://www.google.com/maps/search/?api=1&query=50.94300%2C6.95873");
  });
});
