/**
 * #1290: the digest lane a request reads on, as the shell decides it and sends it — both directions:
 *  - THE OWNER'S RULE (2026-11-12: "AI assistants must have the same priority as Google and Bing bots"; the same day,
 *    all three of Anthropic's agents): the `search` lane is the lane of the search engines and AI assistants
 *    (`AI_ASSISTANTS`, ClaudeBot included, and Amazonbot since owner 2026-11-14: "Add Amazon bot to the priority
 *    also", and GPTBot since owner decision 2026-11-14, #1306 option 2). A VERIFIED one reads on it; a spoof of one (no
 *    marker, no range) reads on the crawler lane; every other training crawler (CCBot, Bytespider …) reads on the crawler
 *    lane however verified;
 *  - a client that declares itself an agent (a listed crawler's claim, an AI assistant) is never sent as a person,
 *    even where nginx's map gave it no class; a browser is never sent as a crawler;
 *  - the marker the digest reads comes from the request's scope only: a copy in a fetcher's own headers is removed
 *    (a person's request sends none, a crawler's sends its own class over it).
 * The edge half (nginx SETS `X-VF-Agent-Class`, so a client's copy never reaches the shell; a verified assistant past
 * 20 a minute is never refused, a spoofed one and a verified GPTBot are) is run in the edge configuration tests.
 * No network: since #55 the shell checks no address itself (no range file, no name server); the edge does.
 */
import { describe, expect, it } from "vitest";
import { AGENT_CLASS_HEADER, withAgentClass } from "../src/lib/agent-class.js";
import { notAPerson } from "../src/lib/degraded.js";
import { declaresAgent, isAiAssistant } from "../src/overload/crawler-claims.js";
import { requestAgentClass, VERIFIED_BOT_HEADER } from "../src/overload/verified-class.js";
import { AI_ASSISTANTS, CORPUS_CRAWLERS } from "../src/site/crawlers.js";

const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const SPOOF_IP = "203.0.113.7";
/** The class of a request; `saturated` is kept for the cases' reading: since #55 the class never depends on it. */
const cls = (h: Record<string, string>, _saturated = false) => Promise.resolve(requestAgentClass(new Headers({ "x-forwarded-for": SPOOF_IP, ...h })));
const uaOf = (token: string): string => `Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ${token}/1.0)`;
const MARK = { [VERIFIED_BOT_HEADER]: "1" };
/** Training and corpus crawlers that are not AI assistants: the crawler lane, however verified. */
const TRAINING = ["CCBot", "Bytespider", "meta-externalagent", "cohere-training-data-crawler"];
/** User agents nginx's `$vf_ua_class` map names no class for (no bot|crawl|spider|… word), each declaring an agent. */
const DECLARED_UNCLASSED = [
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) BingPreview/1.0b",
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)",
  "Mozilla/5.0 (compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)",
  "Mozilla/5.0 (compatible; Google-Agent)",
  "cohere-ai",
];

describe("#1290 (owner 2026-11-12): the search engines and AI assistants share one priority", () => {
  it("the one list: every AI assistant is recognised, ClaudeBot, Amazonbot and GPTBot among them, and no other training crawler", () => {
    for (const a of AI_ASSISTANTS) expect(isAiAssistant(uaOf(a)), a).toBe(true);
    expect(AI_ASSISTANTS).toContain("ClaudeBot");
    expect(AI_ASSISTANTS).toContain("Amazonbot");
    expect(AI_ASSISTANTS).toContain("GPTBot");
    expect(AI_ASSISTANTS).toEqual(expect.arrayContaining(["ChatGPT-User", "Claude-User", "Perplexity-User", "Google-Agent", "MistralAI-User", "cohere-ai", "OAI-SearchBot", "Claude-SearchBot", "PerplexityBot"]));
    for (const t of TRAINING) expect(isAiAssistant(uaOf(t)), t).toBe(false);
    // GPTBot, ClaudeBot and Amazonbot are the corpus crawlers that are assistants (owner 2026-11-12, 2026-11-14, #1306), and stay corpus crawlers
    expect(AI_ASSISTANTS.filter((a) => (CORPUS_CRAWLERS as readonly string[]).includes(a))).toEqual(["GPTBot", "ClaudeBot", "Amazonbot"]);
  });

  it("a VERIFIED AI assistant reads on the search lane, whatever class nginx gave it (the edge marker)", async () => {
    for (const a of AI_ASSISTANTS) {
      for (const nginx of [{}, { [AGENT_CLASS_HEADER]: "crawler" }]) {
        expect(await cls({ "user-agent": uaOf(a), ...MARK, ...nginx }), `${a} ${JSON.stringify(nginx)}`).toBe("search");
      }
    }
  });

  it("a SPOOFED AI assistant (no marker, an address nobody vouches for) reads on the crawler lane — quiet or saturated", async () => {
    for (const saturated of [false, true]) {
      for (const a of AI_ASSISTANTS) {
        for (const nginx of [{}, { [AGENT_CLASS_HEADER]: "crawler" }, { [AGENT_CLASS_HEADER]: "search" }]) {
          expect(await cls({ "user-agent": uaOf(a), ...nginx }, saturated), `${a} ${JSON.stringify(nginx)} saturated=${String(saturated)}`).toBe("crawler");
        }
      }
    }
  });

  it("#1323: a verified ShapBot (an AI search indexer) reads on the search lane, an unverified claim of it on the crawler lane", async () => {
    // the User-Agent Cloudflare logged, verified with category "AI Search", on the charging-page 503s of 2026-11-17
    const SHAPBOT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ShapBot/0.1.0";
    for (const nginx of [{}, { [AGENT_CLASS_HEADER]: "crawler" }]) expect(await cls({ "user-agent": SHAPBOT, ...MARK, ...nginx })).toBe("search");
    for (const saturated of [false, true]) expect(await cls({ "user-agent": SHAPBOT, [AGENT_CLASS_HEADER]: "crawler" }, saturated)).toBe("crawler");
  });

  it("a training crawler stays on the crawler lane, verified by the edge or not; a verified SEO tool stays seo", async () => {
    // (each carries a crawler token, so nginx classes it `crawler`; that class is what the edge's marker no longer lifts)
    for (const t of TRAINING) {
      for (const h of [{ [AGENT_CLASS_HEADER]: "crawler" }, { ...MARK, [AGENT_CLASS_HEADER]: "crawler" }]) {
        expect(await cls({ "user-agent": uaOf(t), ...h }, true), `${t} ${JSON.stringify(h)}`).toBe("crawler");
      }
    }
    expect(await cls({ "user-agent": uaOf("AhrefsBot"), ...MARK, [AGENT_CLASS_HEADER]: "seo" })).toBe("seo");
    // and the search engines keep their lane: verified by the edge, or by nginx's own range check
    expect(await cls({ "user-agent": uaOf("Googlebot"), ...MARK })).toBe("search");
    expect(await cls({ "user-agent": uaOf("Googlebot"), [AGENT_CLASS_HEADER]: "search" })).toBe("search");
    expect(await cls({ "user-agent": uaOf("Googlebot"), [AGENT_CLASS_HEADER]: "crawler" })).toBe("crawler");
  });

  it("ClaudeBot — all three of Anthropic's agents — is on the search lane when verified, the crawler lane when spoofed; CCBot is not", async () => {
    for (const a of ["ClaudeBot", "Claude-User", "Claude-SearchBot"]) {
      expect(await cls({ "user-agent": uaOf(a), ...MARK, [AGENT_CLASS_HEADER]: "crawler" }), a).toBe("search");
      expect(await cls({ "user-agent": uaOf(a), [AGENT_CLASS_HEADER]: "crawler" }, true), a).toBe("crawler");
    }
    expect(await cls({ "user-agent": uaOf("CCBot"), ...MARK, [AGENT_CLASS_HEADER]: "crawler" })).toBe("crawler");
  });

  it("Amazonbot (owner 2026-11-14) — all three of Amazon's agents — is on the search lane when the edge verifies it, the crawler lane when unverified (no reverse DNS at the shell since #55)", async () => {
    const AMAZONBOT = "Mozilla/5.0 (compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot)";
    for (const ua of [AMAZONBOT, uaOf("Amzn-SearchBot"), uaOf("Amzn-User")]) {
      // the edge's marker, whatever class nginx gave it
      for (const nginx of [{}, { [AGENT_CLASS_HEADER]: "crawler" }]) expect(await cls({ "user-agent": ua, ...MARK, ...nginx }), ua).toBe("search");
      // an unverified claim: no marker, an address nobody vouches for — quiet or saturated, whatever nginx said
      for (const saturated of [false, true]) {
        for (const nginx of [{}, { [AGENT_CLASS_HEADER]: "crawler" }, { [AGENT_CLASS_HEADER]: "search" }]) {
          expect(await cls({ "user-agent": ua, ...nginx }, saturated), `${ua} ${JSON.stringify(nginx)} saturated=${String(saturated)}`).toBe("crawler");
        }
      }
    }
  });

  it("#55: the shell proves no crawler by range or name — OpenAI's agents are on the search lane with the edge's marker and on the crawler lane without it, from any address", async () => {
    const GPTBOT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)";
    for (const ua of [GPTBOT, uaOf("OAI-SearchBot"), uaOf("ChatGPT-User")]) {
      for (const nginx of [{}, { [AGENT_CLASS_HEADER]: "crawler" }]) expect(await cls({ "user-agent": ua, ...MARK, ...nginx }), ua).toBe("search");
      // an address in OpenAI's published lists (a documentation range here) proves nothing at the shell: the edge's marker does
      for (const ip of ["192.0.2.7", "198.51.100.7", SPOOF_IP]) {
        for (const nginx of [{}, { [AGENT_CLASS_HEADER]: "crawler" }, { [AGENT_CLASS_HEADER]: "search" }]) {
          expect(requestAgentClass(new Headers({ "x-forwarded-for": ip, "user-agent": ua, ...nginx })), `${ua} ${ip} ${JSON.stringify(nginx)}`).toBe("crawler");
        }
      }
    }
    // a verified GPTBot is still a corpus crawler: the lane lifts no licence ruling (the fuel board, robots.txt)
    expect(CORPUS_CRAWLERS).toContain("GPTBot");
  });

  it("#55: Google's and Bing's claims are the lane only by nginx's range-checked class or the edge's marker; the class is decided with no network", async () => {
    const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
    const asked: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = ((u: string | URL | Request) => (asked.push(u instanceof Request ? u.url : u.toString()), Promise.reject(new Error("no fetch")))) as typeof fetch;
    try {
      expect(await cls({ "user-agent": GOOGLEBOT, [AGENT_CLASS_HEADER]: "search" })).toBe("search");
      expect(await cls({ "user-agent": GOOGLEBOT, ...MARK })).toBe("search");
      for (const saturated of [false, true]) expect(await cls({ "user-agent": GOOGLEBOT, [AGENT_CLASS_HEADER]: "crawler" }, saturated)).toBe("crawler");
      expect(await cls({ "user-agent": GOOGLEBOT })).toBe("crawler");
    } finally {
      globalThis.fetch = real;
    }
    expect(asked).toEqual([]);
  });
});

describe("#1290: a declared agent never reads on the person lane, a person never on a crawler lane", () => {
  it("nginx's map really gives these no class (the case this closes), and each declares an agent", () => {
    const nginxCrawler = /bot|crawl|spider|externalagent|scrap|slurp/i;
    for (const ua of DECLARED_UNCLASSED) {
      expect(declaresAgent(ua), ua).toBe(true);
      // ChatGPT-User's own UA carries "+https://openai.com/bot", so nginx does class that one; the rest it does not
      if (!ua.includes("openai.com/bot")) expect(nginxCrawler.test(ua), ua).toBe(false);
    }
  });

  it("with no class from nginx, a declared agent is the crawler class — quiet or saturated, unverified", async () => {
    for (const saturated of [false, true]) for (const ua of DECLARED_UNCLASSED) expect(await cls({ "user-agent": ua }, saturated), `${ua} saturated=${String(saturated)}`).toBe("crawler");
  });

  it("the edge's marker lifts a declared search engine or AI assistant to the search lane, any other agent to the crawler lane — never to the person lane", async () => {
    for (const ua of DECLARED_UNCLASSED) {
      const priority = !ua.startsWith("facebookexternalhit");
      expect(await cls({ "user-agent": ua, ...MARK }), ua).toBe(priority ? "search" : "crawler");
    }
    // an edge-verified bot nobody classed and that names no agent is still not a person
    expect(await cls({ "user-agent": "SomeVerifiedMonitor/2.0", ...MARK })).toBe("crawler");
  });

  it("a browser — with no class, an empty one or one nginx never sends — stays a person: null, the person pool", async () => {
    for (const h of [{}, { [AGENT_CLASS_HEADER]: "" }, { [AGENT_CLASS_HEADER]: "person" }, { [AGENT_CLASS_HEADER]: "Search" }]) {
      expect(await cls({ "user-agent": BROWSER, ...h }), JSON.stringify(h)).toBeNull();
    }
    expect(await cls({})).toBeNull();
    expect(declaresAgent(BROWSER)).toBe(false);
    expect(declaresAgent(null)).toBe(false);
  });

  it("the degraded answer and the lane read the same list: whatever the lane sends as a crawler is not a person there", async () => {
    for (const ua of [...DECLARED_UNCLASSED, ...AI_ASSISTANTS.map(uaOf), BROWSER]) {
      const lane = await cls({ "user-agent": ua });
      const h = new Headers({ "user-agent": ua });
      expect(withAgentClass(lane, () => notAPerson(h)), ua).toBe(lane !== null);
    }
  });
});

