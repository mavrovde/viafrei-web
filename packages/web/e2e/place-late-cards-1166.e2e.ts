/**
 * #1166 against the REAL built shell, at the production deadline (`WEB_PLACE_TIMEOUT_MS` unset: 2 000 ms): a place
 * page whose cards the API does not give in time answers 200 inside two seconds, titled by the place index and
 * addressed by its slug, with the cards as the late block — since 2026-12-22 the page loads itself again ONCE by its
 * script (`lib/late-reload.ts`: the server composes the whole page; the filler no longer fills a place page), under
 * this request's nonce, the page never kept, and without JavaScript a link asking for the page again. An unknown slug
 * stays the 404; a slug whose key does not arrive is a 503 with Retry-After: a person's with the page that loads
 * itself again (#1205), a crawler's bare, both inside the ceiling. The API is a front on loopback over the API stand-in (`api-stand-in.ts`)
 * that holds the cards (and one slug's key) for longer than the ceiling. No wait above 2 s per request.
 */
import type { ChildProcess } from "node:child_process";
import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { startShell } from "./server.js";
import { startApiStandIn } from "./api-stand-in.js";
import { LATE_SCRIPTS_ROUTE } from "../src/lib/late-scripts.js";

const PORT = 8966;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const CEILING_MS = 2_000;
/**
 * The one margin over the ceiling: what this CLIENT measures beyond the server's own budget — a loopback connection,
 * the request and the 503's bytes on the wire, outside the shell's two seconds. A page with late cards is decided well
 * inside the budget and is held to the ceiling itself; only the key that never arrives runs the budget to its end.
 */
const TRANSPORT_MS = 50;
let shell: ChildProcess;
let front: Server;
let api: Awaited<ReturnType<typeof startApiStandIn>>;
const held: ServerResponse[] = [];
/** The place whose own read (its overview) the API refuses: no other case reads it, so the shell holds no answer of it. */
const REFUSED = "muenchen";
/** What the front does with the cards: holds them past the ceiling, or refuses them at once (a 503 with Retry-After). */
let cards: "hold" | "refuse" = "hold";
let browser: Browser;

beforeAll(async () => {
  api = await startApiStandIn();
  front = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "stub:/");
    // the saturated person pool: the cards never come within the ceiling; nor does the slug "stauhausen"'s own place (its overview names its point)
    if ((url.pathname === "/v1/place-cards" && cards === "refuse") || url.pathname === `/v1/places/${REFUSED}/overview`) {
      res.writeHead(503, { "content-type": "application/problem+json", "retry-after": "5" }).end(JSON.stringify({ type: "about:blank", title: "Service Unavailable", status: 503 }));
      return;
    }
    if (url.pathname === "/v1/place-cards" || url.pathname === "/v1/places/stauhausen/overview") {
      held.push(res);
      return;
    }
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string" && k !== "host") headers[k] = v;
    fetch(`${api.url}${req.url ?? "/"}`, { headers, signal: AbortSignal.timeout(1_500) })
      .then(async (r) => res.writeHead(r.status, { "content-type": r.headers.get("content-type") ?? "application/json" }).end(Buffer.from(await r.arrayBuffer())))
      .catch(() => res.writeHead(502).end());
  });
  await new Promise<void>((r) => front.listen(0, "127.0.0.1", () => r()));
  const url = `http://127.0.0.1:${String((front.address() as AddressInfo).port)}`;
  shell = await startShell(PORT, { VIAFREI_API_URL: url, WEB_TILE_TIMEOUT_MS: "", WEB_PLACE_TIMEOUT_MS: "" });
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  for (const r of held) r.destroy();
  await new Promise<void>((r) => (front ? front.close(() => r()) : r()));
  await api?.close();
});

const get = async (path: string, extra: Record<string, string> = {}): Promise<{ status: number; ms: number; headers: Headers; body: string }> => {
  const t0 = Date.now();
  const res = await fetch(`${BASE}${path}`, { headers: { "accept-language": "de", "user-agent": "Mozilla/5.0", ...extra }, redirect: "manual", signal: AbortSignal.timeout(CEILING_MS + 500) });
  const body = await res.text();
  return { status: res.status, ms: Date.now() - t0, headers: res.headers, body };
};

describe("#1166: a place page with late cards, from the built shell", () => {
  it("answers 200 inside two seconds with the index's name, its own canonical, and the cards loading", async () => {
    const r = await get("/de/place/koeln");
    expect(r.status).toBe(200);
    expect(r.ms).toBeLessThan(CEILING_MS);
    // the H1 names the place untranslated; since web#123 § 3 it carries the id the cards' section is labelled by
    expect(r.body).toMatch(/<h1 id="place-name"><span translate="no">Köln<\/span><span class="pagehead__what">[^<]+<\/span><\/h1>/);
    expect(r.body).toMatch(/<title>[^<]*Köln[^<]*<\/title>/);
    expect(first(r.body, 'link[rel="canonical"]')?.attrs["href"]).toBe("https://viafrei.de/de/place/koeln");
    // the late block, which the page's reload script reads; no placeholder for the filler any more
    const late = first(r.body, "div#place-late.place-fill.place-fill--loading");
    expect(late).not.toBeNull();
    expect(first(r.body, "div.place-fill[data-vf-fill]")).toBeNull();
    expect(text(first(late!, "p.place-fill__note")!)).toBe("Die Karten für diesen Ort werden geladen …");
    // a status, so what the script writes into it is announced; cards still on their way carry no cause
    expect(first(late!, "p.place-fill__note")?.attrs["role"]).toBe("status");
    expect(late!.attrs).not.toHaveProperty("data-vf-late");
    // without JavaScript, a link asking for the page again, inside the block
    const reload = first(r.body, "div.place-fill noscript p.place-fill__note a");
    expect(reload?.attrs["href"]).toBe("/de/place/koeln");
    expect(text(reload!)).toBe("Seite neu laden, um die Karten zu sehen");
    // a loading page is never kept as a finished one
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("carries the reload script, and every script under this request's nonce", async () => {
    const r = await get("/de/place/koeln");
    const nonce = /'nonce-([A-Za-z0-9_+/=-]{16,})'/.exec(r.headers.get("content-security-policy") ?? "")?.[1] ?? "";
    expect(nonce.length).toBeGreaterThanOrEqual(16);
    const scripts = [...r.body.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/type="application\/ld\+json"/.test(m[1] ?? ""));
    expect(scripts.length).toBeGreaterThanOrEqual(1);
    for (const s of scripts) expect(s[1]).toContain(`nonce="${nonce}"`);
    // the reload script is called in the page and defined in the late scripts' file (`lib/late-scripts.ts`): the one
    // that marks its reload under the page's address
    expect(scripts.filter((s) => (s[2] ?? "").includes("f.late(window")).length).toBe(1);
    const address = /\/fragment\/late\.js\?v=[\w-]+/u.exec(r.body)?.[0] ?? "";
    expect(address).toContain(LATE_SCRIPTS_ROUTE);
    const file = await fetch(`${BASE}${address}`);
    expect(file.status).toBe(200);
    expect(await file.text()).toContain("vf.late:");
  });

  it("in a browser: the page loads itself again once; late again, it says so and shows the link, and never reloads a third time", async () => {
    browser ??= await chromium.launch();
    const ctx = await browser.newContext({ locale: "de-DE" });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let documents = 0;
    page.on("request", (q) => {
      if (q.isNavigationRequest() && q.frame() === page.mainFrame()) documents++;
    });
    try {
      await page.goto(`${BASE}/de/place/koeln`, { waitUntil: "load" });
      // the first page says the cards are loading; its one reload brings the same late page here (the stand-in holds
      // the cards for good), which says they could not be loaded and shows the link
      await page.locator("#place-late.is-error").waitFor({ state: "attached", timeout: 8_000 });
      expect(documents).toBe(2);
      // the one-shot mark the reloaded page's statistics read: the reload is no second page view (no consent here, so it is unread)
      expect(await page.evaluate(() => window.sessionStorage.getItem("vf.late.now"))).toBe("/de/place/koeln");
      expect(await page.locator("#place-late p.place-fill__note").first().textContent()).toBe("Dieser Ort ließ sich gerade nicht laden.");
      const link = page.locator("#place-late > p.place-fill__note a");
      expect(await link.isVisible()).toBe(true);
      expect(await link.getAttribute("href")).toBe("/de/place/koeln");
      // nothing reloads it again
      await page.waitForTimeout(1_500);
      expect(documents).toBe(2);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  });

  /** A page in its own context (its own session store), counting the document loads of its main frame. */
  const visit = async (act: (page: Page, documents: () => number) => Promise<void>): Promise<void> => {
    browser ??= await chromium.launch();
    const ctx = await browser.newContext({ locale: "de-DE" });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let documents = 0;
    page.on("request", (q) => {
      if (q.isNavigationRequest() && q.frame() === page.mainFrame()) documents++;
    });
    try {
      await act(page, () => documents);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  };

  it("in a browser: a reader who has moved focus into the page is not reloaded under their hands; the link instead", async () => {
    await visit(async (page, documents) => {
      await page.goto(`${BASE}/de/place/koeln`, { waitUntil: "domcontentloaded" });
      await page.keyboard.press("Tab");
      await page.locator("#place-late.is-error").waitFor({ state: "attached", timeout: 8_000 });
      await page.waitForTimeout(1_500);
      expect(documents()).toBe(1);
      expect(await page.locator("#place-late > p.place-fill__note a").isVisible()).toBe(true);
      expect(await page.evaluate(() => window.sessionStorage.getItem("vf.late.now"))).toBeNull();
    });
  });

  it("in a browser: a reader who has scrolled is not reloaded either", async () => {
    await visit(async (page, documents) => {
      await page.setViewportSize({ width: 390, height: 300 });
      await page.goto(`${BASE}/de/place/koeln`, { waitUntil: "domcontentloaded" });
      // a reader scrolls what they see: a wheel sent before the first frame is painted moves nothing, and is no reader's
      await page.locator("#place-late").waitFor({ state: "visible" });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.mouse.move(195, 150);
      await page.mouse.wheel(0, 200);
      const at = (): Promise<object> => page.evaluate(() => ({ y: window.scrollY, height: document.documentElement.scrollHeight, over: document.elementFromPoint(195, 150)?.outerHTML.slice(0, 120) }));
      await page.waitForFunction(() => window.scrollY > 0, undefined, { timeout: 1_000 }).catch(async () => expect.fail(`the page did not scroll: ${JSON.stringify(await at())}`));
      await page.locator("#place-late.is-error").waitFor({ state: "attached", timeout: 8_000 });
      await page.waitForTimeout(1_500);
      expect(documents()).toBe(1);
    });
  });

  it("in a browser: a place the API refused is never asked again by a reload: the message and the link at once, one document", async () => {
    const path = `/de/place/${REFUSED}`;
    {
      const r = await get(path);
      expect(r.status).toBe(200);
      const late = first(r.body, "div#place-late.place-fill.is-error");
      expect(late?.attrs["data-vf-late"]).toBe("refused");
      expect(first(r.body, "#place-late noscript")).toBeNull();
      await visit(async (page, documents) => {
        await page.goto(`${BASE}${path}`, { waitUntil: "load" });
        expect(await page.locator("#place-late p.place-fill__note").first().textContent()).toBe("Dieser Ort ließ sich gerade nicht laden.");
        expect(await page.locator("#place-late > p.place-fill__note a").isVisible()).toBe(true);
        await page.waitForTimeout(2_000);
        expect(documents()).toBe(1);
        expect(await page.evaluate(() => Object.keys(window.sessionStorage).filter((k) => k.startsWith("vf.late")))).toEqual([]);
      });
    }
  });

  it("a refused bundle is the whole page, each card saying so with its own way to ask again: no late block, no reload", async () => {
    cards = "refuse";
    try {
      const r = await get("/de/place/koeln");
      expect(r.status).toBe(200);
      expect(first(r.body, "#place-late")).toBeNull();
      const parking = first(r.body, "#pcard-parking");
      expect(text(parking!)).toContain("Gerade nicht lesbar");
      expect(all(r.body, "#place-cards article.pcard").length).toBeGreaterThan(3);
    } finally {
      cards = "hold";
    }
  });

  // a key that does not arrive is a 503 with Retry-After (lib/page-answer.ts): a person's with the page that loads
  // itself again (#1205), a crawler's bare, each inside the ceiling
  it("an unknown slug is still the 404, and a key that does not arrive a person's 503 with the loading page inside the ceiling", async () => {
    expect((await get("/de/place/atlantis")).status).toBe(404);
    const r = await get("/de/place/stauhausen");
    expect([r.status, r.headers.get("retry-after")]).toEqual([503, "60"]);
    expect(r.ms).toBeLessThan(CEILING_MS + TRANSPORT_MS);
    expect(r.headers.get("x-vf-degraded")).toBe("1");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("x-robots-tag")).toBe("noindex");
    expect(r.body).toMatch(/<meta http-equiv="refresh" content="5;url=\/de\/place\/stauhausen\?vf_wait=1">/);
    expect(r.body).not.toContain('data-vf-fill="/fragment/place"');
  });

  it("a key that does not arrive is a crawler's 503 with Retry-After inside the ceiling", async () => {
    const r = await get("/de/place/stauhausen", { "x-vf-agent-class": "crawler" });
    expect(r.status).toBe(503);
    expect(r.ms).toBeLessThan(CEILING_MS + TRANSPORT_MS);
    expect(r.headers.get("retry-after")).toBe("60");
    expect(r.headers.get("x-vf-degraded")).toBe("1");
  });
});
