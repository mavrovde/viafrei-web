/**
 * The approved agents that run a page's scripts (the search engines, the AI assistants, PageSpeed Insights and
 * Lighthouse) never get the fragments' 403 of an unsigned or person-gated request: not from the place cards
 * (`POST /fragment/place`, `POST /fragment/motorway-around`, `GET /fragment/place-cards`) and not from a list's next
 * rows (`GET /fragment/more`), whether the edge proved them or not. A verified one's document carries the cards itself.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestAgentClass } from "../src/overload/verified-class.js";
import { withAgentClass } from "../src/lib/agent-class.js";
import { placeRoute } from "../src/lib/fragment-route.js";
import { motorwayAroundRoute } from "../src/lib/motorway-around.js";
import { cardMoreRoute } from "../src/lib/card-more.js";
import { cardsLater, cardsLaterSignedQuery, placeCardsLaterRoute, PLACE_CARDS_LATER_PATH } from "../src/lib/place-cards-later.js";
import { approvedAgentAsks, personAsks } from "../src/lib/fuel-refresh.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE, createApiMock } from "./api-mock.js";
import { placeApi } from "./place-api-fake.js";

const CHROME = "AppleWebKit/537.36 (KHTML, like Gecko)";
/** Each agent's full user agent, as its operator writes it. */
const AGENTS: Readonly<Record<string, string>> = {
  Googlebot: `Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) ${CHROME} Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)`,
  "Google-InspectionTool": `Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) ${CHROME} Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Google-InspectionTool/1.0;)`,
  Bingbot: `Mozilla/5.0 ${CHROME}; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/131.0.0.0 Safari/537.36`,
  Applebot: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)",
  GPTBot: `Mozilla/5.0 ${CHROME}; compatible; GPTBot/1.2; +https://openai.com/gptbot`,
  "OAI-SearchBot": `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${CHROME} Chrome/131.0.0.0 Safari/537.36; compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot`,
  ClaudeBot: `Mozilla/5.0 ${CHROME}; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)`,
  PerplexityBot: `Mozilla/5.0 ${CHROME}; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)`,
};
const LIGHTHOUSE: Readonly<Record<string, string>> = {
  "PageSpeed Insights": `Mozilla/5.0 (Linux; Android 11; moto g power (2022)) ${CHROME} Chrome/131.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse`,
  "Lighthouse, headless": `Mozilla/5.0 (X11; Linux x86_64) ${CHROME} HeadlessChrome/131.0.0.0 Safari/537.36 Chrome-Lighthouse`,
};
/** What a Chromium-based renderer puts on a page's own fetch. */
const SCRIPT = { "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
const KEY = "7e57".repeat(16);

type Seen = { readonly headers: Record<string, string>; readonly name: string };
const all: readonly Seen[] = [
  ...Object.entries(AGENTS).flatMap(([name, ua]) => [
    { name: `${name}, proved by the edge, a script's fetch`, headers: { "user-agent": ua, ...SCRIPT, "x-vf-agent-class": "crawler", "x-vf-verified-bot": "1" } },
    { name: `${name}, proved by the edge, no fetch metadata`, headers: { "user-agent": ua, "x-vf-verified-bot": "1" } },
    { name: `${name}, not proved, a script's fetch`, headers: { "user-agent": ua, ...SCRIPT, "x-vf-agent-class": "crawler" } },
  ]),
  ...Object.entries(LIGHTHOUSE).map(([name, ua]) => ({ name, headers: { "user-agent": ua, ...SCRIPT } })),
];
/** The request under the class the middleware gives it. */
const as = <T>(headers: Record<string, string>, fn: () => T): T => withAgentClass(requestAgentClass(new Headers(headers)), fn);
const post = (path: string, headers: Record<string, string>, body: unknown): Request => new Request(`http://shell${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.stubEnv("WEB_FRAGMENT_KEY", KEY);
  vi.stubEnv("WEB_PLACE_CARDS_LATER", "1");
});
afterEach(() => void vi.unstubAllEnvs());

describe("an approved agent never gets the 403 of the fragments", () => {
  it.each(all)("$name: the place cards, unsigned", async ({ headers }) => {
    const f = placeApi();
    const res = await as(headers, () => placeRoute(post("/fragment/place", headers, { lang: "de", how: "saved", at: "slug:koeln" }), { timeoutMs: 200 }, f.api));
    expect(res.status).toBe(200);
    expect(f.mock.calls.length).toBeGreaterThan(0);
  });

  it.each(all)("$name: a road's surroundings, unsigned", async ({ headers }) => {
    const m = createApiMock({ offered: ["listPlaceCards.time_budget_ms"], fields: "all" });
    const api = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const res = await as(headers, () => motorwayAroundRoute(post("/fragment/motorway-around", headers, { lang: "de", road: "a7", how: "browser", r: 10, at: "pt:51.31,9.4875" }), { api, timeoutMs: 2_000 }, true));
    expect(res.status).toBe(200);
  });

  it.each(all)("$name: a list's next rows answer by the address alone, never 403", async ({ headers }) => {
    const m = createApiMock({ offered: ["listPlaceCards.time_budget_ms"], fields: "all" });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const res = await as(headers, () => cardMoreRoute(new Request("http://shell/fragment/more?card=closures&lang=de&road=a7&n=40&from=12", { headers }), { cache, timeoutMs: 200 }));
    expect(res.status).not.toBe(403);
    const person = await cardMoreRoute(new Request("http://shell/fragment/more?card=closures&lang=de&road=a7&n=40&from=12", { headers: { "user-agent": `Mozilla/5.0 ${CHROME} Chrome/131.0`, ...SCRIPT } }), { cache, timeoutMs: 200 });
    expect(res.status).toBe(person.status);
  });

  it("an object page: a proved agent's document has the cards in it; any other's script reads them with the page's signed query", async () => {
    for (const { name, headers } of all) {
      const proved = "x-vf-verified-bot" in headers;
      expect(as(headers, () => cardsLater()), name).toBe(!proved);
      if (proved) continue;
      const m = createApiMock({ offered: ["listPlaceCards.time_budget_ms"], fields: "all" });
      const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
      const q = cardsLaterSignedQuery({ lang: "de", kind: "charging", at: "50.94130,6.95830", label: "Köln" });
      const res = await as(headers, () => placeCardsLaterRoute(new Request(`http://shell${PLACE_CARDS_LATER_PATH}?${q}`, { headers }), cache, { timeoutMs: 2_000 }));
      expect(res.status, name).toBe(200);
      expect(await res.text(), name).toMatch(/^<section class="place" id="place-cards"/u);
    }
  });

  it("the fuel fragments' gate is unchanged: none of them is a person (Google-InspectionTool was one before, a tester's tool)", () => {
    for (const { name, headers } of all.filter((x) => !x.name.startsWith("Google-InspectionTool"))) expect(personAsks({ method: "POST", headers: new Headers(headers) }, "fragment"), name).toBe(false);
  });

  it("the rule asks for a script's shape: a named agent's bare request, another site's, a prefetch and an unlisted bot are not it", () => {
    const ask = (headers: Record<string, string>, method = "POST"): boolean => approvedAgentAsks({ method, headers: new Headers(headers) });
    const google = AGENTS["Googlebot"]!;
    expect(ask({ "user-agent": google, ...SCRIPT })).toBe(true);
    expect(ask({ "user-agent": google })).toBe(false);
    expect(ask({ "user-agent": google, ...SCRIPT, "sec-fetch-site": "cross-site" })).toBe(false);
    expect(ask({ "user-agent": google, ...SCRIPT, "sec-purpose": "prefetch" })).toBe(false);
    expect(ask({ "user-agent": google, ...SCRIPT }, "PUT")).toBe(false);
    expect(ask({ "user-agent": "Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)", ...SCRIPT })).toBe(false);
    expect(ask({ ...SCRIPT })).toBe(false);
  });
});
