/**
 * The fuel page's board when its group reads viafrei-api (viafrei-web#13): the API's site-only board
 * (`GET /v1/fuel/board`), read on every view and rendered by `blocks/fuel-board.ts` (`fuel-board.test.ts`,
 * `fuel-board-parity.test.ts`); when it does not answer, or its answer does not hold, the board's section says the list
 * is not available, as the live page does, in every language, naming no fuel source; and the page-group switch
 * `WEB_API_SOURCES`.
 */
import { readFileSync } from "node:fs";
import { all, classesOf, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { t } from "../src/i18n/index.js";
import { fromApi, readEnv } from "../src/lib/env.js";
import { fuelBoardSectionHtml } from "../src/lib/fuel-index.js";
import { LIVE_LANGS as LANGS } from "../src/site/pages.js";

const PAGE = readFileSync(new URL("../src/layouts/FuelPage.astro", import.meta.url), "utf8");

describe("the fuel page's board from the API group: the site's board, else not available", () => {
  it("behind the switch the board is the API's site board, nothing else; a board it cannot show is null", () => {
    expect(PAGE).toMatch(/fromApi\(env, "fuel"\)[^?]*\?\s*fuelBoardFromApi\(siteApiCache\(env\.apiUrl\), lang, \{ timeoutMs: env\.tileTimeoutMs \}\)\.then\(\(html\) => \(html === null \? null : \{ html \}\)\)/u);
    expect(PAGE).not.toMatch(/fuel-options|germany\/now/u);
  });

  it.each([...LANGS])("%s says the list is not available, with no figure and no fuel source", (lang) => {
    const html = fuelBoardSectionHtml(lang, null);
    expect(all(html, "p.lead").map((p) => `${classesOf(p).join(" ")}: ${text(p)}`)).toEqual([`lead fuel-page__unavailable: ${t(lang, "fuelPage.unavailable")}`]);
    expect(all(html, "div.fuel-page").map((d) => text(d))).toEqual([""]);
    expect(html).not.toMatch(/\{\w+\}/u);
    expect(html).not.toMatch(/tankerk|mts-k|\d,\d{2}/iu);
  });
});

describe("the page groups' switch", () => {
  it("is off by default and on per group, and needs the API's URL", () => {
    const env = readEnv({});
    expect(env.apiSources).toBeUndefined();
    expect(fromApi(env, "fuel")).toBe(false);
    const on = readEnv({ WEB_API_SOURCES: "fuel, station", VIAFREI_API_URL: "http://api:8080" });
    expect(fromApi(on, "fuel")).toBe(true);
    expect(fromApi(on, "station")).toBe(true);
    expect(fromApi(on, "motorway")).toBe(false);
    expect(() => readEnv({ WEB_API_SOURCES: "fuel" })).toThrow(/VIAFREI_API_URL/u);
    expect(() => readEnv({ WEB_API_SOURCES: "nonsense", VIAFREI_API_URL: "http://api:8080" })).toThrow(/unknown group/u);
  });
});

describe("the golden: the fuel page's board section in every language", () => {
  it("matches", async () => {
    const lines = LANGS.map((lang) => `${lang}\t${fuelBoardSectionHtml(lang, null)}`);
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("./__golden__/fuel-board-13.tsv");
  });
});
