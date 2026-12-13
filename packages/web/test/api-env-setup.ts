/**
 * The site reads viafrei-api alone (owner 2026-12-10): a test that renders a page as the site does (Astro's container,
 * `readEnv()` from the process) reads the API mock on loopback (`api-mock-server.ts`: the contract's fixtures, Release
 * A offered), as it read the fixture digest before. A test that names its own `VIAFREI_API_URL` keeps it; one that
 * passes its own cache never reads this one.
 */
import { afterAll } from "vitest";
import { startApiMockServer, type ApiMockServer } from "./api-mock-server.js";

let server: ApiMockServer | undefined;
if (process.env["VIAFREI_API_URL"] === undefined) {
  server = await startApiMockServer();
  process.env["VIAFREI_API_URL"] = server.url;
}

afterAll(async () => {
  if (server === undefined) return;
  if (process.env["VIAFREI_API_URL"] === server.url) delete process.env["VIAFREI_API_URL"];
  await server.close();
});
