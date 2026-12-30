/** The browser files as an instance answers them: only a file that was sent may be kept. */
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withAssetRule } from "../src/server/assets.js";

const KEPT = "public, max-age=31536000, immutable";
/** The adapter's part: it sends the files of the build, a 412 for a precondition, a 404 page, and heads it writes itself with what it thinks of keeping, in each form node takes. */
const site: RequestListener = (req, res) => {
  const path = (req.url ?? "").split("?")[0];
  if (path === "/de") return void res.setHeader("Cache-Control", "no-cache").end("a page");
  const kept = "public, max-age=60";
  if (path === "/_a/gone") return void res.writeHead(404, "Not Found", { "Content-Type": "text/html", "cache-control": kept }).end("no file");
  if (path === "/_a/flat") return void res.writeHead(200, ["Content-Type", "text/css", "Cache-Control", kept]).end("css");
  if (path !== "/_a/site.C3wqYy2N.css") return void res.writeHead(path === "/_a/broken" ? 500 : 404, { "Content-Type": "text/html" }).end("no file");
  if (req.headers["if-match"] !== undefined) return void res.writeHead(412).end();
  if (req.headers["if-none-match"] !== undefined) res.statusCode = 304;
  res.setHeader("Cache-Control", "public, max-age=60").end("css");
};
let server: Server;
beforeAll(async () => {
  server = createServer(site);
  withAssetRule(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
});
afterAll(async () => new Promise((r) => server.close(r)));
const get = async (path: string, headers: Readonly<Record<string, string>> = {}): Promise<readonly [number, string | null]> => {
  const r = await fetch(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}${path}`, { headers });
  await r.arrayBuffer();
  return [r.status, r.headers.get("cache-control")];
};

describe("what may be kept under /_a/", () => {
  it("a file that was sent, and its unchanged answer", async () => {
    expect(await get("/_a/site.C3wqYy2N.css")).toEqual([200, KEPT]);
    expect(await get("/_a/site.C3wqYy2N.css?v=1")).toEqual([200, KEPT]);
    expect(await get("/_a/site.C3wqYy2N.css", { "if-none-match": "x" })).toEqual([304, KEPT]);
  });
  it("nothing else: a missing file, an error, a precondition that fails", async () => {
    expect(await get("/_a/old.AAAAAAAA.css")).toEqual([404, "no-store"]);
    expect(await get("/_a/broken")).toEqual([500, "no-store"]);
    expect(await get("/_a/site.C3wqYy2N.css", { "if-match": "x" })).toEqual([412, "no-store"]);
  });
  it("whatever the server writes with the head itself", async () => {
    expect(await get("/_a/gone")).toEqual([404, "no-store"]);
    expect(await get("/_a/flat")).toEqual([200, KEPT]);
    expect((await fetch(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}/_a/gone`)).headers.get("content-type")).toBe("text/html");
  });
  it("a page is left as it is", async () => {
    expect(await get("/de")).toEqual([200, "no-cache"]);
  });
});
