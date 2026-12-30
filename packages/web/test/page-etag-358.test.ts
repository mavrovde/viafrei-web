/**
 * A page's ETag through the real `onRequest`: a verified crawler that has the page gets a 304 without a policy, so the
 * page it kept keeps the nonce it came with; a page of live data and a person's page have no tag and leave as written.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { VERIFIED_BOT_HEADER } from "../src/overload/verified-class.js";

vi.mock("astro:middleware", () => ({ defineMiddleware: <T>(f: T): T => f }));
type Mw = (context: unknown, next: () => Promise<Response>) => Promise<Response>;
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const GOOGLE = { "user-agent": GOOGLEBOT, [VERIFIED_BOT_HEADER]: "1" };
const PERSON = { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36" };
const HTML = (text: string): string => `<!doctype html><html><head><style>h1{}</style></head><body><h1>${text}</h1><script>1</script></body></html>`;

beforeEach(() => vi.stubGlobal("fetch", () => Promise.resolve(Response.json([]))));
afterEach(() => vi.unstubAllGlobals());

type Page = { readonly text?: string; readonly cache?: string; readonly status?: number; readonly breaks?: true };
async function ask(who: Readonly<Record<string, string>>, page: Page = {}, method = "GET"): Promise<Response> {
  const { onRequest } = (await import("../src/middleware.js")) as unknown as { onRequest: Mw };
  const url = new URL("http://127.0.0.1/de/about");
  const locals: Record<string, unknown> = {};
  return onRequest({ request: new Request(url, { headers: who, method }), url, locals, routePattern: "/[lang]/about" }, () => {
    locals["hasScript"] = true;
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode(HTML(page.text ?? "Über uns")));
        if (page.breaks === true) setTimeout(() => c.error(new Error("broke")), 5);
        else c.close();
      },
    });
    return Promise.resolve(new Response(body, { status: page.status ?? 200, headers: { "content-type": "text/html; charset=utf-8", ...(page.cache === undefined ? {} : { "cache-control": page.cache }) } }));
  });
}
const tag = async (who: Readonly<Record<string, string>>, page: Page = {}): Promise<string | null> => (await ask(who, page)).headers.get("etag");

describe("a page's ETag", () => {
  it("is the same for two renders with two nonces, whose own policy each names", async () => {
    const [a, b] = [await ask(GOOGLE), await ask(GOOGLE)];
    expect(a.headers.get("etag")).toMatch(/^W\/"[\w-]{27}"$/u);
    expect(b.headers.get("etag")).toBe(a.headers.get("etag"));
    const nonces = await Promise.all([a, b].map(async (r) => {
      const nonce = /'nonce-([^']+)'/u.exec(r.headers.get("content-security-policy") ?? "")?.[1] ?? "none";
      const html = await r.text();
      for (const el of ["style", "script"]) expect(all(html, el).map((e) => e.attrs["nonce"]), el).toEqual([nonce]);
      return nonce;
    }));
    expect(nonces[0]).not.toBe(nonces[1]);
  });
  it("follows the page: another text is another tag, asked with the old one it is sent whole", async () => {
    const old = (await tag(GOOGLE)) ?? "";
    const r = await ask({ ...GOOGLE, "if-none-match": old }, { text: "Neu" });
    expect([r.status, r.headers.get("etag") === old]).toEqual([200, false]);
    expect(all(await r.text(), "h1").map(text)).toEqual(["Neu"]);
  });
  it.each([(t: string) => t, (t: string) => t.slice(2), (t: string) => `"x", ${t}`, () => "*"])("a crawler that has it gets a 304: no body, the tag, and no policy to lay over the kept one", async (form) => {
    const r = await ask({ ...GOOGLE, "if-none-match": form((await tag(GOOGLE)) ?? "") });
    expect([r.status, await r.text(), r.headers.get("etag")]).toEqual([304, "", await tag(GOOGLE)]);
    expect(r.headers.get("vary")).toContain("User-Agent");
    expect([...r.headers.keys()].filter((k) => !["etag", "vary", "cache-control"].includes(k))).toEqual([]);
  });
  it("is on no page of live data, no page that is no answer, no broken one, no HEAD, and none a person or an unproven crawler asks for", async () => {
    for (const cache of ["no-store", "private, no-store"]) expect(await tag(GOOGLE, { cache }), cache).toBeNull();
    expect(await tag(GOOGLE, { cache: "private, no-cache" })).not.toBeNull();
    for (const status of [404, 410, 503]) expect(await tag(GOOGLE, { status }), String(status)).toBeNull();
    expect(await tag(GOOGLE, { breaks: true })).toBeNull();
    expect((await ask(GOOGLE, {}, "HEAD")).headers.get("etag")).toBeNull();
    expect(await tag(PERSON)).toBeNull();
    expect(await tag({ "user-agent": GOOGLEBOT })).toBeNull();
    expect((await ask({ ...PERSON, "if-none-match": "*" })).status).toBe(200);
  });
});
