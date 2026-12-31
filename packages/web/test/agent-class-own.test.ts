/**
 * The site tells by itself who asks, without a header of nginx (owner 2026-12-28: nginx goes): person, crawler, SEO tool,
 * verified search engine or AI assistant. And the ruling that hangs on it (L3): a client that declares itself automation,
 * a corpus crawler or an SEO tool gets no price and causes no request to a provider.
 */
import { describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { EXAMPLE_FUEL, exampleFuelRoute } from "../src/blocks/example-fuel.js";
import { fuelStationApiRoute } from "../src/blocks/fuel-page.js";
import { motorwayFuelApiRoute } from "../src/blocks/motorway-fuel.js";
import { placeFuelApiRoute } from "../src/blocks/place-fuel-route.js";
import { roadFuelRoute } from "../src/blocks/road-fuel.js";
import { personsFragment } from "../src/lib/fuel-refresh.js";
import { requestAgentClass, VERIFIED_BOT_HEADER } from "../src/overload/verified-class.js";
import { AI_ASSISTANTS, AUTOMATION_AGENTS, CORPUS_CRAWLERS, PACED_CRAWLERS, SEO_CRAWLERS } from "../src/site/crawlers.js";

const SCRIPT = { "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
const BROWSERS = {
  "a desktop browser": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  "a phone": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  "a phone of the brand CUBOT": "Mozilla/5.0 (Linux; Android 13; CUBOT_X50) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
} as const;
const named = (token: string): string => `Mozilla/5.0 (compatible; ${token}/1.0)`;
const classOf = (ua: string, more: Record<string, string> = {}) => requestAgentClass(new Headers({ "user-agent": ua, ...more }));
const VERIFIED = { [VERIFIED_BOT_HEADER]: "1" };
const ENGINES = ["Googlebot", "bingbot", "Applebot", "DuckDuckBot", "YandexBot", "SeznamBot"];
const SEO = [...SEO_CRAWLERS, ...PACED_CRAWLERS];
const AUTOMATIONS = AUTOMATION_AGENTS.map((a) => a.token);

describe("the class of a client, with no header of nginx", () => {
  it.each(Object.entries(BROWSERS))("%s is a person", (_, ua) => {
    expect(classOf(ua)).toBeNull();
  });
  it("a search engine or an AI assistant is one only with the edge's proof; its name alone is a crawler's", () => {
    for (const t of [...ENGINES, ...AI_ASSISTANTS]) expect([classOf(named(t), VERIFIED), classOf(named(t)), classOf(named(t).toLowerCase())], t).toEqual(["search", "crawler", "crawler"]);
  });
  it("an SEO tool or a paced crawler is that, proved or not", () => {
    for (const t of SEO) expect([classOf(named(t)), classOf(named(t), VERIFIED)], t).toEqual(["seo", "seo"]);
  });
  it("a corpus crawler, a declared automation and any bot the edge marked are crawlers", () => {
    const assistants: readonly string[] = AI_ASSISTANTS;
    for (const t of CORPUS_CRAWLERS.filter((c) => !assistants.includes(c) && c !== "GoogleOther" && c !== "Google-Extended" && c !== "Applebot-Extended")) expect([classOf(named(t)), classOf(named(t), VERIFIED)], t).toEqual(["crawler", "crawler"]);
    for (const t of AUTOMATIONS) expect(classOf(`${t}1.0`), t).toBe("crawler");
    expect(classOf(BROWSERS["a desktop browser"], VERIFIED)).toBe("crawler");
  });
  it("nginx's class, while it is there, adds to this and takes nothing away", () => {
    const nginx = (cls: string) => ({ "x-vf-agent-class": cls });
    for (const cls of ["crawler", "seo"]) expect(classOf(BROWSERS["a phone"], nginx(cls)), cls).toBe(cls);
    expect(classOf(named("SemrushBot"), nginx("crawler"))).toBe("seo");
    expect(classOf(named("Googlebot"), nginx("search")), "its check of Google's addresses").toBe("search");
    expect(classOf(named("Applebot"), nginx("search")), "a name it believes unchecked").toBe("crawler");
  });
});

describe("the fuel prices (L3), with no header of nginx", () => {
  const ask = (ua: string, more: Record<string, string> = {}, of = "fuel-station?lang=de&station=musterbrand-mitte"): Request => new Request(`http://shell/fragment/${of}`, { headers: { ...SCRIPT, "user-agent": ua, ...more } });
  const OTHERS = [...CORPUS_CRAWLERS, ...SEO, ...AI_ASSISTANTS, ...ENGINES, ...AUTOMATIONS].map((t) => (AUTOMATIONS.includes(t) ? `${t}1.0` : named(t)));

  it("are a person's alone, and no other client's ask reads or refreshes anything", async () => {
    let calls = 0;
    const cache = createApiCache({ baseUrl: "http://api.test", env: {}, fetchImpl: () => ((calls += 1), Promise.reject(new Error("no API"))) });
    for (const ua of Object.values(BROWSERS)) expect(personsFragment(ask(ua)), ua).toBe(true);
    for (const ua of OTHERS) {
      expect(personsFragment(ask(ua)), ua).toBe(false);
      const html = await (await fuelStationApiRoute(ask(ua), { cache, timeoutMs: 100, refreshFetch: () => ((calls += 1), Promise.reject(new Error("no refresh"))) })).text();
      expect(html, ua).toContain(BLOCKS_COPY.de.fuel.viewOnly);
      expect(html, ua).not.toMatch(/€|data-vf-refill/u);
    }
    expect(personsFragment(ask(BROWSERS["a phone"], VERIFIED)), "a browser's name on a bot the edge knows").toBe(false);
    expect(calls).toBe(0);
    // the same ask of a person is read
    await fuelStationApiRoute(ask(BROWSERS["a phone"]), { cache, timeoutMs: 2000 });
    expect(calls).toBeGreaterThan(0);
  });

  type Route = (req: Request, o: { cache: ReturnType<typeof createApiCache>; timeoutMs: number; refreshFetch: () => Promise<never> }) => Promise<Response>;
  const VIEW_ONLY = BLOCKS_COPY.de.fuel.viewOnly;
  it.each<[string, Route, string]>([
    ["place-fuel?place=koeln&lang=de", placeFuelApiRoute, VIEW_ONLY],
    ["motorway-fuel?road=A3&lang=de", motorwayFuelApiRoute, VIEW_ONLY],
    ["road-fuel?road=b51&lang=de", roadFuelRoute, '<div class="road-fuel"></div>'],
    [`example-fuel?ex=${Object.keys(EXAMPLE_FUEL)[0]!}&lang=de`, exampleFuelRoute, VIEW_ONLY],
  ])("%s: the same for every other fragment with prices", async (of, route, refused) => {
    let calls = 0;
    const no = () => ((calls += 1), Promise.reject(new Error("nothing may be asked")));
    const cache = createApiCache({ baseUrl: "http://api.test", env: {}, fetchImpl: no });
    for (const ua of OTHERS) {
      const r = await route(ask(ua, {}, of), { cache, timeoutMs: 100, refreshFetch: no });
      const html = await r.text();
      expect([r.status, html.includes(refused)], ua).toEqual([200, true]);
      expect(html, ua).not.toMatch(/€|data-vf-refill|\d,\d{2}/u);
    }
    expect(calls).toBe(0);
    await route(ask(BROWSERS["a phone"], {}, of), { cache, timeoutMs: 2000, refreshFetch: no });
    expect(calls, "a person's ask is read").toBeGreaterThan(0);
  });
});
