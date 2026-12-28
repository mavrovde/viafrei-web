/**
 * "Redirect once" (owner 2026-10-27, 2.4.4): a visitor ENTERING on a German page is sent once to the same page in
 * their language; a click in the language menu keeps the choice in `vf_lang`, told by the menu's script. Every condition of
 * `src/i18n/lang-redirect.ts` is judged here in both directions, then the Response the middleware returns.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  LANG_COOKIE_MAX_AGE_S,
  decideLanguage,
  hasLangChoice,
  langOfPath,
  languageResponse,
  mayRedirect,
  twinPath,
  type LangDecision,
} from "../src/i18n/lang-redirect.js";
import { LIVE_LANGS, PAGES, pathFor } from "../src/site/pages.js";
import { CSP_NO_SCRIPT, SECURITY_HEADERS, securedRedirect } from "../src/security/csp.js";
import { PRIVACY } from "./privacy-notice.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string): string => readFileSync(join(ROOT, p), "utf8");

const CHROME = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
/** A first page view from a search engine, as a current browser sends it. */
const ENTRY: Readonly<Record<string, string>> = { "user-agent": CHROME, "accept-language": "bg-BG,bg;q=0.9", "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", host: "viafrei.de", referer: "https://www.google.com/" };

function decide(path: string, over: Readonly<Record<string, string | null>> = {}, method = "GET"): LangDecision {
  const h = new Headers();
  for (const [k, v] of Object.entries({ ...ENTRY, ...over })) if (v !== null) h.set(k, v);
  return decideLanguage(method, new URL(`http://viafrei.de${path}`), h);
}
const to = (d: LangDecision): string | null => (d.kind === "redirect" ? d.location : null);

describe("the decision table (2.4.4)", () => {
  it("a Bulgarian browser entering on a German page goes to the same page in Bulgarian", () => {
    expect(to(decide("/de/connect"))).toBe("/bg/connect");
    expect(to(decide("/de"))).toBe("/bg");
    expect(decide("/de/connect")).toMatchObject({ kind: "redirect", lang: "bg" });
  });

  it("German, no header, `*` and an unsupported language stay German", () => {
    expect(to(decide("/de/connect", { "accept-language": "de-DE,de;q=0.9" }))).toBeNull();
    expect(decide("/de/connect", { "accept-language": null })).toMatchObject({ kind: "none", why: "no Accept-Language" });
    expect(decide("/de/connect", { "accept-language": "" })).toMatchObject({ kind: "none", why: "no Accept-Language" });
    expect(to(decide("/de/connect", { "accept-language": "*" }))).toBeNull();
    expect(to(decide("/de/connect", { "accept-language": "ja-JP" }))).toBeNull();
    expect(to(decide("/de/connect", { "accept-language": "ar,zh;q=0.5" }))).toBeNull();
  });

  it("a region tag matches its base when that base is live: fr-CA → fr (French is live since #753)", () => {
    expect((LIVE_LANGS as readonly string[]).includes("fr")).toBe(true);
    expect(to(decide("/de/business", { "accept-language": "fr-CA" }))).toBe("/fr/business");
  });

  it("the visitor's own order and q-values: en-US,de;q=0.9 → en; de first → none", () => {
    expect(to(decide("/de/developers", { "accept-language": "en-US,de;q=0.9" }))).toBe("/en/developers");
    expect(to(decide("/de/developers", { "accept-language": "de;q=1,en-US;q=0.9" }))).toBeNull();
    expect(to(decide("/de/developers", { "accept-language": "en;q=0.1,de;q=0.9" }))).toBeNull();
  });

  it("same-origin navigation is never redirected: Sec-Fetch-Site same-origin, or a Referer on our host", () => {
    expect(decide("/de/connect", { "sec-fetch-site": "same-origin", referer: null })).toMatchObject({ kind: "none", why: "same-origin navigation" });
    expect(decide("/de/connect", { "sec-fetch-site": null, referer: "https://viafrei.de/bg" })).toMatchObject({ kind: "none", why: "same-origin navigation" });
    expect(decide("/de/connect", { "sec-fetch-site": null, referer: "not a url" })).toMatchObject({ kind: "none" });
  });

  it("…while a first entry is: a foreign Referer, no Referer, a typed address (none), another site of ours (same-site)", () => {
    expect(to(decide("/de/connect", { referer: "https://duckduckgo.com/" }))).toBe("/bg/connect");
    expect(to(decide("/de/connect", { referer: null }))).toBe("/bg/connect");
    expect(to(decide("/de/connect", { referer: null, "sec-fetch-site": "none" }))).toBe("/bg/connect");
    expect(to(decide("/de/connect", { referer: null, "sec-fetch-site": null }))).toBe("/bg/connect");
    expect(to(decide("/de/connect", { referer: "https://mcp.viafrei.de/", "sec-fetch-site": "same-site" }))).toBe("/bg/connect");
  });

  it("a fetch or a prefetch is not a page entry", () => {
    expect(decide("/de/connect", { "sec-fetch-mode": "cors" })).toMatchObject({ kind: "none", why: "not a navigation" });
    expect(decide("/de/connect", { "sec-fetch-mode": "no-cors" })).toMatchObject({ kind: "none" });
  });

  it("owner rule 2026-10-27: a visitor who chose a language before is never switched again — bg or de, whatever the browser says", () => {
    expect(decide("/de/connect", { cookie: "vf_lang=bg" })).toMatchObject({ kind: "none", why: "chose a language before" });
    expect(decide("/de/connect", { cookie: "vf_lang=de" })).toMatchObject({ kind: "none", why: "chose a language before" });
    expect(decide("/de/connect", { cookie: "_ga=GA1.1.1; vf_lang=de", "accept-language": "en-US" })).toMatchObject({ kind: "none", why: "chose a language before" });
    expect(decide("/de/place/koeln", { cookie: "vf_lang=bg", "accept-language": "en-US" })).toMatchObject({ kind: "none" });
    expect(hasLangChoice("vf_lang=xx")).toBe(true);
  });

  it("…an empty or differently named cookie is no choice, and the header decides", () => {
    expect(to(decide("/de/connect", { cookie: "vf_lang=", "accept-language": "en" }))).toBe("/en/connect");
    expect(to(decide("/de/connect", { cookie: "vf_langx=bg", "accept-language": "en" }))).toBe("/en/connect");
    expect(to(decide("/de/connect", { cookie: "_ga=GA1.1.1", "accept-language": "en" }))).toBe("/en/connect");
  });

  it("robots are never redirected — the person gate's list, headless browsers and Lighthouse included", () => {
    for (const ua of ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0)", "GPTBot/1.1", "meta-externalagent/1.1", "Mozilla/5.0 HeadlessChrome/141.0.0.0", "Chrome-Lighthouse"]) {
      expect(decide("/de/connect", { "user-agent": ua }), ua).toMatchObject({ kind: "none", why: "a robot" });
    }
  });

  it("the query string is kept", () => {
    expect(to(decide("/de/place/koeln?topics=roads,fuel"))).toBe("/bg/place/koeln?topics=roads,fuel");
    expect(to(decide("/de?r=auto"))).toBe("/bg?r=auto");
  });

  it("HEAD, POST and every other method pass untouched", () => {
    for (const m of ["HEAD", "POST", "PUT", "OPTIONS"]) expect(decide("/de/connect", {}, m).kind, m).toBe("none");
  });

  it("places, stations and motorway addresses go to their twin; the route words are the same in every language", () => {
    expect(to(decide("/de/place/muenchen"))).toBe("/bg/place/muenchen");
    expect(to(decide("/de/station/koeln-hbf"))).toBe("/bg/station/koeln-hbf");
    expect(to(decide("/de/station"))).toBe("/bg/station");
    expect(to(decide("/de/autobahn"))).toBe("/bg/autobahn");
    expect(to(decide("/de/autobahn/a7"))).toBe("/bg/autobahn/a7");
    expect(to(decide("/de/autobahn/a7/nesselwang-to-kempten/towards-wuerzburg"))).toBe("/bg/autobahn/a7/nesselwang-to-kempten/towards-wuerzburg");
    expect(to(decide("/de/autobahn/a7/exit-138-nesselwang"))).toBe("/bg/autobahn/a7/exit-138-nesselwang");
    expect(to(decide("/de/news"))).toBe("/bg/news");
    expect(to(decide("/de/fuel"))).toBe("/bg/fuel");
  });

  it("a page with no twin in the target language is never a redirect", () => {
    for (const p of [
      "/", "/impressum", "/datenschutz", "/terms", "/de/impressum", "/de/404", "/de/", "/de/news.xml", "/de/nope",
      "/de/neuigkeiten", "/de/place/K%C3%B6ln", "/de/place/05315000", "/de/station/index", "/de/autobahn/A7", "/de/autobahn/a%203",
      "/de/autobahn/a7/", "/de/autobahn/x7", "/de/place/koeln/extra",
      "/en/connect", "/bg", "/sitemap.xml", "/sitemap-places-de.xml", "/robots.txt", "/llms.txt", "/llms-full.txt", "/_a/site.css",
      "/fragment/tile", "/api/x", "/healthz", "/deutsch",
    ]) {
      expect(mayRedirect(p), p).toBe(false);
      expect(to(decide(p)), p).toBeNull();
    }
  });

  it("every German page of the map but the legal ones and the 404 has a twin in every live language, and it is pathFor's", () => {
    for (const page of PAGES) {
      for (const l of LIVE_LANGS) {
        const want = page.legal || page.id === "404" ? null : pathFor(page.id, l);
        expect(twinPath(pathFor(page.id, "de"), l), `${page.id} ${l}`).toBe(want);
      }
    }
  });
});

describe("the language menu's choice (vf_lang)", () => {
  const OURS = { "sec-fetch-site": "same-origin", "sec-fetch-mode": "no-cors" };

  it("the menu's own POST to the address chosen keeps that page's language, German and the current one included", () => {
    const kept = ["/de/connect", "/bg/connect", "/en", "/datenschutz", "/uk/autobahn/a7", "/ru/place/koeln"].map((p) => decide(p, OURS, "POST"));
    expect(kept).toEqual(["de", "bg", "en", "de", "uk", "ru"].map((cookie) => ({ kind: "keep", cookie })));
  });

  it("an old browser (no Sec-Fetch-Site) is ours with our page as Referer (same-origin, #1110); saying neither, it keeps nothing", () => {
    expect(SECURITY_HEADERS["Referrer-Policy"]).toBe("same-origin");
    const old = (referer: string | null): string => decide("/de/connect", { "sec-fetch-site": null, referer }, "POST").kind;
    expect([old("https://viafrei.de/bg/connect"), old(null), old(""), old("https://evil.example/")]).toEqual(["keep", "none", "none", "none"]);
  });

  it("a POST from another site, or to an address in no language, keeps nothing", () => {
    for (const site of ["cross-site", "same-site", "none"]) expect(decide("/de/connect", { "sec-fetch-site": site }, "POST").kind, site).toBe("none");
    expect(["/", "/fragment/sources", "//evil.example/de"].map((p) => decideLanguage("POST", new URL(`http://viafrei.de${p}`), new Headers(OURS)).kind)).toEqual(["none", "none", "none"]);
  });

  it("the old marker's address leads for good to the clean one, for a GET and a HEAD, the rest of the query kept", () => {
    for (const m of ["GET", "HEAD"]) {
      const at = ["/de/connect?setlang=1", "/?setlang=1", "/datenschutz?setlang=1", "/de/autobahn/a7?towards=x&setlang=1", "/en?setlang="].map((p) => decide(p, { "user-agent": "Googlebot/2.1" }, m));
      expect(at, m).toEqual(["/de/connect", "/", "/datenschutz", "/de/autobahn/a7?towards=x", "/en"].map((location) => ({ kind: "pick", location, cookie: null })));
    }
  });

  it("…from a page of ours still open from before it keeps the choice; from another site, or typed, it keeps none", () => {
    const cookie = (h: Readonly<Record<string, string | null>>): unknown => decide("/bg/connect?setlang=1", h);
    expect(cookie({ "sec-fetch-site": "same-origin" })).toMatchObject({ cookie: "bg" });
    for (const h of [{ "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "none" }, { "sec-fetch-site": null, referer: null }]) expect(cookie(h)).toMatchObject({ kind: "pick", cookie: null });
  });

  it("a marker on an address in no language is no address of ours: no redirect to another host", () => {
    expect(["/fragment/x?setlang=1", "//evil.example?setlang=1"].map((p) => decideLanguage("GET", new URL(`http://viafrei.de${p}`), new Headers()).kind)).toEqual(["none", "none"]);
  });

  it("hasLangChoice and langOfPath", () => {
    expect(hasLangChoice(null)).toBe(false);
    expect(hasLangChoice("a=1; vf_lang=uk; b=2")).toBe(true);
    expect(hasLangChoice("a=1")).toBe(false);
    expect(langOfPath("/ru/place/koeln")).toBe("ru");
    expect(langOfPath("/impressum")).toBe("de");
    expect(langOfPath("/")).toBeNull();
  });
});

describe("the responses", () => {
  it("a redirect is a 302 to the twin, private and no-store, varying with the language headers, and sets no cookie", () => {
    const r = languageResponse(decide("/de/connect?x=1"));
    expect(r?.status).toBe(302);
    expect(r?.headers.get("location")).toBe("/bg/connect?x=1");
    expect(r?.headers.get("cache-control")).toBe("private, no-store");
    expect(r?.headers.get("vary")).toBe("Accept-Language, Cookie");
    expect(r?.headers.get("set-cookie")).toBeNull();
  });

  const cookie = `vf_lang=de; Path=/; Max-Age=${String(LANG_COOKIE_MAX_AGE_S)}; SameSite=Lax; Secure; HttpOnly`;
  const wire = (r: Response | null): readonly unknown[] => [r?.status, ...["location", "cache-control", "vary", "set-cookie"].map((h) => r?.headers.get(h))];

  it("the menu's choice is a 204 with the first-party cookie: Path=/, a year, Lax, Secure, HttpOnly; no cache keeps it", () => {
    expect(wire(languageResponse(decide("/de/connect", { "sec-fetch-site": "same-origin" }, "POST")))).toEqual([204, null, "private, no-store", "Accept-Language, Cookie", cookie]);
    expect(LANG_COOKIE_MAX_AGE_S).toBe(31_536_000);
  });

  it("the old marker's address is a 301; no cache keeps it, for one visitor's carries the cookie and the next one's does not", () => {
    expect(wire(languageResponse(decide("/de/connect?setlang=1", { "sec-fetch-site": "same-origin" })))).toEqual([301, "/de/connect", "private, no-store", "Accept-Language, Cookie", cookie]);
    expect(wire(languageResponse(decide("/de/connect?setlang=1")))).toEqual([301, "/de/connect", "private, no-store", "Accept-Language, Cookie", null]);
  });

  it("nothing to do is no response at all", () => {
    expect(languageResponse(decide("/de/connect", { "accept-language": "de" }))).toBeNull();
  });
});

describe("a redirect carries the page's security headers (2.4.4 review N1)", () => {
  it("the old marker's 301 with its cookie and the legacy 301 keep their own headers and gain the CSP and SECURITY_HEADERS", () => {
    const pick = securedRedirect(languageResponse(decide("/de/connect?setlang=1", { "sec-fetch-site": "same-origin" }))!);
    const legacy = securedRedirect(new Response(null, { status: 301, headers: { location: "/de/place/koeln", "cache-control": "public, max-age=86400" } }));
    for (const r of [pick, legacy]) {
      expect(r.headers.get("content-security-policy")).toBe(CSP_NO_SCRIPT);
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) expect(r.headers.get(k), k).toBe(v);
      expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    }
    expect(pick.status).toBe(301);
    expect(pick.headers.get("location")).toBe("/de/connect");
    expect(pick.headers.get("cache-control")).toBe("private, no-store");
    expect(pick.headers.get("vary")).toBe("Accept-Language, Cookie");
    expect(pick.headers.get("set-cookie")).toMatch(/^vf_lang=de; /);
    expect(legacy.status).toBe(301);
    expect(legacy.headers.get("location")).toBe("/de/place/koeln");
    expect(legacy.headers.get("cache-control")).toBe("public, max-age=86400");
  });

  it("the middleware returns both redirects through securedRedirect, never bare", () => {
    const mw = read("src/middleware.ts");
    expect(mw).toContain("if (old?.state === \"moved\") return securedRedirect(new Response(null, codeOf(old)));");
    expect(mw).toContain("if (switched !== null) return securedRedirect(switched);");
    expect(mw).not.toMatch(/return (?:legacy|switched);/);
  });
});

describe("wired once, in the middleware, before the page renders", () => {
  it("the middleware returns the decision's response before next(), and marks a German page that may redirect", () => {
    const mw = read("src/middleware.ts");
    const at = mw.indexOf("languageResponse(decideLanguage(context.request.method, context.url, context.request.headers))");
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(mw.indexOf("inApiProblems(seen, () => (old === null ? next()"));
    expect(mw).toContain("mayRedirect(context.url.pathname)");
    expect(mw).toContain('headers.set("Cache-Control", "private, no-cache")');
  });
});

describe("the Datenschutz page names the cookie (German, so on every language's page)", () => {
  it("a 'Sprachauswahl' section names vf_lang, the click, the year, § 25 Abs. 2 Nr. 2 TDDDG; the no-tag § 5 no longer says 'keine Cookies'", () => {
    const src = PRIVACY.replace(/\s+/g, " ");
    // structure, not literal markup (#922 B2): the section's anchor, its heading word and the cookie's name
    expect(src).toMatch(/id="sprache"[^>]*>\s*Sprachauswahl/);
    expect(src).toMatch(/>\s*vf_lang\s*</);
    expect(src).toContain("Es wird nur durch diesen Klick gesetzt");
    expect(src).toContain("läuft nach einem Jahr ab");
    expect(src).toContain("§ 25 Abs. 2 Nr. 2 TDDDG) und erfordert daher keine Einwilligung");
    expect(src).toContain("Solange das Cookie besteht, leiten wir Sie nie mehr automatisch weiter");
    expect(src).not.toContain("Diese Seite setzt keine Cookies");
    // 2.4.4 review N5: before consent no cookie of GOOGLE's (or Microsoft's) is set — vf_lang may exist, so never "kein Cookie" bare
    expect(src).toContain("es entsteht keine Verbindung zu Google und es wird kein Cookie von Google gesetzt (Google Consent Mode v2 im Basic-Modus)");
    expect(src).toContain("bis dahin entsteht keine Verbindung zu Microsoft und es wird kein Cookie von Microsoft gesetzt.");
    expect(src).not.toMatch(/es wird kein Cookie gesetzt/);
  });
});
