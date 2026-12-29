/**
 * Who a crawler is to the site, and what a page or a sitemap answers while its data cannot be told. No DNS query and no
 * provider call is made: since #55 the shell checks no address itself, the edge does.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { first } from "@viafrei/design/testing";
import { withAgentClass } from "../src/lib/agent-class.js";
import { DEGRADED_HEADER, DEGRADED_REFRESH_MAX_S, DEGRADED_WAIT_PARAM, degradedPage, degradedRefreshS, notAPerson } from "../src/lib/degraded.js";
import { untoldAnswer } from "../src/lib/page-answer.js";
import { clearHeldSitemaps, sitemapAnswer } from "../src/lib/sitemap-held.js";
import { claimedFamily, CRAWLER_FAMILIES } from "../src/overload/crawler-claims.js";
import { NGINX_RANGE_CHECKED, requestAgentClass, VERIFIED_BOT_HEADER } from "../src/overload/verified-class.js";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const read = (rel: string): string => readFileSync(join(REPO, rel), "utf8");
const walk = (dir: string, out: string[] = []): string[] => {
  for (const e of readdirSync(dir)) {
    if (e === "node_modules" || e === "dist" || e === "build" || e === "generated" || e.startsWith(".")) continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
};

const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const SPOOF_IP = "203.0.113.7";

describe("crawlers by address, checked at the edge (P7, P8, P9; #55)", () => {
  it("#55: the shell has no resolver and no range fetch — nothing under src/ imports node:dns, and the claims module imports only the lists", () => {
    const files = walk(join(REPO, "packages/web/src"));
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((f) => /from "(?:node:)?dns(?:\/promises)?"/.test(readFileSync(f, "utf8"))).map((f) => f.slice(REPO.length))).toEqual([]);
    expect(existsSync(join(REPO, "packages/web/src/overload/crawler-verify.ts"))).toBe(false);
    const text = read("packages/web/src/overload/crawler-claims.ts");
    expect([...text.matchAll(/^import[^"]*"([^"]+)"/gm)].map((m) => m[1])).toEqual(["../site/crawlers.js"]);
    expect(text).not.toMatch(/fetch\(|writeFile|appendFile|createWriteStream|logLine|console\.|pino/);
  });

  it("the closed list names the ten operators of the ruling and Seznam in thirteen families (OpenAI's search indexer apart, 2026-11-13, and GPTBot apart, #1306)", () => {
    expect(CRAWLER_FAMILIES.map((f) => f.name)).toEqual(["google", "bing", "seznam", "yandex", "apple", "duckduckgo", "openai-search", "openai-gptbot", "openai", "anthropic", "amazon", "meta", "perplexity"]);
    expect(claimedFamily(BROWSER)).toBeNull();
    expect(claimedFamily(GOOGLEBOT)?.name).toBe("google");
  });

  /** A public resolver or a setServers call: the shape P8 forbids. */
  const PUBLIC_RESOLVER = /setServers|(?<![\w.])(?:8\.8\.8\.8|8\.8\.4\.4|1\.1\.1\.1|1\.0\.0\.1|9\.9\.9\.9)(?![\w.])|dns\.google|cloudflare-dns|dns\.quad9/;
  // the digest half of P8 left with the digest: the retired platform runs nowhere, and its code is not in this repository
  it("P8: no public resolver and no setServers in the site", () => {
    const files = walk(join(REPO, "packages/web/src"));
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((f) => PUBLIC_RESOLVER.test(readFileSync(f, "utf8"))).map((f) => f.slice(REPO.length))).toEqual([]);
    expect(PUBLIC_RESOLVER.test("resolver.setServers(['1.1.1.1'])")).toBe(true);
  });
  // cross-repo(ops): the deploy's files are the private ops repository's
  it.skip("P8: no public resolver and no setServers in the deploy", () => {});
});

describe("#1205: a refused, late or failed fragment is a person's loading page, never their bare 503", () => {
  const req = (ua: string, extra: Record<string, string> = {}, path = "/en/station/hamburg-hbf"): Request =>
    new Request(`http://shell${path}`, { headers: { "user-agent": ua, ...extra } });

  it("a person (no class) gets the loading page in their language under a 503 with Retry-After: noindex, no-store, refreshing itself, marked degraded", async () => {
    const res = withAgentClass(null, () => untoldAnswer("en", req(BROWSER)));
    expect([res.status, res.headers.get("retry-after")]).toEqual([503, "60"]);
    expect(res.headers.get(DEGRADED_HEADER)).toBe("1");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const html = await res.text();
    expect(first(html, "html")?.attrs.lang).toBe("en");
    expect(first(html, 'meta[name="robots"]')?.attrs.content).toBe("noindex");
    expect(first(html, 'meta[http-equiv="refresh"]')?.attrs.content).toBe("5;url=/en/station/hamburg-hbf?vf_wait=1");
    expect(html).not.toMatch(/<script/);
  });

  it("a crawler gets the bare 503 with Retry-After", () => {
    for (const cls of ["search", "crawler", "seo"] as const) {
      const res = withAgentClass(cls, () => untoldAnswer("de", req(BROWSER)));
      expect(res.status, cls).toBe(503);
      expect(res.headers.get("retry-after")).toBe("60");
      expect(res.headers.get(DEGRADED_HEADER)).toBe("1");
    }
  });

  it("#1205 review: a claimed crawler, a user-triggered AI fetcher or the edge's verified bot is not a person — the bare 503, never the loading page", () => {
    const bots = [
      GOOGLEBOT,
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)",
    ];
    for (const ua of bots) {
      const r = withAgentClass(null, () => untoldAnswer("en", req(ua)));
      expect([r.status, r.body], ua).toEqual([503, null]);
      expect(r.headers.get("retry-after"), ua).toBe("60");
    }
    expect(withAgentClass(null, () => untoldAnswer("en", req(BROWSER, { [VERIFIED_BOT_HEADER]: "1" }))).body).toBeNull();
    expect(withAgentClass(null, () => notAPerson(new Headers({ "user-agent": BROWSER })))).toBe(false);
  });

  it("#1205 review: the degraded page's reload waits 5, 10, 20, 40, then 60 s for good, counted in the address it reloads", () => {
    expect([0, 1, 2, 3, 4, 5, 9, 40].map((n) => degradedRefreshS(n))).toEqual([5, 10, 20, 40, 60, 60, 60, 60]);
    expect(degradedRefreshS(-1)).toBe(5);
    expect(degradedRefreshS(Number.NaN)).toBe(5);
    expect(DEGRADED_REFRESH_MAX_S).toBe(60);
    const at = (q: string): string => /content="(\d+;url=[^"]*)"/.exec(degradedPage("de", new URL(`http://shell/de/place/koeln${q}`)))?.[1] ?? "";
    expect(at("")).toBe(`5;url=/de/place/koeln?${DEGRADED_WAIT_PARAM}=1`);
    expect(at("?vf_wait=1")).toBe("10;url=/de/place/koeln?vf_wait=2");
    expect(at("?r=a1&vf_wait=3")).toBe("40;url=/de/place/koeln?r=a1&amp;vf_wait=4");
    expect(at("?vf_wait=99")).toBe("60;url=/de/place/koeln?vf_wait=9");
    expect(at("?vf_wait=x")).toBe("5;url=/de/place/koeln?vf_wait=1");
  });

  it("the middleware logs a degraded answer (page_degraded), so the refusal stays counted", () => {
    expect(read("packages/web/src/middleware.ts")).toMatch(/headers\.get\(DEGRADED_HEADER\) !== null \|\| problems !== undefined\) logLine\(40, \{ kind: "page_degraded"/);
  });
});

describe("#1205: a sitemap the digest did not answer serves its last list, never an empty one", () => {
  it("built → held → served degraded on a miss; nothing held → the 503 with Retry-After", async () => {
    clearHeldSitemaps();
    expect(sitemapAnswer("sitemap-places-de", null, 300).status).toBe(503);
    const xml = '<?xml version="1.0"?><urlset><url><loc>https://viafrei.de/de/ort/koeln</loc></url></urlset>';
    const fresh = sitemapAnswer("sitemap-places-de", xml);
    expect(fresh.status).toBe(200);
    expect(fresh.headers.get(DEGRADED_HEADER)).toBeNull();
    const held = sitemapAnswer("sitemap-places-de", null);
    expect(held.status).toBe(200);
    expect(held.headers.get(DEGRADED_HEADER)).toBe("1");
    expect(await held.text()).toBe(xml);
    const other = sitemapAnswer("sitemap-places-en", null, 120);
    expect(other.status, "a list held for another address is not served").toBe(503);
    expect(other.headers.get("retry-after")).toBe("120");
    clearHeldSitemaps();
  });

  it("every sitemap route answers through the held store and none answers its own 503", () => {
    const dir = join(REPO, "packages/web/src/pages");
    const files = readdirSync(dir).filter((f) => /^sitemap-\w+-\[lang\]\.xml\.ts$/.test(f));
    expect(files.length).toBe(6);
    // each route answers through the shared builder (the one the boot warm-up builds with), which answers through sitemapInLang
    for (const f of files) {
      const src = readFileSync(join(dir, f), "utf8");
      const kind = /^sitemap-(\w+)-/.exec(f)?.[1] ?? "";
      expect(src, f).toContain(`export const GET: APIRoute = langRoute("${kind}");`);
      expect(src, f).not.toMatch(/status:\s*503/);
    }
    const builder = readFileSync(join(REPO, "packages/web/src/lib/sitemap-files.ts"), "utf8");
    expect(builder.match(/ sitemapInLang\(/g)?.length).toBe(1);
    expect(builder).not.toMatch(/status:\s*503/);
    // the parted kinds (owner 2026-12-21; #49 A had retired the charging parts): one `[file]` route each, answering
    // through `partedRoute`, whose index answers go through sitemapAnswer and whose parts through sitemapInLang
    const parted = readdirSync(dir).filter((f) => /^sitemap-\w+-\[file\]\.xml\.ts$/.test(f));
    expect(parted.sort()).toEqual(["sitemap-charging-[file].xml.ts", "sitemap-fuel-[file].xml.ts", "sitemap-stops-[file].xml.ts"]);
    for (const f of parted) expect(readFileSync(join(dir, f), "utf8"), f).toMatch(/export const GET: APIRoute = partedRoute\("\w+"\);/);
    const parts = readFileSync(join(REPO, "packages/web/src/lib/sitemap-parts.ts"), "utf8");
    expect([parts.match(/return sitemapAnswer\(/g)?.length, parts.match(/ sitemapInLang\(/g)?.length]).toEqual([1, 1]);
    expect(parts).not.toMatch(/status:\s*503/);
  });
});

describe("#1205: a VERIFIED crawler reads on its own lane", () => {
  const headers = (h: Record<string, string>): Headers => new Headers(h);

  it("verified Googlebot (nginx's range check: search) is on the search lane", () => {
    const h = { "user-agent": GOOGLEBOT, "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "search" };
    expect(requestAgentClass(headers(h))).toBe("search");
  });

  it("an unverified claim of Googlebot (nginx: crawler, outside Google's ranges) does not get the lane", () => {
    const h = { "user-agent": GOOGLEBOT, "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "crawler" };
    expect(requestAgentClass(headers(h))).toBe("crawler");
  });

  it("#1205 review: nginx's search class for a UA it did not range-check is not the search lane — SeznamBot", () => {
    const seznam = { "user-agent": "SeznamBot/4.0", "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "search" };
    expect(requestAgentClass(headers(seznam))).toBe("crawler");
    expect(requestAgentClass(headers({ ...seznam, "user-agent": BROWSER })), "any UA nginx called search").toBe("crawler");
  });

  it("#1205 review: the edge's marker x-vf-verified-bot: 1 is the search lane; any other value does nothing", () => {
    const claude = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)";
    const h = { "user-agent": claude, "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "crawler", [VERIFIED_BOT_HEADER]: "1" };
    expect(requestAgentClass(headers(h))).toBe("search");
    for (const v of ["true", "0", "", "yes", "11", "1,1"]) {
      const hv = { ...h, [VERIFIED_BOT_HEADER]: v };
      expect(requestAgentClass(headers(hv)), JSON.stringify(v)).not.toBe("search");
    }
  });

  it("a browser is a person; nginx's class of an SEO tool is kept", () => {
    expect(requestAgentClass(headers({ "user-agent": BROWSER, "x-forwarded-for": SPOOF_IP }))).toBeNull();
    expect(requestAgentClass(headers({ "user-agent": "SemrushBot/7", "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "seo" }))).toBe("seo");
  });

  // 2026-12-17 (prod: PerplexityBot from its published ranges refused `over_share`): nginx range-checks only Google's
  // and Bing's claims for its `search` class; it classes Perplexity's and OpenAI's agents `crawler` (or none) and does
  // not forward its range bit, so the shell can prove them only by the edge's marker
  describe("PerplexityBot and OpenAI's agents: the marker proves them; nginx's class alone never does", () => {
    const PPLX = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)";
    const PPLX_USER = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)";
    const OAI = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)";
    const GPT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.1; +https://openai.com/gptbot)";
    const CHATGPT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot";
    const AGENTS = [PPLX, PPLX_USER, OAI, GPT, CHATGPT];

    it("the range-checked list is exactly nginx's $vf_ua_verify claims: Google's and Bing's, none of these", () => {
      expect(NGINX_RANGE_CHECKED.source).toBe("googlebot|google-inspectiontool|googleother|bingbot");
      for (const ua of AGENTS) expect(NGINX_RANGE_CHECKED.test(ua), ua).toBe(false);
    });

    it("proved (the edge's marker): the search lane, whatever nginx's class", () => {
      for (const ua of AGENTS) {
        for (const nginx of [{ "x-vf-agent-class": "crawler" }, {}]) {
          const h = { "user-agent": ua, "x-forwarded-for": SPOOF_IP, ...nginx, [VERIFIED_BOT_HEADER]: "1" };
          expect(requestAgentClass(headers(h)), ua).toBe("search");
        }
      }
    });

    it("unproved (no marker): the crawler lane, as nginx's crawler class or none", () => {
      for (const ua of AGENTS) {
        for (const nginx of [{ "x-vf-agent-class": "crawler" }, {}]) {
          const h = { "user-agent": ua, "x-forwarded-for": SPOOF_IP, ...nginx };
          expect(requestAgentClass(headers(h)), ua).toBe("crawler");
        }
      }
    });

    it("a spoof nginx calls search by an unchecked engine's name beside the assistant's is not the lane (widening the list would lift it)", () => {
      const widened = new RegExp(`${NGINX_RANGE_CHECKED.source}|perplexitybot|perplexity-user|oai-searchbot|gptbot|chatgpt-user`, "i");
      for (const ua of [`Applebot/0.1 ${PPLX}`, `SeznamBot/4.0 ${OAI}`, `DuckDuckBot/1.1 ${GPT}`]) {
        const h = { "user-agent": ua, "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "search" };
        expect(requestAgentClass(headers(h)), ua).toBe("crawler");
        // the mutant: the list widened to the assistants' names would take this spoof onto the lane
        expect(widened.test(ua), ua).toBe(true);
      }
    });
  });

  // cross-repo(ops): the edge's $vf_ua_verify map is the private ops repository's configuration
  it.skip("#1205 review S1: nginx's range-checked claims are the same list as its $vf_ua_verify map", () => {});

  // cross-repo(ops): the range generator and the edge's configuration are the private ops repository's
  it.skip("#1205 review N6: nor in the generator or either conf", () => {});

  it("#1205 review S2: an SEO tool keeps nginx's seo class even when the edge vouches for it; a verified search engine or AI assistant is the lane, a verified training crawler is not (#1290)", () => {
    for (const ua of ["Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)", "Mozilla/5.0 (compatible; SemrushBot/7~bl; +http://www.semrush.com/bot.html)"]) {
      expect(requestAgentClass(headers({ "user-agent": ua, "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "seo", [VERIFIED_BOT_HEADER]: "1" })), ua).toBe("seo");
    }
    const meta = "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)";
    // #1290 (owner 2026-11-12): a training crawler is no AI assistant — the crawler lane, however verified
    expect(requestAgentClass(headers({ "user-agent": meta, "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "crawler", [VERIFIED_BOT_HEADER]: "1" }))).toBe("crawler");
    const fetcher = "Mozilla/5.0 (compatible; meta-externalfetcher/1.1)";
    expect(requestAgentClass(headers({ "user-agent": fetcher, "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "crawler", [VERIFIED_BOT_HEADER]: "1" }))).toBe("search");
    expect(requestAgentClass(headers({ "user-agent": GOOGLEBOT, "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "crawler", [VERIFIED_BOT_HEADER]: "1" }))).toBe("search");
  });

  it("the middleware runs the request under the address-checked class", () => {
    expect(read("packages/web/src/middleware.ts")).toMatch(/const cls = requestAgentClass\(context\.request\.headers\);\s*return withAgentClass\(cls,/);
  });
});
