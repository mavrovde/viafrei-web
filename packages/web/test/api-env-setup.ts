/**
 * The site reads viafrei-api alone (owner 2026-12-10): a test that renders a page as the site does (Astro's container,
 * `readEnv()` from the process) reads the API mock on loopback (`api-mock-server.ts`: the contract's fixtures, Release
 * A offered), as it read the fixture digest before. A test that names its own `VIAFREI_API_URL` keeps it; one that
 * passes its own cache never reads this one.
 */
import { afterAll } from "vitest";
import { startApiMockServer, type ApiMockServer } from "./api-mock-server.js";

/**
 * Owner 2026-12-21 (`lib/place-cards-later.ts`): the suite's page tests hold the document a verified crawler gets, the
 * cards rendered in it, so the switch is off here unless a test names it (`test/place-cards-later.test.ts` turns it on).
 */
if (process.env["WEB_PLACE_CARDS_LATER"] === undefined) process.env["WEB_PLACE_CARDS_LATER"] = "0";
// owner 2026-12-22 (`lib/place-page.ts` `placeCardsInBrowser`): the same for a place page's own cards; `test/page-time-1222.test.ts` turns it on
if (process.env["WEB_PLACE_PAGE_CARDS_LATER"] === undefined) process.env["WEB_PLACE_PAGE_CARDS_LATER"] = "0";
// owner 2026-12-21 (option A): the page tests hold the bundle at the object's point; `test/town-cards.test.ts` and the pages' town-card tests turn the town rule on
if (process.env["WEB_TOWN_CARDS"] === undefined) process.env["WEB_TOWN_CARDS"] = "0";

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
