/**
 * One place decides the code of an object's page (`lib/page-answer.ts`, viafrei-web#358). Held here: every dynamic route
 * under `pages/[lang]` is a kind of its registry and asks `objectPage`; no page there and no module that hands it an
 * answer names a code or redirects by itself; and the function's own rules, one by one.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import type { CachedAnswer } from "../src/api/cache.js";
import { t } from "../src/i18n/index.js";
import { DEGRADED_HEADER } from "../src/lib/degraded.js";
import { answerWith, codeOf, lastReportedOf, movedOf, OBJECT_KINDS, objectPage, toldBy, type ObjectKind, type PageAnswer } from "../src/lib/page-answer.js";
import { clearHeldPages, heldPages, keepRendered } from "../src/lib/page-held.js";

const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const PAGES = join(SRC, "pages/[lang]");
const filesOf = (dir: string): string[] => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.(?:ts|astro)$/u.test(f.name)).map((f) => join(f.parentPath, f.name));
const read = (f: string): string => readFileSync(f, "utf8");

/** What a file does by itself that only `lib/page-answer.ts` may: a code of its own, a redirect, a Response. */
const ownCodes = (src: string): string[] => src.match(/\bstatus:\s*(?:30[1-8]|404|410|503)\b|\bAstro\.redirect\b|\bAstro\.response\.status\b/gu) ?? [];
/** An object's route: its address has a part besides the language. */
const isObjectRoute = (route: string): boolean => /\[[^\]]+\]/u.test(route);
const routeFaults = (src: string): string[] => [...ownCodes(src), ...(/\bobjectPage\(Astro, /u.test(src) ? [] : ["does not ask objectPage"]), ...(/\bnew Response\(/u.test(src) ? ["answers a Response of its own"] : [])];

describe("the object routes", () => {
  const routes = filesOf(PAGES).map((f) => relative(PAGES, f)).filter(isObjectRoute).sort();

  it("are the registry's, no more and no fewer", () => {
    expect(routes).toEqual([...new Set(Object.values(OBJECT_KINDS).map((k) => k.route))].sort());
  });
  it("each asks the one function and names no code", () => {
    for (const r of routes) expect(routeFaults(read(join(PAGES, r))), r).toEqual([]);
  });
  it("a route that answers by itself is caught", () => {
    const src = read(join(PAGES, "fuel/[slug].astro"));
    expect(routeFaults(src.replace("objectPage(Astro", "own(Astro"))).toEqual(["does not ask objectPage"]);
    for (const more of ["Astro.redirect(to, 301);", "Astro.response.status = 410;", "const o = { status: 503 };"]) expect(routeFaults(`${src}\n${more}`), more).toHaveLength(1);
    expect(routeFaults(`${src}\nnew Response(null)`)).toEqual(["answers a Response of its own"]);
  });
  it("no other page of a language and no module that hands an answer over names a code either", () => {
    const own = join(SRC, "lib/page-answer.ts");
    const files = filesOf(SRC).filter((f) => f !== own && (f.startsWith(PAGES) || /\/page-answer\.js"/u.test(read(f))));
    expect(files.length).toBeGreaterThan(30);
    // the log line of an old address names the code it was answered with; the 404 page writes the code it is given
    const named = ["lib/legacy-redirects.ts", "layouts/NotFound.astro"];
    for (const f of files.map((x) => relative(SRC, x))) if (!named.includes(f)) expect(ownCodes(read(join(SRC, f))), f).toEqual([]);
  });
});

describe("the state and its code", () => {
  const fresh = (meta: Record<string, unknown> | undefined) => ({ state: "fresh", ageMs: 0, envelope: { data: {}, ...(meta === undefined ? {} : { meta }) } }) as unknown as Extract<CachedAnswer<unknown>, { state: "fresh" }>;

  it("one code per state, and only a 301 may be kept", () => {
    expect(codeOf({ state: "current" })).toEqual({ status: 200, headers: {} });
    expect(codeOf({ state: "moved", to: "/de/x" })).toEqual({ status: 301, headers: { location: "/de/x", "cache-control": "public, max-age=86400" } });
    expect(codeOf({ state: "chosen", to: "/de/x" })).toEqual({ status: 303, headers: { location: "/de/x" } });
    expect(codeOf({ state: "ended" })).toEqual({ status: 410, headers: { "cache-control": "no-store" } });
    expect(codeOf({ state: "unknown" })).toEqual({ status: 404, headers: { "cache-control": "no-store" } });
    expect(codeOf({ state: "untold" })).toEqual({ status: 503, headers: { "retry-after": "60", "cache-control": "no-store", [DEGRADED_HEADER]: "1" } });
  });
  it("a page rendered all the same carries the code and its headers, without the mark of the page that asks for itself again", () => {
    const response = { status: 200, headers: new Headers({ "content-type": "text/html" }) };
    answerWith(response, codeOf({ state: "untold", retryAfterS: 7 }));
    expect([response.status, Object.fromEntries(response.headers)]).toEqual([503, { "content-type": "text/html", "retry-after": "7", "cache-control": "no-store" }]);
  });
  it("ended and unknown are the API's own word alone", () => {
    const of = (a: unknown) => toldBy(a as Parameters<typeof toldBy>[0]).state;
    expect([of({ state: "not-found", said: true, gone: true }), of({ state: "not-found", said: true }), of({ state: "not-found", gone: true }), of({ state: "not-found" }), of({ state: "error" }), of({ state: "error", said: true })]).toEqual(["ended", "unknown", "untold", "untold", "untold", "untold"]);
  });
  it("where a page stands now: the answer's own word on the address, else the slug of its data; a slug no page can have is untold", () => {
    const word = (slug: unknown) => fresh({ page: { state: "moved", slug } });
    const fuel = (a: ReturnType<typeof fresh>, own?: string | null) => movedOf(a, "fuel", "de", { slug: "old" }, own);
    expect([fuel(word("new"), "old"), fuel(word("old"), "new"), fuel(word(null), "new"), fuel(fresh(undefined), "new")]).toEqual([{ state: "moved", to: "/de/fuel/new" }, null, { state: "moved", to: "/de/fuel/new" }, { state: "moved", to: "/de/fuel/new" }]);
    expect([fuel(word(null), null), fuel(fresh({})), fuel(word("//evil.example/x")), fuel(fresh({}), "No Slug")]).toEqual([null, null, { state: "untold" }, { state: "untold" }]);
    expect(movedOf(word("koeln"), "stop", "en", { slug: "koeln-hbf", stop: "de-05315-11212" })).toEqual({ state: "moved", to: "/en/station/koeln/stop/de-05315-11212" });
    expect([movedOf(word("nw/l249"), "road", "de", { rest: "b51" }), movedOf(word("b51"), "road", "de", { rest: "b51" })]).toEqual([{ state: "moved", to: "/de/road/nw/l249" }, null]);
  });
  it("since when an object is not reported: only a day that is one", () => {
    const at = "2026-12-14T03:00:00Z";
    expect([lastReportedOf(fresh({ page: { lastReportedAt: at } })), lastReportedOf(fresh({ page: { lastReportedAt: null } })), lastReportedOf(fresh({ page: { lastReportedAt: "soon" } })), lastReportedOf(fresh({}))]).toEqual([{ lastReportedAt: at }, {}, {}, {}]);
  });
});

describe("objectPage", () => {
  const CHARGING = "/de/charging/werk-fulda";
  const hold = (path: string): boolean => keepRendered({ method: "GET", url: new URL(`http://shell${path}`), mapPlatform: "other", cls: "search", perVisitor: false, status: 200, headers: new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }), cookie: false, raw: "<!doctype html><h1>x</h1>", nonce: "n", flags: { hasScript: false, hasForm: false, clarityPage: false, preloadSheet: null }, maxAgeMs: undefined });
  const ask = async (kind: ObjectKind, address: string, params: Record<string, string>, a: PageAnswer<object>, ua = "Mozilla/5.0") => {
    const url = new URL(`http://shell${address}`);
    const locals: Pick<App.Locals, "noPage" | "lastReportedAt"> = {};
    const rewrites: string[] = [];
    const r = await objectPage({ params, url, request: new Request(url, { headers: { "user-agent": ua } }), locals, rewrite: (to) => (rewrites.push(to), Promise.resolve(new Response("rewritten"))) }, kind, () => Promise.resolve(a));
    return { r, locals, rewrites };
  };
  const at = { lang: "de", slug: "werk-fulda" };
  beforeEach(() => {
    clearHeldPages();
    expect(hold(CHARGING)).toBe(true);
  });

  it("an address without a language is the general 404, and nothing is read for it", async () => {
    const { r, rewrites, locals } = await ask("charging", "/xx/charging/werk-fulda", { ...at, lang: "xx" }, { state: "ended" });
    expect([(r as Response).status, rewrites, locals.noPage, heldPages().pages]).toEqual([200, ["/404"], undefined, 1]);
  });
  it("the page at its own address, with its language and since when it is not reported", async () => {
    const { r, locals } = await ask("charging", CHARGING, at, { state: "current", path: CHARGING, lastReportedAt: "2026-12-14T03:00:00Z" });
    expect(r).toEqual({ state: "current", path: CHARGING, lang: "de", lastReportedAt: "2026-12-14T03:00:00Z" });
    expect([locals.lastReportedAt, heldPages().pages]).toEqual(["2026-12-14T03:00:00Z", 1]);
  });
  it("whoever is no person gets the whole page or none: a body that did not come is a 503 for them, a person keeps the page", async () => {
    const BOT = "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)";
    const body = (whole: () => Promise<unknown>, ua?: string) => ask("charging", CHARGING, at, { state: "current", path: CHARGING, whole: whole() }, ua);
    const broken = (): Promise<never> => {
      const p = Promise.reject(new Error("cards"));
      p.catch(() => undefined);
      return p;
    };
    const { r } = await body(broken, BOT);
    expect([r instanceof Response, (r as Response).status, await (r as Response).text(), heldPages().pages]).toEqual([true, 503, "", 1]);
    for (const [whole, ua] of [[() => Promise.resolve(), BOT], [broken, undefined], [() => Promise.resolve(), undefined]] as const) expect((await body(whole, ua)).r).toMatchObject({ state: "current", lang: "de" });
    // a page without a body to wait for is whole
    expect((await ask("charging", CHARGING, at, { state: "current", path: CHARGING }, BOT)).r).toMatchObject({ state: "current" });
  });
  it("another form of the address is the 301 to it and drops no copy, a filter's choice is the 303", async () => {
    const slash = await ask("charging", `${CHARGING}/?a=1`, at, { state: "current", path: CHARGING });
    expect([(slash.r as Response).status, (slash.r as Response).headers.get("location"), heldPages().pages]).toEqual([301, `${CHARGING}?a=1`, 1]);
    const bare = await ask("charging", `${CHARGING}?junk=1`, at, { state: "moved", to: CHARGING });
    expect([(bare.r as Response).status, heldPages().pages]).toEqual([301, 1]);
    for (const to of [`${CHARGING}?b=1#c`, "/de/charging/neuwerk-fulda"] as const) {
      const form = await ask("charging", `${CHARGING}?from=a`, at, { state: "chosen", to });
      expect([(form.r as Response).status, (form.r as Response).headers.get("location"), heldPages().pages]).toEqual([303, to, 1]);
    }
  });
  it("a moved, an ended and an unknown address lose their copy; an untold one keeps it", async () => {
    const untold = await ask("charging", CHARGING, at, { state: "untold" });
    expect([(untold.r as Response).status, heldPages().pages]).toEqual([503, 1]);
    for (const a of [{ state: "moved", to: "/de/charging/neuwerk-fulda" }, { state: "ended" }, { state: "unknown" }] as const) {
      hold(CHARGING);
      const { r, rewrites } = await ask("charging", CHARGING, at, a);
      expect([(r as Response).status, rewrites, heldPages().pages], a.state).toEqual(a.state === "moved" ? [301, [], 0] : [200, ["/de/404"], 0]);
    }
  });
  it("an address that can be no page of the kind drops nothing", async () => {
    await ask("charging", "/de/charging/No%20Slug", { lang: "de", slug: "No Slug" }, { state: "unknown" });
    expect(heldPages().pages).toBe(1);
  });
  it("the words: the general ones, a kind's own for an unknown address, and the places of a name", async () => {
    const words = async (kind: ObjectKind, a: PageAnswer<object>) => {
      const { noPage } = (await ask(kind, CHARGING, at, a)).locals;
      return [noPage?.code.status, noPage?.title, noPage?.text, noPage?.near.length, noPage?.lang];
    };
    const near = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Ort ${String(i)}`, path: `/de/place/ort-${String(i)}` as const }));
    expect(await words("charging", { state: "ended" })).toEqual([410, t("de", "notFound.title"), t("de", "notFound.text"), 0, "de"]);
    expect(await words("place", { state: "unknown", near: near(1) })).toEqual([404, t("de", "notFound.title"), t("de", "notFound.near"), 1, "de"]);
    expect(await words("place", { state: "unknown", near: near(2) })).toEqual([404, t("de", "notFound.choiceTitle"), t("de", "notFound.choiceText"), 2, "de"]);
    expect(await words("motorway", { state: "unknown", near: near(1) })).toEqual([404, t("de", "notFound.motorwayTitle"), t("de", "notFound.motorwayText"), 1, "de"]);
    expect(await words("exit", { state: "unknown", near: near(1) })).toEqual([404, t("de", "notFound.exitTitle"), t("de", "notFound.exitText"), 1, "de"]);
    expect((await words("exit", { state: "ended" }))[1]).toBe(t("de", "notFound.title"));
  });

  it("the registry names each kind's page, and no page for what can be none", () => {
    const of = (kind: ObjectKind, p: Record<string, string | undefined>): string | null => OBJECT_KINDS[kind].path("de", p);
    expect([of("station", { slug: "koeln-hbf" }), of("station", { slug: "Koeln" }), of("station", {})]).toEqual(["/de/station/koeln-hbf", null, null]);
    expect([of("stop", { slug: "koeln-hbf", stop: "de-05315-11212" }), of("stop", { slug: "koeln-hbf", stop: "x" }), of("stop", { slug: "Koeln", stop: "de-05315-11212" }), of("stop", {})]).toEqual(["/de/station/koeln-hbf/stop/de-05315-11212", null, null, null]);
    expect([of("place", { slug: "koeln" }), of("charging", { slug: "werk" }), of("fuel", { slug: "werk" }), of("state", { slug: "bayern" }), of("state", { slug: "nw" })]).toEqual(["/de/place/koeln", "/de/charging/werk", "/de/fuel/werk", "/de/state/bayern", null]);
    expect([of("road", { rest: "nw/l249" }), of("road", { rest: "B51" }), of("road", {})]).toEqual(["/de/road/nw/l249", null, null]);
    expect([of("motorway", { road: "a3" }), of("motorway", { road: "a3", rest: "" }), of("motorway", { road: "koeln" }), of("motorway", {}), of("exit", { road: "a3", rest: "exit-2-x" })]).toEqual(["/de/autobahn/a3", "/de/autobahn/a3", null, null, "/de/autobahn/a3/exit-2-x"]);
  });
});
