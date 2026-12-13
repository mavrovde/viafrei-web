/**
 * #1141: the user-agent class nginx gave the request (the edge configuration `$vf_ua_class`, sent as `X-VF-Agent-Class`
 * by the edge shell proxy rules). nginx's map is the ONE list of who is a crawler; this module keeps none and decides
 * nothing about a user agent. It passes on one of nginx's three non-empty values (`search`, `crawler`, `seo`) and
 * nothing else: an absent, empty or unknown value is a person's request.
 *
 * The class rides an AsyncLocalStorage scope that the middleware opens around the whole request — the render, the
 * body the middleware reads back for its nonce, and every read on the way — so no page or endpoint has to thread it
 * through its options; the request's budget reads it (`lib/page-budget.ts`). The same scope carries where the
 * request's budget ends (`currentBudgetEnd`), so a read that may wait longer than one call (a verified crawler's,
 * `api/cache.ts` `crawlerWaitMs`) never waits past the page's budget, whatever phase of the page asks it.
 */
import { AsyncLocalStorage } from "node:async_hooks";

/** The header nginx sets and this shell forwards (lower-case, as Node and fetch spell it). */
export const AGENT_CLASS_HEADER = "x-vf-agent-class";

/** nginx's non-empty `$vf_ua_class` values. */
export const AGENT_CLASSES = ["search", "crawler", "seo"] as const;
export type AgentClass = (typeof AGENT_CLASSES)[number];

/** One of nginx's classes, or null for anything else (no header, empty, unknown). */
export const agentClassOf = (v: string | null | undefined): AgentClass | null => ((AGENT_CLASSES as readonly string[]).includes(v ?? "") ? (v as AgentClass) : null);

const scope = new AsyncLocalStorage<{ readonly cls: AgentClass | null; readonly endsAt?: number }>();

/** Runs `fn` — a whole request — with `cls` as its class, and `endsAt` (epoch ms) where its budget ends when one is open. */
export const withAgentClass = <T>(cls: AgentClass | null, fn: () => T, endsAt?: number): T => scope.run(endsAt === undefined ? { cls } : { cls, endsAt }, fn);

/** The class of the request this code runs for, or null (a person, or no request at all). */
export const currentAgentClass = (): AgentClass | null => scope.getStore()?.cls ?? null;

/** Where the budget of the request this code runs for ends (epoch ms), or undefined outside a request or with none open. */
export const currentBudgetEnd = (): number | undefined => scope.getStore()?.endsAt;

