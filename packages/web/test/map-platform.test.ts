/**
 * #944 in the shell, with the data steward's conditions of 2026-10-23:
 *
 *  - condition 9: the User-Agent is reduced to android | ios | other first thing
 *    in the middleware, only that value reaches a fragment's address (`map=`) and
 *    so every cache key; no Accept-CH header is set anywhere;
 *  - AC 5: a fragment kept for one platform is never served to another — by the
 *    fragment cache (the private ops repository's: key `$uri|$args`);
 *  - condition 6: a click on a map-app link is no analytics event.
 *
 * Retired with the digest (the site reads viafrei-api alone): AC 1/AC 3 and conditions 1 and 5, the sweep over the
 * digest's fragments in three platforms. The site writes each map link once (`blocks/map-app.ts`: the OSM link and
 * the platform slot) and the middleware resolves the slot for the visitor: `map-app-13.test.ts` holds both ("writes
 * the OSM link at five decimals and the main app's slot", "resolves every slot into the platform's link", "an iPhone
 * gets Apple's link, a desktop Google's, and no slot leaves").
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mapPlatformOfUserAgent } from "@viafrei/design";
import { clickEvent, factsOf } from "../src/analytics/listener.js";
import { mapQuery } from "../src/lib/tiles.js";
import { varyWith } from "../src/lib/vary.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const ROOT = new URL("../../../", import.meta.url);
const read = (p: string): string => readFileSync(new URL(p, ROOT), "utf8");

describe("condition 9: the platform, reduced first and alone", () => {
  it("the middleware reduces the User-Agent before anything else and keeps nothing but the platform", () => {
    const src = read("packages/web/src/middleware.ts");
    // #1141: the request's handler, which the exported middleware runs inside the agent-class scope
    // #1235: typed to answer a Response on every path, so the staging wrapper can always set its header
    const body = src.slice(src.indexOf("const handle = async (context: Parameters<Handler>[0], next: Parameters<Handler>[1]): Promise<Response> => {"));
    expect(src).toContain("const handle = async (context: Parameters<Handler>[0], next: Parameters<Handler>[1]): Promise<Response> => {");
    const first = body.split("\n").find((l) => /^\s+[a-z]/.test(l) && !l.trim().startsWith("//"));
    expect(first?.trim()).toBe('context.locals.mapPlatform = mapPlatformOfUserAgent(context.request.headers.get("user-agent"));');
    // the middleware reads the header once, by that line; the fragment fetchers and the log line never read it (no new User-Agent logging)
    const reads = (f: string): number => (read(`packages/web/${f}`).match(/headers\.get\(["']user-agent["']\)/gi) ?? []).length;
    expect(reads("src/middleware.ts")).toBe(1);
    for (const f of ["src/lib/tiles.ts", "src/lib/place.ts", "src/lib/motorway.ts", "src/lib/motorway-around.ts", "src/lib/motorway-fuel.ts", "src/lib/fragment-route.ts", "src/lib/log.ts"]) expect(reads(f), f).toBe(0);
  });

  it("no Accept-CH anywhere in the shell or its security headers", () => {
    for (const f of ["packages/web/src/middleware.ts", "packages/web/src/security/csp.ts"]) expect(read(f), f).not.toMatch(/["'`](?:accept-ch|critical-ch)["'`]|add_header\s+(?:accept-ch|critical-ch)/i);
  });
  // cross-repo(ops): the nginx configuration of the edge and the fragment cache is the private ops repository's
  it.skip("no Accept-CH anywhere in the nginx configuration", () => {});

  it("only three values reach a fragment's address, and other adds nothing to a URL", () => {
    expect(mapQuery({ mapPlatform: "android" })).toBe("&map=android");
    expect(mapQuery({ mapPlatform: "ios" })).toBe("&map=ios");
    expect(mapQuery({ mapPlatform: "other" })).toBe("");
    expect(mapQuery({})).toBe("");
    expect(mapPlatformOfUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36")).toBe("android");
  });

  it("every HTML answer varies on User-Agent, added once to what the page said", () => {
    expect(varyWith(null, "User-Agent")).toBe("User-Agent");
    expect(varyWith("Accept-Language, X-Forwarded-For", "User-Agent")).toBe("Accept-Language, X-Forwarded-For, User-Agent");
    expect(varyWith("accept-language, user-agent", "User-Agent")).toBe("accept-language, user-agent");
    expect(varyWith("*", "User-Agent")).toBe("*");
  });
});

describe("condition 6: a click on a map-app link is never an event", () => {
  const hrefs = ["https://www.google.com/maps/search/?api=1&query=49.45679%2C11.08111", "https://maps.apple.com/place?coordinate=49.45679,11.08111", "geo:49.45679,11.08111?q=49.45679,11.08111", "https://maps.apple.com/search?query=Hauptstr.%201"];
  for (const href of hrefs)
    it(href.slice(0, 32), () => {
      for (const where of [".hero", ".site-head", ".audience", ".moment", ".start", null])
        for (const tile of [true, false]) {
          const el = { getAttribute: (n: string) => (n === "href" ? href : null), closest: (sel: string) => (sel === where || (tile && sel.includes(".tile")) ? {} : null) };
          for (const lang of LIVE_LANGS) expect(clickEvent(factsOf(el), lang)).toBeNull();
        }
    });
});

describe("AC 5: the fragment cache's key carries the platform", () => {
  // cross-repo(ops): the fragment cache's key is the private ops repository's configuration
  it.skip("fragcache keys on the path and the whole query the shell sent", () => {});
});
