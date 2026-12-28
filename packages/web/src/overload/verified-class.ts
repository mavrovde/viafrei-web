/**
 * Who asks, worked out by the site itself: a search engine or an AI assistant whose address is proved (`search`), an
 * SEO tool (`seo`), any other client that is no person (`crawler`), or a person (null). No header of a server in front
 * is needed for it but the edge's proof of an address, which no client can send itself.
 *
 *  - `search`, THE LANE OF THE SEARCH ENGINES AND AI ASSISTANTS (owner 2026-11-12, #1290: "AI assistants must have the
 *    same priority as Google and Bing bots"), and nobody else's: the engines of `ENGINE_FAMILIES` and the assistants of
 *    `AI_ASSISTANTS` (`site/crawlers.ts`). Training and corpus crawlers (CCBot, Bytespider, meta-externalagent …) are
 *    never on it, however verified. A user agent is a claim; the proof is the edge's marker: Cloudflare sets
 *    `x-vf-verified-bot: 1` when `cf.client.bot` is true and strips the header from every other request, zone-wide.
 *    Only the exact value "1" counts. A claim nobody proved is a `crawler`.
 *  - `seo`: the SEO tools and the paced crawlers (`SEO_CRAWLERS`, `PACED_CRAWLERS`) by their own word, even when the
 *    edge vouches for them: Cloudflare's list of verified bots holds them too.
 *  - `crawler`: whoever names a robot (`CRAWLER`) or an automation
 *    (`isAutomationAgent`), and any other client the edge marked as a verified bot. Never a person's request, so it gets
 *    no fuel price and starts no request to a provider (`lib/fuel-refresh.ts` `personAsks`).
 *
 * viafrei-web#55 (owner decision 5): the site checks no address of its own: no range list, no name server, no verdict.
 *
 * While nginx stands in front, its own class (`X-VF-Agent-Class`) is read as well and can only ADD to this: a class for a
 * client the site takes for a person, or the proof of a Google or Bing address by their published ranges
 * (`NGINX_RANGE_CHECKED`). Without the header everything above stands as it is (`test/agent-class-own.test.ts`).
 */
import { AGENT_CLASS_HEADER, agentClassOf, type AgentClass } from "../lib/agent-class.js";
import { CRAWLER, isAutomationAgent, PACED_CRAWLERS, SEO_CRAWLERS, tokenPattern } from "../site/crawlers.js";
import { claimedFamily, isAiAssistant } from "./crawler-claims.js";

/** The headers of a request, as far as they are read here. */
type Asking = { get(name: string): string | null };

/** The edge's verified-bot marker (Cloudflare `cf.client.bot`, forwarded by nginx as `$vf_verified`). */
export const VERIFIED_BOT_HEADER = "x-vf-verified-bot";

/** The edge vouched for this client: the header is exactly "1". */
const edgeVerified = (headers: Asking): boolean => headers.get(VERIFIED_BOT_HEADER) === "1";

/**
 * The claims nginx itself checks against the operators' published ranges (the edge configuration `$vf_ua_verify`, the
 * ranges of `the crawler ranges generator`): nginx classes them `search` only from those ranges and `crawler` from
 * anywhere else (`$vf_forged`), so their `search` is already a verified address and needs no lookup of ours (#1205
 * review S1). Held equal to the map by `test/overload.test.ts`.
 */
export const NGINX_RANGE_CHECKED = /googlebot|google-inspectiontool|googleother|bingbot/i;

/** #1290: the `CRAWLER_FAMILIES` that are search engines — every crawler of these operators shares their priority. */
const ENGINE_FAMILIES: ReadonlySet<string> = new Set(["google", "bing", "seznam", "yandex", "apple", "duckduckgo"]);

/** Whether this request claims the priority of the search engines and AI assistants (a claim, not yet a proof). */
export function claimsPriority(nginx: AgentClass | null, ua: string | null): boolean {
  const fam = claimedFamily(ua);
  return nginx === "search" || (fam !== null && ENGINE_FAMILIES.has(fam.name)) || isAiAssistant(ua);
}

const SEO_TOOL = tokenPattern([...SEO_CRAWLERS, ...PACED_CRAWLERS]);
const isAgent = (ua: string): boolean => CRAWLER.test(ua) || isAutomationAgent(ua);

/** The class of a request, null for a person's. */
export function requestAgentClass(headers: Asking): AgentClass | null {
  const nginx = agentClassOf(headers.get(AGENT_CLASS_HEADER));
  const ua = headers.get("user-agent") ?? "";
  if (SEO_TOOL.test(ua)) return "seo";
  if (claimsPriority(nginx, ua)) return edgeVerified(headers) || (nginx === "search" && NGINX_RANGE_CHECKED.test(ua)) ? "search" : "crawler";
  return nginx ?? (isAgent(ua) || edgeVerified(headers) ? "crawler" : null);
}
