/**
 * #1184 phase 2: the overload challenge and the crawler check, against the data-steward ruling of 2026-11-04
 * (P1–P12). No DNS query and no provider call is made: since #55 the shell checks no address itself, the edge does.
 */
import { createHash, webcrypto } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { all, first, text as textOf } from "@viafrei/design/testing";
import { challengePage, DB_PAGE, GUARD_S, OVER_SHARE_RETRY_AFTER_S, overloadGate, PASS_ROUTE, passRoute, POW_BATCH, refusalStatus, RETRY_AFTER_S, solvePass, type OverloadDeps } from "../src/overload/challenge.js";
import { CHALLENGE_COPY } from "../src/overload/copy.js";
import { claimedFamily, CRAWLER_FAMILIES } from "../src/overload/crawler-claims.js";
import { createPassBook, leadingZeroBits, PASS_COOKIE, PASS_COOKIE_ATTRIBUTES, PASS_MAX_AGE_S, PASS_MAX_USES, POW_BITS, PASS_KEY_HEX, passKeyFrom, passOf } from "../src/overload/pass.js";
import { createPressure } from "../src/overload/pressure.js";
import { createClientTrip, TRIP_LIMIT, TRIP_MAX_CLIENTS, TRIP_WINDOW_MS } from "../src/overload/trip.js";
import { clientIp } from "../src/location/client-ip.js";
import { LIVE_LANGS, pathFor } from "../src/site/pages.js";
import { DEGRADED_HEADER, DEGRADED_REFRESH_MAX_S, DEGRADED_WAIT_PARAM, degradedPage, degradedRefreshS, notAPerson, unavailableAnswer } from "../src/lib/degraded.js";
import { clearHeldSitemaps, sitemapAnswer } from "../src/lib/sitemap-held.js";
import { withAgentClass } from "../src/lib/agent-class.js";
import { NGINX_RANGE_CHECKED, requestAgentClass, VERIFIED_BOT_HEADER } from "../src/overload/verified-class.js";
import { formatLogLine, setLogSink } from "../src/lib/log.js";
import { boundKey, maskLogText } from "../src/lib/log-mask.js";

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

/**
 * #1205: these cases are about the interim page and who is exempt from it, so every client here is already past its
 * share of the saturated pool (`limit: 0`); the share itself is `test/trip-1205.test.ts`'s.
 */
function deps(o: { saturated: boolean; now?: () => number }): OverloadDeps & { pressureAsks: number } {
  const s = { pressureAsks: 0 };
  return Object.assign(s, {
    pressure: { saturated: () => (s.pressureAsks++, Promise.resolve(o.saturated)) },
    passes: createPassBook(o.now ? { now: o.now } : {}),
    clientIp,
    trip: createClientTrip({ limit: 0 }),
  });
}
const page = (headers: Record<string, string>, path = "/de/place/koeln"): [Request, URL] => {
  const u = new URL(`http://shell${path}`);
  return [new Request(u, { headers }), u];
};

/** Solve a challenge the way the page's script does, in Node. */
function solve(c: string): number {
  for (let n = 0; ; n++) if (leadingZeroBits(createHash("sha256").update(`${c}.${n}`).digest(), POW_BITS)) return n;
}

/** A nonce that is verifiably NOT a proof for `c` — never assumed: n + 1 is a
 *  valid proof once in 2^POW_BITS (1 in 4096) challenges, and the case below
 *  then spent the challenge on it and went red (2.5.18 full round). */
function wrongNonce(c: string, from: number): number {
  for (let n = from; ; n++) if (!leadingZeroBits(createHash("sha256").update(`${c}.${n}`).digest(), POW_BITS)) return n;
}

describe("AC: the interim page under load, and never without it (P2)", () => {
  it("a script-less client asking a place page while the pool is saturated gets the interim page", async () => {
    const d = deps({ saturated: true });
    const res = await overloadGate(...page({ "user-agent": "curl/8.0" }), "N0nce", d);
    // no client address: no share of its own, so the 503 (owner 2026-12-17 kept it for this case)
    expect(res?.status).toBe(503);
    expect(res?.headers.get("retry-after")).toBe(String(RETRY_AFTER_S));
    expect(res?.headers.get("cache-control")).toBe("no-store");
    expect(res?.headers.get("x-robots-tag")).toBe("noindex");
    expect(res?.headers.get("set-cookie")).toBeNull();
    expect(res?.headers.get("content-security-policy")).toContain("script-src 'nonce-N0nce'");
    const html = (await res?.text()) ?? "";
    expect(html).toContain(CHALLENGE_COPY.de.line);
    expect(all(html, "noscript p").map(textOf)).toEqual([CHALLENGE_COPY.de.noscript]);
    expect(html).toContain(`href="${pathFor("impressum", "de")}"`);
    expect(html).toContain(`href="${pathFor("datenschutz", "de")}"`);
    expect(html).not.toMatch(/googletagmanager|clarity|consent/i);
  });

  it("owner 2026-12-17: a client past its own share gets the same interim page as a 429 with Retry-After; without an address it stays a 503", async () => {
    const d = deps({ saturated: true });
    const withIp = await overloadGate(...page({ "user-agent": "curl/8.0", "x-forwarded-for": SPOOF_IP }), "N0nce", d);
    const noIp = await overloadGate(...page({ "user-agent": "curl/8.0" }), "N0nce", d);
    expect([withIp?.status, noIp?.status]).toEqual([429, 503]);
    expect([withIp?.headers.get("retry-after"), noIp?.headers.get("retry-after")]).toEqual([String(OVER_SHARE_RETRY_AFTER_S), String(RETRY_AFTER_S)]);
    expect(OVER_SHARE_RETRY_AFTER_S).toBe(10);
    // only the status and Retry-After differ: the same headers otherwise, the same page (the proof-of-work pass)
    const rest = (r: Response | null): Record<string, string> => Object.fromEntries([...(r?.headers ?? [])].filter(([k]) => k !== "retry-after"));
    expect(rest(withIp)).toEqual(rest(noIp));
    expect(withIp?.headers.get("cache-control")).toBe("no-store");
    expect(withIp?.headers.get("x-robots-tag")).toBe("noindex");
    expect(withIp?.headers.get("set-cookie")).toBeNull();
    expect(withIp?.headers.get("content-security-policy")).toContain("script-src 'nonce-N0nce'");
    const html = (await withIp?.text()) ?? "";
    expect(html).toContain(CHALLENGE_COPY.de.line);
    expect(html).toContain('id="vf-pass" data-c="c1.');
    expect(html).toContain(`<script nonce="N0nce">(${solvePass.toString()})(window);</script>`);
    expect(html).not.toMatch(/googletagmanager|clarity|consent/i);
    // HEAD: the same status, no body
    const head = new Request("http://shell/de/place/koeln", { method: "HEAD", headers: { "user-agent": "curl/8.0", "x-forwarded-for": SPOOF_IP } });
    const h = await overloadGate(head, new URL(head.url), "n", d);
    expect(h?.status).toBe(429);
    expect(await h?.text()).toBe("");
  });

  it("refusalStatus: an address is over_share, 429 and its own Retry-After; none is over_share_no_address, 503", () => {
    expect(refusalStatus(SPOOF_IP)).toEqual({ reason: "over_share", status: 429, retryAfterS: OVER_SHARE_RETRY_AFTER_S });
    expect(refusalStatus("2001:db8::1")).toEqual({ reason: "over_share", status: 429, retryAfterS: OVER_SHARE_RETRY_AFTER_S });
    expect(refusalStatus(null)).toEqual({ reason: "over_share_no_address", status: 503, retryAfterS: RETRY_AFTER_S });
    expect(RETRY_AFTER_S, "two settings, two values by default").not.toBe(OVER_SHARE_RETRY_AFTER_S);
  });

  it("every refusal writes one line of its own: route template, class label and reason — never the address, the key or the User-Agent", async () => {
    const lines: string[] = [];
    const restore = setLogSink((l) => lines.push(l));
    try {
      const d = deps({ saturated: true });
      const [req, u] = page({ "user-agent": "curl/8.0", "x-forwarded-for": SPOOF_IP }, "/de/charging/enercity-1");
      expect((await overloadGate(req, u, "n", d, undefined, "/[lang]/charging/[slug]"))?.status).toBe(429);
      const [bare, bu] = page({ "user-agent": BROWSER }, "/de/state/bayern");
      expect((await overloadGate(bare, bu, "n", d, null, "/[lang]/state/[slug]"))?.status).toBe(503);
      // a request that is let through writes no line (the refusal's line is the refusal's alone)
      expect(await overloadGate(...page({ "user-agent": BROWSER }), "n", deps({ saturated: false }), null, "/[lang]/place/[slug]")).toBeNull();
    } finally {
      restore();
    }
    const parsed = lines.map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(parsed.map((l) => [l["kind"], l["level"], l["key"], l["status"], l["reason"]])).toEqual([
      ["overload_refused", 40, "/:lang/charging/:slug", 429, "over_share"],
      ["overload_refused", 40, "/:lang/state/:slug", 503, "over_share_no_address"],
    ]);
    expect(parsed[1]?.["agent"]).toBe("person");
    // the data-steward's ruling of 2026-12-17: exactly these keys — the route template (`key`), the status, the closed
    // reason and the class label (`agent`), beside the logger's own level, time and message; an address or a
    // User-Agent added to the line turns this red
    for (const l of parsed) expect(Object.keys(l).sort()).toEqual(["agent", "key", "kind", "level", "msg", "reason", "status", "time"]);
    // and the mask every warn line passes before error_events (lib/log-mask.ts, the collector's rules too) leaves the
    // route template, the reason and the label as they are
    for (const l of parsed) {
      for (const k of ["key", "reason", "agent"] as const) {
        const v = String(l[k]);
        expect(maskLogText(v), k).toBe(v);
        expect(boundKey(v), k).toBe(v);
      }
    }
    for (const l of lines) {
      expect(l).not.toContain(SPOOF_IP);
      expect(l).not.toMatch(/curl|Mozilla|enercity|bayern/);
    }
  });

  it("the refusal line's reason is a closed word: any other value is dropped, so it cannot carry a request's data", () => {
    const line = (reason: string, agent: string): Record<string, unknown> =>
      JSON.parse(formatLogLine(40, { kind: "overload_refused", key: "/:lang/place/:slug", status: 503, reason: reason as "over_share", agent }, "m", () => 0)) as Record<string, unknown>;
    expect(line("over_share", "person")["reason"]).toBe("over_share");
    expect(line("over_share_no_address", "crawler:google")["agent"]).toBe("crawler:google");
    for (const leak of ["203.0.113.7", "Mozilla/5.0", "over_share 203.0.113.7"]) expect(line(leak, "person")).not.toHaveProperty("reason");
    for (const leak of ["Mozilla/5.0 (X11)", "person 203.0.113.7", "203.0.113.7"]) expect(line("over_share", leak)).not.toHaveProperty("agent");
  });

  it("not saturated: nobody is challenged, nothing is read but the pressure (always-challenge mutant)", async () => {
    const d = deps({ saturated: false });
    for (const ua of ["curl/8.0", BROWSER, GOOGLEBOT]) expect(await overloadGate(...page({ "user-agent": ua, "x-forwarded-for": SPOOF_IP }), "n", d)).toBeNull();
    expect(d.pressureAsks).toBe(3);
  });

  it("the pass route sets no cookie while the pool is not saturated, and one with exactly the ruled attributes while it is", async () => {
    const quiet = deps({ saturated: false });
    const c1 = quiet.passes.challenge();
    const r1 = await passRoute(new Request(`http://shell${PASS_ROUTE}`, { method: "POST", body: JSON.stringify({ c: c1, n: solve(c1) }) }), quiet);
    expect(r1.status).toBe(204);
    expect(r1.headers.get("set-cookie")).toBeNull();
    const busy = deps({ saturated: true });
    const c2 = busy.passes.challenge();
    const r2 = await passRoute(new Request(`http://shell${PASS_ROUTE}`, { method: "POST", headers: { "sec-fetch-site": "same-origin" }, body: JSON.stringify({ c: c2, n: solve(c2) }) }), busy);
    expect(r2.status).toBe(204);
    const sc = r2.headers.get("set-cookie") ?? "";
    expect(sc).toMatch(new RegExp(`^${PASS_COOKIE}=1\\.\\d+\\.[0-9a-f]{32}\\.[A-Za-z0-9_-]{43}; Secure; HttpOnly; SameSite=Lax; Path=/$`));
    expect(sc).not.toMatch(/Domain|Expires|Max-Age/i);
    // the pass carries the page
    const value = sc.split(";")[0]!.slice(PASS_COOKIE.length + 1);
    expect(await overloadGate(...page({ "user-agent": "curl/8.0", cookie: `vf_lang=de; ${PASS_COOKIE}=${value}` }), "n", busy)).toBeNull();
  });

  it("only database pages are gated, and only GET/HEAD", async () => {
    const d = deps({ saturated: true });
    for (const p of ["/de/datenschutz", "/en/impressum", "/de", "/sitemap.xml", "/robots.txt", "/fragment/place", "/de/autobahn"]) expect(await overloadGate(...page({}, p), "n", d)).toBeNull();
    for (const p of ["/de/place/koeln", "/en/station/koeln-hbf", "/de/autobahn/a3", "/fr/charging/x", "/de/state/bayern", "/de/fuel/koeln", "/de/road/x"]) expect(DB_PAGE.test(p)).toBe(true);
    const post = new Request("http://shell/de/place/koeln", { method: "POST" });
    expect(await overloadGate(post, new URL(post.url), "n", d)).toBeNull();
  });

  it("the page is in the page's language", async () => {
    const d = deps({ saturated: true });
    const html = await (await overloadGate(...page({}, "/en/place/koeln"), "n", d))!.text();
    expect(first(html, "html")?.attrs.lang).toBe("en");
    expect(html).toContain(CHALLENGE_COPY.en.line);
    expect(html).toContain(`href="${pathFor("impressum", "en")}"`);
  });
});

describe("crawlers by address, checked at the edge (P7, P8, P9; #55)", () => {
  it("a crawler the edge verified passes: Cloudflare's marker, or nginx's range-checked search class for Google", async () => {
    const d = deps({ saturated: true });
    expect(await overloadGate(...page({ "user-agent": GOOGLEBOT, "x-forwarded-for": SPOOF_IP, [VERIFIED_BOT_HEADER]: "1" }), "n", d)).toBeNull();
    expect(await overloadGate(...page({ "user-agent": GOOGLEBOT, "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "search" }), "n", d)).toBeNull();
  });

  it("a Googlebot user agent the edge did not verify is challenged", async () => {
    const d = deps({ saturated: true });
    for (const nginx of [{}, { "x-vf-agent-class": "crawler" }]) {
      expect((await overloadGate(...page({ "user-agent": GOOGLEBOT, "x-forwarded-for": SPOOF_IP, ...nginx }), "n", d))?.status, JSON.stringify(nginx)).toBe(429);
    }
  });

  it("#1205 (P7): an unverified claim is, within its share, not refused for it — served as any client, not exempt", async () => {
    const d = Object.assign(deps({ saturated: true }), { trip: createClientTrip() });
    const h = { "user-agent": GOOGLEBOT, "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "crawler" };
    expect(await overloadGate(...page(h), "n", d), "served within its share").toBeNull();
    expect([d.trip.counters().served, d.trip.counters().exemptVerified]).toEqual([1, 0]);
  });

  it("#55: the shell has no resolver and no range fetch — nothing under src/ imports node:dns, and the claims module imports only the lists", () => {
    const files = walk(join(REPO, "packages/web/src"));
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((f) => /from "(?:node:)?dns(?:\/promises)?"/.test(readFileSync(f, "utf8"))).map((f) => f.slice(REPO.length))).toEqual([]);
    expect(existsSync(join(REPO, "packages/web/src/overload/crawler-verify.ts"))).toBe(false);
    const text = read("packages/web/src/overload/crawler-claims.ts");
    expect([...text.matchAll(/^import[^"]*"([^"]+)"/gm)].map((m) => m[1])).toEqual(["../site/crawlers.js"]);
    expect(text).not.toMatch(/fetch\(|writeFile|appendFile|createWriteStream|logLine|console\.|pino/);
  });

  it("the closed list names the ten operators of the ruling in twelve families (OpenAI's search indexer apart, 2026-11-13, and GPTBot apart, #1306)", () => {
    expect(CRAWLER_FAMILIES.map((f) => f.name)).toEqual(["google", "bing", "yandex", "apple", "duckduckgo", "openai-search", "openai-gptbot", "openai", "anthropic", "amazon", "meta", "perplexity"]);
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

describe("the pass (P3, P5)", () => {
  it("the value is a version, the minute, 128 random bits and a MAC — nothing else", () => {
    const book = createPassBook({ now: () => Date.parse("2026-11-04T22:13:45Z") });
    const v = book.issue();
    const [ver, minute, nonce, mac] = v.split(".");
    expect(ver).toBe("1");
    expect(Number(minute)).toBe(Date.parse("2026-11-04T22:13:00Z") / 1000);
    expect(nonce).toMatch(/^[0-9a-f]{32}$/);
    expect(mac).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(v.split(".")).toHaveLength(4);
    expect(PASS_COOKIE_ATTRIBUTES).toBe("Secure; HttpOnly; SameSite=Lax; Path=/");
  });

  it("refused 12 h + 1 min after its issue time, accepted at 12 h; a forged MAC or another process's key is refused", () => {
    let t = Date.parse("2026-11-04T10:00:00Z");
    const book = createPassBook({ now: () => t });
    const v = book.issue();
    t += PASS_MAX_AGE_S * 1000;
    expect(book.valid(v)).toBe(true);
    t += 60_000;
    expect(book.valid(v)).toBe(false);
    expect(PASS_MAX_AGE_S).toBe(12 * 3_600);
    t = Date.parse("2026-11-04T10:00:00Z");
    expect(book.valid(`${v.slice(0, -1)}${v.endsWith("A") ? "B" : "A"}`)).toBe(false);
    expect(createPassBook({ now: () => t }).valid(v)).toBe(false);
  });

  it("one pass carries at most PASS_MAX_USES pages", () => {
    const book = createPassBook();
    const v = book.issue();
    for (let i = 0; i < PASS_MAX_USES; i++) expect(book.admit(v)).toBe(true);
    expect(book.admit(v)).toBe(false);
  });

  it("a challenge is solved once, unexpired, and a wrong answer is refused", () => {
    let t = Date.parse("2026-11-04T10:00:00Z");
    const book = createPassBook({ now: () => t });
    const c = book.challenge();
    const n = solve(c);
    expect(book.solve(c, wrongNonce(c, n + 1))).toBe(false);
    expect(book.solve(c, n)).toBe(true);
    expect(book.solve(c, n)).toBe(false);
    const late = book.challenge();
    t += 11 * 60_000;
    expect(book.solve(late, solve(late))).toBe(false);
  });

  it("passOf reads that one cookie name", () => {
    expect(passOf(`vf_lang=de; ${PASS_COOKIE}=abc; _ga=1`)).toBe("abc");
    expect(passOf("vf_pass=abc")).toBeNull();
    expect(passOf(null)).toBeNull();
  });
});

/** P4's forbidden device reads and writes. */
const DEVICE_READS = /\bnavigator\b|\bscreen\b|canvas|getContext|WebGL|AudioContext|OfflineAudioContext|document\.fonts|\bfonts\b|Intl\b|timeZone|getTimezoneOffset|plugins|mimeTypes|getBattery|localStorage|sessionStorage|indexedDB|document\.cookie|\.cookie\b|devicePixelRatio|matchMedia|hardwareConcurrency|deviceMemory/;

describe("#1205: one pass key for every replica", () => {
  const KEY = "ab".repeat(32);
  const T = Date.parse("2026-11-11T21:00:00Z");
  const shared = passKeyFrom({ WEB_PASS_KEY: KEY });
  if (shared === undefined) throw new Error("the shared key did not parse");
  const replica = () => createPassBook({ key: shared, now: () => T });

  it("a pass one instance issued is accepted by another holding the shared key; with per-process keys it was not", () => {
    expect(replica().admit(replica().issue())).toBe(true);
    // the defect: two processes with their own random keys refuse each other's pass
    expect(createPassBook({ now: () => T }).admit(createPassBook({ now: () => T }).issue())).toBe(false);
  });

  it("a challenge one instance issued is solved on another (the answer's POST may reach any replica)", () => {
    const c = replica().challenge();
    let n = 0;
    while (!leadingZeroBits(createHash("sha256").update(`${c}.${String(n)}`).digest(), POW_BITS)) n++;
    expect(replica().solve(c, n)).toBe(true);
  });

  it("the key: unset is a per-process key (one dev process); a short or non-hex key is refused, naming the variable and never the value", () => {
    expect(passKeyFrom({})).toBeUndefined();
    expect(passKeyFrom({ WEB_PASS_KEY: "  " })).toBeUndefined();
    expect(passKeyFrom({ WEB_PASS_KEY: KEY })?.length).toBe(32);
    // #1205 review N1: one rule, exactly 64 hex — a longer key (which the host would regenerate) is refused too
    for (const bad of ["ab".repeat(31), "zz".repeat(32), `${"ab".repeat(32)}a`, "ab".repeat(33), "ab".repeat(48)]) {
      let message = "";
      try {
        passKeyFrom({ WEB_PASS_KEY: bad });
      } catch (e) {
        message = String(e);
      }
      expect(message, `${String(bad.length)} characters`).toMatch(/WEB_PASS_KEY must be exactly 64 hex/);
      expect(message).not.toContain(bad);
    }
  });

  it("the web's key rule is exactly 64 hex characters (#1205 review N1)", () => {
    expect(PASS_KEY_HEX.source).toBe("^[0-9a-fA-F]{64}$");
  });
  // cross-repo(ops): the host's key rule is in the private ops repository's deploy
  it.skip("the web's key rule and the host's are the one rule (#1205 review N1)", () => {});

  it("the process-wide book reads the shared key", () => {
    const index = read("packages/web/src/overload/index.ts");
    expect(index).toContain("createPassBook(passBookDeps())");
    expect(index).toContain("passKeyFrom(processEnv())");
  });
  // cross-repo(ops): generating the key on the host is the private ops repository's deploy
  it.skip("the host generates the shared key for every replica (compose and the k8s Secret alike)", () => {});
});

describe("the challenge script (P4)", () => {
  it("reads no device property and writes no storage", () => {
    const text = solvePass.toString();
    expect(text.length).toBeGreaterThan(200);
    expect(text).not.toMatch(DEVICE_READS);
    // the scan can say no: a planted read goes red
    expect(DEVICE_READS.test(text.replace("const d = w.document;", "const d = w.document; const ua = w.navigator.userAgent;"))).toBe(true);
    expect(DEVICE_READS.test("w.localStorage.setItem('x', 1)")).toBe(true);
  });

  it("a browser passes with no interaction: the script solves, posts, and the server's pass reloads the page", async () => {
    const d = deps({ saturated: true });
    const html = challengePage("de", d.passes.challenge(), "n");
    const c = /data-c="([^"]+)"/.exec(html)![1]!;
    let reloaded = 0;
    let cookie = "";
    const el = { getAttribute: (k: string) => (k === "data-c" ? c : k === "data-bits" ? String(POW_BITS) : k === "data-batch" ? String(POW_BATCH) : null) };
    const note = { hidden: true };
    const w = {
      document: { getElementById: (id: string) => (id === "vf-pass" ? el : id === "vf-pass-note" ? note : null) },
      location: { hash: "", reload: () => void reloaded++ },
      crypto: webcrypto,
      TextEncoder,
      fetch: async (path: string, init: RequestInit) => {
        const res = await passRoute(new Request(`http://shell${path}`, { ...init, headers: { ...(init.headers as Record<string, string>), "sec-fetch-site": "same-origin" } }), d);
        cookie = res.headers.get("set-cookie") ?? "";
        return res;
      },
    };
    const t0 = Date.now();
    solvePass(w);
    for (let i = 0; i < 200 && reloaded === 0; i++) await new Promise((ok) => setTimeout(ok, 5));
    expect(Date.now() - t0).toBeLessThan(1_500);
    expect(reloaded).toBe(1);
    // #1205: the guard names the server's second of the challenge answered, never the device's clock
    expect(w.location.hash).toBe(`vf-pass=${/^c1\.(\d+)\./.exec(c)![1]!}`);
    expect(note.hidden).toBe(true);
    expect(cookie.startsWith(`${PASS_COOKIE}=`)).toBe(true);
    // the reloaded page is the page
    expect(await overloadGate(...page({ cookie: cookie.split(";")[0]! }), "n", d)).toBeNull();
  });

  /** A browser on the interim page for challenge `c`, at `hash`: what it posted, where it went, what it showed. */
  const onPage = (c: string, hash: string) => {
    const note = { hidden: true };
    const seen = { posted: 0, reloaded: 0, replaced: [] as string[] };
    const el = { getAttribute: (k: string) => (k === "data-c" ? c : k === "data-bits" ? String(POW_BITS) : k === "data-guard" ? String(GUARD_S) : k === "data-batch" ? String(POW_BATCH) : null) };
    const w = {
      document: { getElementById: (id: string) => (id === "vf-pass" ? el : id === "vf-pass-note" ? note : null) },
      location: { hash, pathname: "/de/station/hamburg-hbf", search: "?platform=5", reload: () => void seen.reloaded++ },
      history: { replaceState: (_s: unknown, _t: string, to: string) => void seen.replaced.push(to) },
      crypto: webcrypto,
      TextEncoder,
      fetch: () => (seen.posted++, Promise.resolve({ status: 400 })),
    };
    return { w, note, seen };
  };
  const SECOND = 1_794_400_000;
  const challengeAt = (at: number): string => `c1.${String(at)}.0123456789abcdef.${"A".repeat(43)}`;

  it("a browser that keeps no cookie sees the sentence after the one reload right after its answer, never a loop", () => {
    for (const after of [2, GUARD_S]) {
      const { w, note, seen } = onPage(challengeAt(SECOND + after), `#vf-pass=${String(SECOND)}`);
      solvePass(w);
      expect(note.hidden, String(after)).toBe(false);
      expect(seen.posted, String(after)).toBe(0);
    }
  });

  it("#1205 review: the page hands its script the guard's span as GUARD_S (30 s), one number for page and test", () => {
    expect(GUARD_S).toBe(30);
    expect(challengePage("de", "c1.1.x.y", "n")).toContain(`data-guard="${String(GUARD_S)}"`);
  });

  it("#1205: the guard is dropped from the address at once, so a reload, a bookmark or a shared link tries again", () => {
    const { w, seen } = onPage(challengeAt(SECOND + 2), `#vf-pass=${String(SECOND)}`);
    solvePass(w);
    // the address without its fragment, path and query kept
    expect(seen.replaced).toEqual(["/de/station/hamburg-hbf?platform=5"]);
  });

  it("#1205: a guard that outlived its attempt (the page's challenge is newer than its 30 s) never stops the page", async () => {
    for (const hash of [`#vf-pass=${String(SECOND)}`, "#vf-pass"]) {
      // a bookmarked or reloaded address a minute later, and the bare guard of the script before #1205
      const { w, note, seen } = onPage(challengeAt(SECOND + GUARD_S + 1), hash);
      solvePass(w);
      for (let i = 0; i < 300 && seen.posted === 0; i++) await new Promise((ok) => setTimeout(ok, 5));
      expect(seen.posted, hash).toBe(1);
      expect(seen.replaced, hash).toEqual(["/de/station/hamburg-hbf?platform=5"]);
      // the server refused this answer (400): the sentence, once, and no reload
      await new Promise((ok) => setTimeout(ok, 5));
      expect(note.hidden, hash).toBe(false);
      expect(seen.reloaded, hash).toBe(0);
    }
  });

  it("#1205: a stopped attempt offers a 'try again' link to this address without the fragment, in the page's language", () => {
    const d = deps({ saturated: true });
    for (const lang of ["de", "en", "tr"] as const) {
      const html = challengePage(lang, d.passes.challenge(), "n", "/de/station/hamburg-hbf?platform=5&x=<1>");
      const a = /<p id="vf-pass-note" hidden>[^<]*<a id="vf-pass-retry" href="([^"]*)">([^<]*)<\/a><\/p>/.exec(html);
      expect(a, lang).not.toBeNull();
      expect(a![1]).toBe("/de/station/hamburg-hbf?platform=5&amp;x=&lt;1&gt;");
      expect(a![2]).toBe(CHALLENGE_COPY[lang].retry);
    }
    for (const l of LIVE_LANGS) expect(CHALLENGE_COPY[l].retry.length, l).toBeGreaterThan(0);
  });

  it("#1205: the gate's interim page links the address it answered, query included, never a fragment", async () => {
    const d = deps({ saturated: true });
    const req = new Request("http://shell/de/station/hamburg-hbf?platform=5", { headers: { "user-agent": BROWSER } });
    const res = await overloadGate(req, new URL(req.url), "n", d);
    expect(res?.status).toBe(503);
    expect(await res!.text()).toContain('id="vf-pass-retry" href="/de/station/hamburg-hbf?platform=5"');
  });
});

describe("one purpose, no record (P1, P5)", () => {
  /** A file outside the challenge that names the pass cookie. */
  const readers = (files: string[]): string[] => files.filter((f) => /vf_pass(?![a-z])/.test(readFileSync(f, "utf8")));
  it("no module outside src/overload reads the pass cookie's name", () => {
    // the site is the one runtime left: the retired digest and ingest packages are not in this repository
    const runtime = walk(join(REPO, "packages/web/src"));
    const allowed = new Set([join(REPO, "packages/web/src/overload/pass.ts"), join(REPO, "packages/web/src/components/LegalPrivacy.astro")]);
    expect(readers(runtime).filter((f) => !allowed.has(f)).map((f) => f.slice(REPO.length))).toEqual([]);
  });
  // cross-repo(ops): the edge's configuration is the private ops repository's
  it.skip("deploy: the edge forwards the pass cookie and nothing else there names it (#1245)", () => {});
  it("the scan can say no: a planted reader is found", () => {
    expect(/vf_pass(?![a-z])/.test('const p = cookies.get("__Host-vf_pass");')).toBe(true);
  });
  it("the overload modules log nothing — but the per-client trip's hourly class counts (#1205, P9) and the gate's one line per refusal, neither carrying an address (test/trip-1205.test.ts)", () => {
    const TRIP = join(REPO, "packages/web/src/overload/trip.ts");
    const GATE = join(REPO, "packages/web/src/overload/challenge.ts");
    const files = walk(join(REPO, "packages/web/src/overload"));
    expect(files).toContain(TRIP);
    const gate = readFileSync(GATE, "utf8");
    const gateCalls = [...gate.matchAll(/logLine\(([^\n]*)\);/g)].map((m) => m[1]!);
    expect(gate.match(/logLine\(/g)?.length).toBe(1);
    expect(gateCalls[0]).toMatch(/^40, \{ kind: "overload_refused", key: route === undefined \? null : routeTemplate\(route\), status: r\.status, reason: r\.reason, agent: label \}/);
    for (const f of files.filter((x) => x !== TRIP && x !== GATE)) expect(readFileSync(f, "utf8"), f).not.toMatch(/logLine|lib\/log\.js|console\.|pino/);
    const trip = readFileSync(TRIP, "utf8");
    expect(trip).not.toMatch(/console\.|pino/);
    // its one line is the hourly aggregate (P9), keyed by an outcome name or a label — never by `ip`, `ua` or a key;
    // no line is written per served request (P5)
    const calls = [...trip.matchAll(/logLine\(([^\n]*)\);/g)].map((m) => m[1]!);
    expect(calls.length).toBe(1);
    expect(trip.match(/logLine\(/g)?.length).toBe(1);
    for (const c of calls) {
      expect(c).toMatch(/^30, \{ kind: "overload_trip", key: k, count: n \}/);
      expect(c).not.toMatch(/\b(?:ip|ua|keyOf|secret|headers)\b/);
    }
  });
});

describe("the pressure reading fails open", () => {
  it("is read at most once a second from viafrei-api's /v1/pressure, and an API that does not answer is 'ok'", async () => {
    let t = 0;
    let asks = 0;
    const asked: string[] = [];
    const p = createPressure({ baseUrl: "http://api", now: () => t, fetchImpl: (u) => (asks++, asked.push(u), Promise.resolve({ status: 200, text: () => Promise.resolve('{"data":{"state":"saturated"}}\n') })) });
    expect(await p.saturated()).toBe(true);
    t += 500;
    expect(await p.saturated()).toBe(true);
    expect(asks).toBe(1);
    t += 600;
    await p.saturated();
    expect(asks).toBe(2);
    expect(new Set(asked)).toEqual(new Set(["http://api/v1/pressure"]));
    const down = createPressure({ baseUrl: "http://api", fetchImpl: () => Promise.reject(new Error("down")) });
    expect(await down.saturated()).toBe(false);
    const odd = createPressure({ baseUrl: "http://api", fetchImpl: () => Promise.resolve({ status: 500, text: () => Promise.resolve('{"data":{"state":"saturated"}}') }) });
    expect(await odd.saturated()).toBe(false);
    // the digest's old plain word is no answer of the API's
    const word = createPressure({ baseUrl: "http://api", fetchImpl: () => Promise.resolve({ status: 200, text: () => Promise.resolve("saturated") }) });
    expect(await word.saturated()).toBe(false);
  });
});

describe("the copy and the Datenschutz text (P6, P12)", () => {
  it("German and English are the steward's sentences; every live language has both", () => {
    expect(CHALLENGE_COPY.de.line).toBe("Einen Moment – die Seite wird geladen.");
    expect(CHALLENGE_COPY.en.noscript).toBe("Our server is under heavy load right now. To load the page, your browser needs JavaScript for a short check; without JavaScript, please try again in a few minutes.");
    for (const l of LIVE_LANGS) expect(CHALLENGE_COPY[l].line.length * CHALLENGE_COPY[l].noscript.length).toBeGreaterThan(0);
  });

  const flat = (s: string): string => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  const privacy = flat(read("packages/web/src/components/LegalPrivacy.astro"));
  it("the paragraph names the code's cookie and its 12 h, and that the crawler check is the edge's (#55)", () => {
    expect(all(read("packages/web/src/components/LegalPrivacy.astro"), "h3#ueberlastschutz").map(textOf)).toEqual(["Schutz vor Überlastung"]);
    expect(privacy).toContain(`setzt unser Server ein Cookie (${PASS_COOKIE}),`);
    const hours: Record<number, string> = { 12: "zwölf", 1: "eine", 24: "24" };
    expect(privacy).toContain(`höchstens ${hours[PASS_MAX_AGE_S / 3600]!} Stunden nach seiner Ausstellung anerkannt`);
    expect(privacy).toContain("sie fragt selbst keinen Namensdienst ab, ruft keine Adressbereiche ab und hält kein Prüfergebnis");
    // the data-steward on #227: the application keeps no result, the web server's access log carries its derived fields for 7 days
    expect(privacy).toContain(
      "Die Website-Anwendung speichert und protokolliert das Ergebnis nicht; der Webserver hält es nur in den abgeleiteten Angaben seines Zugriffsprotokolls fest (oben unter „Website viafrei.de“, Löschung nach sieben Tagen). Bestätigte Suchmaschinen und KI-Assistenten werden nicht gezählt und erhalten die Zwischenseite nie.",
    );
    expect(privacy).not.toContain("Das Ergebnis wird nicht gespeichert und nicht protokolliert.");
    expect(privacy).not.toContain("ein bestätigtes höchstens");
    expect(privacy).toContain("(§ 25 Abs. 2 Nr. 2 TDDDG), und erfordert daher keine Einwilligung.");
    expect(privacy).not.toContain("TTDSG");
    expect(privacy).toContain("Diese Seite setzt selbst kein Cookie außer den beiden unter „Sprachauswahl“ und „Schutz vor Überlastung“ beschriebenen");
    // in section 3, after the storage paragraph
    const src = read("packages/web/src/components/LegalPrivacy.astro");
    expect(src.indexOf('id="ueberlastschutz"')).toBeGreaterThan(src.indexOf('id="speicherdauer-website"'));
    expect(src.indexOf('id="ueberlastschutz"')).toBeLessThan(src.indexOf('<h2 id="besucherzaehlung">4.'));
    expect(src.indexOf('id="ueberlastschutz"')).toBeGreaterThan(src.indexOf("<h2>3. Server-Logfiles</h2>"));
  });

  it("#1205: the paragraph and the record state the trip's window, limit and bound, and that the address is held only as a keyed hash in memory", () => {
    const s = TRIP_WINDOW_MS / 1000;
    const bound = String(TRIP_MAX_CLIENTS).replace(/\B(?=(\d{3})+$)/g, " ");
    expect(Number.isInteger(s)).toBe(true);
    expect(privacy).toContain(`ein Anschluss in einem Zeitfenster von ${s} Sekunden abruft`);
    expect(privacy).toContain(`Wer in ${s} Sekunden nicht mehr als ${TRIP_LIMIT} solcher Seiten abruft, erhält sie wie immer.`);
    expect(privacy).toContain("mit einem geheimen Schlüssel einen Prüfwert (HMAC-SHA-256)");
    expect(privacy).toContain("Den Schlüssel erzeugt er bei jedem Start neu und speichert ihn nirgends. Die Adresse selbst hält er dafür nicht fest.");
    expect(privacy).toContain(`Prüfwert und Zähler liegen nur im Arbeitsspeicher, für höchstens ${bound} Anschlüsse zugleich.`);
    expect(privacy).toContain("Bestätigte Suchmaschinen und KI-Assistenten werden nicht gezählt");
    expect(privacy).toContain("Diese Summen enthalten keine IP-Adresse, keinen Prüfwert und keine Browserkennung");
    // viafrei-web#224: a refusal writes its own line, and the text says so (it said no single request was logged)
    expect(privacy).toContain("Beantwortet die Prüfung einen Abruf mit der Zwischenseite, schreibt die Website-Anwendung dazu eine Zeile in ihr Containerprotokoll");
    expect(privacy).toContain("ebenfalls ohne IP-Adresse, Prüfwert und Browserkennung. Diese Zeilen können in die Tabelle der Fehlermeldungen (unten) eingehen und werden dort wie unter „Fehlermeldungen unserer Dienste“ beschrieben nach 30 Tagen gelöscht.");
    expect(read("packages/web/src/components/LegalPrivacy.astro")).toContain(`„<a href="#fehlermeldungen">Fehlermeldungen unserer Dienste</a>“ beschrieben nach 30 Tagen gelöscht.`);
    expect(privacy).toContain("Ausgelieferte und ausgenommene Abrufe protokolliert die Prüfung nicht einzeln");
    expect(privacy).not.toContain("Andere Abrufe protokolliert");
    expect(privacy).not.toContain("Darüber hinaus protokolliert die Prüfung keinen einzelnen Abruf");
    const record = read("packages/web/PRIVACY-overload.md").replace(/\n> ?/g, " ").replace(/\s+/g, " ");
    expect(record).toContain(`at most ${TRIP_LIMIT} database pages per client in a window of ${s} seconds`);
    expect(record).toContain(`the per-client counts, keyed by the hash only: at most ${bound} clients`);
    expect(record).toContain("reduced at once to an HMAC-SHA-256 under a 32-byte key the process draws at start");
    expect(record).toContain("The address itself is not kept.");
    expect(record).toContain("each interim page the check answers writes one level-40 line `overload_refused`");
    expect(record).not.toContain("no line is written per request");
    expect(record).toContain("The reason set is closed — exactly `over_share` and `over_share_no_address`");
    expect(record).toContain(`requests in a window of ${s} seconds`);
    expect(record).toContain(`requests no more than ${TRIP_LIMIT} such pages in ${s} seconds`);
    expect(record).toContain(`for at most ${bound} connections at a time`);
  });
});

/** #1205 (owner 2026-11-11): a 503 budget of about 1 %; a person never gets a bare 503 from a database page. */
describe("#1205: a refused, late or failed fragment is a person's degraded 200, never their 503", () => {
  const req = (ua: string, extra: Record<string, string> = {}, path = "/en/station/hamburg-hbf"): Request =>
    new Request(`http://shell${path}`, { headers: { "user-agent": ua, ...extra } });

  it("a person (no class) gets a 200 in their language: noindex, no-store, refreshing itself, marked degraded", async () => {
    const res = withAgentClass(null, () => unavailableAnswer("en", req(BROWSER)));
    expect(res.status).toBe(200);
    expect(res.headers.get(DEGRADED_HEADER)).toBe("1");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const html = await res.text();
    expect(first(html, "html")?.attrs.lang).toBe("en");
    expect(first(html, 'meta[name="robots"]')?.attrs.content).toBe("noindex");
    expect(first(html, 'meta[http-equiv="refresh"]')?.attrs.content).toBe("5;url=/en/station/hamburg-hbf?vf_wait=1");
    expect(html).not.toMatch(/<script/);
  });

  it("a crawler keeps the 503 with Retry-After (a loading sentence would be indexed in place of the page)", () => {
    for (const cls of ["search", "crawler", "seo"] as const) {
      const res = withAgentClass(cls, () => unavailableAnswer("de", req(BROWSER)));
      expect(res.status, cls).toBe(503);
      expect(res.headers.get("retry-after")).toBe("60");
      expect(res.headers.get(DEGRADED_HEADER)).toBe("1");
    }
  });

  it("#1205 review: a claimed crawler, a user-triggered AI fetcher or the edge's verified bot is not a person — the 503, never the loading 200", () => {
    const bots = [
      GOOGLEBOT,
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)",
    ];
    for (const ua of bots) {
      const r = withAgentClass(null, () => unavailableAnswer("en", req(ua)));
      expect(r.status, ua).toBe(503);
      expect(r.headers.get("retry-after"), ua).toBe("60");
    }
    expect(withAgentClass(null, () => unavailableAnswer("en", req(BROWSER, { [VERIFIED_BOT_HEADER]: "1" }))).status).toBe(503);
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

  /** Every page file's refusal goes through `unavailableAnswer`, and none answers a 503 of its own. */
  const PAGES = [
    "autobahn.astro", "autobahn/[road]/[...rest].astro", "charging/[slug].astro", "fuel/[slug].astro", "place/[slug].astro",
    "road.astro", "road/[...rest].astro", "state/[slug].astro", "states.astro", "station.astro", "station/[slug].astro", "station/[slug]/stop/[stop].astro",
  ];
  const offences = (src: string): string[] => {
    const out: string[] = [];
    if (/status:\s*503/.test(src)) out.push("answers a 503 of its own");
    if (/kind === "unavailable"/.test(src) && !/kind === "unavailable"\) return unavailableAnswer\(lang, Astro\.request\);/.test(src)) out.push("its unavailable branch is not unavailableAnswer");
    if (!/from "[./]+lib\/degraded\.js"/.test(src)) out.push("does not import lib/degraded.js");
    return out;
  };

  // a page that can be refused: one with an answer of kind "unavailable", or one that reads the API at all (the road
  // hub refuses on a catalogue read that did not answer, `rows === null`, and has no such kind)
  const canRefuse = (src: string): boolean => src.includes('"unavailable"') || src.includes("siteApiCache(");
  it("one test per page kind: each of the twelve database pages answers its refusal through unavailableAnswer", () => {
    const dir = join(REPO, "packages/web/src/pages/[lang]");
    const found = walk(dir).filter((f) => f.endsWith(".astro") && canRefuse(readFileSync(f, "utf8"))).map((f) => f.slice(dir.length + 1)).sort();
    expect(found, "the page list is the set of pages that can be unavailable").toEqual([...PAGES].sort());
    for (const p of PAGES) expect(offences(read(`packages/web/src/pages/[lang]/${p}`)), p).toEqual([]);
  });

  it("mutant: the road hub answering its own 503, without lib/degraded.js, is still found and caught", () => {
    const src = read("packages/web/src/pages/[lang]/road.astro");
    const mutant = src
      .replace("if (rows === null) return unavailableAnswer(lang, Astro.request);", "if (rows === null) return new Response(null, { status: 503 });")
      .replace(/^import \{ unavailableAnswer \} from "[./]+lib\/degraded\.js";\n/mu, "");
    expect(mutant).not.toContain("unavailableAnswer");
    expect(canRefuse(mutant)).toBe(true);
    expect(offences(mutant)).toEqual(["answers a 503 of its own", "does not import lib/degraded.js"]);
  });

  it("mutant: a page that answers its own 503 again is caught", () => {
    const src = read("packages/web/src/pages/[lang]/station/[slug].astro");
    const mutant = src.replace("return unavailableAnswer(lang, Astro.request);", 'return new Response(null, { status: 503, headers: { "retry-after": "60" } });');
    expect(mutant).not.toBe(src);
    expect(offences(mutant).length).toBeGreaterThan(0);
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

  it("every sitemap route answers through sitemapAnswer and none answers its own 503", () => {
    const dir = join(REPO, "packages/web/src/pages");
    const files = readdirSync(dir).filter((f) => /^sitemap-\w+-\[lang\]\.xml\.ts$/.test(f));
    expect(files.length).toBe(6);
    // each route answers through the shared builder (the one the boot warm-up builds with), which answers through sitemapAnswer
    for (const f of files) {
      const src = readFileSync(join(dir, f), "utf8");
      const kind = /^sitemap-(\w+)-/.exec(f)?.[1] ?? "";
      expect(src, f).toContain(`return sitemapFile("${kind}", lang,`);
      expect(src, f).not.toMatch(/status:\s*503/);
    }
    const builder = readFileSync(join(REPO, "packages/web/src/lib/sitemap-files.ts"), "utf8");
    expect(builder.match(/return sitemapAnswer\(/g)?.length).toBe(6);
    expect(builder).not.toMatch(/status:\s*503/);
    // the parted kinds (owner 2026-12-21; #49 A had retired the charging parts): one `[file]` route each, answering
    // through `partedRoute`, whose index and part answers go through sitemapAnswer
    const parted = readdirSync(dir).filter((f) => /^sitemap-\w+-\[file\]\.xml\.ts$/.test(f));
    expect(parted.sort()).toEqual(["sitemap-charging-[file].xml.ts", "sitemap-fuel-[file].xml.ts", "sitemap-stops-[file].xml.ts"]);
    for (const f of parted) expect(readFileSync(join(dir, f), "utf8"), f).toMatch(/export const GET: APIRoute = partedRoute\("\w+"\);/);
    const parts = readFileSync(join(REPO, "packages/web/src/lib/sitemap-parts.ts"), "utf8");
    expect(parts.match(/return sitemapAnswer\(/g)?.length).toBeGreaterThanOrEqual(2);
    expect(parts).not.toMatch(/status:\s*503/);
  });
});

describe("#1205: a VERIFIED crawler reads on its own lane and is served under saturation", () => {
  const headers = (h: Record<string, string>): Headers => new Headers(h);

  it("verified Googlebot (nginx's range check: search): never challenged while saturated, and its reads go to the digest's search lane", async () => {
    const d = deps({ saturated: true });
    const h = { "user-agent": GOOGLEBOT, "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "search" };
    expect(await overloadGate(...page(h, "/de/station/hamburg-hbf"), "n", d)).toBeNull();
    expect(requestAgentClass(headers(h))).toBe("search");
  });

  it("an unverified claim of Googlebot (nginx: crawler, outside Google's ranges) is challenged under saturation and does not get the lane", async () => {
    const d = deps({ saturated: true });
    const h = { "user-agent": GOOGLEBOT, "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "crawler" };
    expect((await overloadGate(...page(h, "/de/station/hamburg-hbf"), "n", d))?.status).toBe(429);
    expect(requestAgentClass(headers(h))).toBe("crawler");
  });

  it("#1205 review: nginx's search class for a UA it did not range-check is not the search lane — SeznamBot", () => {
    const seznam = { "user-agent": "SeznamBot/4.0", "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "search" };
    expect(requestAgentClass(headers(seznam))).toBe("crawler");
    expect(requestAgentClass(headers({ ...seznam, "user-agent": BROWSER })), "any UA nginx called search").toBe("crawler");
  });

  it("#1205 review: the edge's marker x-vf-verified-bot: 1 is the search lane and never challenged; any other value does nothing", async () => {
    const d = deps({ saturated: true });
    const claude = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)";
    const h = { "user-agent": claude, "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "crawler", [VERIFIED_BOT_HEADER]: "1" };
    expect(requestAgentClass(headers(h))).toBe("search");
    expect(await overloadGate(...page(h, "/de/station/hamburg-hbf"), "n", d)).toBeNull();
    for (const v of ["true", "0", "", "yes", "11", "1,1"]) {
      const hv = { ...h, [VERIFIED_BOT_HEADER]: v };
      expect(requestAgentClass(headers(hv)), JSON.stringify(v)).not.toBe("search");
      expect((await overloadGate(...page(hv, "/de/station/hamburg-hbf"), "n", d))?.status, JSON.stringify(v)).toBe(429);
    }
  });

  it("a client claiming no crawler keeps nginx's class", () => {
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

    it("proved (the edge's marker): the search lane, never refused under saturation, whatever nginx's class", async () => {
      const d = deps({ saturated: true });
      for (const ua of AGENTS) {
        for (const nginx of [{ "x-vf-agent-class": "crawler" }, {}]) {
          const h = { "user-agent": ua, "x-forwarded-for": SPOOF_IP, ...nginx, [VERIFIED_BOT_HEADER]: "1" };
          expect(requestAgentClass(headers(h)), ua).toBe("search");
          expect(await overloadGate(...page(h, "/de/charging/enercity-1"), "n", d, undefined, "/[lang]/charging/[slug]"), ua).toBeNull();
        }
      }
      expect(d.trip.counters().exemptVerified).toBe(2 * AGENTS.length);
    });

    it("unproved (no marker): the crawler lane, and past its share the 429, as nginx's crawler class or none", async () => {
      const d = deps({ saturated: true });
      for (const ua of AGENTS) {
        for (const nginx of [{ "x-vf-agent-class": "crawler" }, {}]) {
          const h = { "user-agent": ua, "x-forwarded-for": SPOOF_IP, ...nginx };
          expect(requestAgentClass(headers(h)), ua).toBe("crawler");
          expect((await overloadGate(...page(h, "/de/charging/enercity-1"), "n", d))?.status, ua).toBe(429);
        }
      }
    });

    it("a spoof nginx calls search by an unchecked engine's name beside the assistant's is not the lane (widening the list would lift it)", async () => {
      const d = deps({ saturated: true });
      const widened = new RegExp(`${NGINX_RANGE_CHECKED.source}|perplexitybot|perplexity-user|oai-searchbot|gptbot|chatgpt-user`, "i");
      for (const ua of [`Applebot/0.1 ${PPLX}`, `SeznamBot/4.0 ${OAI}`, `DuckDuckBot/1.1 ${GPT}`]) {
        const h = { "user-agent": ua, "x-forwarded-for": SPOOF_IP, "x-vf-agent-class": "search" };
        expect(requestAgentClass(headers(h)), ua).toBe("crawler");
        expect((await overloadGate(...page(h, "/de/station/hamburg-hbf"), "n", d))?.status, ua).toBe(429);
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

  // cross-repo(ops): the edge's $vf_ua_claimed map is the private ops repository's configuration
  it.skip("#1205 review S2: meta-externalagent is an AI crawler in nginx's map (the crawler class, which the edge's marker no longer lifts to the lane since #1290: a training crawler), no longer an SEO tool", () => {});

  it("the middleware runs the request under the address-checked class", () => {
    expect(read("packages/web/src/middleware.ts")).toMatch(/const cls = requestAgentClass\(context\.request\.headers\);\s*return withAgentClass\(cls,/);
  });

  it("#1205: the middleware hands the gate that same class, so a verified engine or assistant is never counted against a share", () => {
    const src = read("packages/web/src/middleware.ts");
    expect(src).toMatch(/const interim = await overloadGate\(context\.request, context\.url, nonce, overloadDeps\(\), currentAgentClass\(\), context\.routePattern\);/);
    // and the gate runs inside the class's scope: handle() is called from withAgentClass's callback
    expect(src).toMatch(/return withAgentClass\(cls, async \(\): Promise<Response> => \{\s*const response = await handle\(context, next\);/);
  });
});
