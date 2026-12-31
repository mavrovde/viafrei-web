/** What a held copy answers, with its age and the last good answer of each of its parts (`CacheRule.partsOf`). */
import type { ApiEnvelope } from "../client.js";
import { HEAP_FACTOR } from "./heap.js";
import type { CacheRule } from "./rule.js";
import type { CachedAnswer, HeldPart } from "./types.js";

/** A part's last good answer and when it was read. */
export type Part = { readonly value: unknown; readonly at: number };
type Parts = ReadonlyMap<string, Part>;
type Copy = { readonly envelope: ApiEnvelope<unknown>; readonly storedAt: number; readonly parts?: Parts };

/**
 * Each part's last good answer after `envelope` (read at `at`): its own parts, else the ones held before that are no
 * older than `maxStaleMs`; and the heap the held ones cost beyond the envelope's. Undefined for a rule without parts.
 */
export function partsAfter(rule: CacheRule, envelope: ApiEnvelope<unknown>, at: number, before: Parts | undefined): { readonly parts: Parts; readonly bytes: number } | undefined {
  if (rule.partsOf === undefined) return undefined;
  const parts = new Map<string, Part>();
  for (const [k, v] of before ?? []) if (at - v.at <= rule.maxStaleMs) parts.set(k, v);
  for (const [k, v] of Object.entries(rule.partsOf(envelope))) parts.set(k, { value: v, at });
  let bytes = 0;
  for (const v of parts.values()) if (v.at !== at) bytes += Math.ceil(Buffer.byteLength(JSON.stringify(v.value) ?? "") * HEAP_FACTOR);
  return { parts, bytes };
}

/** The parts no older than the rule's `maxStaleMs`, each with its age. */
function partsNow(rule: CacheRule, parts: Parts | undefined, now: number): { readonly parts?: Readonly<Record<string, HeldPart>> } {
  if (parts === undefined) return {};
  const out: Record<string, HeldPart> = {};
  for (const [k, v] of parts) if (now - v.at <= rule.maxStaleMs) out[k] = { value: v.value, ageMs: now - v.at };
  return { parts: out };
}

/** A copy handed on as `state`, with its age and its parts. */
export const copyAnswer = (state: "fresh" | "stale", e: Copy, rule: CacheRule, now: number): CachedAnswer<unknown> => ({ state, envelope: e.envelope, ageMs: now - e.storedAt, ...partsNow(rule, e.parts, now) });

/** A read that did not answer in time, or was given up (`why`): the copy held within the rule's stale time, else an error. */
export const missedAnswer = (e: Copy | undefined, rule: CacheRule, now: number, why: "deadline" | "given-up" = "deadline"): CachedAnswer<unknown> => (e !== undefined && now - e.storedAt <= rule.maxStaleMs ? copyAnswer("stale", e, rule, now) : { state: "error", why });
