/**
 * #1184 (phase 1, the shell's half): a place page whose cards did not arrive (the API refused the read, a 503 at once)
 * is a person's 200 with the cards loading, named from the place catalogue. Who keeps the answer gets it whole or not at
 * all (viafrei-web#358): untold, at once, over which a verified crawler's last copy is replayed (`verifiedReplay`).
 */
import { describe, expect, it } from "vitest";
import { resolvePlacePage } from "../src/lib/place-page.js";
import type { MockReply } from "./api-mock.js";
import { catalogueOf, placeApi } from "./place-api-fake.js";

const NAV = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36", "sec-fetch-site": "none", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
const busy = (): MockReply => ({ status: 503, body: { type: "about:blank", title: "Service Unavailable", status: 503 }, headers: { "retry-after": "5" } });
/** The API refusing the place's overview; the catalogue names Köln. */
const refusing = () => placeApi({ respond: { getPlaceOverview: busy, listCatalogue: catalogueOf([["koeln", "Köln", "05315000"]]) } });
const page = (ua: Record<string, string>) => {
  const { cache } = refusing();
  return resolvePlacePage("de", "koeln", { api: cache, index: cache, timeoutMs: 2_000, request: new Request("http://shell/de/place/koeln", { headers: ua }) });
};

describe("#1184: a place page whose cards the API refused", () => {
  it("is a 200 page with its cards loading, inside the budget", async () => {
    const t0 = Date.now();
    const a = await page(NAV);
    expect(Date.now() - t0).toBeLessThan(500);
    expect(a.state).toBe("current");
    if (a.state !== "current") return;
    expect(a.place.label).toBe("Köln");
    // the late block (owner 2026-12-22: the page loads itself again once, `lib/late-reload.ts`), never the cards
    expect(a.place.html).toContain('id="place-late"');
    expect(a.place.html).not.toContain("data-vf-fill");
  });
});

/** Every named crawler, while the API refuses the cards (a walk holds the pool). */
const CRAWLERS = [
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  "Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)",
  "DuckDuckBot/1.1; (+http://duckduckgo.com/duckduckbot.html)",
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
  "Mozilla/5.0 (compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot)",
  "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
];
describe("a crawler never gets a place page without its cards", () => {
  it.each(CRAWLERS)("%s is told to come again, at once", async (ua) => {
    const t0 = Date.now();
    const a = await page({ "user-agent": ua });
    expect(Date.now() - t0).toBeLessThan(500);
    expect(a).toEqual({ state: "untold" });
  });
});
