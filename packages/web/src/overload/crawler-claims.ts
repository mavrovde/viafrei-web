/**
 * viafrei-web#55 (owner decision 5, 2026-12-01): a crawler's ADDRESS is verified before the site, at the edge
 * (the edge configuration, ops): Cloudflare's verified-bot marker and nginx's own check of Google's and Bing's published
 * ranges and reverse DNS. This module holds what the site still reads from a User-Agent: which listed crawler it CLAIMS
 * and whether it names an AI assistant — a claim only, never a proof. The site fetches no range list and asks no name
 * server (it held its own verifier here until #55; its range hosts and `node:dns` left `scripts/backends.allow`).
 */
import { AI_ASSISTANTS } from "../site/crawlers.js";

export type CrawlerFamily = {
  readonly name: string;
  /** What a User-Agent writes to CLAIM this crawler. */
  readonly ua: RegExp;
};

/** The closed list (#1141's named crawlers): Google, Bing, Yandex, Apple, DuckDuckGo, OpenAI (its search indexer apart, 2026-11-13, and GPTBot apart, 2026-11-14), Anthropic, Amazon, Meta, Perplexity. */
export const CRAWLER_FAMILIES: readonly CrawlerFamily[] = [
  {
    name: "google",
    ua: /googlebot|google-inspectiontool|googleother|google-extended|storebot-google|adsbot-google/i,
  },
  { name: "bing", ua: /bingbot|adidxbot|bingpreview/i },
  { name: "yandex", ua: /yandex(?:bot|images|mobilebot|accessibilitybot|metrika|renderresourcesbot)/i },
  { name: "apple", ua: /applebot/i },
  { name: "duckduckgo", ua: /duckduckbot|duckassistbot/i },
  // owner decision 2026-11-13 (#1205): OAI-SearchBot, OpenAI's search indexer, has the search engines' rank (proved at the edge)
  { name: "openai-search", ua: /oai-searchbot/i },
  // owner decision 2026-11-14 (#1306, option 2): GPTBot, OpenAI's crawler, has OAI-SearchBot's rank (proved at the edge)
  { name: "openai-gptbot", ua: /gptbot/i },
  { name: "openai", ua: /chatgpt-user/i },
  { name: "anthropic", ua: /claudebot|claude-searchbot|claude-user|anthropic-ai/i },
  { name: "amazon", ua: /amazonbot|amzn-searchbot|amzn-user/i },
  { name: "meta", ua: /meta-externalagent|meta-externalfetcher|meta-webindexer|facebookexternalhit/i },
  { name: "perplexity", ua: /perplexitybot|perplexity-user/i },
];

/**
 * The AI assistants (owner 2026-11-12, #1290: "AI assistants must have the same priority as Google and Bing bots"):
 * `AI_ASSISTANTS` of `site/crawlers.ts`, the one list, as a case-insensitive pattern. A request naming one is never a
 * person's; a VERIFIED one reads on the lane of the search engines and AI assistants (`verified-class.ts`), an
 * unverified one is a claim and reads on the crawler lane.
 */
export const AI_ASSISTANT_UA = new RegExp(AI_ASSISTANTS.map((a) => a.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")).join("|"), "i");

/** Whether a User-Agent names an AI assistant of `AI_ASSISTANTS` — a claim, proved only at the edge. */
export const isAiAssistant = (ua: string | null): boolean => ua !== null && AI_ASSISTANT_UA.test(ua);

/**
 * #1290: whether a User-Agent DECLARES itself an agent — it claims a listed crawler (`CRAWLER_FAMILIES`) or names an
 * AI assistant (`AI_ASSISTANTS`). The one reading of "not a person by its own word" that the degraded answer
 * (`lib/degraded.ts` `notAPerson`) and the digest lane (`verified-class.ts`) share; nginx's `$vf_ua_class` is the other
 * half, and a claim nginx did not class (facebookexternalhit, BingPreview, ChatGPT-User …) is caught here.
 */
export const declaresAgent = (ua: string | null): boolean => claimedFamily(ua) !== null || isAiAssistant(ua);

/** The family a User-Agent CLAIMS, or null — a claim is all this is. */
export function claimedFamily(ua: string | null): CrawlerFamily | null {
  if (ua === null || ua === "") return null;
  return CRAWLER_FAMILIES.find((f) => f.ua.test(ua)) ?? null;
}
