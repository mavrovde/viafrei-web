/**
 * The class of the client a request comes from, decided once by the middleware (`overload/verified-class.ts`
 * `requestAgentClass`): null is a person.
 *
 * It rides an AsyncLocalStorage scope that the middleware opens around the whole request — the render, the
 * body the middleware reads back for its nonce, and every read on the way — so no page or endpoint has to thread it
 * through its options; the request's budget reads it (`lib/page-budget.ts`).
 */
import { AsyncLocalStorage } from "node:async_hooks";

/** The header nginx sets while it stands in front; nothing depends on it (`requestAgentClass`). */
export const AGENT_CLASS_HEADER = "x-vf-agent-class";

/** The classes of a client that is no person; nginx names the same. */
export const AGENT_CLASSES = ["search", "crawler", "seo"] as const;
export type AgentClass = (typeof AGENT_CLASSES)[number];

/** One of nginx's classes, or null for anything else (no header, empty, unknown). */
export const agentClassOf = (v: string | null | undefined): AgentClass | null => ((AGENT_CLASSES as readonly string[]).includes(v ?? "") ? (v as AgentClass) : null);

const scope = new AsyncLocalStorage<{ readonly cls: AgentClass | null; readonly signal?: AbortSignal }>();

/**
 * Runs `fn` — a whole request — with `cls` as its class, and `signal`, the request's own (aborted when its client
 * goes away), when the caller has one: a verified crawler's queued API read gives up its place on it (`api/cache.ts`).
 */
export const withAgentClass = <T>(cls: AgentClass | null, fn: () => T, signal?: AbortSignal): T => scope.run(signal === undefined ? { cls } : { cls, signal }, fn);

/** The class of the request this code runs for, or null (a person, or no request at all). */
export const currentAgentClass = (): AgentClass | null => scope.getStore()?.cls ?? null;

/** The signal of the request this code runs for, or undefined (no request, or none given). */
export const currentRequestSignal = (): AbortSignal | undefined => scope.getStore()?.signal;

/** Runs `fn` as no request's class (`lib/outside-requests.ts`): what it schedules carries no class either. */
export const outsideAgentClass = <T>(fn: () => T): T => scope.exit(fn);

