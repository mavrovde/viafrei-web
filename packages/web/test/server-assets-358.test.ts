/** The browser files as an instance answers them: only a file that was sent may be kept. */
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withAssetRule } from "../src/server/assets.js";

const KEPT = "public, max-age=31536000, immutable";
/** The adapter's part: it sends the files of the build, a 412 for a precondition, a 404 page, and a head it writes itself with what it thinks of keeping. */
const site: RequestListener = (req, res) => {
  const path = (req.url ?? "").split("?")[0];
  if (path === "/de") return void res.setHeader("Cache-Control", "no-cache").end("a page");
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
  it("a page is left as it is", async () => {
    expect(await get("/de")).toEqual([200, "no-cache"]);
  });
});
